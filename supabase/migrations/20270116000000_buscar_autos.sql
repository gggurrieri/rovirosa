-- =============================================================================
-- TrakRoad · Buscar autos por patente o N.º de chasis
--   Rodrigo responde mensajes mientras maneja («¿dónde está el auto AB 123 CD?»): tiene que
--   encontrar el auto y sus viajes en segundos. Hoy ningún auto tiene patente ni chasis
--   (Nuevo viaje solo pedía marca y modelo), así que esta entrega suma cargarlos y buscarlos.
--
--   En la interfaz se dice «N.º de chasis», nunca «VIN». La columna de la base sigue
--   llamándose vehiculos.vin (no se renombra: la usan la exportación y las constancias);
--   en el JSON de las funciones nuevas la clave es "chasis".
--
--   1. normalizar_identificacion(): sin tildes, mayúsculas y solo A-Z y 0-9
--      ("áb-123 cd" → "AB123CD").
--   2. vehiculos: patente (dominio) de 5 a 10 caracteres y chasis (vin) de 1 a 25, siempre
--      guardados normalizados (CHECK: vale también para un UPDATE directo por la API).
--   3. Índices por empresa y patente / chasis (parciales: la mayoría de los autos no tiene).
--   4. vehiculos entra en la auditoría (no tenía trigger): corregir una patente queda registrado.
--   5. crear_viaje y editar_viaje (copiadas de 20261213000000_fecha_pedida.sql, con solo este
--      agregado) aceptan "vehiculo": {"dominio", "chasis"} opcionales en cada auto. Si se elige
--      un auto que ya existía y le faltaba la patente o el chasis, se completa (no se pisa). Un
--      auto "nuevo" con la patente o el chasis exactos de un auto que ya tiene ese cliente no
--      crea otro: se usa ese (y se completa lo que le falte).
--   6. identificar_auto(): carga, corrige o borra (cadena vacía) la patente y el chasis de un
--      auto, en cualquier estado del viaje, y avisa qué otros autos de la empresa ya los tienen.
--      null = no se toca. Con p_version, rechaza si otro lo cambió mientras se editaba. Si el
--      auto tiene una constancia firmada, cambiar o borrar un dato que ya estaba pide motivo.
--   7. buscar_autos(): con 2 o más caracteres, patente o chasis exactos; con 3 o más, además
--      los que los contienen. Todos sus viajes (también entregados, cerrados y cancelados) y la
--      constancia de entrega. Hasta 20 autos y "hay_mas" si hay más.
--   8. Constancia firmada fija: al registrarla se guarda una copia de la patente y el chasis de
--      cada auto en constancia_items (registrar_constancia_interna, copiada de
--      20270111000000_fechas_de_entrega.sql). constancia_publica (copiada de
--      20261218000000_fotos_y_ubicacion.sql) muestra esa copia; las constancias anteriores a
--      esta migración no la tienen y siguen leyendo vehiculos. El chasis sale enmascarado
--      («…392124», los últimos 6): el link de la constancia se puede reenviar.
-- Se puede volver a correr sin error.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Normalizar patente y chasis
-- -----------------------------------------------------------------------------
-- Igual que lib/identificacion-auto.ts: primero se sacan las tildes ("Á" → "A", "Ñ" → "N"),
-- después todo lo que no sea letra o número, y al final se pasa a mayúsculas (así "ß" o "ı"
-- no se convierten en letras comunes: upper() de la base no lo hace y JavaScript sí).
create or replace function public.normalizar_identificacion(p_texto text)
returns text
language sql
immutable
set search_path = public
as $$
  select nullif(upper(regexp_replace(
           translate(coalesce(p_texto, ''),
                     'ÁÀÂÄÃÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÑÇáàâäãéèêëíìîïóòôöõúùûüñç',
                     'AAAAAEEEEIIIIOOOOOUUUUNCaaaaaeeeeiiiiooooouuuunc'),
           '[^A-Za-z0-9]', '', 'g')), '')
$$;

-- Patente y chasis que llegan de la app: normalizados y con el largo permitido, o un error claro.
create or replace function public.patente_valida(p_texto text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v text := public.normalizar_identificacion(p_texto);
begin
  if v is not null and length(v) not between 5 and 10 then
    raise exception 'Revisá la patente: tiene que tener entre 5 y 10 letras y números' using errcode = '22023';
  end if;
  return v;
end;
$$;

create or replace function public.chasis_valido(p_texto text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v text := public.normalizar_identificacion(p_texto);
begin
  if v is not null and length(v) > 25 then
    raise exception 'Revisá el N.º de chasis: tiene que tener hasta 25 letras y números' using errcode = '22023';
  end if;
  return v;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. vehiculos en la auditoría (antes de normalizar: así ese cambio también queda)
-- -----------------------------------------------------------------------------
drop trigger if exists trg_aud_vehiculos on public.vehiculos;
create trigger trg_aud_vehiculos after insert or update on public.vehiculos
for each row execute function public.registrar_auditoria();

-- -----------------------------------------------------------------------------
-- 3. Datos que ya existían: normalizados (hoy no hay ninguno, por las dudas). Uno que después
--    de normalizar no tiene el largo permitido queda vacío; el valor original queda en la
--    auditoría con el motivo. Nada se pierde.
-- -----------------------------------------------------------------------------
select set_config('rovirosa.motivo', 'Patente o N.º de chasis normalizado (migración buscar autos)', false);
update public.vehiculos
set dominio = case when length(public.normalizar_identificacion(dominio)) between 5 and 10
                   then public.normalizar_identificacion(dominio) end,
    vin     = case when length(public.normalizar_identificacion(vin)) between 1 and 25
                   then public.normalizar_identificacion(vin) end
where dominio is distinct from (case when length(public.normalizar_identificacion(dominio)) between 5 and 10
                                     then public.normalizar_identificacion(dominio) end)
   or vin is distinct from (case when length(public.normalizar_identificacion(vin)) between 1 and 25
                                 then public.normalizar_identificacion(vin) end);
select set_config('rovirosa.motivo', '', false);

alter table public.vehiculos drop constraint if exists vehiculos_dominio_normalizado;
alter table public.vehiculos add constraint vehiculos_dominio_normalizado check (
  dominio is null or (dominio = public.normalizar_identificacion(dominio) and length(dominio) between 5 and 10)
);
alter table public.vehiculos drop constraint if exists vehiculos_vin_normalizado;
alter table public.vehiculos add constraint vehiculos_vin_normalizado check (
  vin is null or (vin = public.normalizar_identificacion(vin) and length(vin) between 1 and 25)
);
comment on column public.vehiculos.dominio is 'Patente, normalizada (mayúsculas, solo A-Z y 0-9, de 5 a 10). En la app se muestra con espacios: AB 123 CD.';
comment on column public.vehiculos.vin is 'N.º de chasis, normalizado (mayúsculas, solo A-Z y 0-9, de 1 a 25). En la interfaz se dice «N.º de chasis», nunca «VIN»; en el JSON de las funciones la clave es "chasis".';

-- -----------------------------------------------------------------------------
-- 4. Índices: patente o chasis exactos dentro de la empresa (los avisos de repetidos y la
--    búsqueda por patente completa). La búsqueda por parte del texto recorre los autos de la
--    empresa: con cientos de autos alcanza; si algún día son decenas de miles, pg_trgm.
-- -----------------------------------------------------------------------------
create index if not exists vehiculos_empresa_dominio on public.vehiculos (empresa_id, dominio) where dominio is not null;
create index if not exists vehiculos_empresa_vin on public.vehiculos (empresa_id, vin) where vin is not null;
-- Los viajes de un auto (buscar_autos): items_viaje no tenía índice por vehículo.
create index if not exists items_viaje_vehiculo on public.items_viaje (vehiculo_id) where vehiculo_id is not null;

-- -----------------------------------------------------------------------------
-- 5. crear_viaje y editar_viaje con patente y chasis opcionales
-- -----------------------------------------------------------------------------
-- El auto de ese cliente con esa patente o ese chasis exactos (null si no hay ninguno). Si lo
-- hay, le completa lo que le faltaba (nunca pisa lo que ya tenía). Invoker: RLS deja ver solo
-- los autos de la empresa.
create or replace function public.auto_del_cliente(p_cliente uuid, p_dominio text, p_chasis text)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid;
begin
  if p_dominio is null and p_chasis is null then
    return null;
  end if;
  select id into v_id from public.vehiculos
  where cliente_id = p_cliente
    and ((p_dominio is not null and dominio = p_dominio) or (p_chasis is not null and vin = p_chasis))
  order by (dominio = p_dominio) desc nulls last, creado_en
  limit 1;
  if v_id is not null then
    update public.vehiculos
    set dominio = coalesce(dominio, p_dominio), vin = coalesce(vin, p_chasis)
    where id = v_id
      and ((dominio is null and p_dominio is not null) or (vin is null and p_chasis is not null));
  end if;
  return v_id;
end;
$$;

create or replace function public.crear_viaje(
  p_id             uuid,
  p_fecha_salida   date,
  p_fecha_llegada  date,
  p_origen         text,
  p_destino        text,
  p_tarifa_id      uuid,
  p_moneda         text,
  p_unidad_id      uuid,
  p_chofer_id      uuid,
  p_notas          text,
  p_items          jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_numero     bigint;
  v_capacidad  int;
  v_item       jsonb;
  v_cliente    uuid;
  v_vehiculo   uuid;
  v_nuevos     jsonb := '{}'::jsonb;
  v_clave      text;
  v_marca      text;
  v_modelo     text;
  v_dominio    text;
  v_chasis     text;
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para cargar viajes' using errcode = '42501';
  end if;

  select numero into v_numero from public.viajes where id = p_id;
  if found then
    return jsonb_build_object('viaje_id', p_id, 'numero', v_numero, 'duplicado', true);
  end if;

  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Agregá al menos un auto' using errcode = '22023';
  end if;

  select capacidad_autos into v_capacidad from public.unidades where id = p_unidad_id and activa;
  if v_capacidad is null then
    raise exception 'La unidad no existe' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > v_capacidad then
    raise exception 'La unidad lleva hasta % autos', v_capacidad using errcode = '22023';
  end if;

  begin
    insert into public.viajes (id, fecha_salida, fecha_llegada_estimada, unidad_id, chofer_id,
                               origen, destino, tarifa_id, notas)
    values (p_id, p_fecha_salida, p_fecha_llegada, p_unidad_id, p_chofer_id,
            trim(p_origen), trim(p_destino), p_tarifa_id, nullif(trim(p_notas), ''))
    returning numero into v_numero;
  exception when unique_violation then
    select numero into v_numero from public.viajes where id = p_id;
    return jsonb_build_object('viaje_id', p_id, 'numero', v_numero, 'duplicado', true);
  end;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    -- Cliente: existente, o nuevo (uno solo por nombre dentro del viaje)
    if v_item ? 'cliente_id' then
      v_cliente := (v_item ->> 'cliente_id')::uuid;
    else
      v_clave := lower(trim(v_item -> 'cliente_nuevo' ->> 'nombre'));
      if v_clave is null or v_clave = '' then
        raise exception 'Falta el nombre del cliente nuevo' using errcode = '22023';
      end if;
      if v_nuevos ? v_clave then
        v_cliente := (v_nuevos ->> v_clave)::uuid;
      else
        insert into public.clientes (nombre, whatsapp)
        values (trim(v_item -> 'cliente_nuevo' ->> 'nombre'),
                nullif(trim(v_item -> 'cliente_nuevo' ->> 'whatsapp'), ''))
        returning id into v_cliente;
        v_nuevos := v_nuevos || jsonb_build_object(v_clave, v_cliente);
      end if;
    end if;

    -- Patente y N.º de chasis (opcionales)
    v_dominio := public.patente_valida(v_item -> 'vehiculo' ->> 'dominio');
    v_chasis  := public.chasis_valido(v_item -> 'vehiculo' ->> 'chasis');

    -- Vehículo: uno que ya trajo ese cliente, o uno nuevo
    if v_item ? 'vehiculo_id' then
      v_vehiculo := (v_item ->> 'vehiculo_id')::uuid;
      if not exists (select 1 from public.vehiculos where id = v_vehiculo and cliente_id = v_cliente) then
        raise exception 'El vehículo no es de ese cliente' using errcode = '22023';
      end if;
      -- Completa lo que le faltaba; lo que ya tenía no se pisa (para corregir: identificar_auto)
      update public.vehiculos
      set dominio = coalesce(dominio, v_dominio), vin = coalesce(vin, v_chasis)
      where id = v_vehiculo
        and ((dominio is null and v_dominio is not null) or (vin is null and v_chasis is not null));
    else
      v_marca  := nullif(trim(v_item -> 'vehiculo' ->> 'marca'), '');
      v_modelo := nullif(trim(v_item -> 'vehiculo' ->> 'modelo'), '');
      if v_marca is null or v_modelo is null then
        raise exception 'Falta la marca o el modelo de un auto' using errcode = '22023';
      end if;
      -- Un auto "nuevo" con la patente o el chasis de uno que ya tiene este cliente: es ese
      v_vehiculo := public.auto_del_cliente(v_cliente, v_dominio, v_chasis);
      if v_vehiculo is null then
        insert into public.vehiculos (cliente_id, marca, modelo, dominio, vin)
        values (v_cliente, v_marca, v_modelo, v_dominio, v_chasis)
        returning id into v_vehiculo;
      end if;
    end if;

    insert into public.items_viaje (viaje_id, cliente_id, vehiculo_id, precio_centavos, moneda, entrega_direccion,
                                    fecha_deseada, flexibilidad_dias)
    values (p_id, v_cliente, v_vehiculo, (v_item ->> 'precio_centavos')::bigint, coalesce(p_moneda, 'ARS'),
            public.texto_entrega(v_item ->> 'entrega'),
            public.fecha_pedida(v_item), public.flexibilidad_pedida(v_item));
  end loop;

  return jsonb_build_object('viaje_id', p_id, 'numero', v_numero, 'duplicado', false);
end;
$$;

create or replace function public.editar_viaje(
  p_viaje_id  uuid,
  p_version   text,
  p_cambios   jsonb,
  p_motivo    text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v          public.viajes%rowtype;
  d          jsonb := coalesce(p_cambios -> 'viaje', '{}'::jsonb);
  v_precios  jsonb := coalesce(p_cambios -> 'precios', '[]'::jsonb);
  v_quitar   jsonb := coalesce(p_cambios -> 'quitar', '[]'::jsonb);
  v_agregar  jsonb := coalesce(p_cambios -> 'agregar', '[]'::jsonb);
  v_entregas jsonb := coalesce(p_cambios -> 'entregas', '[]'::jsonb);
  v_pedidos  jsonb := coalesce(p_cambios -> 'pedidos', '[]'::jsonb);
  v_motivo   text := nullif(trim(coalesce(p_motivo, '')), '');
  v_campo    text;
  v_cambios  int := 0;
  v_elem     jsonb;
  v_salida   date;
  v_llegada  date;
  v_origen   text;
  v_destino  text;
  v_unidad   uuid;
  v_capacidad int;
  v_activos  int;
  v_moneda   text;
  v_nuevos   jsonb := '{}'::jsonb;
  v_clave    text;
  v_cliente  uuid;
  v_vehiculo uuid;
  v_item     uuid;
  v_dominio  text;
  v_chasis   text;
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para editar viajes' using errcode = '42501';
  end if;
  if jsonb_typeof(d) <> 'object' or jsonb_typeof(v_precios) <> 'array'
     or jsonb_typeof(v_quitar) <> 'array' or jsonb_typeof(v_agregar) <> 'array'
     or jsonb_typeof(v_entregas) <> 'array' or jsonb_typeof(v_pedidos) <> 'array' then
    raise exception 'No pudimos leer los cambios' using errcode = '22023';
  end if;

  select * into v from public.viajes where id = p_viaje_id for update;
  if not found then
    raise exception 'No se encontró el viaje' using errcode = 'P0002';
  end if;
  if public.version_viaje(p_viaje_id) is distinct from p_version then
    raise exception 'El viaje cambió mientras lo editabas. Recargá la página para ver los cambios' using errcode = 'P0001';
  end if;

  perform set_config('rovirosa.motivo', coalesce(v_motivo, ''), true);

  -- Qué se puede tocar en este estado
  for v_campo in select jsonb_object_keys(d)
  loop
    if not v_campo = any (public.campos_editables_viaje('programado')) then
      raise exception 'No pudimos leer los cambios' using errcode = '22023';
    end if;
    if not v_campo = any (public.campos_editables_viaje(v.estado)) then
      raise exception '%', public.mensaje_edicion_viaje(v.estado) using errcode = '22023';
    end if;
  end loop;
  if jsonb_array_length(v_precios) > 0 then
    if v.estado = 'cancelado' then
      raise exception '%', public.mensaje_edicion_viaje(v.estado) using errcode = '22023';
    end if;
    if v.estado in ('entregado', 'cerrado') and v_motivo is null then
      raise exception 'Escribí el motivo del cambio de precio' using errcode = '22023';
    end if;
  end if;
  if (jsonb_array_length(v_quitar) > 0 or jsonb_array_length(v_agregar) > 0)
     and v.estado not in ('programado', 'reprogramado') then
    raise exception 'Solo se agregan o quitan autos antes de que salga el viaje' using errcode = '22023';
  end if;

  -- Datos del viaje: se calculan los valores finales y se validan antes de guardar
  if d <> '{}'::jsonb then
    v_salida  := case when d ? 'fecha_salida'  then (d ->> 'fecha_salida')::date  else v.fecha_salida end;
    v_llegada := case when d ? 'fecha_llegada' then (d ->> 'fecha_llegada')::date else v.fecha_llegada_estimada end;
    v_origen  := case when d ? 'origen'  then trim(d ->> 'origen')  else v.origen end;
    v_destino := case when d ? 'destino' then trim(d ->> 'destino') else v.destino end;
    v_unidad  := case when d ? 'unidad_id' then (d ->> 'unidad_id')::uuid else v.unidad_id end;

    if v_salida is null then
      raise exception 'Revisá la fecha de salida' using errcode = '22023';
    end if;
    if v_llegada is not null and v_llegada < v_salida then
      raise exception 'La llegada no puede ser antes de la salida' using errcode = '22023';
    end if;
    if coalesce(v_origen, '') = '' or coalesce(v_destino, '') = '' then
      raise exception 'Escribí origen y destino' using errcode = '22023';
    end if;
    if lower(v_origen) = lower(v_destino) then
      raise exception 'El origen y el destino son iguales' using errcode = '22023';
    end if;
    if d ? 'unidad_id' and not exists (select 1 from public.unidades where id = v_unidad and activa) then
      raise exception 'Elegí la unidad' using errcode = '22023';
    end if;

    update public.viajes
    set fecha_salida           = v_salida,
        fecha_llegada_estimada = v_llegada,
        origen                 = v_origen,
        destino                = v_destino,
        tarifa_id              = case when v_origen = v.origen and v_destino = v.destino then tarifa_id end,
        unidad_id              = v_unidad,
        chofer_id              = case when d ? 'chofer_id' then (d ->> 'chofer_id')::uuid else chofer_id end,
        notas                  = case when d ? 'notas' then nullif(trim(d ->> 'notas'), '') else notas end
    where id = p_viaje_id;
    v_cambios := v_cambios + (select count(*) from jsonb_object_keys(d));
  end if;

  -- Precios
  for v_elem in select * from jsonb_array_elements(v_precios)
  loop
    if (v_elem ->> 'precio_centavos') is null or (v_elem ->> 'precio_centavos')::bigint < 0 then
      raise exception 'Revisá el precio' using errcode = '22023';
    end if;
    update public.items_viaje
    set precio_centavos = (v_elem ->> 'precio_centavos')::bigint
    where id = (v_elem ->> 'item_id')::uuid and viaje_id = p_viaje_id and not cancelado;
    if not found then
      raise exception 'El auto no es de este viaje' using errcode = '22023';
    end if;
    v_cambios := v_cambios + 1;
  end loop;

  -- Dónde se entrega cada auto: se puede corregir en cualquier momento, salvo en un viaje cancelado
  if jsonb_array_length(v_entregas) > 0 and v.estado = 'cancelado' then
    raise exception '%', public.mensaje_edicion_viaje(v.estado) using errcode = '22023';
  end if;
  for v_elem in select * from jsonb_array_elements(v_entregas)
  loop
    update public.items_viaje
    set entrega_direccion = public.texto_entrega(v_elem ->> 'entrega')
    where id = (v_elem ->> 'item_id')::uuid and viaje_id = p_viaje_id and not cancelado;
    if not found then
      raise exception 'El auto no es de este viaje' using errcode = '22023';
    end if;
    v_cambios := v_cambios + 1;
  end loop;

  -- Qué fecha pidió el cliente para cada auto: se puede corregir en cualquier momento, salvo en un viaje cancelado
  if jsonb_array_length(v_pedidos) > 0 and v.estado = 'cancelado' then
    raise exception '%', public.mensaje_edicion_viaje(v.estado) using errcode = '22023';
  end if;
  for v_elem in select * from jsonb_array_elements(v_pedidos)
  loop
    update public.items_viaje
    set fecha_deseada     = public.fecha_pedida(v_elem),
        flexibilidad_dias = public.flexibilidad_pedida(v_elem)
    where id = (v_elem ->> 'item_id')::uuid and viaje_id = p_viaje_id and not cancelado;
    if not found then
      raise exception 'El auto no es de este viaje' using errcode = '22023';
    end if;
    v_cambios := v_cambios + 1;
  end loop;

  -- Quitar autos (cancelados, no borrados). Cada elemento es el id del auto, o
  -- { "item_id": ..., "anticipo": "sena" | "a_favor" } si el auto tiene pagos.
  for v_elem in select * from jsonb_array_elements(v_quitar)
  loop
    v_item := case when jsonb_typeof(v_elem) = 'object' then (v_elem ->> 'item_id')::uuid else (v_elem #>> '{}')::uuid end;
    if not exists (select 1 from public.items_viaje where id = v_item and viaje_id = p_viaje_id and not cancelado) then
      raise exception 'El auto no es de este viaje' using errcode = '22023';
    end if;
    perform public.cancelar_item(v_item, case when jsonb_typeof(v_elem) = 'object' then v_elem ->> 'anticipo' end, v_motivo);
    v_cambios := v_cambios + 1;
  end loop;

  -- Agregar autos (igual que en crear_viaje)
  select moneda into v_moneda from public.items_viaje where viaje_id = p_viaje_id order by creado_en limit 1;
  for v_elem in select * from jsonb_array_elements(v_agregar)
  loop
    if v_elem ? 'cliente_id' then
      v_cliente := (v_elem ->> 'cliente_id')::uuid;
    else
      v_clave := lower(trim(v_elem -> 'cliente_nuevo' ->> 'nombre'));
      if v_clave is null or v_clave = '' then
        raise exception 'Falta el nombre del cliente nuevo' using errcode = '22023';
      end if;
      if v_nuevos ? v_clave then
        v_cliente := (v_nuevos ->> v_clave)::uuid;
      else
        insert into public.clientes (nombre, whatsapp)
        values (trim(v_elem -> 'cliente_nuevo' ->> 'nombre'), nullif(trim(v_elem -> 'cliente_nuevo' ->> 'whatsapp'), ''))
        returning id into v_cliente;
        v_nuevos := v_nuevos || jsonb_build_object(v_clave, v_cliente);
      end if;
    end if;

    -- Patente y N.º de chasis (opcionales)
    v_dominio := public.patente_valida(v_elem -> 'vehiculo' ->> 'dominio');
    v_chasis  := public.chasis_valido(v_elem -> 'vehiculo' ->> 'chasis');

    if v_elem ? 'vehiculo_id' then
      v_vehiculo := (v_elem ->> 'vehiculo_id')::uuid;
      if not exists (select 1 from public.vehiculos where id = v_vehiculo and cliente_id = v_cliente) then
        raise exception 'El vehículo no es de ese cliente' using errcode = '22023';
      end if;
      update public.vehiculos
      set dominio = coalesce(dominio, v_dominio), vin = coalesce(vin, v_chasis)
      where id = v_vehiculo
        and ((dominio is null and v_dominio is not null) or (vin is null and v_chasis is not null));
    else
      if nullif(trim(v_elem -> 'vehiculo' ->> 'marca'), '') is null or nullif(trim(v_elem -> 'vehiculo' ->> 'modelo'), '') is null then
        raise exception 'Falta la marca o el modelo de un auto' using errcode = '22023';
      end if;
      v_vehiculo := public.auto_del_cliente(v_cliente, v_dominio, v_chasis);
      if v_vehiculo is null then
        insert into public.vehiculos (cliente_id, marca, modelo, dominio, vin)
        values (v_cliente, trim(v_elem -> 'vehiculo' ->> 'marca'), trim(v_elem -> 'vehiculo' ->> 'modelo'), v_dominio, v_chasis)
        returning id into v_vehiculo;
      end if;
    end if;

    if (v_elem ->> 'precio_centavos') is null or (v_elem ->> 'precio_centavos')::bigint < 0 then
      raise exception 'Revisá el precio' using errcode = '22023';
    end if;
    insert into public.items_viaje (viaje_id, cliente_id, vehiculo_id, precio_centavos, moneda, entrega_direccion,
                                    fecha_deseada, flexibilidad_dias)
    values (p_viaje_id, v_cliente, v_vehiculo, (v_elem ->> 'precio_centavos')::bigint, coalesce(v_moneda, 'ARS'),
            public.texto_entrega(v_elem ->> 'entrega'),
            public.fecha_pedida(v_elem), public.flexibilidad_pedida(v_elem));
    v_cambios := v_cambios + 1;
  end loop;

  -- Capacidad de la unidad y al menos un auto
  if d ? 'unidad_id' or jsonb_array_length(v_quitar) > 0 or jsonb_array_length(v_agregar) > 0 then
    select u.capacidad_autos, u.nombre into v_capacidad, v_clave
    from public.unidades u join public.viajes vi on vi.unidad_id = u.id where vi.id = p_viaje_id;
    select count(*) into v_activos from public.items_viaje where viaje_id = p_viaje_id and not cancelado;
    if v_activos = 0 then
      raise exception 'El viaje tiene que tener al menos un auto' using errcode = '22023';
    end if;
    if v_capacidad is not null and v_activos > v_capacidad then
      raise exception '% lleva hasta % autos', v_clave, v_capacidad using errcode = '22023';
    end if;
  end if;

  return jsonb_build_object('cambios', v_cambios);
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Cargar, corregir o borrar la patente y el chasis de un auto
--    p_dominio / p_chasis: null = no se toca; texto = se guarda normalizado; "" (o solo
--    espacios y guiones) = se borra. En cualquier estado del viaje. Queda en la auditoría.
--    p_version: lo que vio la pantalla ("PATENTE|CHASIS", vacío si no había). Si el auto
--    cambió mientras se editaba, se rechaza (como version_viaje en editar_viaje).
--    p_motivo: obligatorio si el auto tiene una constancia firmada vigente y se cambia o se
--    borra un dato que ya estaba (completar uno vacío no lo pide). Queda en la auditoría.
--    Devuelve los OTROS autos de la empresa con la misma patente o chasis: la pantalla avisa,
--    no bloquea (puede ser el mismo auto cargado dos veces, o un error de tipeo).
-- -----------------------------------------------------------------------------
drop function if exists public.identificar_auto(uuid, text, text);

-- "PATENTE|CHASIS" del auto como lo guarda la base (la versión que manda la pantalla).
create or replace function public.version_identificacion(p_dominio text, p_vin text)
returns text
language sql
immutable
set search_path = public
as $$ select coalesce(p_dominio, '') || '|' || coalesce(p_vin, '') $$;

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
-- 7. Buscar autos por patente o N.º de chasis (dueño y administración)
--    Con 2 o más caracteres: patente o chasis exactos (hay chasis viejos muy cortos). Con 3 o
--    más, además los que los contienen ("123" encuentra AB 123 CD; "392124", el chasis que
--    termina así). Hasta 20 autos, primero el del viaje más reciente, cada uno con todos sus
--    viajes; "hay_mas" dice si quedaron otros afuera.
--    Devuelve { "autos": [...], "hay_mas": true | false }.
-- -----------------------------------------------------------------------------
drop function if exists public.buscar_autos(text);
create or replace function public.buscar_autos(p_texto text)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  t text := public.normalizar_identificacion(p_texto);
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para buscar autos' using errcode = '42501';
  end if;
  if t is null or length(t) < 2 then
    raise exception 'Escribí al menos 2 letras o números' using errcode = '22023';
  end if;

  return (
    with encontrados as (
      select ve.id, ve.marca, ve.modelo, ve.anio, ve.dominio, ve.vin, ve.cliente_id, ve.creado_en,
             (select max(vi.fecha_salida)
                from public.items_viaje i join public.viajes vi on vi.id = i.viaje_id
               where i.vehiculo_id = ve.id) as ultima_salida
      from public.vehiculos ve
      where ve.dominio = t or ve.vin = t
         or (length(t) >= 3 and (strpos(ve.dominio, t) > 0 or strpos(ve.vin, t) > 0))
      order by ultima_salida desc nulls last, ve.creado_en desc
      limit 21
    ), ordenados as (
      select e.*, row_number() over (order by e.ultima_salida desc nulls last, e.creado_en desc) as orden
      from encontrados e
    )
    select jsonb_build_object(
      'hay_mas', coalesce(bool_or(o.orden > 20), false),
      'autos', coalesce(jsonb_agg(jsonb_build_object(
             'id', o.id,
             'marca', o.marca,
             'modelo', o.modelo,
             'anio', o.anio,
             'dominio', o.dominio,
             'chasis', o.vin,
             'cliente', jsonb_build_object('id', c.id, 'nombre', c.nombre),
             'viajes', coalesce((
               select jsonb_agg(jsonb_build_object(
                        'viaje_id', vi.id,
                        'numero', vi.numero,
                        'fecha_salida', vi.fecha_salida,
                        'origen', vi.origen,
                        'destino', vi.destino,
                        'estado', vi.estado,
                        'item_id', i.id,
                        'cancelado', i.cancelado,
                        'fecha_entrega', i.fecha_entrega,
                        -- La constancia vigente del auto (una anulada no cuenta)
                        'constancia', (select co.numero
                                         from public.constancia_items ci
                                         join public.constancias co on co.id = ci.constancia_id
                                        where ci.item_id = i.id and not ci.anulado and co.anulada_en is null
                                        order by co.numero desc
                                        limit 1))
                      order by vi.fecha_salida desc, vi.numero desc)
               from public.items_viaje i
               join public.viajes vi on vi.id = i.viaje_id
               where i.vehiculo_id = o.id
             ), '[]'::jsonb))
           order by o.orden) filter (where o.orden <= 20), '[]'::jsonb))
    from ordenados o
    join public.clientes c on c.id = o.cliente_id
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. Constancia firmada fija: copia de la patente y el chasis de cada auto al firmar
--    identificacion_firmada distingue "se firmó sin patente" (null fijo) de las constancias
--    anteriores a esta migración (false: siguen leyendo vehiculos, como hasta ahora).
--    constancia_items solo se escribe con las funciones (sin permisos de insert/update).
-- -----------------------------------------------------------------------------
alter table public.constancia_items add column if not exists identificacion_firmada boolean not null default false;
alter table public.constancia_items add column if not exists dominio_firmado text;
alter table public.constancia_items add column if not exists vin_firmado text;
comment on column public.constancia_items.dominio_firmado is 'Patente del auto al firmar la constancia (copia fija: corregir la patente después no cambia el documento).';
comment on column public.constancia_items.vin_firmado is 'N.º de chasis del auto al firmar la constancia (copia fija). La constancia lo muestra enmascarado.';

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
  -- Con una copia fija de la patente y el chasis de cada auto (lo que se firmó)
  insert into public.constancia_items (constancia_id, item_id, empresa_id, identificacion_firmada, dominio_firmado, vin_firmado)
  select v_id, s.x, v_viaje.empresa_id, true, ve.dominio, ve.vin
  from (select distinct unnest(p_items) x) s
  join public.items_viaje i on i.id = s.x
  left join public.vehiculos ve on ve.id = i.vehiculo_id;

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

-- La constancia: patente y chasis de la copia firmada (o de vehiculos, si es anterior a esta
-- migración). El chasis, enmascarado: solo los últimos 6 («…392124»); el completo se ve en
-- el detalle del viaje y en Buscar auto, con usuario.
create or replace function public.constancia_publica(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'numero', co.numero,
    'empresa', e.nombre,
    'cuit', e.cuit,
    'fecha', co.fecha,
    'entregado_en', co.entregado_en,
    'viaje', v.numero,
    'origen', v.origen,
    'destino', v.destino,
    'unidad', (select nombre from public.unidades where id = v.unidad_id),
    'chofer', (select nombre from public.choferes where id = v.chofer_id),
    'cliente', c.nombre,
    'receptor_nombre', co.receptor_nombre,
    'receptor_dni', co.receptor_dni,
    'observaciones', co.observaciones,
    'firma', co.firma,
    'anulada', co.anulada_en is not null,
    'autos', (select jsonb_agg(jsonb_build_object(
                'vehiculo', nullif(trim(concat_ws(' ', ve.marca, ve.modelo, ve.anio::text)), ''),
                'dominio', idf.dominio,
                'vin', case when idf.vin is not null then '…' || right(idf.vin, 6) end,
                'entrega', v.destino,
                'retirado_en', (select r.registrado_en from public.registros_auto r where r.item_id = i.id and r.momento = 'retiro'),
                'fotos', (select coalesce(jsonb_agg(jsonb_build_object('momento', r.momento, 'angulo', f.angulo, 'nota', f.nota, 'ruta', f.ruta)
                                                    order by r.momento desc, f.creada_en), '[]'::jsonb)
                          from public.registros_auto r join public.fotos_auto f on f.registro_id = r.id
                          where r.item_id = i.id and (r.momento = 'retiro' or r.constancia_id = co.id)))
                order by i.creado_en)
              from public.constancia_items ci
              join public.items_viaje i on i.id = ci.item_id
              left join public.vehiculos ve on ve.id = i.vehiculo_id
              cross join lateral (
                select case when ci.identificacion_firmada then ci.dominio_firmado else ve.dominio end as dominio,
                       case when ci.identificacion_firmada then ci.vin_firmado else ve.vin end as vin
              ) idf
              where ci.constancia_id = co.id))
  from public.constancias co
  join public.empresas e on e.id = co.empresa_id
  join public.viajes v on v.id = co.viaje_id
  join public.clientes c on c.id = co.cliente_id
  where co.token = p_token and co.token_anulado_en is null and co.token_vence >= public.hoy_ar()
$$;

-- -----------------------------------------------------------------------------
-- 9. Permisos (crear_viaje, editar_viaje y constancia_publica conservan los suyos)
-- -----------------------------------------------------------------------------
revoke execute on function public.registrar_constancia_interna(uuid, uuid[], text, text, text, text, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.normalizar_identificacion(text) from public, anon;
revoke execute on function public.patente_valida(text) from public, anon;
revoke execute on function public.chasis_valido(text) from public, anon;
revoke execute on function public.version_identificacion(text, text) from public, anon;
revoke execute on function public.auto_del_cliente(uuid, text, text) from public, anon;
revoke execute on function public.identificar_auto(uuid, text, text, text, text) from public, anon;
revoke execute on function public.buscar_autos(text) from public, anon;
grant  execute on function public.normalizar_identificacion(text) to authenticated;
grant  execute on function public.patente_valida(text) to authenticated;
grant  execute on function public.chasis_valido(text) to authenticated;
grant  execute on function public.version_identificacion(text, text) to authenticated;
grant  execute on function public.auto_del_cliente(uuid, text, text) to authenticated;
grant  execute on function public.identificar_auto(uuid, text, text, text, text) to authenticated;
grant  execute on function public.buscar_autos(text) to authenticated;
