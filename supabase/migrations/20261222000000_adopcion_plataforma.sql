-- =============================================================================
-- TrakRoad · Tablero de adopción de la plataforma
--   Para quien administra TrakRoad (no para las empresas): ¿cada empresa usa la
--   herramienta? Cruza empresas, por eso NO pasa por RLS: lo hace una función que
--   primero verifica que quien llama sea admin de plataforma y devuelve SOLO
--   números (cantidades, días y totales). Sin clientes, viajes, patentes ni emails.
--
--   admins_plataforma: quién administra TrakRoad. Se carga a mano en la base (no
--   hay forma de escribirla desde la app). Sus ingresos no cuentan como uso de la
--   empresa: si el admin entra a dar soporte, no infla la adopción.
-- Se puede volver a correr sin error.
-- =============================================================================

create table if not exists public.admins_plataforma (
  user_id   uuid primary key references auth.users (id),
  creado_en timestamptz not null default now()
);
alter table public.admins_plataforma enable row level security;
-- Sin políticas: nadie la lee ni la escribe desde la app. Solo las funciones de abajo.
revoke all on public.admins_plataforma from public, anon, authenticated;

-- ¿Quien llama administra TrakRoad? (para mostrar u ocultar la pantalla)
create or replace function public.soy_admin_plataforma()
returns boolean
language sql
stable
security definer
set search_path = public
as $$ select exists (select 1 from public.admins_plataforma where user_id = auth.uid()) $$;

revoke execute on function public.soy_admin_plataforma() from public, anon;
grant  execute on function public.soy_admin_plataforma() to authenticated;

-- Devuelve null si quien llama no es admin. Si lo es:
-- {
--   hoy, semanas: ["2026-10-05", …]  (lunes de las últimas 8 semanas, de la más vieja a la actual),
--   empresas: [{
--     id, nombre, creada,
--     personas: [{ nombre, rol, activo, es_admin, llave, dias: ["2026-11-20", …] }]   (últimos 60 días),
--     invitaciones: [{ rol }]                                                      (pendientes, sin vencer),
--     semanas: [{ viajes, autos, cobros, recordatorios }]                          (alineadas con "semanas"),
--     primer: { viaje, cobro, recordatorio },                                      (fechas o null)
--     ultimo: { viaje, cobro, entrega },
--     recuperado_mes: {ARS, USD}, recuperado_total: {ARS, USD},
--     vencido: {ARS, USD}, vencidos: [autos hace 14 días, hace 7, hoy],
--     dias_cobro_90, entregados_90, cobrados_90
--   }]
-- }
-- Las fechas son las de Argentina. "Cobros" y "viajes" cuentan cuándo se CARGARON
-- (adopción), no la fecha del pago o de la salida.
create or replace function public.adopcion_plataforma()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_hoy   date := public.hoy_ar();
  v_lunes date := date_trunc('week', public.hoy_ar())::date;
  v_res   jsonb;
begin
  if not public.soy_admin_plataforma() then
    return null;
  end if;

  with
  semanas as (
    select (v_lunes - 7 * g) as desde, g from generate_series(7, 0, -1) g
  ),
  items as (select * from public.v_items_saldo),
  completos as (
    select s.empresa_id, s.id, s.fecha_entrega, max(p.fecha) as fecha_pago
    from items s
    join public.aplicaciones_pago a on a.item_id = s.id and a.desaplicado_en is null
    join public.pagos p on p.id = a.pago_id and p.anulado_en is null
    where s.estado_cobro = 'pagado' and s.fecha_entrega is not null and s.precio_centavos > 0
    group by s.empresa_id, s.id, s.fecha_entrega
  ),
  recuperado as (
    select i.empresa_id, p.moneda, p.fecha, a.monto_centavos
    from public.pagos p
    join public.aplicaciones_pago a on a.pago_id = p.id and a.desaplicado_en is null
    join public.items_viaje i on i.id = a.item_id
    join public.empresas e on e.id = i.empresa_id
    where p.anulado_en is null and i.fecha_entrega is not null and p.fecha > i.fecha_entrega + e.dias_vencimiento
  ),
  -- Autos vencidos a una fecha: entregados hace más del plazo y con saldo, contando solo
  -- lo pagado hasta esa fecha. Sirve para ver si la deuda vieja crece o baja.
  vencidos_en as (
    select i.empresa_id, d.n,
           count(*) filter (
             where i.precio_centavos > coalesce((
               select sum(a.monto_centavos)
               from public.aplicaciones_pago a
               join public.pagos p on p.id = a.pago_id and p.anulado_en is null
               where a.item_id = i.id and a.desaplicado_en is null and p.fecha <= v_hoy - d.n
             ), 0)
           )::int as autos
    from public.items_viaje i
    join public.empresas e on e.id = i.empresa_id
    cross join (values (14), (7), (0)) d(n)
    where not i.cancelado and i.fecha_entrega is not null
      and v_hoy - d.n > i.fecha_entrega + e.dias_vencimiento
    group by i.empresa_id, d.n
  )
  select jsonb_build_object(
    'hoy', v_hoy,
    'semanas', (select jsonb_agg(s.desde order by s.desde) from semanas s),
    'empresas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id,
        'nombre', e.nombre,
        'creada', (e.creado_en at time zone 'America/Argentina/Buenos_Aires')::date,
        'personas', coalesce((
          select jsonb_agg(jsonb_build_object(
            'nombre', pf.nombre,
            'rol', pf.rol,
            'activo', pf.activo,
            'es_admin', exists (select 1 from public.admins_plataforma ap where ap.user_id = pf.user_id),
            'llave', exists (select 1 from auth.webauthn_credentials w where w.user_id = pf.user_id),
            'dias', coalesce((
              select jsonb_agg(ac.dia order by ac.dia)
              from public.accesos ac
              where ac.user_id = pf.user_id and ac.empresa_id = e.id and ac.dia > v_hoy - 60
            ), '[]'::jsonb)
          ) order by case pf.rol when 'dueno' then 1 when 'administrativo' then 2 else 3 end, pf.creado_en)
          from public.perfiles pf
          where pf.empresa_id = e.id and pf.rol <> 'chofer'
        ), '[]'::jsonb),
        'invitaciones', coalesce((
          select jsonb_agg(jsonb_build_object('rol', iv.rol))
          from public.invitaciones iv
          where iv.empresa_id = e.id and iv.aceptada_en is null and iv.anulada_en is null and iv.vence_en > now()
        ), '[]'::jsonb),
        'semanas', (
          select jsonb_agg(jsonb_build_object(
            'viajes', (select count(*) from public.viajes v
                       where v.empresa_id = e.id
                         and (v.creado_en at time zone 'America/Argentina/Buenos_Aires')::date >= s.desde
                         and (v.creado_en at time zone 'America/Argentina/Buenos_Aires')::date <  s.desde + 7),
            'autos', (select count(*) from public.items_viaje i
                      where i.empresa_id = e.id
                        and (i.creado_en at time zone 'America/Argentina/Buenos_Aires')::date >= s.desde
                        and (i.creado_en at time zone 'America/Argentina/Buenos_Aires')::date <  s.desde + 7),
            'cobros', (select count(*) from public.pagos p
                       where p.empresa_id = e.id and p.anulado_en is null
                         and (p.creado_en at time zone 'America/Argentina/Buenos_Aires')::date >= s.desde
                         and (p.creado_en at time zone 'America/Argentina/Buenos_Aires')::date <  s.desde + 7),
            'recordatorios', (select count(*) from public.recordatorios r
                              where r.empresa_id = e.id
                                and (r.enviado_en at time zone 'America/Argentina/Buenos_Aires')::date >= s.desde
                                and (r.enviado_en at time zone 'America/Argentina/Buenos_Aires')::date <  s.desde + 7)
          ) order by s.desde)
          from semanas s
        ),
        'primer', jsonb_build_object(
          'viaje', (select min((v.creado_en at time zone 'America/Argentina/Buenos_Aires')::date) from public.viajes v where v.empresa_id = e.id),
          'cobro', (select min((p.creado_en at time zone 'America/Argentina/Buenos_Aires')::date) from public.pagos p where p.empresa_id = e.id and p.anulado_en is null),
          'recordatorio', (select min((r.enviado_en at time zone 'America/Argentina/Buenos_Aires')::date) from public.recordatorios r where r.empresa_id = e.id)
        ),
        'ultimo', jsonb_build_object(
          'viaje', (select max((v.creado_en at time zone 'America/Argentina/Buenos_Aires')::date) from public.viajes v where v.empresa_id = e.id),
          'cobro', (select max((p.creado_en at time zone 'America/Argentina/Buenos_Aires')::date) from public.pagos p where p.empresa_id = e.id and p.anulado_en is null),
          'entrega', (select max(i.fecha_entrega) from public.items_viaje i where i.empresa_id = e.id and not i.cancelado and i.fecha_entrega <= v_hoy)
        ),
        'recuperado_mes', coalesce((
          select jsonb_object_agg(x.moneda, x.total) from (
            select r.moneda, sum(r.monto_centavos) as total from recuperado r
            where r.empresa_id = e.id and r.fecha >= date_trunc('month', v_hoy)::date
            group by r.moneda) x
        ), '{}'::jsonb),
        'recuperado_total', coalesce((
          select jsonb_object_agg(x.moneda, x.total) from (
            select r.moneda, sum(r.monto_centavos) as total from recuperado r
            where r.empresa_id = e.id group by r.moneda) x
        ), '{}'::jsonb),
        'vencido', coalesce((
          select jsonb_object_agg(x.moneda, x.total) from (
            select s.moneda, sum(s.saldo_centavos) as total from items s
            where s.empresa_id = e.id and s.vencido group by s.moneda) x
        ), '{}'::jsonb),
        'vencidos', jsonb_build_array(
          coalesce((select ve.autos from vencidos_en ve where ve.empresa_id = e.id and ve.n = 14), 0),
          coalesce((select ve.autos from vencidos_en ve where ve.empresa_id = e.id and ve.n = 7), 0),
          coalesce((select ve.autos from vencidos_en ve where ve.empresa_id = e.id and ve.n = 0), 0)
        ),
        'dias_cobro_90', (select round(avg(greatest(0, c.fecha_pago - c.fecha_entrega)))::int
                          from completos c where c.empresa_id = e.id and c.fecha_pago > v_hoy - 90),
        'entregados_90', (select count(*) from items s
                          where s.empresa_id = e.id and s.estado_cobro <> 'cancelado' and s.precio_centavos > 0
                            and s.fecha_entrega > v_hoy - 90 and s.fecha_entrega <= v_hoy),
        'cobrados_90', (select count(*) from items s
                        where s.empresa_id = e.id and s.estado_cobro = 'pagado' and s.precio_centavos > 0
                          and s.fecha_entrega > v_hoy - 90 and s.fecha_entrega <= v_hoy)
      ) order by e.creado_en)
      from public.empresas e
    ), '[]'::jsonb)
  ) into v_res;

  return v_res;
end;
$$;

revoke execute on function public.adopcion_plataforma() from public, anon;
grant  execute on function public.adopcion_plataforma() to authenticated;
