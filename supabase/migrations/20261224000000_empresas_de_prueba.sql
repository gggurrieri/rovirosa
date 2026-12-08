-- =============================================================================
-- Empresas de prueba: no cuentan en la adopción ni en el resumen diario
-- =============================================================================
-- Para demos y ensayos (y, más adelante, las empresas de prueba de cada cliente nuevo).
-- La marca la pone solo quien administra TrakRoad, a mano en la base:
--   update public.empresas set es_prueba = true where id = '<id>' returning nombre;
-- Una empresa no puede marcarse a sí misma (la política de update de empresas deja
-- cambiar otras columnas): si pudiera, se escondería del tablero de soporte.
-- En /plataforma se ve igual, al final, con "De prueba" y sin alertas.
-- El chequeo de salud y los tiempos de los flujos SÍ la incluyen: miden la app, no el uso.

alter table public.empresas add column if not exists es_prueba boolean not null default false;

create or replace function public.proteger_es_prueba()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Solo fuera de la app (SQL Editor, migraciones, tareas programadas): ni un usuario logueado
  -- ni alguien sin sesión, tampoco a través de una función security definer (links del chofer)
  if new.es_prueba is distinct from old.es_prueba
     and (auth.uid() is not null
          or coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') in ('anon', 'authenticated')) then
    raise exception 'Solo soporte de TrakRoad puede marcar una empresa como de prueba'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.proteger_es_prueba() from public, anon, authenticated;

drop trigger if exists trg_proteger_es_prueba on public.empresas;
create trigger trg_proteger_es_prueba before update on public.empresas
for each row execute function public.proteger_es_prueba();

-- -----------------------------------------------------------------------------
-- adopcion_plataforma: igual que antes, más "es_prueba" por empresa
-- -----------------------------------------------------------------------------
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
           max(s.fecha_entrega) filter (where s.estado_cobro <> 'cancelado' and s.fecha_entrega <= v_hoy) as ultima_entrega
    from public.v_items_saldo s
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


-- -----------------------------------------------------------------------------
-- Resumen diario: sin las empresas de prueba
-- -----------------------------------------------------------------------------
create or replace function public.salud_resumen_texto()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ayer  date := public.hoy_ar() - 1;
  v_desde timestamptz := (public.hoy_ar() - 1)::timestamp at time zone 'America/Argentina/Buenos_Aires';
  v_hasta timestamptz := public.hoy_ar()::timestamp at time zone 'America/Argentina/Buenos_Aires';
  v_txt   text;
  v_total int;
  v_ok    int;
  v_caidas int;
  e       record;
  v_linea text;
  v_avisos text[];
  v_empresas int := 0;
  v_prueba int;
begin
  select count(*), count(*) filter (where estado = 'ok') into v_total, v_ok
  from public.chequeos_salud where objetivo = 'app' and en >= v_desde and en < v_hasta and estado <> 'pendiente';
  select count(*) into v_caidas from public.alertas_salud
  where gravedad = 'grave' and desde < v_hasta and coalesce(resuelta_en, now()) >= v_desde;

  v_txt := format('☀️ TrakRoad · resumen del %s', to_char(v_ayer, 'DD/MM')) || E'\n'
        || case
             when v_total = 0 then '⚠️ Plataforma: no hubo chequeos (¿el chequeo automático está andando?)'
             when v_caidas = 0 then format('✅ Plataforma: sin problemas (%s de %s chequeos bien)', v_ok, v_total)
             else format('🔴 Plataforma: %s %s (%s de %s chequeos bien)', v_caidas, case when v_caidas = 1 then 'problema' else 'problemas' end, v_ok, v_total)
           end;

  for e in
    select em.id, em.nombre, em.creado_en,
           (select count(*) from public.viajes v where v.empresa_id = em.id and v.creado_en >= v_desde and v.creado_en < v_hasta
              and (v.creado_por is null or v.creado_por not in (select user_id from public.admins_plataforma))) as viajes,
           (select count(*) from public.pagos p where p.empresa_id = em.id and p.anulado_en is null and p.creado_en >= v_desde and p.creado_en < v_hasta
              and (p.creado_por is null or p.creado_por not in (select user_id from public.admins_plataforma))) as cobros,
           (select max((v.creado_en at time zone 'America/Argentina/Buenos_Aires')::date) from public.viajes v where v.empresa_id = em.id
              and (v.creado_por is null or v.creado_por not in (select user_id from public.admins_plataforma))) as ultimo_viaje
    from public.empresas em
    where not em.es_prueba
    order by em.creado_en
  loop
    v_avisos := array[]::text[];
    -- Roles sin nadie (sin contar soporte) y cuántos no entran hace 3 días o más
    if not exists (select 1 from public.perfiles pf where pf.empresa_id = e.id and pf.rol = 'dueno' and pf.activo
                   and pf.user_id not in (select user_id from public.admins_plataforma)) then
      v_avisos := array_append(v_avisos, 'Sin usuario dueño');
    end if;
    if not exists (select 1 from public.perfiles pf where pf.empresa_id = e.id and pf.rol = 'administrativo' and pf.activo
                   and pf.user_id not in (select user_id from public.admins_plataforma)) then
      v_avisos := array_append(v_avisos, 'Sin usuario administrativo');
    end if;
    if public.hoy_ar() - (e.creado_en at time zone 'America/Argentina/Buenos_Aires')::date >= 3 then
      -- Solo cuántos (el resumen sale a Telegram, un tercero): quién, en /plataforma.
      select case when count(*) = 0 then v_avisos
                  else array_append(v_avisos, count(*) || case when count(*) = 1 then ' usuario no entra' else ' usuarios no entran' end
                                              || ' hace 3 días o más')
             end
      into v_avisos
      from public.perfiles pf
      left join lateral (select max(ac.dia) as ultimo from public.accesos ac where ac.user_id = pf.user_id and ac.empresa_id = e.id) u on true
      where pf.empresa_id = e.id and pf.activo and pf.rol in ('dueno', 'administrativo')
        and pf.user_id not in (select user_id from public.admins_plataforma)
        and (u.ultimo is null or public.hoy_ar() - u.ultimo >= 3);
    end if;
    if public.hoy_ar() - (e.creado_en at time zone 'America/Argentina/Buenos_Aires')::date >= 7
       and (e.ultimo_viaje is null or public.hoy_ar() - e.ultimo_viaje >= 7) then
      v_avisos := array_append(v_avisos, case when e.ultimo_viaje is null then 'Todavía no cargó viajes'
                                   else 'No carga viajes hace ' || (public.hoy_ar() - e.ultimo_viaje) || ' días' end);
    end if;

    v_empresas := v_empresas + 1;
    if v_empresas > 15 then
      continue; -- con muchas empresas, el detalle queda en /plataforma
    end if;
    v_linea := format('%s: %s %s · %s %s', e.nombre, e.viajes, case when e.viajes = 1 then 'viaje' else 'viajes' end,
                      e.cobros, case when e.cobros = 1 then 'cobro' else 'cobros' end);
    if array_length(v_avisos, 1) > 0 then
      v_linea := v_linea || E'\n   ⚠️ ' || array_to_string(v_avisos, E'\n   ⚠️ ');
    end if;
    v_txt := v_txt || E'\n\n' || v_linea;
  end loop;

  if v_empresas > 15 then
    v_txt := v_txt || E'\n\n…y ' || (v_empresas - 15) || case when v_empresas - 15 = 1 then ' empresa más' else ' empresas más' end
                   || ': el detalle está en Más → Adopción y salud.';
  end if;
  -- Que no parezca un resumen cortado: cuántas quedaron afuera por ser de prueba
  select count(*) into v_prueba from public.empresas where es_prueba;
  if v_empresas = 0 then
    v_txt := v_txt || E'\n\nTodavía no hay empresas reales' || case when v_prueba > 0 then format(' (%s de prueba, no se cuentan).', v_prueba) else '.' end;
  elsif v_prueba > 0 then
    v_txt := v_txt || E'\n\n(' || v_prueba || case when v_prueba = 1 then ' empresa de prueba no se cuenta.)' else ' empresas de prueba no se cuentan.)' end;
  end if;
  return v_txt;
end;
$$;
revoke execute on function public.salud_resumen_texto() from public, anon, authenticated;
