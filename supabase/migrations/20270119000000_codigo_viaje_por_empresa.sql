-- =============================================================================
-- TrakRoad · Código de viaje por empresa (V-0001)
--   Hasta acá viajes.numero era una identidad GLOBAL: cada transportista veía saltos en su
--   numeración y, por la diferencia, cuántos viajes cargaban las demás. Desde esta migración:
--
--   1. viajes.numero es el número propio de cada empresa, sin saltos y desde 1. En la app se
--      muestra como código «V-0012» (lib/formato.ts codigoViaje; en la base codigo_viaje()).
--   2. Los viajes existentes se renumeran por empresa respetando el orden de carga (el número
--      viejo). El número global de antes queda en viajes.numero_anterior (solo lectura) para
--      reconocer documentos ya enviados («#187»): Buscar lo encuentra.
--   3. trg_numerar_viaje (before insert) asigna max()+1 de la empresa con un bloqueo por empresa
--      (pg_advisory_xact_lock, el mismo patrón que los recibos): sin duplicados ni saltos, porque
--      un rollback devuelve el número. Lo que mande el cliente en numero o numero_anterior se ignora.
--      Solo el dueño de la base (seed, soporte, restauración) carga en cualquier empresa; desde
--      la app, solo en la propia y con permiso de edición.
--   4. trg_proteger_numero_viaje: ni numero ni numero_anterior se cambian por UPDATE.
--   5. Notificaciones sin mandar: los números viejos guardados en sus datos («Mañana sale el
--      viaje #187») pasan al nuevo; si alguno no se puede traducir, la notificación vence.
--   6. Funciones copiadas completas desde su última versión:
--      - crear_viaje (20270117000000): si el INSERT choca por otro motivo que el id repetido,
--        da un error genérico (antes devolvía numero null sin cargar nada; tampoco nombra la
--        clave: no confirma que existe un viaje ajeno con ese id).
--      - guardar_unidad (20261214000000): el mensaje nombra el viaje con su código.
--      - detalle_recibo (20261220000000): suma viaje_codigo. Los recibos ya emitidos no se tocan
--        (blindar_recibo): la app muestra su «Viaje #n» tal cual estaba.
--      - buscar_viajes (20261202000000): el texto reconoce V-12, v12, V-0012, #12 y 12, exacto
--        contra el número (antes: parte del número como texto); #12 y 12 también contra el número
--        de antes (numero_anterior), como Buscar.
-- Backups anteriores a esta migración: ver docs/backups.md (se restauran sin renumerar).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Columnas y renumeración
-- -----------------------------------------------------------------------------
alter table public.viajes add column if not exists numero_anterior bigint;

do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'viajes' and column_name = 'numero' and is_identity = 'YES') then
    alter table public.viajes alter column numero drop identity;
    -- La auditoría registra el motivo (una fila por viaje)
    perform set_config('rovirosa.motivo', 'Numeración por empresa (V-0001)', true);
    -- Una sola vez: el orden de carga es el número global de antes
    update public.viajes v set numero_anterior = v.numero, numero = r.nuevo
    from (select id, row_number() over (partition by empresa_id order by numero) as nuevo from public.viajes) r
    where r.id = v.id;

    -- Notificaciones todavía sin mandar con números guardados en sus datos (proximo_viaje y
    -- viaje_agregado: datos.viajes[].numero; por las dudas también datos.entregas[].viaje, aunque
    -- auto_entregado y pago_recibido se arman al mandar desde refs). El número viejo era global,
    -- así que (empresa, numero_anterior) da un solo viaje. Si alguno no se traduce, vence (nada se borra).
    with pendientes as (
      select n.id, n.empresa_id, n.datos
      from public.notificaciones n
      where n.enviado_en is null and (jsonb_typeof(n.datos -> 'viajes') = 'array' or jsonb_typeof(n.datos -> 'entregas') = 'array')
    ), traducidas as (
      select p.id,
        case when jsonb_typeof(p.datos -> 'viajes') = 'array' then (
          select jsonb_agg(case when v.numero is null then e else e || jsonb_build_object('numero', v.numero) end order by o)
          from jsonb_array_elements(p.datos -> 'viajes') with ordinality x(e, o)
          left join public.viajes v on v.empresa_id = p.empresa_id and (e ->> 'numero') ~ '^\d{1,18}$'
                                    and v.numero_anterior = (e ->> 'numero')::bigint) end as viajes,
        case when jsonb_typeof(p.datos -> 'entregas') = 'array' then (
          select jsonb_agg(case when v.numero is null then e else e || jsonb_build_object('viaje', v.numero) end order by o)
          from jsonb_array_elements(p.datos -> 'entregas') with ordinality x(e, o)
          left join public.viajes v on v.empresa_id = p.empresa_id and (e ->> 'viaje') ~ '^\d{1,18}$'
                                    and v.numero_anterior = (e ->> 'viaje')::bigint) end as entregas,
        -- Todo elemento con número tiene que encontrar su viaje
        not exists (
          select 1 from jsonb_array_elements(coalesce(p.datos -> 'viajes', '[]')) e
          where e ? 'numero' and not exists (select 1 from public.viajes v where v.empresa_id = p.empresa_id
                                               and (e ->> 'numero') ~ '^\d{1,18}$' and v.numero_anterior = (e ->> 'numero')::bigint))
        and not exists (
          select 1 from jsonb_array_elements(coalesce(p.datos -> 'entregas', '[]')) e
          where e ? 'viaje' and not exists (select 1 from public.viajes v where v.empresa_id = p.empresa_id
                                              and (e ->> 'viaje') ~ '^\d{1,18}$' and v.numero_anterior = (e ->> 'viaje')::bigint)) as completa
      from pendientes p
    )
    update public.notificaciones n
    set datos = case when t.completa
                     then n.datos || coalesce(jsonb_build_object('viajes', t.viajes), '{}') || coalesce(jsonb_build_object('entregas', t.entregas), '{}')
                     else n.datos end,
        vence_en = case when t.completa then n.vence_en else least(n.vence_en, now()) end
    from traducidas t
    where t.id = n.id;
  end if;
end;
$$;

alter table public.viajes alter column numero set not null;
alter table public.viajes drop constraint if exists viajes_numero_positivo;
alter table public.viajes add constraint viajes_numero_positivo check (numero > 0);
alter table public.viajes drop constraint if exists viajes_empresa_numero;
alter table public.viajes add constraint viajes_empresa_numero unique (empresa_id, numero);
create index if not exists viajes_numero_anterior on public.viajes (empresa_id, numero_anterior) where numero_anterior is not null;

comment on column public.viajes.numero is 'Número del viaje dentro de su empresa (1, 2, 3… sin saltos). Lo asigna trg_numerar_viaje y no se cambia. En la app: código V-0012.';
comment on column public.viajes.numero_anterior is 'Número global que tenía el viaje antes de 20270119 (numeración compartida entre empresas). Solo lectura; null en los viajes nuevos. Sirve para reconocer documentos viejos («#187»); la app no lo muestra en salidas públicas, pero los recibos emitidos antes conservan su texto congelado, que puede tener ese número global.';

-- -----------------------------------------------------------------------------
-- 2. Código para mostrar: V-0012 (más de 4 cifras, sin cortar: V-10000)
-- -----------------------------------------------------------------------------
create or replace function public.codigo_viaje(p_numero bigint)
returns text
language sql
immutable
set search_path = public
as $$
  select case when p_numero is null then null
              else 'V-' || case when p_numero < 10000 then lpad(p_numero::text, 4, '0') else p_numero::text end end
$$;

-- -----------------------------------------------------------------------------
-- 3. Numerar al insertar (por empresa, con bloqueo) y no dejar cambiar el número
-- -----------------------------------------------------------------------------
create or replace function public.numerar_viaje()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  -- Dueño de la base conectado como tal y sin SET ROLE (seed, soporte, restauración, migraciones).
  -- security definer cambia current_user pero no el ajuste «role»: la app (PostgREST conecta como
  -- authenticator y hace SET ROLE) nunca cae acá, y tampoco un superusuario que hizo SET ROLE.
  v_servidor boolean := session_user in ('postgres', 'supabase_admin')
                        and coalesce(current_setting('role', true), 'none') in ('none', 'postgres', 'supabase_admin');
begin
  -- Todo otro rol: solo en su empresa y con permiso de edición, ANTES de tomar el bloqueo
  -- (si no, alguien podría trabar la numeración de otra empresa).
  if not v_servidor then
    if new.empresa_id is distinct from public.mi_empresa() then
      raise exception 'No podés cargar viajes de otra empresa' using errcode = '42501';
    end if;
    if not coalesce(public.puedo_editar(), false) then
      raise exception 'No tenés permiso para cargar viajes' using errcode = '42501';
    end if;
  end if;
  -- Un número por vez en cada empresa (hasta el final de la transacción: un rollback lo devuelve)
  perform pg_advisory_xact_lock(hashtextextended('viaje:' || new.empresa_id::text, 0));
  select coalesce(max(numero), 0) + 1 into new.numero from public.viajes where empresa_id = new.empresa_id;
  new.numero_anterior := null;
  return new;
end;
$$;

drop trigger if exists trg_numerar_viaje on public.viajes;
create trigger trg_numerar_viaje before insert on public.viajes
for each row execute function public.numerar_viaje();

create or replace function public.proteger_numero_viaje()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.numero is distinct from old.numero or new.numero_anterior is distinct from old.numero_anterior then
    raise exception 'El número de viaje no se cambia' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_proteger_numero_viaje on public.viajes;
-- Sin lista de columnas: corre en todo UPDATE (una lista se puede esquivar desde otro trigger)
create trigger trg_proteger_numero_viaje before update on public.viajes
for each row execute function public.proteger_numero_viaje();

revoke execute on function public.numerar_viaje() from public, anon, authenticated;
revoke execute on function public.proteger_numero_viaje() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. crear_viaje: un choque que no es el id repetido sigue como error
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
    -- Solo el id repetido (el mismo pedido dos veces) es un duplicado. Otro choque (un id que es de
    -- un viaje de otra empresa, o el número) da un error genérico, sin nombrar la clave.
    select numero into v_numero from public.viajes where id = p_id;
    if not found then
      raise exception 'No pudimos guardar el viaje. Probá de nuevo' using errcode = '23505';
    end if;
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

-- -----------------------------------------------------------------------------
-- 5. guardar_unidad: el aviso nombra el viaje con su código
-- -----------------------------------------------------------------------------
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
      raise exception 'El viaje % lleva % autos: la capacidad no puede ser menor', public.codigo_viaje(v_viaje.numero), v_viaje.autos using errcode = '22023';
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

-- -----------------------------------------------------------------------------
-- 6. detalle_recibo: suma viaje_codigo (los recibos ya emitidos quedan como estaban)
-- -----------------------------------------------------------------------------
create or replace function public.detalle_recibo(p_pago_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'fecha', p.fecha,
    'cliente', c.nombre,
    'monto_centavos', p.monto_centavos,
    'moneda', p.moneda,
    'medio', p.medio,
    'aplicaciones', coalesce((
      select jsonb_agg(jsonb_build_object(
               'viaje', v.numero,
               'viaje_codigo', public.codigo_viaje(v.numero),
               'origen', case when i.fecha_entrega is not null or v.estado in ('entregado', 'cerrado') then v.origen end,
               'destino', case when i.fecha_entrega is not null or v.estado in ('entregado', 'cerrado') then v.destino end,
               'vehiculo', nullif(trim(concat_ws(' ', ve.marca, ve.modelo, ve.anio::text)), ''),
               'monto_centavos', a.monto_centavos) order by v.numero, a.creado_en)
      from public.aplicaciones_pago a
      join public.items_viaje i on i.id = a.item_id
      join public.viajes v on v.id = i.viaje_id
      left join public.vehiculos ve on ve.id = i.vehiculo_id
      where a.pago_id = p.id and a.desaplicado_en is null), '[]'::jsonb),
    'a_favor_centavos', p.monto_centavos - coalesce((
      select sum(a.monto_centavos) from public.aplicaciones_pago a
      where a.pago_id = p.id and a.desaplicado_en is null), 0))
  from public.pagos p
  join public.clientes c on c.id = p.cliente_id
  where p.id = p_pago_id
$$;

-- -----------------------------------------------------------------------------
-- 7. buscar_viajes: el texto reconoce el código (V-12, v12, V-0012, #12, 12), exacto
-- -----------------------------------------------------------------------------
create or replace function public.buscar_viajes(p_filtros jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_filtros    jsonb := coalesce(p_filtros, '{}'::jsonb);
  v_estados    text[] := array(select jsonb_array_elements_text(coalesce(v_filtros -> 'estados', '[]'::jsonb)));
  v_cobro      text := nullif(v_filtros ->> 'cobro', '');
  v_desde      date := nullif(v_filtros ->> 'desde', '')::date;
  v_hasta      date := nullif(v_filtros ->> 'hasta', '')::date;
  v_unidad     uuid := nullif(v_filtros ->> 'unidad', '')::uuid;
  v_cliente    uuid := nullif(v_filtros ->> 'cliente', '')::uuid;
  v_texto      text := nullif(trim(v_filtros ->> 'texto'), '');
  -- El código del viaje (V-12, v12, V-0012, #12, «Viaje #12» o solo 12): se compara exacto con el número
  v_numero     bigint := nullif((regexp_match(coalesce(v_filtros ->> 'texto', ''),
                          '^\s*(?:viaje\s*)?(?:v\s*-?\s*|#\s*)?0*(\d{1,9})\s*$', 'i'))[1], '')::bigint;
  -- Sin «V» (#12 o 12) también vale el número de antes de la numeración por empresa
  v_anterior   boolean := coalesce(v_filtros ->> 'texto', '') !~* '^\s*(viaje\s*)?v\s*-?\s*\d';
  v_por_pagina int := least(greatest(coalesce(nullif(v_filtros ->> 'por_pagina', '')::int, 50), 1), 5000);
  v_pagina     int := greatest(coalesce(nullif(v_filtros ->> 'pagina', '')::int, 1), 1);
  v_dir        text := case when lower(coalesce(v_filtros ->> 'dir', 'desc')) = 'asc' then 'asc' else 'desc' end;
  v_orden      text;
  v_resultado  jsonb;
begin
  -- Solo columnas conocidas: el orden nunca arma SQL con texto del usuario.
  v_orden := case coalesce(v_filtros ->> 'orden', 'fecha_salida')
    when 'numero'    then 'numero'
    when 'ruta'      then 'origen %1$s, destino'
    when 'unidad'    then 'unidad'
    when 'autos'     then 'autos'
    when 'estado'    then 'estado'
    when 'facturado' then 'facturado_ars'
    when 'saldo'     then 'saldo_ars'
    else 'fecha_salida'
  end;
  v_orden := format(v_orden || ' %1$s nulls last, numero %1$s', v_dir);

  if v_desde is not null and v_hasta is not null and v_desde > v_hasta then
    select v_hasta, v_desde into v_desde, v_hasta;
  end if;
  if v_texto is not null then
    v_texto := '%' || replace(replace(replace(v_texto, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  execute format($q$
    with autos as (
      select s.viaje_id, s.cliente_id, s.cliente_nombre, s.moneda, s.precio_centavos,
             s.cobrado_centavos, s.saldo_centavos, s.estado_cobro, s.vencido, s.fecha_entrega
      from public.v_items_saldo s
      where $6 is null or s.cliente_id = $6
    ),
    viajes_con_totales as (
      select
        v.id, v.numero, v.numero_anterior, v.fecha_salida, v.origen, v.destino, v.estado,
        u.nombre as unidad, ch.nombre as chofer,
        count(a.viaje_id) filter (where a.estado_cobro <> 'cancelado')::int as autos,
        count(a.viaje_id) filter (where a.estado_cobro <> 'cancelado' and a.fecha_entrega is not null)::int as entregados,
        string_agg(distinct a.cliente_nombre, ', ') as clientes,
        coalesce(sum(a.precio_centavos) filter (where a.estado_cobro <> 'cancelado' and a.moneda = 'ARS'), 0) as facturado_ars,
        coalesce(sum(greatest(a.saldo_centavos, 0)) filter (where a.estado_cobro <> 'cancelado' and a.moneda = 'ARS'), 0) as saldo_ars,
        coalesce(sum(a.precio_centavos) filter (where a.estado_cobro <> 'cancelado' and a.moneda = 'USD'), 0) as facturado_usd,
        coalesce(sum(greatest(a.saldo_centavos, 0)) filter (where a.estado_cobro <> 'cancelado' and a.moneda = 'USD'), 0) as saldo_usd,
        coalesce(bool_or(a.vencido), false) as vencido,
        coalesce(sum(a.cobrado_centavos) filter (where a.estado_cobro <> 'cancelado'), 0) as cobrado
      from public.viajes v
      left join public.unidades u  on u.id = v.unidad_id
      left join public.choferes ch on ch.id = v.chofer_id
      left join autos a on a.viaje_id = v.id
      where (cardinality($1::text[]) = 0 or v.estado = any($1))
        and ($3::date is null or v.fecha_salida >= $3)
        and ($4::date is null or v.fecha_salida <= $4)
        and ($5::uuid is null or v.unidad_id = $5)
      group by v.id, u.nombre, ch.nombre
      having $6::uuid is null or count(a.viaje_id) > 0
    ),
    con_cobro as (
      select *,
        case
          when estado = 'cancelado' then 'cancelado'
          when autos = 0 then 'sin_autos'
          when saldo_ars + saldo_usd = 0 then 'pagado'
          when vencido then 'vencido'
          when cobrado > 0 then 'parcial'
          else 'pendiente'
        end as cobro
      from viajes_con_totales
    ),
    filtradas as (
      select * from con_cobro
      where ($2::text is null
             or ($2 = 'con_saldo' and saldo_ars + saldo_usd > 0)
             or ($2 = 'vencidos'  and vencido and saldo_ars + saldo_usd > 0)
             or ($2 = 'pagados'   and cobro = 'pagado'))
        and ($7::text is null
             or numero = $10 or ($11 and numero_anterior = $10) or origen ilike $7 or destino ilike $7
             or clientes ilike $7 or unidad ilike $7 or chofer ilike $7)
    ),
    pagina as (
      select row_number() over (order by %s) as fila, *
      from filtradas
    )
    select jsonb_build_object(
      'total', (select count(*) from filtradas),
      'totales', (select jsonb_build_object(
          'facturado_ars', coalesce(sum(facturado_ars) filter (where estado <> 'cancelado'), 0),
          'saldo_ars',     coalesce(sum(saldo_ars)     filter (where estado <> 'cancelado'), 0),
          'facturado_usd', coalesce(sum(facturado_usd) filter (where estado <> 'cancelado'), 0),
          'saldo_usd',     coalesce(sum(saldo_usd)     filter (where estado <> 'cancelado'), 0))
        from filtradas),
      'filas', coalesce((
        select jsonb_agg(
                 jsonb_build_object(
                   'id', id, 'numero', numero, 'fecha_salida', fecha_salida, 'origen', origen,
                   'destino', destino, 'estado', estado, 'cobro', cobro, 'unidad', unidad,
                   'chofer', chofer, 'autos', autos, 'entregados', entregados, 'clientes', clientes,
                   'facturado_ars', facturado_ars, 'saldo_ars', saldo_ars,
                   'facturado_usd', facturado_usd, 'saldo_usd', saldo_usd)
                 order by fila)
        from pagina
        where fila > $8 and fila <= $8 + $9
      ), '[]'::jsonb)
    )
  $q$, v_orden)
  into v_resultado
  using v_estados, v_cobro, v_desde, v_hasta, v_unidad, v_cliente, v_texto,
        (v_pagina - 1) * v_por_pagina, v_por_pagina, v_numero, v_anterior;

  return v_resultado;
end;
$$;
