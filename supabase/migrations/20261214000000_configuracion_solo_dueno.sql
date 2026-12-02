-- =============================================================================
-- TrakRoad · Configuración solo para el dueño (especificación, roles)
--   El administrativo ve "todo menos configuración y márgenes". Hasta acá podía
--   cambiar tarifas, unidades, choferes y los datos de la empresa.
--   1. guardar_tarifa, guardar_unidad, guardar_chofer, guardar_empresa e
--      importar_tarifas exigen el rol dueño (copiadas de 20261203000000_configuracion.sql;
--      solo cambia el control de permiso).
--   2. Las tablas también: insertar o cambiar choferes, unidades, tarifas y
--      tarifas_consumo pide dueño (RLS), así un UPDATE directo por la API no lo saltea.
--      El administrativo las sigue LEYENDO: las necesita para cargar viajes.
--   Se puede volver a correr sin error.
-- =============================================================================

create or replace function public.guardar_tarifa(
  p_id uuid, p_origen text, p_destino text, p_km int, p_precio_centavos bigint, p_moneda text, p_activa boolean
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid := p_id;
begin
  if public.mi_rol() is distinct from 'dueno' then
    raise exception 'Solo el dueño puede cambiar la configuración' using errcode = '42501';
  end if;
  if nullif(trim(coalesce(p_origen, '')), '') is null or nullif(trim(coalesce(p_destino, '')), '') is null then
    raise exception 'Escribí origen y destino' using errcode = '22023';
  end if;
  if public.normalizar_texto(p_origen) = public.normalizar_texto(p_destino) then
    raise exception 'El origen y el destino son iguales' using errcode = '22023';
  end if;
  if coalesce(p_km, 0) <= 0 then
    raise exception 'Los km tienen que ser más que cero' using errcode = '22023';
  end if;
  if coalesce(p_precio_centavos, -1) < 0 then
    raise exception 'Revisá el precio' using errcode = '22023';
  end if;
  if coalesce(p_moneda, '') not in ('ARS', 'USD') then
    raise exception 'Elegí la moneda' using errcode = '22023';
  end if;

  begin
    if v_id is null then
      insert into public.tarifas (origen, destino, km, precio_base_centavos, moneda, activa)
      values (trim(p_origen), trim(p_destino), p_km, p_precio_centavos, p_moneda, coalesce(p_activa, true))
      returning id into v_id;
    else
      update public.tarifas
      set origen = trim(p_origen), destino = trim(p_destino), km = p_km, precio_base_centavos = p_precio_centavos,
          moneda = p_moneda, activa = coalesce(p_activa, true)
      where id = v_id;
      if not found then
        raise exception 'No se encontró la tarifa' using errcode = 'P0002';
      end if;
    end if;
  exception when unique_violation then
    raise exception 'Ya hay una tarifa de % a % (puede estar desactivada)', trim(p_origen), trim(p_destino) using errcode = '22023';
  end;
  return v_id;
end;
$$;

create or replace function public.guardar_unidad(
  p_id uuid, p_nombre text, p_patente text, p_tipo text, p_capacidad int, p_chofer_habitual_id uuid, p_activa boolean
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid := p_id;
  v_viaje record;
begin
  if public.mi_rol() is distinct from 'dueno' then
    raise exception 'Solo el dueño puede cambiar la configuración' using errcode = '42501';
  end if;
  if nullif(trim(coalesce(p_nombre, '')), '') is null then
    raise exception 'Escribí el nombre de la unidad' using errcode = '22023';
  end if;
  if coalesce(p_tipo, '') not in ('mosquito', 'camioneta_carro', 'otro') then
    raise exception 'Elegí el tipo de unidad' using errcode = '22023';
  end if;
  if coalesce(p_capacidad, 0) <= 0 then
    raise exception 'La capacidad tiene que ser de al menos 1 auto' using errcode = '22023';
  end if;
  if p_chofer_habitual_id is not null and not exists (select 1 from public.choferes where id = p_chofer_habitual_id and activo) then
    raise exception 'El chofer habitual no existe o está desactivado' using errcode = '22023';
  end if;

  if v_id is not null then
    -- No achicar la unidad por debajo de un viaje que todavía no salió.
    select v.numero, count(*) as autos into v_viaje
    from public.viajes v join public.items_viaje i on i.viaje_id = v.id and not i.cancelado
    where v.unidad_id = v_id and v.estado in ('programado', 'reprogramado', 'en_retiro')
    group by v.id, v.numero
    having count(*) > p_capacidad
    order by count(*) desc
    limit 1;
    if found then
      raise exception 'El viaje #% lleva % autos: la capacidad no puede ser menor', v_viaje.numero, v_viaje.autos using errcode = '22023';
    end if;
  end if;

  begin
    if v_id is null then
      insert into public.unidades (nombre, patente, tipo, capacidad_autos, chofer_habitual_id, activa)
      values (trim(p_nombre), nullif(upper(trim(coalesce(p_patente, ''))), ''), p_tipo, p_capacidad, p_chofer_habitual_id, coalesce(p_activa, true))
      returning id into v_id;
    else
      update public.unidades
      set nombre = trim(p_nombre), patente = nullif(upper(trim(coalesce(p_patente, ''))), ''), tipo = p_tipo,
          capacidad_autos = p_capacidad, chofer_habitual_id = p_chofer_habitual_id, activa = coalesce(p_activa, true)
      where id = v_id;
      if not found then
        raise exception 'No se encontró la unidad' using errcode = 'P0002';
      end if;
    end if;
  exception when unique_violation then
    raise exception 'Ya hay una unidad que se llama %', trim(p_nombre) using errcode = '22023';
  end;
  return v_id;
end;
$$;

create or replace function public.guardar_chofer(p_id uuid, p_nombre text, p_telefono text, p_activo boolean)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid := p_id;
begin
  if public.mi_rol() is distinct from 'dueno' then
    raise exception 'Solo el dueño puede cambiar la configuración' using errcode = '42501';
  end if;
  if nullif(trim(coalesce(p_nombre, '')), '') is null then
    raise exception 'Escribí el nombre del chofer' using errcode = '22023';
  end if;
  begin
    if v_id is null then
      insert into public.choferes (nombre, telefono, activo)
      values (trim(p_nombre), nullif(trim(coalesce(p_telefono, '')), ''), coalesce(p_activo, true))
      returning id into v_id;
    else
      update public.choferes
      set nombre = trim(p_nombre), telefono = nullif(trim(coalesce(p_telefono, '')), ''), activo = coalesce(p_activo, true)
      where id = v_id;
      if not found then
        raise exception 'No se encontró el chofer' using errcode = 'P0002';
      end if;
    end if;
  exception when unique_violation then
    raise exception 'Ya hay un chofer que se llama %', trim(p_nombre) using errcode = '22023';
  end;
  -- Un chofer desactivado deja de ser el habitual de su unidad.
  if not coalesce(p_activo, true) then
    update public.unidades set chofer_habitual_id = null where chofer_habitual_id = v_id;
  end if;
  return v_id;
end;
$$;

create or replace function public.guardar_empresa(p_nombre text, p_cuit text, p_dias_vencimiento int)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.mi_rol() is distinct from 'dueno' then
    raise exception 'Solo el dueño puede cambiar la configuración' using errcode = '42501';
  end if;
  if nullif(trim(coalesce(p_nombre, '')), '') is null then
    raise exception 'Escribí el nombre de la empresa' using errcode = '22023';
  end if;
  if p_dias_vencimiento is null or p_dias_vencimiento < 0 or p_dias_vencimiento > 180 then
    raise exception 'Los días para vencer van de 0 a 180' using errcode = '22023';
  end if;
  update public.empresas
  set nombre = trim(p_nombre), cuit = nullif(trim(coalesce(p_cuit, '')), ''), dias_vencimiento = p_dias_vencimiento
  where id = public.mi_empresa();
end;
$$;

create or replace function public.importar_tarifas(p_filas jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_fila    jsonb;
  v_n       int := 0;
  v_id      uuid;
  v_creadas int := 0;
  v_actualizadas int := 0;
begin
  if public.mi_rol() is distinct from 'dueno' then
    raise exception 'Solo el dueño puede cambiar la configuración' using errcode = '42501';
  end if;
  if jsonb_typeof(p_filas) is distinct from 'array' or jsonb_array_length(p_filas) = 0 then
    raise exception 'No hay tarifas para importar' using errcode = '22023';
  end if;
  if jsonb_array_length(p_filas) > 500 then
    raise exception 'Se importan hasta 500 tarifas por vez' using errcode = '22023';
  end if;

  for v_fila in select * from jsonb_array_elements(p_filas)
  loop
    v_n := v_n + 1;
    select id into v_id from public.tarifas
    where public.normalizar_texto(origen) = public.normalizar_texto(v_fila ->> 'origen')
      and public.normalizar_texto(destino) = public.normalizar_texto(v_fila ->> 'destino');
    begin
      perform public.guardar_tarifa(v_id, v_fila ->> 'origen', v_fila ->> 'destino', (v_fila ->> 'km')::int,
                                    (v_fila ->> 'precio_centavos')::bigint, coalesce(v_fila ->> 'moneda', 'ARS'), true);
    exception when others then
      raise exception 'Fila %: %', v_n, sqlerrm using errcode = '22023';
    end;
    if v_id is null then v_creadas := v_creadas + 1; else v_actualizadas := v_actualizadas + 1; end if;
  end loop;
  return jsonb_build_object('creadas', v_creadas, 'actualizadas', v_actualizadas);
end;
$$;

-- -----------------------------------------------------------------------------
-- RLS: escribir la configuración es del dueño; leerla, de dueño y administrativo
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['choferes', 'unidades', 'tarifas', 'tarifas_consumo']
  loop
    execute format('drop policy if exists %1$s_insert on public.%1$I', t);
    execute format('drop policy if exists %1$s_update on public.%1$I', t);
    execute format(
      'create policy %1$s_insert on public.%1$I for insert to authenticated
         with check (empresa_id = public.mi_empresa() and public.mi_rol() = ''dueno'')', t);
    execute format(
      'create policy %1$s_update on public.%1$I for update to authenticated
         using (empresa_id = public.mi_empresa() and public.mi_rol() = ''dueno'')
         with check (empresa_id = public.mi_empresa())', t);
  end loop;
end;
$$;
