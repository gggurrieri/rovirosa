-- Ciudades con una fecha en el nombre («25 de Mayo», «9 de Julio», «30 de Agosto»).
--
-- localidad_publica descartaba todo texto con números (para no publicar la altura de una calle), y
-- con eso también estas ciudades: el seguimiento decía «A confirmar» y una salida a 25 de Mayo no se
-- publicaba (motivo «destino»). Ahora se aceptan números solo si la localidad es exactamente una fecha
-- (día 1 a 31) o «Villa» + fecha. Cualquier otro texto con números sigue afuera: alturas
-- («25 de Mayo 1234»), calles y esquinas con nombre de fecha («Calle 25 de Mayo», «Mitre y 9 de
-- Julio») y fechas imposibles («0 de Mayo»).
-- localidad_salida usa localidad_publica y repetía el filtro de números: se saca de ahí también.
-- La misma regla está en lib/seguimiento.ts (localidadPublica).

create or replace function public.localidad_publica(p_texto text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
           when e ~ '[0-9]' and e !~* '^(villa )?([1-9]|[12][0-9]|3[01]) de (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)$'
             then null
           else e
         end
  from (
    select case when cardinality(a) = 1 then a[1]
                when cardinality(a) = 2 then a[2]
                when cardinality(a) >= 3 then a[cardinality(a) - 1] end as e
    from (
      select array_agg(t order by n) as a
      from unnest(string_to_array(coalesce(p_texto, ''), ',')) with ordinality as u(x, n)
      cross join lateral (select btrim(u.x, E' \t\r\n') as t) b
      where b.t <> ''
    ) partes
  ) elegida
$$;

create or replace function public.localidad_salida(p_texto text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
           when l is null or char_length(l) > 45 or cardinality(regexp_split_to_array(l, '\s+')) > 6 then null
           when lower(translate(l, 'ÁÉÍÓÚÜáéíóúü', 'AEIOUUaeiouu')) ~
                '\m(casa|club|country|barrio|lote|galpon|haras|autodromo|estancia|campo|chacra|quinta|deposito|taller|concesionaria|calle|avenida|av|ruta|km|piso|depto|local|predio|parque industrial|nave|establecimiento)\M'
             then null
           else l
         end
  from (select public.localidad_publica(p_texto) as l) x
$$;

-- Lo que el cliente escribe como ciudad de retiro o entrega acepta también «Villa 25 de Mayo» y
-- «25 DE MAYO», las mismas que ahora se publican (la misma regla en lib/salidas.ts: CIUDAD_PERMITIDA).
create or replace function public.ciudad_valida(p_texto text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_texto ~ '^(([vV][iI][lL][lL][aA] )?[0-9]{1,2} [dD][eE] )?[A-Za-zÀ-ÖØ-öø-ÿ .,''-]+$' and p_texto !~ '\.[A-Za-zÀ-ÖØ-öø-ÿ]'
$$;

-- Aviso de cambio de fecha. Si el viaje se reprograma después de que el cliente pidió, el viaje
-- muestra «La salida cambió de fecha: avisales». salida_pedida no se toca (es lo que pidió el cliente):
-- salida_avisada guarda el último día que la oficina le avisó (al tocar «Avisar por WhatsApp» o al
-- aprobar confirmando el cambio). El aviso se muestra mientras la salida no coincida con ese día, así
-- que volver a la fecha original o reprogramar dos veces vuelve a pedir aviso con el día correcto.
alter table public.pedidos_lugar add column if not exists salida_avisada date;

create or replace function public.marcar_aviso_salida(p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.pedidos_lugar := public.tomar_pedido_lugar(p_pedido);
begin
  if p.estado not in ('pendiente', 'aprobado') then
    raise exception 'El pedido ya no está abierto' using errcode = '22023';
  end if;
  update public.pedidos_lugar x
  set salida_avisada = v.fecha_salida
  from public.viajes v
  where x.id = p.id and v.id = p.viaje_id and v.empresa_id = p.empresa_id;
end;
$$;

-- La bandeja de la oficina suma salida_avisada (sin aviso todavía, el día que pidió el cliente).
create or replace function public.pedidos_lugar_oficina(p_ver text default 'pendientes', p_viaje uuid default null, p_pedido uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_hoy     date := public.hoy_ar();
  v_r       jsonb;
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para ver los pedidos de lugar' using errcode = '42501';
  end if;
  if coalesce(p_ver, '') not in ('pendientes', 'cargar', 'resueltos', 'todos') then
    raise exception 'No pudimos leer el filtro' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(x.j order by
           case when p_ver in ('pendientes', 'cargar') then x.fecha_salida end,
           case when p_ver in ('pendientes', 'cargar') then x.creado_en end,
           coalesce(x.resuelto_en, x.creado_en) desc), '[]'::jsonb)
  into v_r
  from (
    select z.*, jsonb_build_object(
             'id', z.id, 'estado', z.efectivo, 'cliente_id', z.cliente_id, 'cliente', z.cliente, 'cliente_activo', z.cliente_activo,
             'whatsapp', z.whatsapp, 'lugares', z.lugares, 'faltan', z.faltan, 'retiro', z.ciudad_retiro, 'entrega', z.ciudad_entrega,
             'detalle', z.detalle, 'motivo', z.motivo, 'creado_en', z.creado_en, 'resuelto_en', z.resuelto_en,
             'resuelto_por', z.resuelto_por_nombre, 'cargado_en', z.cargado_en,
             'viaje_id', z.viaje_id, 'viaje_numero', z.numero, 'viaje_estado', z.viaje_estado, 'salida', z.fecha_salida,
             'salida_pedida', z.salida_pedida, 'salida_avisada', z.salida_avisada, 'origen', z.origen, 'destino', z.destino, 'unidad', z.unidad,
             'capacidad', z.capacidad, 'ocupados', z.ocupados, 'reservados', z.reservados,
             'libres', case when z.capacidad is null then null else greatest(0, z.capacidad - z.ocupados - z.reservados) end) as j
    from (
      select p.id, p.cliente_id, c.nombre as cliente, c.activo as cliente_activo, c.whatsapp, p.lugares, r.faltan,
             p.ciudad_retiro, p.ciudad_entrega, p.detalle, p.motivo, p.creado_en, p.resuelto_en, pf.nombre as resuelto_por_nombre,
             p.cargado_en, p.viaje_id, v.numero, v.estado as viaje_estado, v.fecha_salida, p.salida_pedida, coalesce(p.salida_avisada, p.salida_pedida) as salida_avisada, v.origen, v.destino,
             u.nombre as unidad, u.capacidad_autos as capacidad,
             (select count(*) from public.items_viaje i where i.viaje_id = v.id and i.empresa_id = v.empresa_id and not i.cancelado)::int as ocupados,
             coalesce((select sum(rv.faltan) from public.reservas_viaje(v.empresa_id, v.id) rv where rv.vigente), 0)::int as reservados,
             public.estado_pedido_lugar(p.estado, p.cargado_en, r.faltan, v.estado, v.fecha_salida, v_hoy) as efectivo
      from public.pedidos_lugar p
      join public.clientes c on c.id = p.cliente_id and c.empresa_id = p.empresa_id
      join public.viajes v on v.id = p.viaje_id and v.empresa_id = p.empresa_id
      left join public.unidades u on u.id = v.unidad_id and u.empresa_id = v.empresa_id
      left join public.perfiles pf on pf.user_id = p.resuelto_por and pf.empresa_id = p.empresa_id
      left join lateral (select rv.faltan from public.reservas_viaje(p.empresa_id, p.viaje_id) rv where rv.pedido_id = p.id) r on true
      where p.empresa_id = v_empresa
        and (p_viaje is null or p.viaje_id = p_viaje)
        and (p_pedido is null or p.id = p_pedido)
        and (p_ver in ('pendientes', 'cargar') and p.estado in ('pendiente', 'aprobado') or p_ver in ('resueltos', 'todos'))
    ) z
    where case p_ver
            when 'pendientes' then z.efectivo = 'pendiente'
            when 'cargar' then z.efectivo = 'aprobado' and z.viaje_estado in ('programado', 'reprogramado', 'en_retiro')
            when 'resueltos' then not (z.efectivo = 'pendiente' or (z.efectivo = 'aprobado' and z.viaje_estado in ('programado', 'reprogramado', 'en_retiro')))
            else true
          end
    order by case when p_ver in ('pendientes', 'cargar') then z.fecha_salida end,
             coalesce(z.resuelto_en, z.creado_en) desc
    limit 200
  ) x;
  return v_r;
end;
$$;

revoke all on function public.localidad_publica(text) from public, anon, authenticated;
revoke all on function public.localidad_salida(text) from public, anon, authenticated;
revoke all on function public.ciudad_valida(text) from public, anon, authenticated;
revoke all on function public.marcar_aviso_salida(uuid) from public, anon;
grant execute on function public.marcar_aviso_salida(uuid) to authenticated;
revoke all on function public.pedidos_lugar_oficina(text, uuid, uuid) from public, anon;
grant execute on function public.pedidos_lugar_oficina(text, uuid, uuid) to authenticated;
