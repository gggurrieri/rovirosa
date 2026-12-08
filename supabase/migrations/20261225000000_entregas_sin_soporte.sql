-- =============================================================================
-- Tablero de adopción: la última entrega tampoco cuenta lo que cargó soporte
-- =============================================================================
-- La alerta "Hay entregas pero nunca se registró un cobro" comparaba entregas de TODOS los
-- viajes con cobros cargados por la empresa (sin soporte). Si soporte cargaba un viaje y su
-- cobro de prueba, la alerta saltaba igual, al lado de "100 % cobrado". Ahora la última
-- entrega no cuenta los autos de viajes de soporte que ya están cobrados. Si soporte carga un
-- viaje real (al arrancar una empresa) y la empresa lo entrega sin cobrar, la alerta sí salta.
-- Los números de plata (vencido, recuperado, % cobrado) siguen contando todo: son el negocio
-- de la empresa, no su uso de la app.

create or replace function public.adopcion_plataforma()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_hoy   date := public.hoy_ar();
  v_lunes date := date_trunc('week', public.hoy_ar())::date;
  v_res   jsonb;
begin
  if not public.soy_admin_plataforma() then
    return null;
  end if;
  if not exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) m
    where m ->> 'method' = 'passkey'
  ) then
    return jsonb_build_object('requiere_llave', true);
  end if;

  with
  semanas as (
    select (v_lunes - 7 * g) as desde from generate_series(7, 0, -1) g
  ),
  admins as (select user_id from public.admins_plataforma),
  -- Lo que se cargó en la app (sin soporte), con el día de Argentina
  eventos as materialized (
    select v.empresa_id, 'viaje'::text as tipo, (v.creado_en at time zone 'America/Argentina/Buenos_Aires')::date as dia
    from public.viajes v
    where v.creado_por is null or v.creado_por not in (select user_id from admins)
    union all
    select i.empresa_id, 'auto', (i.creado_en at time zone 'America/Argentina/Buenos_Aires')::date
    from public.items_viaje i join public.viajes v on v.id = i.viaje_id
    where v.creado_por is null or v.creado_por not in (select user_id from admins)
    union all
    select p.empresa_id, 'cobro', (p.creado_en at time zone 'America/Argentina/Buenos_Aires')::date
    from public.pagos p
    where p.anulado_en is null and (p.creado_por is null or p.creado_por not in (select user_id from admins))
    union all
    select r.empresa_id, 'recordatorio', (r.enviado_en at time zone 'America/Argentina/Buenos_Aires')::date
    from public.recordatorios r
    where r.enviado_por is null or r.enviado_por not in (select user_id from admins)
  ),
  extremos as materialized (
    select empresa_id, tipo, min(dia) as primero, max(dia) as ultimo from eventos group by empresa_id, tipo
  ),
  por_semana as materialized (
    select empresa_id, date_trunc('week', dia)::date as desde,
           count(*) filter (where tipo = 'viaje') as viajes,
           count(*) filter (where tipo = 'auto') as autos,
           count(*) filter (where tipo = 'cobro') as cobros,
           count(*) filter (where tipo = 'recordatorio') as recordatorios
    from eventos
    where dia >= v_lunes - 49
    group by 1, 2
  ),
  items as (
    select s.empresa_id,
           coalesce(sum(s.saldo_centavos) filter (where s.vencido and s.moneda = 'ARS'), 0) as vencido_ars,
           coalesce(sum(s.saldo_centavos) filter (where s.vencido and s.moneda = 'USD'), 0) as vencido_usd,
           count(*) filter (where s.estado_cobro <> 'cancelado' and s.precio_centavos > 0
                              and s.fecha_entrega > v_hoy - 90 and s.fecha_entrega <= v_hoy) as entregados_90,
           count(*) filter (where s.estado_cobro = 'pagado' and s.precio_centavos > 0
                              and s.fecha_entrega > v_hoy - 90 and s.fecha_entrega <= v_hoy) as cobrados_90,
           -- Sin los autos de viajes de soporte que ya están cobrados (prueba de punta a punta de
           -- soporte). Un auto de soporte entregado y SIN cobrar sí cuenta: es plata por cobrar.
           max(s.fecha_entrega) filter (where s.estado_cobro <> 'cancelado' and s.fecha_entrega <= v_hoy
                                          and not (s.estado_cobro = 'pagado' and coalesce(v.creado_por in (select user_id from admins), false))) as ultima_entrega
    from public.v_items_saldo s
    join public.viajes v on v.id = s.viaje_id
    group by s.empresa_id
  ),
  -- Lo pagado de cada auto: total, hasta hace 7 días y hasta hace 14 (para ver si lo vencido crece)
  pagado as (
    select a.item_id,
           sum(a.monto_centavos) filter (where p.fecha <= v_hoy - 14) as hasta_14,
           sum(a.monto_centavos) filter (where p.fecha <= v_hoy - 7) as hasta_7,
           sum(a.monto_centavos) filter (where p.fecha <= v_hoy) as hasta_hoy,
           max(p.fecha) as ultima_fecha
    from public.aplicaciones_pago a
    join public.pagos p on p.id = a.pago_id and p.anulado_en is null
    where a.desaplicado_en is null
    group by a.item_id
  ),
  cobro as (
    select i.empresa_id,
           count(*) filter (where v_hoy - 14 > i.fecha_entrega + e.dias_vencimiento and i.precio_centavos > coalesce(pg.hasta_14, 0))::int as v14,
           count(*) filter (where v_hoy - 7  > i.fecha_entrega + e.dias_vencimiento and i.precio_centavos > coalesce(pg.hasta_7, 0))::int  as v7,
           count(*) filter (where v_hoy      > i.fecha_entrega + e.dias_vencimiento and i.precio_centavos > coalesce(pg.hasta_hoy, 0))::int as v0,
           -- Días de cobro (como Métricas): de la entrega al pago que completó el auto, últimos 90 días
           round(avg(greatest(0, pg.ultima_fecha - i.fecha_entrega)) filter (
             where i.precio_centavos > 0 and pg.hasta_hoy >= i.precio_centavos and pg.ultima_fecha > v_hoy - 90
           ))::int as dias_cobro_90
    from public.items_viaje i
    join public.empresas e on e.id = i.empresa_id
    left join pagado pg on pg.item_id = i.id
    where not i.cancelado and i.fecha_entrega is not null
    group by i.empresa_id
  ),
  recuperado as (
    select i.empresa_id, p.moneda,
           sum(a.monto_centavos) as total,
           coalesce(sum(a.monto_centavos) filter (where p.fecha >= date_trunc('month', v_hoy)::date), 0) as mes
    from public.pagos p
    join public.aplicaciones_pago a on a.pago_id = p.id and a.desaplicado_en is null
    join public.items_viaje i on i.id = a.item_id
    join public.empresas e on e.id = i.empresa_id
    where p.anulado_en is null and i.fecha_entrega is not null and p.fecha > i.fecha_entrega + e.dias_vencimiento
    group by i.empresa_id, p.moneda
  ),
  usos as (
    select ac.user_id, ac.empresa_id, max(ac.dia) as ultimo,
           coalesce(jsonb_agg(ac.dia order by ac.dia) filter (where ac.dia > v_hoy - 60), '[]'::jsonb) as dias
    from public.accesos ac
    group by ac.user_id, ac.empresa_id
  ),
  personas as (
    select pf.empresa_id,
           jsonb_agg(jsonb_build_object(
             'rol', pf.rol,
             'orden', pf.orden,
             'activo', pf.activo,
             'es_admin', pf.user_id in (select user_id from admins),
             'llave', exists (select 1 from auth.webauthn_credentials w where w.user_id = pf.user_id),
             'ultimo', u.ultimo,
             'dias', coalesce(u.dias, '[]'::jsonb)
           ) order by case pf.rol when 'dueno' then 1 else 2 end, pf.orden) as lista
    from (
      select p.*, row_number() over (partition by p.empresa_id, p.rol order by p.creado_en, p.user_id) as orden
      from public.perfiles p
      where p.rol <> 'chofer'
    ) pf
    left join usos u on u.user_id = pf.user_id and u.empresa_id = pf.empresa_id
    group by pf.empresa_id
  ),
  invitaciones as (
    select iv.empresa_id, jsonb_agg(jsonb_build_object('rol', iv.rol, 'vencida', iv.vence_en <= now())) as lista
    from public.invitaciones iv
    where iv.aceptada_en is null and iv.anulada_en is null and iv.vence_en > now() - interval '30 days'
    group by iv.empresa_id
  )
  select jsonb_build_object(
    'hoy', v_hoy,
    'semanas', (select jsonb_agg(s.desde order by s.desde) from semanas s),
    'empresas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id,
        'nombre', e.nombre,
        'creada', (e.creado_en at time zone 'America/Argentina/Buenos_Aires')::date,
        'personas', coalesce(pe.lista, '[]'::jsonb),
        'invitaciones', coalesce(iv.lista, '[]'::jsonb),
        'semanas', (
          select jsonb_agg(jsonb_build_object(
            'viajes', coalesce(ps.viajes, 0), 'autos', coalesce(ps.autos, 0),
            'cobros', coalesce(ps.cobros, 0), 'recordatorios', coalesce(ps.recordatorios, 0)
          ) order by s.desde)
          from semanas s left join por_semana ps on ps.empresa_id = e.id and ps.desde = s.desde
        ),
        'primer', jsonb_build_object(
          'viaje', (select x.primero from extremos x where x.empresa_id = e.id and x.tipo = 'viaje'),
          'cobro', (select x.primero from extremos x where x.empresa_id = e.id and x.tipo = 'cobro'),
          'recordatorio', (select x.primero from extremos x where x.empresa_id = e.id and x.tipo = 'recordatorio')
        ),
        'ultimo', jsonb_build_object(
          'viaje', (select x.ultimo from extremos x where x.empresa_id = e.id and x.tipo = 'viaje'),
          'cobro', (select x.ultimo from extremos x where x.empresa_id = e.id and x.tipo = 'cobro'),
          'entrega', it.ultima_entrega
        ),
        'recuperado_mes', coalesce((select jsonb_object_agg(r.moneda, r.mes) from recuperado r where r.empresa_id = e.id and r.mes > 0), '{}'::jsonb),
        'recuperado_total', coalesce((select jsonb_object_agg(r.moneda, r.total) from recuperado r where r.empresa_id = e.id), '{}'::jsonb),
        'vencido', jsonb_strip_nulls(jsonb_build_object('ARS', nullif(it.vencido_ars, 0), 'USD', nullif(it.vencido_usd, 0))),
        'vencidos', jsonb_build_array(coalesce(co.v14, 0), coalesce(co.v7, 0), coalesce(co.v0, 0)),
        'dias_cobro_90', co.dias_cobro_90,
        'entregados_90', coalesce(it.entregados_90, 0),
        'cobrados_90', coalesce(it.cobrados_90, 0),
        'es_prueba', e.es_prueba
      ) order by e.creado_en)
      from public.empresas e
      left join personas pe on pe.empresa_id = e.id
      left join invitaciones iv on iv.empresa_id = e.id
      left join items it on it.empresa_id = e.id
      left join cobro co on co.empresa_id = e.id
    ), '[]'::jsonb)
  ) into v_res;

  return v_res;
end;
$$;

revoke execute on function public.adopcion_plataforma() from public, anon;
grant  execute on function public.adopcion_plataforma() to authenticated;
