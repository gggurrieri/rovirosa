-- Fechas de entrega reales y estado «Reprogramado».
--
-- 1. Constancia antes de la fecha de salida: hasta ahora la constancia y la entrega del auto
--    tomaban la fecha de salida (futura) en vez de hoy, y el plazo de cobro arrancaba tarde.
--    Ahora usan siempre hoy y, si la salida cargada era posterior, se corrige a hoy (el viaje
--    ya salió). Se mantiene la regla de siempre: ninguna entrega es anterior a la salida.
-- 2. «Reprogramado» no tenía forma de alcanzarse: cambiar la fecha de salida de un viaje
--    programado ahora lo pasa a reprogramado, desde cualquier pantalla (lo hace la base).

-- -----------------------------------------------------------------------------
-- 1. Registrar la entrega con la fecha de hoy
-- -----------------------------------------------------------------------------
-- Las reglas de edición no dejan cambiar la salida de un viaje en retiro o en viaje. Única
-- excepción: adelantarla a hoy, sin tocar nada más (el viaje salió antes de lo cargado), y solo
-- desde la entrega con firma (marca de la transacción 'rovirosa.entregando'). Ni la pantalla de
-- edición ni un update directo pueden hacerlo.
create or replace function public.proteger_viaje()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.estado in ('programado', 'reprogramado') then
    return new;
  end if;
  if old.estado in ('en_retiro', 'en_viaje')
     and coalesce(current_setting('rovirosa.entregando', true), '') = 'si'
     and new.fecha_salida = public.hoy_ar() and old.fecha_salida > public.hoy_ar()
     and (new.fecha_llegada_estimada, new.unidad_id, new.origen, new.destino, new.tarifa_id, new.chofer_id)
         is not distinct from
         (old.fecha_llegada_estimada, old.unidad_id, old.origen, old.destino, old.tarifa_id, old.chofer_id) then
    return new;
  end if;
  if (new.fecha_salida, new.fecha_llegada_estimada, new.unidad_id, new.origen, new.destino, new.tarifa_id)
     is distinct from
     (old.fecha_salida, old.fecha_llegada_estimada, old.unidad_id, old.origen, old.destino, old.tarifa_id)
     or (new.chofer_id is distinct from old.chofer_id and old.estado not in ('en_retiro', 'en_viaje')) then
    raise exception '%', public.mensaje_edicion_viaje(old.estado) using errcode = '22023';
  end if;
  return new;
end;
$$;

create or replace function public.registrar_constancia_interna(
  p_viaje_id uuid, p_items uuid[], p_nombre text, p_dni text, p_observaciones text, p_firma text,
  p_link_id uuid, p_usuario uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_viaje     public.viajes%rowtype;
  v_clientes  int;
  v_cliente   uuid;
  v_validos   int;
  v_nombre    text := regexp_replace(trim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
  v_dni       text := regexp_replace(coalesce(p_dni, ''), '[^0-9]', '', 'g');
  v_id        uuid;
  v_numero    bigint;
  v_token     text := public.token_nuevo();
  v_estado    text;
begin
  select * into v_viaje from public.viajes where id = p_viaje_id for update;
  if v_viaje.estado in ('cerrado', 'cancelado') then
    raise exception 'El viaje está cerrado: ya no se registran entregas' using errcode = '22023';
  end if;
  if coalesce(array_length(p_items, 1), 0) = 0 then
    raise exception 'Elegí al menos un auto' using errcode = '22023';
  end if;
  if array_length(p_items, 1) > 50 then
    raise exception 'Demasiados autos en una entrega' using errcode = '22023';
  end if;
  if length(v_nombre) < 3 then
    raise exception 'Escribí el nombre y apellido de quien recibe' using errcode = '22023';
  end if;
  if v_dni !~ '^[0-9]{7,8}$' then
    raise exception 'Revisá el DNI: son 7 u 8 números' using errcode = '22023';
  end if;
  if coalesce(p_firma, '') not like 'data:image/png;base64,%' or length(p_firma) < 200 then
    raise exception 'Falta la firma de quien recibe' using errcode = '22023';
  end if;
  if not public.firma_valida(p_firma) then
    raise exception 'La firma no se pudo leer. Borrala y firmá de nuevo' using errcode = '22023';
  end if;

  select count(*), count(distinct cliente_id), min(cliente_id::text)::uuid
  into v_validos, v_clientes, v_cliente
  from public.items_viaje
  where id = any(p_items) and viaje_id = p_viaje_id and not cancelado and fecha_entrega is null;
  if v_validos <> (select count(distinct x) from unnest(p_items) x) then
    raise exception 'Algún auto ya se entregó o no es de este viaje. Recargá la página' using errcode = '22023';
  end if;
  if v_clientes <> 1 then
    raise exception 'Una constancia es para los autos de un solo cliente' using errcode = '22023';
  end if;

  -- Si nadie marcó el viaje "En viaje", entregar lo pone en viaje (el auto ya llegó).
  if v_viaje.estado in ('programado', 'reprogramado', 'en_retiro') then
    update public.viajes set estado = 'en_viaje' where id = p_viaje_id;
  end if;
  -- Si el auto se entrega antes de la fecha de salida cargada, el viaje salió antes: la salida
  -- pasa a hoy (queda en la auditoría). Así la constancia y el plazo de cobro usan la fecha real.
  if v_viaje.fecha_salida > public.hoy_ar() then
    perform set_config('rovirosa.entregando', 'si', true);
    perform set_config('rovirosa.motivo', 'Entrega con firma antes de la salida cargada: la salida pasa a hoy', true);
    update public.viajes set fecha_salida = public.hoy_ar() where id = p_viaje_id;
    perform set_config('rovirosa.motivo', '', true);
    perform set_config('rovirosa.entregando', '', true);
  end if;

  insert into public.constancias (empresa_id, viaje_id, cliente_id, receptor_nombre, receptor_dni, observaciones,
                                  firma, fecha, link_id, registrado_por, token, token_vence)
  values (v_viaje.empresa_id, p_viaje_id, v_cliente, v_nombre, v_dni, nullif(trim(coalesce(p_observaciones, '')), ''),
          p_firma, public.hoy_ar(), p_link_id, p_usuario, v_token, public.hoy_ar() + 90)
  returning id, numero into v_id, v_numero;
  insert into public.constancia_items (constancia_id, item_id, empresa_id)
  select v_id, x, v_viaje.empresa_id from (select distinct unnest(p_items) x) s;

  update public.items_viaje set fecha_entrega = public.hoy_ar()
  where id = any(p_items);

  v_estado := 'en_viaje';
  if not exists (select 1 from public.items_viaje where viaje_id = p_viaje_id and not cancelado and fecha_entrega is null) then
    update public.viajes set estado = 'entregado' where id = p_viaje_id;
    v_estado := 'entregado';
  end if;
  return jsonb_build_object('numero', v_numero, 'token', v_token, 'estado_viaje', v_estado);
end;
$$;

revoke execute on function public.registrar_constancia_interna(uuid, uuid[], text, text, text, text, uuid, uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Cambiar la fecha de un viaje programado lo deja «Reprogramado»
-- -----------------------------------------------------------------------------
create or replace function public.marcar_reprogramado()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.estado = 'programado' and new.estado = 'programado' and new.fecha_salida is distinct from old.fecha_salida then
    new.estado := 'reprogramado';
  end if;
  return new;
end;
$$;

revoke execute on function public.marcar_reprogramado() from public, anon, authenticated;

drop trigger if exists trg_marcar_reprogramado on public.viajes;
create trigger trg_marcar_reprogramado
before update of fecha_salida on public.viajes
for each row execute function public.marcar_reprogramado();
