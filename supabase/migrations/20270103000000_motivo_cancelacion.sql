-- Motivo de cancelación con botones: queda en el viaje (no solo en la auditoría) para poder
-- contar por qué se caen viajes y cuánta plata representaban.
--
-- Compatibilidad durante la publicación: la función vieja cancelar_viaje(uuid, text, text, text)
-- sigue andando hasta que el código nuevo esté publicado (una migración posterior le saca el
-- permiso). La nueva lleva 5 parámetros, todos obligatorios, para que una llamada de 4 nunca sea
-- ambigua.

-- {"ARS": 123, "USD": 45}: solo monedas conocidas y enteros no negativos (centavos).
create or replace function public.montos_validos(p jsonb)
returns boolean
language sql
immutable
set search_path = public
as $$
  select jsonb_typeof(p) = 'object'
     and not exists (
       select 1 from jsonb_each(p) e
       where e.key not in ('ARS', 'USD') or jsonb_typeof(e.value) <> 'number' or (e.value::text)::numeric <> trunc((e.value::text)::numeric) or (e.value::text)::numeric < 0
     )
$$;
revoke execute on function public.montos_validos(jsonb) from public, anon;
grant  execute on function public.montos_validos(jsonb) to authenticated;

alter table public.viajes
  add column cancelado_tipo   text check (cancelado_tipo in ('cliente_desistio', 'reprogramado', 'sin_unidad', 'precio', 'clima_ruta', 'otro')),
  add column cancelado_motivo text check (char_length(cancelado_motivo) <= 300),
  add column cancelado_en     timestamptz,
  -- Precio de los autos al cancelar, por moneda ({"ARS": 170000000}). Se guarda porque con seña
  -- el precio del auto pasa a ser lo cobrado y se pierde el original.
  add column cancelado_montos jsonb,
  add constraint viajes_cancelado_solo_cancelado check ((cancelado_tipo, cancelado_motivo, cancelado_en, cancelado_montos) is null or estado = 'cancelado'),
  add constraint viajes_cancelado_montos_validos check (cancelado_montos is null or public.montos_validos(cancelado_montos)),
  add constraint viajes_cancelado_otro_con_texto check (cancelado_tipo is distinct from 'otro' or nullif(trim(cancelado_motivo), '') is not null);

comment on column public.viajes.cancelado_tipo is 'Motivo elegido al cancelar. Null en viajes cancelados antes de 20270103 (se muestra «Sin dato»).';

-- Los datos de la cancelación solo los escribe cancelar_viaje: ni un insert ni un update directo los tocan.
create or replace function public.proteger_cancelacion()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    -- (fila) is null solo es verdadero si las cuatro están vacías.
    if not ((new.cancelado_tipo, new.cancelado_motivo, new.cancelado_en, new.cancelado_montos) is null) then
      raise exception 'El motivo de la cancelación no se edita' using errcode = '42501';
    end if;
    return new;
  end if;
  if (new.cancelado_tipo, new.cancelado_motivo, new.cancelado_en, new.cancelado_montos)
     is distinct from (old.cancelado_tipo, old.cancelado_motivo, old.cancelado_en, old.cancelado_montos)
     and coalesce(current_setting('rovirosa.cancelando', true), '') <> 'si' then
    raise exception 'El motivo de la cancelación no se edita' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger trg_proteger_cancelacion before insert or update on public.viajes
  for each row execute function public.proteger_cancelacion();

create or replace function public.nombre_motivo_cancelacion(p_tipo text)
returns text
language sql
immutable
set search_path = public
as $$
  select case p_tipo
    when 'cliente_desistio' then 'El cliente desistió'
    when 'reprogramado'     then 'Se pasa a otra fecha'
    when 'sin_unidad'       then 'No teníamos unidad o chofer'
    when 'precio'           then 'No aceptó el precio'
    when 'clima_ruta'       then 'Clima o ruta'
    when 'otro'             then 'Otro'
  end
$$;
revoke execute on function public.nombre_motivo_cancelacion(text) from public, anon;
grant  execute on function public.nombre_motivo_cancelacion(text) to authenticated;

create function public.cancelar_viaje(
  p_viaje_id uuid,
  p_desde    text,
  p_anticipo text,
  p_motivo   text,
  p_tipo     text
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_detalle text := nullif(trim(coalesce(p_motivo, '')), '');
  v_montos  jsonb;
begin
  if coalesce(p_tipo, '') not in ('cliente_desistio', 'reprogramado', 'sin_unidad', 'precio', 'clima_ruta', 'otro') then
    raise exception 'Elegí el motivo de la cancelación' using errcode = '22023';
  end if;
  if p_tipo = 'otro' and v_detalle is null then
    raise exception 'Contá el motivo en «Otro»' using errcode = '22023';
  end if;
  if char_length(v_detalle) > 300 then
    raise exception 'El detalle es muy largo (máximo 300 letras)' using errcode = '22023';
  end if;

  -- Bloquea el viaje antes de leer los precios (que nadie los edite en el medio).
  perform 1 from public.viajes where id = p_viaje_id for update;
  select jsonb_object_agg(moneda, total) into v_montos
  from (select moneda, sum(precio_centavos) as total
        from public.items_viaje where viaje_id = p_viaje_id and not cancelado group by moneda) m;

  -- La función vieja valida permisos, estado y anticipo, y cancela auto por auto. Con pagos pide
  -- texto: si no hay detalle, va el nombre del motivo (y así también queda en la auditoría).
  perform public.cancelar_viaje(p_viaje_id, p_desde, p_anticipo,
    coalesce(public.nombre_motivo_cancelacion(p_tipo) || ': ' || v_detalle, public.nombre_motivo_cancelacion(p_tipo)));

  perform set_config('rovirosa.cancelando', 'si', true);
  update public.viajes
     set cancelado_tipo = p_tipo, cancelado_motivo = v_detalle, cancelado_en = now(), cancelado_montos = v_montos
   where id = p_viaje_id;
  perform set_config('rovirosa.cancelando', '', true);
end;
$$;
revoke execute on function public.cancelar_viaje(uuid, text, text, text, text) from public, anon;
grant  execute on function public.cancelar_viaje(uuid, text, text, text, text) to authenticated;

-- Cancelaciones de un mes (por la fecha en que se canceló, hora argentina), por motivo y moneda.
-- security invoker: RLS deja ver solo los viajes de la propia empresa.
create or replace function public.cancelaciones_mes(p_anio int, p_mes int)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with v as (
    select coalesce(cancelado_tipo, 'sin_dato') as tipo, cancelado_montos
    from public.viajes
    where estado = 'cancelado'
      and cancelado_en >= make_timestamptz(p_anio, p_mes, 1, 0, 0, 0, 'America/Argentina/Buenos_Aires')
      and cancelado_en <  make_timestamptz(p_anio, p_mes, 1, 0, 0, 0, 'America/Argentina/Buenos_Aires') + interval '1 month'
  ),
  por_tipo as (
    select tipo, count(*) as viajes from v group by tipo
  ),
  montos as (
    select v.tipo, m.key as moneda, sum((m.value::text)::bigint) as total
    from v cross join lateral jsonb_each(coalesce(v.cancelado_montos, '{}')) m
    where jsonb_typeof(m.value) = 'number'
    group by v.tipo, m.key
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'tipo', p.tipo,
           'viajes', p.viajes,
           'montos', coalesce((select jsonb_object_agg(moneda, total) from montos where montos.tipo = p.tipo), '{}'::jsonb))
         order by p.viajes desc, p.tipo), '[]'::jsonb)
  from por_tipo p
$$;
revoke execute on function public.cancelaciones_mes(int, int) from public, anon;
grant  execute on function public.cancelaciones_mes(int, int) to authenticated;
