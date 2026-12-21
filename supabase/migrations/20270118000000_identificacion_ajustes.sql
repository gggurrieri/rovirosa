-- =============================================================================
-- Patente o N.º de chasis obligatorios: ajustes de QA y Seguridad (entrega 1b)
-- Copias completas de las funciones que cambian (no se edita 20270117000000).
--
-- 1. identificar_auto_link: solo escribe en un auto SIN patente ni chasis; si ya tiene alguno
--    no compara nada (no sirve para adivinar un chasis) y devuelve ya_cargado con lo que hay,
--    tapado. No dice si el dato se repite en otro auto (ese aviso es solo para la oficina). Pide
--    la entrega con firma o las fotos activas. El motivo de la auditoría lleva el id del link.
-- 2. exigir_identificacion_items(): un solo mensaje con todos los autos que faltan; lo usan
--    cambiar_estado_viaje (→ entregado) y entregar_auto antes de tocar nada.
-- 3. trg_identificacion_al_entregar: lee el vehículo con for share; corre al cambiar fecha_entrega
--    o vehiculo_id (un ítem entregado tiene que apuntar a un auto identificado) y en INSERT con
--    fecha_entrega cuando viene por la API (session_user authenticator: el seed y la demo cargan
--    historia como dueño de la base).
-- 4. identificar_auto: un auto entregado no puede quedar sin patente ni chasis.
-- 5. trg_proteger_identificacion en vehiculos: lo mismo por UPDATE directo, y cambiar o borrar un
--    dato ya cargado de un auto con constancia vigente pide motivo (rovirosa.motivo).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. El chofer solo completa un auto sin datos
-- -----------------------------------------------------------------------------
create or replace function public.identificar_auto_link(p_token text, p_item_id uuid, p_dominio text, p_chasis text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link     public.links_entrega%rowtype;
  v_item     public.items_viaje%rowtype;
  ve         public.vehiculos%rowtype;
  v_dominio  text;
  v_chasis   text;
begin
  select * into v_link from public.viaje_de_link(p_token);
  if v_link.id is null then
    raise exception 'El link del viaje venció o fue anulado. Pedile uno nuevo a la oficina' using errcode = '42501';
  end if;
  -- El dato se pide en la entrega con firma o en el retiro con fotos: con las dos apagadas, nada
  if not (public.funcion_activa_en(v_link.empresa_id, 'constancia') or public.funcion_activa_en(v_link.empresa_id, 'fotos')) then
    raise exception 'Esta función no está activa para tu empresa' using errcode = '42501';
  end if;
  select * into v_item from public.items_viaje
   where id = p_item_id and viaje_id = v_link.viaje_id and not cancelado;
  if not found then
    raise exception 'Ese auto no es de este viaje' using errcode = '22023';
  end if;
  if v_item.fecha_entrega is not null then
    raise exception 'Ese auto ya se entregó' using errcode = '22023';
  end if;
  if v_item.vehiculo_id is null then
    raise exception 'Este auto no tiene ficha. Avisale a la oficina' using errcode = '22023';
  end if;

  v_dominio := public.patente_valida(p_dominio);
  v_chasis  := public.chasis_valido(p_chasis);
  if v_dominio is null and v_chasis is null then
    raise exception 'Escribí la patente o el N.º de chasis' using errcode = '22023';
  end if;

  select * into ve from public.vehiculos
   where id = v_item.vehiculo_id and empresa_id = v_link.empresa_id for update;
  if not found then
    raise exception 'Este auto no tiene ficha. Avisale a la oficina' using errcode = '22023';
  end if;

  -- Con el link solo se carga un auto SIN patente ni chasis. Si ya tiene alguno, no se escribe
  -- nada y se devuelve lo que hay (tapado), sin comparar con lo que mandó: así el link no sirve
  -- para adivinar un chasis. Completar el otro dato queda para la oficina.
  if ve.dominio is not null or ve.vin is not null then
    return jsonb_build_object(
      'dominio', ve.dominio,
      'chasis', case when ve.vin is not null then '…' || right(ve.vin, 6) end,
      'identificado', true,
      'ya_cargado', true,
      'ya_cargado_patente', ve.dominio is not null,
      'ya_cargado_chasis', ve.vin is not null);
  end if;

  perform set_config('rovirosa.motivo', format('Cargado por el chofer en el link %s', v_link.id), true);
  update public.vehiculos set dominio = v_dominio, vin = v_chasis where id = ve.id
  returning * into ve;
  perform set_config('rovirosa.motivo', '', true);

  return jsonb_build_object(
    'dominio', ve.dominio,
    'chasis', case when ve.vin is not null then '…' || right(ve.vin, 6) end,
    'identificado', true,
    'ya_cargado', false,
    'ya_cargado_patente', false,
    'ya_cargado_chasis', false);
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Antes de entregar: todos los autos que faltan en un solo mensaje
--    Security invoker, con execute para authenticated (la llaman entregar_auto y
--    cambiar_estado_viaje, que también son invoker): corre con los permisos y la RLS de quien
--    entrega, así que solo lee ítems y vehículos de su empresa (uno que no ve cuenta como sin
--    datos y bloquea). Llamada directa por la API, a lo sumo dice cuáles de SUS autos no tienen
--    patente ni chasis. Bloquea los vehículos con for share para que nadie borre el dato mientras
--    se entrega. No cambia nada.
-- -----------------------------------------------------------------------------
create or replace function public.exigir_identificacion_items(p_items uuid[])
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_faltan text;
begin
  perform 1 from public.vehiculos ve
   where ve.id in (select i.vehiculo_id from public.items_viaje i where i.id = any(p_items))
     for share;
  select string_agg(coalesce(nullif(trim(concat_ws(' ', ve.marca, ve.modelo)), ''), 'un auto sin ficha'), ', ' order by i.id)
    into v_faltan
    from public.items_viaje i
    left join public.vehiculos ve on ve.id = i.vehiculo_id
   where i.id = any(p_items)
     and (ve.id is null or (ve.dominio is null and ve.vin is null));
  if v_faltan is not null then
    raise exception 'Cargá la patente o el N.º de chasis de % antes de entregar', v_faltan using errcode = '22023';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Entrega sin firma: el control previo de arriba (copias completas de 20261130000000)
-- -----------------------------------------------------------------------------
create or replace function public.entregar_auto(p_item_id uuid, p_fecha date default null)
returns text
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_item   public.items_viaje%rowtype;
  v_viaje  public.viajes%rowtype;
  v_fecha  date := coalesce(p_fecha, public.hoy_ar());
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para cambiar viajes' using errcode = '42501';
  end if;
  select * into v_item from public.items_viaje where id = p_item_id;
  if not found then
    raise exception 'No se encontró el auto' using errcode = 'P0002';
  end if;
  select * into v_viaje from public.viajes where id = v_item.viaje_id for update;
  if v_item.cancelado then
    raise exception 'El auto está cancelado' using errcode = '22023';
  end if;
  if v_viaje.estado <> 'en_viaje' then
    raise exception 'Marcá el viaje "En viaje" antes de entregar autos' using errcode = '22023';
  end if;
  if v_item.fecha_entrega is not null then
    raise exception 'El auto ya estaba entregado' using errcode = '22023';
  end if;
  if v_fecha > public.hoy_ar() then
    raise exception 'La fecha de entrega no puede ser posterior a hoy' using errcode = '22023';
  end if;
  if v_fecha < v_viaje.fecha_salida then
    raise exception 'La fecha de entrega no puede ser antes de la salida' using errcode = '22023';
  end if;
  -- Patente o chasis (el trigger también lo revisa): el mensaje nombra el auto
  perform public.exigir_identificacion_items(array[p_item_id]);

  update public.items_viaje set fecha_entrega = v_fecha where id = p_item_id;
  if not exists (select 1 from public.items_viaje
                 where viaje_id = v_viaje.id and not cancelado and fecha_entrega is null) then
    update public.viajes set estado = 'entregado' where id = v_viaje.id;
    return 'entregado';
  end if;
  return 'en_viaje';
end;
$$;


create or replace function public.cambiar_estado_viaje(
  p_viaje_id       uuid,
  p_desde          text,
  p_hacia          text,
  p_fecha_entrega  date default null
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_estado  text;
  v_salida  date;
  v_fecha   date;
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para cambiar viajes' using errcode = '42501';
  end if;

  select estado, fecha_salida into v_estado, v_salida
  from public.viajes where id = p_viaje_id for update;
  if not found then
    raise exception 'No se encontró el viaje' using errcode = 'P0002';
  end if;
  if v_estado <> p_desde then
    raise exception 'El viaje cambió mientras lo mirabas. Recargá la página';
  end if;

  if (p_desde, p_hacia) not in (
    ('programado', 'en_retiro'), ('reprogramado', 'en_retiro'), ('en_retiro', 'en_viaje'),
    ('en_viaje', 'entregado'), ('entregado', 'cerrado'),
    ('programado', 'en_viaje'), ('reprogramado', 'en_viaje'),                 -- "Empezó el viaje"
    ('en_retiro', 'programado'), ('en_viaje', 'en_retiro'),
    ('en_viaje', 'programado'), ('en_viaje', 'reprogramado'),                 -- deshacer "Empezó"
    ('entregado', 'en_viaje'), ('cerrado', 'entregado'),
    ('programado', 'cancelado'), ('reprogramado', 'cancelado'), ('en_retiro', 'cancelado')
  ) then
    raise exception 'No se puede pasar de % a %', p_desde, p_hacia using errcode = '22023';
  end if;

  if p_hacia = 'cancelado' and exists (
    select 1 from public.items_viaje i where i.viaje_id = p_viaje_id and public.cobrado_item(i.id) > 0
  ) then
    raise exception 'El viaje tiene pagos: elegí si lo cobrado queda como seña o a favor del cliente' using errcode = '22023';
  end if;

  if p_desde = 'en_viaje' and p_hacia = 'entregado' then
    v_fecha := coalesce(p_fecha_entrega, public.hoy_ar());
    if v_fecha > public.hoy_ar() then
      raise exception 'La fecha de entrega no puede ser posterior a hoy' using errcode = '22023';
    end if;
    if v_fecha < v_salida then
      raise exception 'La fecha de entrega no puede ser antes de la salida' using errcode = '22023';
    end if;
    -- Patente o chasis: un solo mensaje con todos los autos que faltan (antes de tocar nada)
    perform public.exigir_identificacion_items(array(
      select id from public.items_viaje where viaje_id = p_viaje_id and not cancelado and fecha_entrega is null));
    update public.items_viaje set fecha_entrega = v_fecha
    where viaje_id = p_viaje_id and not cancelado and fecha_entrega is null;
  elsif p_desde = 'entregado' and p_hacia = 'en_viaje' then
    update public.items_viaje set fecha_entrega = null where viaje_id = p_viaje_id;
  elsif p_hacia = 'cancelado' then
    update public.items_viaje set cancelado = true where viaje_id = p_viaje_id;
  end if;

  update public.viajes set estado = p_hacia where id = p_viaje_id;
end;
$$;


-- -----------------------------------------------------------------------------
-- 4. Trigger de ítems: con for share, al cambiar fecha_entrega o vehiculo_id, y en INSERT por la API
-- -----------------------------------------------------------------------------
-- Definer: lee el vehículo aunque quien escribe no lo vea (la empresa es la misma: lo asegura
-- trg_blindar_item, que corre antes).
create or replace function public.exigir_identificacion_al_entregar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nombre text;
  v_ok     boolean;
begin
  if new.fecha_entrega is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    -- El seed y la demo cargan historia con autos entregados sin datos, conectados como dueño de
    -- la base. Por la API (PostgREST se conecta como authenticator, también dentro de funciones
    -- definer) un ítem nuevo ya entregado tiene que tener el auto identificado.
    if session_user <> 'authenticator' then
      return new;
    end if;
  -- Update: al entregar (vacía → fecha) o al cambiar el auto de un ítem entregado. Lo ya entregado
  -- sin datos (anterior a esta regla) sigue andando mientras no cambie de auto.
  elsif old.fecha_entrega is not null and new.vehiculo_id is not distinct from old.vehiculo_id then
    return new;
  end if;
  select nullif(trim(concat_ws(' ', ve.marca, ve.modelo)), ''), ve.dominio is not null or ve.vin is not null
    into v_nombre, v_ok
    from public.vehiculos ve
   where ve.id = new.vehiculo_id
     for share;
  if not coalesce(v_ok, false) then
    raise exception 'Cargá la patente o el N.º de chasis de % antes de entregarlo', coalesce(v_nombre, 'este auto')
      using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_identificacion_al_entregar on public.items_viaje;
create trigger trg_identificacion_al_entregar
  before insert or update of fecha_entrega, vehiculo_id on public.items_viaje
  for each row execute function public.exigir_identificacion_al_entregar();

-- Vehículos (UPDATE directo por la API o cualquier función): un auto con un ítem entregado no
-- queda sin patente ni chasis, y cambiar o borrar un dato ya cargado de un auto con una constancia
-- vigente pide motivo (identificar_auto lo pide y lo fija; el link del chofer solo completa vacíos).
create or replace function public.proteger_identificacion()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.dominio is null and new.vin is null and (old.dominio is not null or old.vin is not null)
     and exists (select 1 from public.items_viaje i
                  where i.vehiculo_id = new.id and not i.cancelado and i.fecha_entrega is not null) then
    raise exception 'Este auto ya se entregó: no puede quedar sin patente ni N.º de chasis. Corregí el dato en lugar de borrarlo'
      using errcode = '22023';
  end if;
  if ((old.dominio is not null and new.dominio is distinct from old.dominio)
      or (old.vin is not null and new.vin is distinct from old.vin))
     and coalesce(current_setting('rovirosa.motivo', true), '') = ''
     and exists (select 1
                   from public.items_viaje i
                   join public.constancia_items ci on ci.item_id = i.id
                   join public.constancias co on co.id = ci.constancia_id
                  where i.vehiculo_id = new.id and not ci.anulado and co.anulada_en is null) then
    raise exception 'Escribí el motivo: este auto ya tiene una constancia firmada' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_proteger_identificacion on public.vehiculos;
create trigger trg_proteger_identificacion
  before update of dominio, vin on public.vehiculos
  for each row execute function public.proteger_identificacion();

-- -----------------------------------------------------------------------------
-- 5. identificar_auto (copia completa de 20270116000000): un auto entregado no queda sin datos
-- -----------------------------------------------------------------------------
create or replace function public.identificar_auto(
  p_vehiculo_id uuid,
  p_dominio     text,
  p_chasis      text,
  p_motivo      text default null,
  p_version     text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  ve        public.vehiculos%rowtype;
  v_dominio text;
  v_chasis  text;
  v_motivo  text := nullif(trim(coalesce(p_motivo, '')), '');
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para editar autos' using errcode = '42501';
  end if;

  -- RLS: un auto de otra empresa no aparece, aunque se mande su id
  select * into ve from public.vehiculos where id = p_vehiculo_id for update;
  if not found then
    raise exception 'No se encontró el auto' using errcode = 'P0002';
  end if;
  if p_version is not null and p_version is distinct from public.version_identificacion(ve.dominio, ve.vin) then
    raise exception 'El auto cambió mientras lo editabas. Recargá la página' using errcode = 'P0001';
  end if;

  v_dominio := case when p_dominio is null then ve.dominio else public.patente_valida(p_dominio) end;
  v_chasis  := case when p_chasis  is null then ve.vin     else public.chasis_valido(p_chasis)  end;

  -- Un auto ya entregado (en un ítem no quitado) no puede quedar sin patente ni chasis
  if v_dominio is null and v_chasis is null and (ve.dominio is not null or ve.vin is not null)
     and exists (select 1 from public.items_viaje i
                  where i.vehiculo_id = ve.id and not i.cancelado and i.fecha_entrega is not null) then
    raise exception 'Este auto ya se entregó: no puede quedar sin patente ni N.º de chasis. Corregí el dato en lugar de borrarlo'
      using errcode = '22023';
  end if;

  if length(v_motivo) > 300 then
    raise exception 'El motivo es muy largo (hasta 300 letras)' using errcode = '22023';
  end if;
  -- Constancia firmada: cambiar o borrar lo que ya estaba pide motivo
  if v_motivo is null
     and ((ve.dominio is not null and v_dominio is distinct from ve.dominio)
          or (ve.vin is not null and v_chasis is distinct from ve.vin))
     and exists (select 1
                   from public.items_viaje i
                   join public.constancia_items ci on ci.item_id = i.id
                   join public.constancias co on co.id = ci.constancia_id
                  where i.vehiculo_id = ve.id and not ci.anulado and co.anulada_en is null) then
    raise exception 'Escribí el motivo: este auto ya tiene una constancia firmada' using errcode = '22023';
  end if;

  if v_dominio is distinct from ve.dominio or v_chasis is distinct from ve.vin then
    perform set_config('rovirosa.motivo', coalesce(v_motivo, ''), true);
    update public.vehiculos set dominio = v_dominio, vin = v_chasis where id = p_vehiculo_id;
    perform set_config('rovirosa.motivo', '', true);
  end if;

  return jsonb_build_object(
    'dominio', v_dominio,
    'chasis', v_chasis,
    'version', public.version_identificacion(v_dominio, v_chasis),
    'repetidos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', o.id,
               'marca', o.marca,
               'modelo', o.modelo,
               'cliente', c.nombre,
               'cliente_id', o.cliente_id,
               'patente', v_dominio is not null and o.dominio = v_dominio,
               'chasis', v_chasis is not null and o.vin = v_chasis)
             order by o.creado_en)
      from public.vehiculos o
      join public.clientes c on c.id = o.cliente_id
      where o.empresa_id = ve.empresa_id
        and o.id <> ve.id
        and ((v_dominio is not null and o.dominio = v_dominio) or (v_chasis is not null and o.vin = v_chasis))
    ), '[]'::jsonb)
  );
end;
$$;


-- -----------------------------------------------------------------------------
-- Permisos (se repiten: create or replace los conserva, pero así queda a la vista)
-- -----------------------------------------------------------------------------
revoke execute on function public.identificar_auto_link(text, uuid, text, text) from public;
grant  execute on function public.identificar_auto_link(text, uuid, text, text) to anon, authenticated;
revoke execute on function public.exigir_identificacion_items(uuid[]) from public, anon;
grant  execute on function public.exigir_identificacion_items(uuid[]) to authenticated;
revoke execute on function public.exigir_identificacion_al_entregar() from public, anon, authenticated;
revoke execute on function public.proteger_identificacion() from public, anon, authenticated;
revoke execute on function public.entregar_auto(uuid, date) from public, anon;
grant  execute on function public.entregar_auto(uuid, date) to authenticated;
revoke execute on function public.cambiar_estado_viaje(uuid, text, text, date) from public, anon;
grant  execute on function public.cambiar_estado_viaje(uuid, text, text, date) to authenticated;
revoke execute on function public.identificar_auto(uuid, text, text, text, text) from public, anon;
grant  execute on function public.identificar_auto(uuid, text, text, text, text) to authenticated;
