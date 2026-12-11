-- =============================================================================
-- Más notificaciones: pagos recibidos, autos entregados, viajes agregados para mañana y
-- mantenimiento de las unidades
-- =============================================================================
-- Sigue el modelo de 20270105: la función programada (cada 15 minutos) llama a
-- preparar_notificaciones(), que ahora también busca NOVEDADES:
--   · pago_recibido: pagos registrados por otro usuario (agrupados en un aviso por corrida).
--   · auto_entregado: constancias de entrega cargadas por el chofer u otro usuario (agrupadas).
--   · viaje_agregado: viajes de mañana que aparecieron después del aviso de las 19.
--   · mantenimiento: controles que pasan a «próximo» o «vencido» (una vez por día).
-- Reglas:
--   · Cada evento se avisa una sola vez por usuario (notificaciones_eventos), y solo si el aviso se
--     creó de verdad (los eventos se guardan con la misma instrucción que crea el aviso).
--   · No se le avisa a quien hizo la acción. En silencio no se arma nada: lo pendiente se junta y
--     sale al terminar el silencio (ventana de 48 h).
--   · Pagos y entregas guardan solo los ids (refs); el texto se arma al mandar, sin lo anulado y
--     respetando «No mostrar montos» en ese momento. Si se anuló todo, el aviso queda descartado
--     (descartada_en): nada se borra.
--   · Como mucho 8 avisos de estos tipos por usuario por día.
--   · El aviso de entrega no lleva nombre ni DNI de quien recibe (se ve con el celular bloqueado).
-- Las funciones SECURITY DEFINER leen todas las empresas: cada consulta filtra por empresa a mano.

-- -----------------------------------------------------------------------------
-- 1. Tablas
-- -----------------------------------------------------------------------------
alter table public.notificaciones drop constraint if exists notificaciones_tipo_check;
alter table public.notificaciones add constraint notificaciones_tipo_check
  check (tipo in ('resumen_cobros', 'proximo_viaje', 'prueba', 'pago_recibido', 'auto_entregado', 'viaje_agregado', 'mantenimiento'));
-- Ids de lo que avisa (pagos, constancias, viajes o controles) y descarte sin borrar
alter table public.notificaciones add column if not exists refs uuid[];
alter table public.notificaciones add column if not exists descartada_en timestamptz;
alter table public.notificaciones add column if not exists descartada_motivo text check (char_length(descartada_motivo) <= 100);
create index if not exists notificaciones_usuario_dia on public.notificaciones (user_id, creado_en);

-- Preferencias nuevas: null = el valor por defecto del rol (ver preferencias_efectivas)
alter table public.preferencias_notificacion add column if not exists pagos boolean;
alter table public.preferencias_notificacion add column if not exists entregas boolean;
alter table public.preferencias_notificacion add column if not exists mantenimiento boolean;

-- Lo ya avisado a cada usuario: un pago, una constancia, un viaje para una fecha, un control en
-- un estado. variante distingue, por ejemplo, «próximo» de «vencido» del mismo control.
create table if not exists public.notificaciones_eventos (
  id               bigint generated always as identity primary key,
  empresa_id       uuid not null references public.empresas (id),
  user_id          uuid not null references auth.users (id),
  tipo             text not null check (tipo in ('pago', 'constancia', 'viaje_manana', 'control')),
  ref_id           uuid not null,
  variante         text not null default '' check (char_length(variante) <= 100),
  notificacion_id  uuid references public.notificaciones (id),
  creado_en        timestamptz not null default now(),
  unique (user_id, tipo, ref_id, variante)
);
alter table public.notificaciones_eventos enable row level security;
revoke all on public.notificaciones_eventos from public, anon, authenticated;
grant select on public.notificaciones_eventos to authenticated;
drop policy if exists notificaciones_eventos_propios on public.notificaciones_eventos;
create policy notificaciones_eventos_propios on public.notificaciones_eventos for select to authenticated
  using (user_id = auth.uid() and empresa_id = public.mi_empresa());

-- Para buscar las novedades de las últimas 48 h sin recorrer todo
create index if not exists pagos_empresa_creado on public.pagos (empresa_id, creado_en) where anulado_en is null;
create index if not exists constancias_empresa_entregado on public.constancias (empresa_id, entregado_en) where anulada_en is null;

-- -----------------------------------------------------------------------------
-- 2. Preferencias con los valores por defecto, en un solo lugar
-- -----------------------------------------------------------------------------
-- Dueño: resumen de cobros, pagos y sin montos. Administrativo: sin resumen ni pagos (los
-- registra él), con montos. Para los dos: viajes de mañana, entregas y mantenimiento.
create or replace function public.preferencias_efectivas()
returns table (
  user_id uuid, empresa_id uuid, rol text,
  resumen_cobros boolean, proximo_viaje boolean, ocultar_montos boolean,
  pagos boolean, entregas boolean, mantenimiento boolean,
  silencio_desde int, silencio_hasta int, hora_resumen int, hora_proximo_viaje int
)
language sql
stable
security definer
set search_path = ''
as $$
  select pf.user_id, pf.empresa_id, pf.rol,
         coalesce(pr.resumen_cobros, pf.rol = 'dueno'),
         coalesce(pr.proximo_viaje, true),
         coalesce(pr.ocultar_montos, pf.rol = 'dueno'),
         coalesce(pr.pagos, pf.rol = 'dueno'),
         coalesce(pr.entregas, true),
         coalesce(pr.mantenimiento, true),
         coalesce(pr.silencio_desde, 22)::int, coalesce(pr.silencio_hasta, 8)::int,
         coalesce(pr.hora_resumen, 9)::int, coalesce(pr.hora_proximo_viaje, 19)::int
  from public.perfiles pf
  left join public.preferencias_notificacion pr on pr.user_id = pf.user_id and pr.empresa_id = pf.empresa_id
  where pf.activo and pf.rol in ('dueno', 'administrativo')
$$;
revoke execute on function public.preferencias_efectivas() from public, anon, authenticated;

create or replace function public.mis_preferencias_notificacion()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'resumen_cobros', e.resumen_cobros, 'proximo_viaje', e.proximo_viaje, 'ocultar_montos', e.ocultar_montos,
    'pagos', e.pagos, 'entregas', e.entregas, 'mantenimiento', e.mantenimiento,
    'silencio_desde', e.silencio_desde, 'silencio_hasta', e.silencio_hasta,
    'hora_resumen', e.hora_resumen, 'hora_proximo_viaje', e.hora_proximo_viaje)
  from public.preferencias_efectivas() e
  where e.user_id = auth.uid() and e.empresa_id = public.mi_empresa()
$$;
revoke execute on function public.mis_preferencias_notificacion() from public, anon;
grant  execute on function public.mis_preferencias_notificacion() to authenticated;

-- Versión con los avisos nuevos. La de 5 parámetros queda por una publicación (la app vieja en
-- caché) y no toca las columnas nuevas; se quita en una migración posterior.
create or replace function public.guardar_preferencias_notificacion(
  p_resumen_cobros boolean,
  p_proximo_viaje  boolean,
  p_ocultar_montos boolean,
  p_pagos          boolean,
  p_entregas       boolean,
  p_mantenimiento  boolean,
  p_silencio_desde int,
  p_silencio_hasta int
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_empresa uuid := public.exigir_usuario_notificaciones();
begin
  if p_resumen_cobros is null or p_proximo_viaje is null or p_ocultar_montos is null
     or p_pagos is null or p_entregas is null or p_mantenimiento is null
     or p_silencio_desde is null or p_silencio_hasta is null
     or p_silencio_desde not between 0 and 23 or p_silencio_hasta not between 0 and 23 then
    raise exception 'Revisá los datos de las notificaciones' using errcode = '22023';
  end if;
  insert into public.preferencias_notificacion
    (user_id, empresa_id, resumen_cobros, proximo_viaje, ocultar_montos, pagos, entregas, mantenimiento, silencio_desde, silencio_hasta)
  values (auth.uid(), v_empresa, p_resumen_cobros, p_proximo_viaje, p_ocultar_montos, p_pagos, p_entregas, p_mantenimiento,
          p_silencio_desde, p_silencio_hasta)
  on conflict (user_id) do update
    set empresa_id = excluded.empresa_id, resumen_cobros = excluded.resumen_cobros,
        proximo_viaje = excluded.proximo_viaje, ocultar_montos = excluded.ocultar_montos,
        pagos = excluded.pagos, entregas = excluded.entregas, mantenimiento = excluded.mantenimiento,
        silencio_desde = excluded.silencio_desde, silencio_hasta = excluded.silencio_hasta,
        cambiado_en = now();
end;
$$;
revoke execute on function public.guardar_preferencias_notificacion(boolean, boolean, boolean, boolean, boolean, boolean, int, int) from public, anon;
grant  execute on function public.guardar_preferencias_notificacion(boolean, boolean, boolean, boolean, boolean, boolean, int, int) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Estado del mantenimiento en la base (igual que lib/mantenimiento.ts)
-- -----------------------------------------------------------------------------
-- Los mismos casos se prueban en TS y en SQL (test/casos/mantenimiento.json): si cambia una
-- regla, hay que cambiarla en los dos lados.

-- kmActual(): recorre las lecturas por fecha (la manual primero, después km de menor a mayor);
-- descarta la que baja o sube más de 1500 km por día + 2000 de margen; la manual siempre manda.
-- p_lecturas: [{"fecha", "km", "fuente"}]. Devuelve {"km", "fecha"} o null.
create or replace function public.km_actual_lecturas(p_lecturas jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  l       record;
  v_km    bigint;
  v_fecha date;
begin
  for l in
    select (e ->> 'fecha')::date as fecha, (e ->> 'km')::bigint as km, e ->> 'fuente' as fuente
    from jsonb_array_elements(coalesce(p_lecturas, '[]'::jsonb)) e
    where e ->> 'km' is not null and e ->> 'fecha' is not null
    order by 1, (e ->> 'fuente' = 'manual') desc, 2
  loop
    if v_km is null or l.fuente = 'manual' then
      v_km := l.km; v_fecha := l.fecha;
      continue;
    end if;
    if l.km < v_km or l.km - v_km > greatest(l.fecha - v_fecha, 1) * 1500 + 2000 then
      continue;
    end if;
    v_km := l.km; v_fecha := l.fecha;
  end loop;
  return case when v_km is null then null else jsonb_build_object('km', v_km, 'fecha', v_fecha) end;
end;
$$;
revoke execute on function public.km_actual_lecturas(jsonb) from public, anon, authenticated;

-- estadoControl(): desde el último mantenimiento no anulado del control (o el dato inicial),
-- cuándo toca de nuevo. Vencido: pasó el km o la fecha. Próximo: dentro del aviso (el día del
-- vencimiento cuenta como próximo). «por» dice qué lo disparó (km o días), para el texto.
-- p_control: {"id", "cada_km", "cada_meses", "ultimo_fecha", "ultimo_km", "aviso_km", "aviso_dias"}
-- p_mantenimientos: [{"control_id", "fecha", "km", "anulado_en"}]
create or replace function public.estado_control_calc(p_control jsonb, p_mantenimientos jsonb, p_km bigint, p_hoy date)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_ultimo     jsonb;
  v_base_fecha date;
  v_base_km    bigint;
  v_cada_km    bigint := (p_control ->> 'cada_km')::bigint;
  v_cada_meses int := (p_control ->> 'cada_meses')::int;
  v_prox_km    bigint;
  v_prox_fecha date;
  v_faltan_km  bigint;
  v_faltan_d   int;
  v_estado     text;
  v_por        text;
begin
  select m into v_ultimo
  from jsonb_array_elements(coalesce(p_mantenimientos, '[]'::jsonb)) m
  where m ->> 'control_id' = p_control ->> 'id' and coalesce(m ->> 'anulado_en', '') = ''
  order by (m ->> 'fecha')::date desc, coalesce((m ->> 'km')::bigint, 0) desc
  limit 1;
  if v_ultimo is not null then
    v_base_fecha := (v_ultimo ->> 'fecha')::date;
    v_base_km := (v_ultimo ->> 'km')::bigint;
  elsif p_control ->> 'ultimo_fecha' is not null or p_control ->> 'ultimo_km' is not null then
    v_base_fecha := (p_control ->> 'ultimo_fecha')::date;
    v_base_km := (p_control ->> 'ultimo_km')::bigint;
  end if;
  -- Una fecha infinita ('infinity' / '-infinity') no es un dato: se toma como que no hay fecha.
  if v_base_fecha is not null and not isfinite(v_base_fecha) then v_base_fecha := null; end if;
  if v_cada_km is not null and v_base_km is not null then v_prox_km := v_base_km + v_cada_km; end if;
  if v_cada_meses is not null and v_base_fecha is not null then
    v_prox_fecha := (v_base_fecha + make_interval(months => v_cada_meses))::date;
  end if;
  v_faltan_km := v_prox_km - p_km;
  v_faltan_d := v_prox_fecha - p_hoy;

  if v_faltan_km is null and v_faltan_d is null then
    v_estado := 'sin_datos';
  elsif coalesce(v_faltan_km <= 0, false) or coalesce(v_faltan_d < 0, false) then
    v_estado := 'vencido';
    v_por := case when coalesce(v_faltan_km <= 0, false) then 'km' else 'dias' end;
  elsif coalesce(v_faltan_km <= (p_control ->> 'aviso_km')::bigint, false)
     or coalesce(v_faltan_d <= (p_control ->> 'aviso_dias')::int, false) then
    v_estado := 'proximo';
    v_por := case when coalesce(v_faltan_d <= (p_control ->> 'aviso_dias')::int, false) then 'dias' else 'km' end;
  else
    v_estado := 'ok';
  end if;
  return jsonb_build_object('estado', v_estado, 'por', v_por, 'proximo_km', v_prox_km, 'proxima_fecha', v_prox_fecha,
                            'faltan_km', v_faltan_km, 'faltan_dias', v_faltan_d);
end;
$$;
revoke execute on function public.estado_control_calc(jsonb, jsonb, bigint, date) from public, anon, authenticated;

-- Las lecturas de km de una unidad (lo mismo que lecturas_km(), pero sin sesión y atado a la
-- empresa en cada parte: la función programada no tiene usuario).
create or replace function public.lecturas_km_unidad(p_empresa uuid, p_unidad uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('fecha', l.fecha, 'km', l.km, 'fuente', l.fuente)), '[]'::jsonb)
  from (
    select g.fecha, g.km_tablero as km, 'ticket' as fuente
    from public.gastos g where g.empresa_id = p_empresa and g.unidad_id = p_unidad and g.km_tablero is not null and g.anulado_en is null
    union all
    select v.fecha_salida, v.km_salida, 'salida'
    from public.viajes v where v.empresa_id = p_empresa and v.unidad_id = p_unidad and v.km_salida is not null and v.estado <> 'cancelado'
    union all
    select coalesce(v.fecha_llegada_estimada, v.fecha_salida), v.km_regreso, 'regreso'
    from public.viajes v where v.empresa_id = p_empresa and v.unidad_id = p_unidad and v.km_regreso is not null and v.estado <> 'cancelado'
    union all
    select m.fecha, m.km, 'mantenimiento'
    from public.mantenimientos m where m.empresa_id = p_empresa and m.unidad_id = p_unidad and m.km is not null and m.anulado_en is null
    union all
    select coalesce(u.km_actuales_fecha, u.creado_en::date), u.km_actuales, 'manual'
    from public.unidades u where u.empresa_id = p_empresa and u.id = p_unidad and u.km_actuales is not null
  ) l
$$;
revoke execute on function public.lecturas_km_unidad(uuid, uuid) from public, anon, authenticated;

-- Los controles activos de las unidades activas de una empresa, con su estado.
create or replace function public.estado_controles_empresa(p_empresa uuid, p_hoy date)
returns table (control_id uuid, unidad_id uuid, unidad text, control text, estado text, por text,
               faltan_km bigint, faltan_dias int, proxima_fecha date, proximo_km bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  u     record;
  c     record;
  v_km  bigint;
  v_m   jsonb;
  v_e   jsonb;
begin
  -- Un dato raro de una empresa (una fecha o un km fuera de rango) no puede frenar los avisos de
  -- todas: la unidad o el control que falla se saltea y la corrida sigue.
  for u in select un.id, un.nombre from public.unidades un where un.empresa_id = p_empresa and un.activa loop
    begin
      v_km := (public.km_actual_lecturas(public.lecturas_km_unidad(p_empresa, u.id)) ->> 'km')::bigint;
      select coalesce(jsonb_agg(jsonb_build_object('control_id', m.control_id, 'fecha', m.fecha, 'km', m.km, 'anulado_en', m.anulado_en)), '[]'::jsonb)
        into v_m
      from public.mantenimientos m where m.empresa_id = p_empresa and m.unidad_id = u.id and m.control_id is not null;
    exception when others then
      continue;
    end;
    for c in select * from public.controles_mantenimiento cm where cm.empresa_id = p_empresa and cm.unidad_id = u.id and cm.activo loop
      begin
        v_e := public.estado_control_calc(
          jsonb_build_object('id', c.id, 'cada_km', c.cada_km, 'cada_meses', c.cada_meses, 'ultimo_fecha', c.ultimo_fecha,
                             'ultimo_km', c.ultimo_km, 'aviso_km', c.aviso_km, 'aviso_dias', c.aviso_dias),
          v_m, v_km, p_hoy);
      exception when others then
        continue;
      end;
      control_id := c.id; unidad_id := u.id; unidad := u.nombre; control := c.nombre;
      estado := v_e ->> 'estado'; por := v_e ->> 'por';
      faltan_km := (v_e ->> 'faltan_km')::bigint; faltan_dias := (v_e ->> 'faltan_dias')::int;
      proxima_fecha := (v_e ->> 'proxima_fecha')::date; proximo_km := (v_e ->> 'proximo_km')::bigint;
      return next;
    end loop;
  end loop;
end;
$$;
revoke execute on function public.estado_controles_empresa(uuid, date) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. Lo que se manda: datos armados al momento de mandar
-- -----------------------------------------------------------------------------
-- Pagos y entregas: desde los ids, sin lo anulado y sin montos si el usuario los oculta AHORA.
-- El resto: los datos guardados, sin 'montos' si corresponde.
create or replace function public.datos_notificacion(p_tipo text, p_empresa uuid, p_refs uuid[], p_datos jsonb, p_ocultar boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case p_tipo
    when 'pago_recibido' then jsonb_build_object('pagos', coalesce((
      select jsonb_agg(case when p_ocultar then jsonb_build_object('cliente', c.nombre)
                            else jsonb_build_object('cliente', c.nombre, 'monto', p.monto_centavos, 'moneda', p.moneda) end
                       order by p.creado_en)
      from public.pagos p
      join public.clientes c on c.id = p.cliente_id and c.empresa_id = p.empresa_id
      where p.id = any (p_refs) and p.empresa_id = p_empresa and p.anulado_en is null), '[]'::jsonb))
    when 'auto_entregado' then jsonb_build_object('entregas', coalesce((
      select jsonb_agg(jsonb_build_object('viaje', x.numero, 'autos', x.autos) order by x.numero)
      from (select v.numero,
                   jsonb_agg(jsonb_build_object('dominio', ve.dominio, 'marca', ve.marca, 'modelo', ve.modelo)
                             order by ve.dominio nulls last, ve.marca) as autos
            from public.constancias k
            join public.viajes v on v.id = k.viaje_id and v.empresa_id = k.empresa_id
            join public.constancia_items ci on ci.constancia_id = k.id and not ci.anulado and ci.empresa_id = k.empresa_id
            join public.items_viaje it on it.id = ci.item_id and it.empresa_id = k.empresa_id
            left join public.vehiculos ve on ve.id = it.vehiculo_id and ve.empresa_id = k.empresa_id
            where k.id = any (p_refs) and k.empresa_id = p_empresa and k.anulada_en is null
            group by v.numero) x), '[]'::jsonb))
    else case when p_ocultar then p_datos - 'montos' else p_datos end
  end
$$;
revoke execute on function public.datos_notificacion(text, uuid, uuid[], jsonb, boolean) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. preparar_notificaciones con los avisos nuevos
-- -----------------------------------------------------------------------------
create or replace function public.preparar_notificaciones(p_ahora timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hoy       date := (p_ahora at time zone 'America/Argentina/Buenos_Aires')::date;
  v_hora      int := extract(hour from p_ahora at time zone 'America/Argentina/Buenos_Aires')::int;
  v_fin_hoy   timestamptz := (v_hoy + 1)::timestamp at time zone 'America/Argentina/Buenos_Aires';
  v_inicio    timestamptz := v_hoy::timestamp at time zone 'America/Argentina/Buenos_Aires';
  v_clave     text := to_char(p_ahora at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS');
  v_tope      constant int := 8;
  v_salida    jsonb;
  v_cantidad  int;
begin
  create temporary table if not exists dest_notif (
    user_id uuid, empresa_id uuid, resumen_cobros boolean, proximo_viaje boolean, ocultar boolean,
    pagos boolean, entregas boolean, mantenimiento boolean,
    silencio boolean, hora_resumen int, hora_proximo_viaje int, desde timestamptz
  ) on commit drop;
  truncate dest_notif;
  -- Quién puede recibir ahora: activo, con un dispositivo, con la funcionalidad prendida.
  -- «desde»: las novedades de las últimas 48 h, y nunca de antes de activar el primer dispositivo.
  insert into dest_notif
  select e.user_id, e.empresa_id, e.resumen_cobros, e.proximo_viaje, e.ocultar_montos,
         e.pagos, e.entregas, e.mantenimiento,
         public.en_silencio(v_hora, e.silencio_desde, e.silencio_hasta), e.hora_resumen, e.hora_proximo_viaje,
         greatest(p_ahora - interval '48 hours', s.primera)
  from public.preferencias_efectivas() e
  join lateral (select min(s.creado_en) as primera from public.suscripciones_push s
                where s.user_id = e.user_id and s.empresa_id = e.empresa_id and s.baja_en is null) s on s.primera is not null
  where public.funcion_activa_en(e.empresa_id, 'notificaciones');

  -- Resumen de cobros: autos entregados con saldo, por moneda, una vez por día.
  insert into public.notificaciones (empresa_id, user_id, tipo, clave, datos, url, vence_en, creado_en)
  select d.empresa_id, d.user_id, 'resumen_cobros', v_hoy::text,
         case when d.ocultar then jsonb_build_object('clientes', s.clientes, 'vencidos', s.vencidos)
              else jsonb_build_object('clientes', s.clientes, 'vencidos', s.vencidos, 'montos', s.montos) end,
         '/cobros', v_fin_hoy, p_ahora
  from dest_notif d
  cross join lateral (
    select count(distinct i.cliente_id)::int as clientes,
           count(distinct i.cliente_id) filter (where i.vencido)::int as vencidos,
           (select jsonb_object_agg(m.moneda, m.total)
              from (select x.moneda, sum(x.saldo_centavos) as total
                    from public.v_items_saldo x
                    where x.empresa_id = d.empresa_id and x.estado_cobro in ('pendiente', 'parcial')
                      and x.fecha_entrega is not null and x.saldo_centavos > 0
                    group by x.moneda) m) as montos
    from public.v_items_saldo i
    where i.empresa_id = d.empresa_id and i.estado_cobro in ('pendiente', 'parcial')
      and i.fecha_entrega is not null and i.saldo_centavos > 0
  ) s
  where d.resumen_cobros and v_hora >= d.hora_resumen and not d.silencio and s.clientes > 0
    and not exists (select 1 from public.notificaciones n
                    where n.user_id = d.user_id and n.tipo = 'resumen_cobros' and n.clave = v_hoy::text)
  on conflict (user_id, tipo, clave) do nothing;

  -- Mañana sale un viaje: todos los del día siguiente en una sola notificación. Los viajes quedan
  -- como avisados (para no repetirlos como «viaje agregado»).
  with candidatos as (
    select d.empresa_id, d.user_id, vj.n, vj.primero, vj.lista, vj.ids
    from dest_notif d
    cross join lateral (
      select count(*)::int as n,
             (array_agg(v.id order by v.numero))[1] as primero,
             array_agg(v.id order by v.numero) as ids,
             jsonb_agg(jsonb_build_object(
               'numero', v.numero, 'origen', v.origen, 'destino', v.destino, 'unidad', u.nombre,
               'autos', (select count(*) from public.items_viaje it where it.viaje_id = v.id and not it.cancelado))
               order by v.numero) as lista
      from public.viajes v
      left join public.unidades u on u.id = v.unidad_id and u.empresa_id = v.empresa_id
      where v.empresa_id = d.empresa_id and v.fecha_salida = v_hoy + 1 and v.estado in ('programado', 'reprogramado')
    ) vj
    where d.proximo_viaje and v_hora >= d.hora_proximo_viaje and not d.silencio and vj.n > 0
      and not exists (select 1 from public.notificaciones n
                      where n.user_id = d.user_id and n.tipo = 'proximo_viaje' and n.clave = (v_hoy + 1)::text)
  ), nuevas as (
    insert into public.notificaciones (empresa_id, user_id, tipo, clave, datos, url, vence_en, refs, creado_en)
    select c.empresa_id, c.user_id, 'proximo_viaje', (v_hoy + 1)::text, jsonb_build_object('viajes', c.lista),
           case when c.n = 1 then '/viajes/' || c.primero else '/calendario' end, v_fin_hoy, c.ids, p_ahora
    from candidatos c
    on conflict (user_id, tipo, clave) do nothing
    returning id, empresa_id, user_id, refs
  )
  insert into public.notificaciones_eventos (empresa_id, user_id, tipo, ref_id, variante, notificacion_id)
  select n.empresa_id, n.user_id, 'viaje_manana', r.id, (v_hoy + 1)::text, n.id
  from nuevas n cross join lateral unnest(n.refs) as r(id)
  on conflict do nothing;

  -- Viaje agregado: ya salió el aviso de «mañana sale» de ese día y apareció otro viaje para ese
  -- día (cargado o movido). Mira mañana y también hoy: lo que se cargó de noche para el día
  -- siguiente (en el silencio o con el tope lleno) sale a la mañana, como «para hoy». No se le
  -- avisa a quien cargó o tocó el viaje después del aviso.
  with candidatos as (
    select d.empresa_id, d.user_id,
           count(*)::int as n,
           (array_agg(v.id order by v.fecha_salida, v.numero))[1] as primero,
           array_agg(v.id order by v.fecha_salida, v.numero) as ids,
           jsonb_agg(jsonb_build_object(
             'numero', v.numero, 'origen', v.origen, 'destino', v.destino, 'unidad', u.nombre,
             'cuando', case when v.fecha_salida = v_hoy then 'hoy' else 'manana' end,
             'autos', (select count(*) from public.items_viaje it where it.viaje_id = v.id and not it.cancelado))
             order by v.fecha_salida, v.numero) as lista
    from dest_notif d
    join public.notificaciones pv on pv.user_id = d.user_id and pv.empresa_id = d.empresa_id
                                 and pv.tipo = 'proximo_viaje' and pv.clave in (v_hoy::text, (v_hoy + 1)::text) and pv.refs is not null
    join public.viajes v on v.empresa_id = d.empresa_id and v.fecha_salida = pv.clave::date and v.estado in ('programado', 'reprogramado')
    left join public.unidades u on u.id = v.unidad_id and u.empresa_id = v.empresa_id
    where d.proximo_viaje and not d.silencio
      and not (v.creado_por is not distinct from d.user_id and v.creado_en > pv.creado_en)
      and not exists (select 1 from public.auditoria a
                      where a.tabla = 'viajes' and a.registro_id = v.id and a.empresa_id = d.empresa_id
                        and a.usuario = d.user_id and a.en > pv.creado_en)
      and not exists (select 1 from public.notificaciones_eventos ev
                      where ev.user_id = d.user_id and ev.tipo = 'viaje_manana' and ev.ref_id = v.id and ev.variante = pv.clave)
      and (select count(*) from public.notificaciones n2
           where n2.user_id = d.user_id and n2.creado_en >= v_inicio
             and n2.tipo in ('pago_recibido', 'auto_entregado', 'viaje_agregado', 'mantenimiento')) < v_tope
    group by d.empresa_id, d.user_id
  ), nuevas as (
    insert into public.notificaciones (empresa_id, user_id, tipo, clave, datos, url, vence_en, refs, creado_en)
    select c.empresa_id, c.user_id, 'viaje_agregado', v_clave, jsonb_build_object('viajes', c.lista),
           case when c.n = 1 then '/viajes/' || c.primero else '/calendario' end, v_fin_hoy, c.ids, p_ahora
    from candidatos c
    on conflict (user_id, tipo, clave) do nothing
    returning id, empresa_id, user_id, refs
  )
  insert into public.notificaciones_eventos (empresa_id, user_id, tipo, ref_id, variante, notificacion_id)
  select n.empresa_id, n.user_id, 'viaje_manana', v.id, v.fecha_salida::text, n.id
  from nuevas n join public.viajes v on v.id = any (n.refs) and v.empresa_id = n.empresa_id
  on conflict do nothing;

  -- Pagos registrados por otro usuario, juntos en un aviso.
  with candidatos as (
    select d.empresa_id, d.user_id, array_agg(p.id order by p.creado_en) as ids
    from dest_notif d
    join public.pagos p on p.empresa_id = d.empresa_id and p.anulado_en is null and p.creado_en > d.desde
                       and p.creado_en <= p_ahora and p.creado_por is distinct from d.user_id
    where d.pagos and not d.silencio
      and not exists (select 1 from public.notificaciones_eventos ev
                      where ev.user_id = d.user_id and ev.tipo = 'pago' and ev.ref_id = p.id)
      and (select count(*) from public.notificaciones n2
           where n2.user_id = d.user_id and n2.creado_en >= v_inicio
             and n2.tipo in ('pago_recibido', 'auto_entregado', 'viaje_agregado', 'mantenimiento')) < v_tope
    group by d.empresa_id, d.user_id
  ), nuevas as (
    insert into public.notificaciones (empresa_id, user_id, tipo, clave, url, vence_en, refs, creado_en)
    select c.empresa_id, c.user_id, 'pago_recibido', v_clave, '/cobros', p_ahora + interval '12 hours', c.ids, p_ahora
    from candidatos c
    on conflict (user_id, tipo, clave) do nothing
    returning id, empresa_id, user_id, refs
  )
  insert into public.notificaciones_eventos (empresa_id, user_id, tipo, ref_id, notificacion_id)
  select n.empresa_id, n.user_id, 'pago', r.id, n.id
  from nuevas n cross join lateral unnest(n.refs) as r(id)
  on conflict do nothing;

  -- Autos entregados (constancias que cargó el chofer u otro usuario), juntos en un aviso.
  with candidatos as (
    select d.empresa_id, d.user_id, array_agg(k.id order by k.entregado_en) as ids,
           count(distinct k.viaje_id)::int as viajes, (array_agg(k.viaje_id))[1] as viaje
    from dest_notif d
    join public.constancias k on k.empresa_id = d.empresa_id and k.anulada_en is null and k.entregado_en > d.desde
                             and k.entregado_en <= p_ahora and k.registrado_por is distinct from d.user_id
    where d.entregas and not d.silencio
      and not exists (select 1 from public.notificaciones_eventos ev
                      where ev.user_id = d.user_id and ev.tipo = 'constancia' and ev.ref_id = k.id)
      and (select count(*) from public.notificaciones n2
           where n2.user_id = d.user_id and n2.creado_en >= v_inicio
             and n2.tipo in ('pago_recibido', 'auto_entregado', 'viaje_agregado', 'mantenimiento')) < v_tope
    group by d.empresa_id, d.user_id
  ), nuevas as (
    insert into public.notificaciones (empresa_id, user_id, tipo, clave, url, vence_en, refs, creado_en)
    select c.empresa_id, c.user_id, 'auto_entregado', v_clave,
           case when c.viajes = 1 then '/viajes/' || c.viaje else '/viajes' end, p_ahora + interval '12 hours', c.ids, p_ahora
    from candidatos c
    on conflict (user_id, tipo, clave) do nothing
    returning id, empresa_id, user_id, refs
  )
  insert into public.notificaciones_eventos (empresa_id, user_id, tipo, ref_id, notificacion_id)
  select n.empresa_id, n.user_id, 'constancia', r.id, n.id
  from nuevas n cross join lateral unnest(n.refs) as r(id)
  on conflict do nothing;

  -- Con «Entró un pago» o «Auto entregado» apagado, lo que pasa se da por visto (evento sin
  -- aviso): al prenderlo no llega lo de cuando estaba apagado. El silencio, en cambio, acumula.
  insert into public.notificaciones_eventos (empresa_id, user_id, tipo, ref_id, notificacion_id)
  select d.empresa_id, d.user_id, 'pago', p.id, null
  from dest_notif d
  join public.pagos p on p.empresa_id = d.empresa_id and p.anulado_en is null and p.creado_en > d.desde
                     and p.creado_en <= p_ahora and p.creado_por is distinct from d.user_id
  where not d.pagos
  on conflict do nothing;
  insert into public.notificaciones_eventos (empresa_id, user_id, tipo, ref_id, notificacion_id)
  select d.empresa_id, d.user_id, 'constancia', k.id, null
  from dest_notif d
  join public.constancias k on k.empresa_id = d.empresa_id and k.anulada_en is null and k.entregado_en > d.desde
                           and k.entregado_en <= p_ahora and k.registrado_por is distinct from d.user_id
  where not d.entregas
  on conflict do nothing;

  -- Mantenimiento: una vez por día desde la hora del resumen, los controles que pasaron a
  -- «próximo» o «vencido» y todavía no se avisaron en ese estado. Se calcula una vez por empresa.
  create temporary table if not exists ctl_notif (
    empresa_id uuid, control_id uuid, unidad_id uuid, unidad text, control text, estado text, por text,
    faltan_km bigint, faltan_dias int, variante text
  ) on commit drop;
  truncate ctl_notif;
  insert into ctl_notif
  select e.empresa_id, x.control_id, x.unidad_id, x.unidad, x.control, x.estado, x.por, x.faltan_km, x.faltan_dias,
         x.estado || ':' || coalesce(x.proxima_fecha::text, '') || ':' || coalesce(x.proximo_km::text, '')
  from (select distinct d.empresa_id from dest_notif d
        where d.mantenimiento and not d.silencio and v_hora >= d.hora_resumen
          and not exists (select 1 from public.notificaciones n
                          where n.user_id = d.user_id and n.tipo = 'mantenimiento' and n.clave = v_hoy::text)) e
  cross join lateral public.estado_controles_empresa(e.empresa_id, v_hoy) x
  where x.estado in ('proximo', 'vencido');

  with candidatos as (
    select d.empresa_id, d.user_id, count(*)::int as n, (array_agg(c.unidad_id))[1] as unidad,
           count(distinct c.unidad_id)::int as unidades,
           array_agg(c.control_id order by (c.estado = 'vencido') desc, c.unidad, c.control) as ids,
           jsonb_agg(jsonb_build_object('unidad', c.unidad, 'control', c.control, 'estado', c.estado, 'por', c.por,
                                        'faltan_km', c.faltan_km, 'faltan_dias', c.faltan_dias)
                     order by (c.estado = 'vencido') desc, c.unidad, c.control) as lista
    from dest_notif d
    join ctl_notif c on c.empresa_id = d.empresa_id
    where d.mantenimiento and not d.silencio and v_hora >= d.hora_resumen
      and not exists (select 1 from public.notificaciones_eventos ev
                      where ev.user_id = d.user_id and ev.tipo = 'control' and ev.ref_id = c.control_id and ev.variante = c.variante)
      and (select count(*) from public.notificaciones n2
           where n2.user_id = d.user_id and n2.creado_en >= v_inicio
             and n2.tipo in ('pago_recibido', 'auto_entregado', 'viaje_agregado', 'mantenimiento')) < v_tope
    group by d.empresa_id, d.user_id
  ), nuevas as (
    insert into public.notificaciones (empresa_id, user_id, tipo, clave, datos, url, vence_en, refs, creado_en)
    select c.empresa_id, c.user_id, 'mantenimiento', v_hoy::text, jsonb_build_object('controles', c.lista),
           case when c.unidades = 1 then '/mantenimiento/' || c.unidad else '/mantenimiento' end, v_fin_hoy, c.ids, p_ahora
    from candidatos c
    on conflict (user_id, tipo, clave) do nothing
    returning id, empresa_id, user_id, refs
  )
  insert into public.notificaciones_eventos (empresa_id, user_id, tipo, ref_id, variante, notificacion_id)
  select n.empresa_id, n.user_id, 'control', c.control_id, c.variante, n.id
  from nuevas n join ctl_notif c on c.empresa_id = n.empresa_id and c.control_id = any (n.refs)
  on conflict do nothing;

  -- Lo que ya no tiene sentido mandar (sobre todo en un reintento): todos los pagos o todas las
  -- entregas se anularon, los viajes ya no salen hoy ni mañana, o los controles se desactivaron.
  update public.notificaciones n
     set descartada_en = p_ahora,
         descartada_motivo = case n.tipo when 'pago_recibido' then 'pagos anulados'
                                         when 'auto_entregado' then 'entregas anuladas'
                                         when 'viaje_agregado' then 'viajes cambiados'
                                         else 'controles desactivados' end
   where n.enviado_en is null and n.descartada_en is null
     and n.tipo in ('pago_recibido', 'auto_entregado', 'viaje_agregado', 'mantenimiento')
     and n.vence_en > p_ahora
     and case n.tipo
           when 'pago_recibido' then not exists (select 1 from public.pagos p
                                                 where p.id = any (n.refs) and p.empresa_id = n.empresa_id and p.anulado_en is null)
           -- Una constancia vigente con todos sus autos anulados tampoco tiene qué avisar.
           when 'auto_entregado' then not exists (select 1 from public.constancias k
                            join public.constancia_items ci on ci.constancia_id = k.id and ci.empresa_id = k.empresa_id and not ci.anulado
                            where k.id = any (n.refs) and k.empresa_id = n.empresa_id and k.anulada_en is null)
           -- Un reintento manda los datos de cuando se armó: si ningún viaje sigue programado para
           -- ese día o el siguiente (se movió o se canceló), el aviso ya no es cierto.
           when 'viaje_agregado' then not exists (select 1 from public.viajes v
                            where v.id = any (n.refs) and v.empresa_id = n.empresa_id
                              and v.estado in ('programado', 'reprogramado')
                              and v.fecha_salida between (n.creado_en at time zone 'America/Argentina/Buenos_Aires')::date
                                                     and (n.creado_en at time zone 'America/Argentina/Buenos_Aires')::date + 1)
           else not exists (select 1 from public.controles_mantenimiento cm
                            join public.unidades u on u.id = cm.unidad_id and u.empresa_id = cm.empresa_id and u.activa
                            where cm.id = any (n.refs) and cm.empresa_id = n.empresa_id and cm.activo)
         end;

  -- Pendientes (las nuevas y las que fallaron hace poco), de usuarios que siguen activos, con su
  -- rol, la funcionalidad prendida y las preferencias de AHORA (pueden haber cambiado).
  -- El intento se cuenta al entregarlas: cada aviso sale como mucho 3 veces. Tandas de 100 y
  -- hasta 10 dispositivos por aviso.
  with elegidas as (
    select n.id, e.ocultar_montos as ocultar
    from public.notificaciones n
    join public.preferencias_efectivas() e on e.user_id = n.user_id and e.empresa_id = n.empresa_id
    where n.enviado_en is null and n.descartada_en is null and n.tipo <> 'prueba' and n.intentos < 3 and n.vence_en > p_ahora
      and public.funcion_activa_en(n.empresa_id, 'notificaciones')
      and case n.tipo when 'resumen_cobros' then e.resumen_cobros
                      when 'proximo_viaje' then e.proximo_viaje
                      when 'viaje_agregado' then e.proximo_viaje
                      when 'pago_recibido' then e.pagos
                      when 'auto_entregado' then e.entregas
                      when 'mantenimiento' then e.mantenimiento
                      else false end
      and not public.en_silencio(v_hora, e.silencio_desde, e.silencio_hasta)
      and exists (select 1 from public.suscripciones_push s
                  where s.user_id = n.user_id and s.empresa_id = n.empresa_id and s.baja_en is null)
    order by n.creado_en
    limit 100
    for update of n skip locked
  ), entregadas as (
    update public.notificaciones n set intentos = n.intentos + 1
      from elegidas e
     where n.id = e.id
    returning n.id, n.user_id, n.empresa_id, n.tipo, n.datos, n.url, n.refs, n.creado_en, e.ocultar
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id, 'tipo', m.tipo,
           'datos', public.datos_notificacion(m.tipo, m.empresa_id, m.refs, m.datos, m.ocultar),
           'url', m.url,
           'suscripciones', (select jsonb_agg(jsonb_build_object('id', x.id, 'endpoint', x.endpoint, 'p256dh', x.p256dh, 'auth', x.auth))
                               from (select s.id, s.endpoint, s.p256dh, s.auth
                                       from public.suscripciones_push s
                                      where s.user_id = m.user_id and s.empresa_id = m.empresa_id and s.baja_en is null
                                      order by s.creado_en desc limit 10) x))
           order by m.creado_en), '[]'::jsonb),
         count(*)::int
    into v_salida, v_cantidad
  from entregadas m;

  return jsonb_build_object('notificaciones', v_salida, 'cantidad', v_cantidad);
end;
$$;
revoke execute on function public.preparar_notificaciones(timestamptz) from public, anon, authenticated;

update public.funciones
   set descripcion = 'Avisos en el celular: cobros, pagos recibidos, entregas, viajes de mañana y mantenimiento.'
 where clave = 'notificaciones';

-- Fechas infinitas ('infinity' / '-infinity'): Postgres las acepta, pero no son datos reales y
-- rompen las cuentas de días. Desde ahora no entran (NOT VALID: no revisa lo que ya está cargado;
-- igual, el cálculo de mantenimiento las trata como "sin fecha").
alter table public.controles_mantenimiento add constraint controles_mantenimiento_ultimo_fecha_finita
  check (ultimo_fecha is null or isfinite(ultimo_fecha)) not valid;
alter table public.mantenimientos add constraint mantenimientos_fecha_finita
  check (isfinite(fecha)) not valid;
alter table public.gastos add constraint gastos_fecha_finita
  check (fecha is null or isfinite(fecha)) not valid;
alter table public.unidades add constraint unidades_km_actuales_fecha_finita
  check (km_actuales_fecha is null or isfinite(km_actuales_fecha)) not valid;
alter table public.viajes add constraint viajes_fechas_finitas
  check ((fecha_salida is null or isfinite(fecha_salida))
     and (fecha_llegada_estimada is null or isfinite(fecha_llegada_estimada))) not valid;

-- Para saber rápido quién tocó un viaje (el aviso de «viaje agregado» no le llega a quien lo movió).
create index if not exists auditoria_viajes_registro on public.auditoria (registro_id, en) where tabla = 'viajes';
