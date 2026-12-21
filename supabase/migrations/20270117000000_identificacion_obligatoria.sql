-- =============================================================================
-- TrakRoad · Entrega 1b: cada auto con patente o N.º de chasis
--   Hoy se pueden cargar autos sin patente ni chasis, y así se entregaron autos de alto valor
--   sin poder identificarlos en la constancia. Desde esta migración:
--
--   1. crear_viaje y editar_viaje (copiadas de 20270116000000_buscar_autos.sql, con solo este
--      agregado) rechazan un auto sin patente ni chasis, salvo que la pantalla mande
--      "identificar_despues": true (el checkbox «Lo completo después»). El flag no se guarda:
--      que un auto está pendiente se calcula siempre (autos_sin_identificar).
--   2. Toda entrega exige patente o chasis:
--      - registrar_constancia_interna (copiada de 20270116000000_buscar_autos.sql) lo controla
--        con un mensaje que nombra los autos, antes de tocar el viaje.
--      - Un trigger en items_viaje rechaza que fecha_entrega pase de vacía a una fecha si el auto
--        no tiene patente ni chasis (entrega sin firma, de a uno o todos, y cualquier UPDATE por
--        la API). Solo mira esa transición: los autos ya entregados sin datos no se tocan.
--   3. identificar_auto_link(): el chofer, con su link, completa la patente o el chasis de un auto
--      de su viaje. Solo completa lo vacío (nunca pisa: si la oficina ya lo cargó, devuelve
--      ya_cargado y lo que quedó). Avisa si se repite en otro auto de la empresa (solo un sí o
--      no: el chofer no ve datos de otros clientes).
--   4. autos_para_entregar (copiada de 20261218000000_fotos_y_ubicacion.sql) suma "chasis"
--      enmascarado (…234567: el link se puede reenviar) e "identificado". autos_para_entregar_app
--      (copiada de 20261210000000_constancias.sql) devuelve el chasis completo (con usuario).
--   5. autos_sin_identificar(): los autos pendientes (no cancelados, sin entregar, en viajes
--      programados, reprogramados, en retiro o en viaje) agrupados por viaje, para el aviso de
--      Inicio y el filtro de Viajes.
-- Se puede volver a correr sin error.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. crear_viaje y editar_viaje: patente o chasis obligatorios (o «Lo completo después»)
-- -----------------------------------------------------------------------------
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
  v_despues    boolean;
  v_nombre     text;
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

    -- Patente y N.º de chasis: uno de los dos, o «Lo completo después» (solo el JSON true; no se guarda)
    v_dominio := public.patente_valida(v_item -> 'vehiculo' ->> 'dominio');
    v_chasis  := public.chasis_valido(v_item -> 'vehiculo' ->> 'chasis');
    v_despues := coalesce((v_item -> 'identificar_despues') = 'true'::jsonb, false);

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
      if not v_despues then
        select concat_ws(' ', marca, modelo) into v_nombre
        from public.vehiculos where id = v_vehiculo and dominio is null and vin is null;
        if found then
          raise exception 'Falta la patente o el N.º de chasis del %. Cargá uno de los dos o marcá «Lo completo después»', v_nombre using errcode = '22023';
        end if;
      end if;
    else
      v_marca  := nullif(trim(v_item -> 'vehiculo' ->> 'marca'), '');
      v_modelo := nullif(trim(v_item -> 'vehiculo' ->> 'modelo'), '');
      if v_marca is null or v_modelo is null then
        raise exception 'Falta la marca o el modelo de un auto' using errcode = '22023';
      end if;
      if v_dominio is null and v_chasis is null and not v_despues then
        raise exception 'Falta la patente o el N.º de chasis del % %. Cargá uno de los dos o marcá «Lo completo después»', v_marca, v_modelo using errcode = '22023';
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
  v_despues  boolean;
  v_nombre   text;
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

    -- Patente y N.º de chasis: uno de los dos, o «Lo completo después» (solo el JSON true; no se guarda)
    v_dominio := public.patente_valida(v_elem -> 'vehiculo' ->> 'dominio');
    v_chasis  := public.chasis_valido(v_elem -> 'vehiculo' ->> 'chasis');
    v_despues := coalesce((v_elem -> 'identificar_despues') = 'true'::jsonb, false);

    if v_elem ? 'vehiculo_id' then
      v_vehiculo := (v_elem ->> 'vehiculo_id')::uuid;
      if not exists (select 1 from public.vehiculos where id = v_vehiculo and cliente_id = v_cliente) then
        raise exception 'El vehículo no es de ese cliente' using errcode = '22023';
      end if;
      update public.vehiculos
      set dominio = coalesce(dominio, v_dominio), vin = coalesce(vin, v_chasis)
      where id = v_vehiculo
        and ((dominio is null and v_dominio is not null) or (vin is null and v_chasis is not null));
      if not v_despues then
        select concat_ws(' ', marca, modelo) into v_nombre
        from public.vehiculos where id = v_vehiculo and dominio is null and vin is null;
        if found then
          raise exception 'Falta la patente o el N.º de chasis del %. Cargá uno de los dos o marcá «Lo completo después»', v_nombre using errcode = '22023';
        end if;
      end if;
    else
      if nullif(trim(v_elem -> 'vehiculo' ->> 'marca'), '') is null or nullif(trim(v_elem -> 'vehiculo' ->> 'modelo'), '') is null then
        raise exception 'Falta la marca o el modelo de un auto' using errcode = '22023';
      end if;
      if v_dominio is null and v_chasis is null and not v_despues then
        raise exception 'Falta la patente o el N.º de chasis del % %. Cargá uno de los dos o marcá «Lo completo después»',
          trim(v_elem -> 'vehiculo' ->> 'marca'), trim(v_elem -> 'vehiculo' ->> 'modelo') using errcode = '22023';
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
-- 2. Toda entrega exige patente o chasis
-- -----------------------------------------------------------------------------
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
  v_faltan    text;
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

  -- Patente o chasis de cada auto, antes de tocar el viaje. «for share»: mientras se registra,
  -- nadie puede borrar el dato que se va a copiar a la constancia (orden: viaje → vehículo).
  perform 1 from public.vehiculos
   where id in (select vehiculo_id from public.items_viaje where id = any(p_items)) for share;
  select string_agg(coalesce(nullif(trim(concat_ws(' ', ve.marca, ve.modelo)), ''), 'un auto'), ', ' order by i.creado_en)
    into v_faltan
    from public.items_viaje i
    left join public.vehiculos ve on ve.id = i.vehiculo_id
   where i.id = any(p_items) and (ve.id is null or (ve.dominio is null and ve.vin is null));
  if v_faltan is not null then
    raise exception 'Cargá la patente o el N.º de chasis de % antes de registrar la entrega', v_faltan using errcode = '22023';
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

-- Entrega sin firma (de a un auto o todos) o un UPDATE directo por la API: cuando fecha_entrega
-- pasa de vacía a una fecha, el auto tiene que tener patente o chasis. Solo esa transición: los
-- autos ya entregados sin datos (anteriores a esta migración) siguen funcionando. Definer: lee
-- el vehículo aunque quien entrega no lo vea (la empresa es la misma: lo asegura trg_blindar_item).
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
  if old.fecha_entrega is null and new.fecha_entrega is not null then
    select nullif(trim(concat_ws(' ', ve.marca, ve.modelo)), ''), ve.dominio is not null or ve.vin is not null
      into v_nombre, v_ok
      from public.vehiculos ve
     where ve.id = new.vehiculo_id;
    if not coalesce(v_ok, false) then
      raise exception 'Cargá la patente o el N.º de chasis de % antes de entregarlo', coalesce(v_nombre, 'este auto')
        using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_identificacion_al_entregar on public.items_viaje;
create trigger trg_identificacion_al_entregar
  before update of fecha_entrega on public.items_viaje
  for each row execute function public.exigir_identificacion_al_entregar();

-- -----------------------------------------------------------------------------
-- 3. El chofer completa la patente o el chasis con su link (sin usuario)
--    Solo completa lo vacío; si la oficina ya lo había cargado con otro valor, no lo pisa y
--    devuelve ya_cargado con lo que quedó. El mismo valor no hace nada (ni auditoría).
--    Devuelve {dominio, chasis (enmascarado), identificado, repetido, ya_cargado,
--    ya_cargado_patente, ya_cargado_chasis}: nunca nombres de clientes, ids de otros autos ni
--    precios (repetido es solo sí o no).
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
  v_nuevo_d  text;
  v_nuevo_c  text;
  v_ya_d     boolean;
  v_ya_c     boolean;
  v_repetido boolean := false;
begin
  select * into v_link from public.viaje_de_link(p_token);
  if v_link.id is null then
    raise exception 'El link del viaje venció o fue anulado. Pedile uno nuevo a la oficina' using errcode = '42501';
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

  v_ya_d := v_dominio is not null and ve.dominio is not null and ve.dominio <> v_dominio;
  v_ya_c := v_chasis is not null and ve.vin is not null and ve.vin <> v_chasis;
  v_nuevo_d := case when ve.dominio is null then v_dominio end;
  v_nuevo_c := case when ve.vin is null then v_chasis end;

  if v_nuevo_d is not null or v_nuevo_c is not null then
    perform set_config('rovirosa.motivo', 'Cargado por el chofer en el link', true);
    update public.vehiculos
       set dominio = coalesce(dominio, v_nuevo_d), vin = coalesce(vin, v_nuevo_c)
     where id = ve.id
    returning * into ve;
    perform set_config('rovirosa.motivo', '', true);
    -- ¿Otro auto de la empresa ya tiene lo que se acaba de cargar? (solo sí o no)
    v_repetido := exists (
      select 1 from public.vehiculos o
       where o.empresa_id = ve.empresa_id and o.id <> ve.id
         and ((v_nuevo_d is not null and o.dominio = v_nuevo_d) or (v_nuevo_c is not null and o.vin = v_nuevo_c)));
  end if;

  return jsonb_build_object(
    'dominio', ve.dominio,
    'chasis', case when ve.vin is not null then '…' || right(ve.vin, 6) end,
    'identificado', ve.dominio is not null or ve.vin is not null,
    'repetido', v_repetido,
    'ya_cargado', v_ya_d or v_ya_c,
    'ya_cargado_patente', v_ya_d,
    'ya_cargado_chasis', v_ya_c);
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Lo que ve el chofer: chasis enmascarado e "identificado" (el resto, igual que antes)
-- -----------------------------------------------------------------------------
create or replace function public.autos_para_entregar(p_viaje_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'item_id', i.id,
           'cliente_id', i.cliente_id,
           'cliente', c.nombre,
           'vehiculo', nullif(trim(concat_ws(' ', ve.marca, ve.modelo, ve.anio::text)), ''),
           'dominio', ve.dominio,
           -- El link se puede reenviar: el chasis, solo los últimos 6 («…234567»)
           'chasis', case when ve.vin is not null then '…' || right(ve.vin, 6) end,
           'identificado', ve.dominio is not null or ve.vin is not null,
           'entrega', case when i.fecha_entrega is null then coalesce(public.texto_entrega(i.entrega_direccion), v.destino) else v.destino end,
           'contacto', case when i.fecha_entrega is null then i.entrega_contacto end,
           'entregado', i.fecha_entrega is not null,
           'constancia', (select co.numero from public.constancia_items ci join public.constancias co on co.id = ci.constancia_id
                          where ci.item_id = i.id and not ci.anulado),
           'retirado_en', (select r.registrado_en from public.registros_auto r where r.item_id = i.id and r.momento = 'retiro'),
           -- Fotos subidas y sin confirmar (para retomar si se cortó): solo momento y ángulo
           'fotos', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'momento', f.momento, 'angulo', f.angulo) order by f.creada_en), '[]'::jsonb)
                     from public.fotos_auto f where f.item_id = i.id and f.registro_id is null and f.subida_en is not null))
         order by c.nombre, i.creado_en), '[]'::jsonb)
  from public.items_viaje i
  join public.viajes v on v.id = i.viaje_id
  join public.clientes c on c.id = i.cliente_id
  left join public.vehiculos ve on ve.id = i.vehiculo_id
  where i.viaje_id = p_viaje_id and not i.cancelado
$$;

-- En la app (con usuario de la empresa) el chasis va completo: se compara con la plaquita.
create or replace function public.autos_para_entregar_app(p_viaje_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.puedo_editar() or not exists (select 1 from public.viajes where id = p_viaje_id and empresa_id = public.mi_empresa()) then
    return null;
  end if;
  return (
    select coalesce(jsonb_agg(a.auto || jsonb_build_object('chasis', ve.vin) order by a.orden), '[]'::jsonb)
    from jsonb_array_elements(public.autos_para_entregar(p_viaje_id)) with ordinality as a(auto, orden)
    left join public.items_viaje i on i.id = (a.auto ->> 'item_id')::uuid
    left join public.vehiculos ve on ve.id = i.vehiculo_id
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Autos pendientes de identificar (aviso de Inicio y filtro de Viajes)
--    Pendiente: sin patente ni chasis (o sin ficha), no cancelado, sin entregar y en un viaje
--    programado, reprogramado, en retiro o en viaje. Los ya entregados no cuentan.
--    Devuelve { total, viajes: [{viaje_id, numero, fecha_salida, estado, autos}] } ordenado por
--    salida; total cuenta todos los autos aunque los viajes se corten en p_limite (hasta 200).
-- -----------------------------------------------------------------------------
create or replace function public.autos_sin_identificar(p_limite int default 50)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para ver los autos' using errcode = '42501';
  end if;
  return (
    with pendientes as (
      select i.viaje_id, count(*)::int as autos
        from public.items_viaje i
        join public.viajes v on v.id = i.viaje_id
        left join public.vehiculos ve on ve.id = i.vehiculo_id
       where not i.cancelado
         and i.fecha_entrega is null
         and v.estado in ('programado', 'reprogramado', 'en_retiro', 'en_viaje')
         and (ve.id is null or (ve.dominio is null and ve.vin is null))
       group by i.viaje_id
    ), primeros as (
      select v.id, v.numero, v.fecha_salida, v.estado, p.autos
        from pendientes p join public.viajes v on v.id = p.viaje_id
       order by v.fecha_salida, v.numero
       limit least(greatest(coalesce(p_limite, 50), 1), 200)
    )
    select jsonb_build_object(
      'total', coalesce((select sum(autos) from pendientes), 0),
      'viajes', coalesce((select jsonb_agg(jsonb_build_object(
                  'viaje_id', id, 'numero', numero, 'fecha_salida', fecha_salida, 'estado', estado, 'autos', autos)
                  order by fecha_salida, numero) from primeros), '[]'::jsonb))
  );
end;
$$;

-- Los autos por entregar de cada viaje (autos_sin_identificar, el aviso del detalle)
create index if not exists items_viaje_por_entregar on public.items_viaje (viaje_id)
  where not cancelado and fecha_entrega is null;

-- -----------------------------------------------------------------------------
-- 6. Permisos (crear_viaje y editar_viaje conservan los suyos)
-- -----------------------------------------------------------------------------
revoke execute on function public.registrar_constancia_interna(uuid, uuid[], text, text, text, text, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.exigir_identificacion_al_entregar() from public, anon, authenticated;
revoke execute on function public.autos_para_entregar(uuid) from public, anon, authenticated;
revoke execute on function public.autos_para_entregar_app(uuid) from public, anon;
grant  execute on function public.autos_para_entregar_app(uuid) to authenticated;
revoke execute on function public.identificar_auto_link(text, uuid, text, text) from public;
grant  execute on function public.identificar_auto_link(text, uuid, text, text) to anon, authenticated;
revoke execute on function public.autos_sin_identificar(int) from public, anon;
grant  execute on function public.autos_sin_identificar(int) to authenticated;
