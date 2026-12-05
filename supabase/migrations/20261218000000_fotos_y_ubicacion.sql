-- =============================================================================
-- TrakRoad · Constancia completa: fotos guiadas y ubicación al retirar y al entregar
--   1. empresas.fotos_obligatorias: si está prendido (por defecto), el chofer no puede
--      confirmar un retiro ni una entrega con el link sin las fotos de frente, trasera y tablero.
--   2. registros_auto: cada retiro o entrega de un auto, con la hora y la ubicación del celular
--      (o sin ubicación, si el chofer no dio permiso). Se toma solo en ese momento.
--   3. fotos_auto: cada foto (frente, trasera, laterales, tablero, daños con nota) de un auto en
--      el retiro o la entrega. El archivo va a Storage (bucket privado "fotos-autos", una carpeta
--      por empresa). Lo sube el servidor de la app (el chofer no tiene usuario), después de que
--      la base valida el link y reserva la ruta. Una foto cuenta recién cuando el archivo existe.
--   4. RPCs del link del chofer: preparar y confirmar cada foto, retirar con fotos y ubicación,
--      y entregar con firma, fotos y ubicación. La constancia para el cliente suma las fotos
--      (sin la ubicación: el link se puede reenviar y la ubicación es la dirección de entrega).
-- Nada se borra. Se puede volver a correr sin error.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Ajuste por empresa
-- -----------------------------------------------------------------------------
alter table public.empresas add column if not exists fotos_obligatorias boolean not null default true;

create or replace function public.guardar_fotos_obligatorias(p_valor boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.mi_rol() is distinct from 'dueno' then
    raise exception 'Solo el dueño cambia este ajuste' using errcode = '42501';
  end if;
  update public.empresas set fotos_obligatorias = coalesce(p_valor, true) where id = public.mi_empresa();
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Retiros y entregas de cada auto (hora y ubicación)
-- -----------------------------------------------------------------------------
create table if not exists public.registros_auto (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresas (id),
  viaje_id       uuid not null references public.viajes (id),
  item_id        uuid not null references public.items_viaje (id),
  momento        text not null check (momento in ('retiro', 'entrega')),
  constancia_id  uuid references public.constancias (id),
  -- Ubicación del celular al confirmar (5 decimales ≈ 1 metro). Null: sin permiso o sin GPS.
  lat            numeric(8, 5) check (lat between -90 and 90),
  lng            numeric(8, 5) check (lng between -180 and 180),
  precision_m    int check (precision_m between 0 and 100000),
  registrado_en  timestamptz not null default now(),
  link_id        uuid references public.links_entrega (id),
  registrado_por uuid,
  check ((lat is null) = (lng is null)),
  check (lat is not null or precision_m is null),
  check ((link_id is null) <> (registrado_por is null)),
  check ((momento = 'entrega') = (constancia_id is not null))
);
-- Un auto se retira una sola vez
create unique index if not exists registros_auto_un_retiro on public.registros_auto (item_id) where momento = 'retiro';
create index if not exists registros_auto_viaje on public.registros_auto (viaje_id);

-- -----------------------------------------------------------------------------
-- 3. Fotos
-- -----------------------------------------------------------------------------
create table if not exists public.fotos_auto (
  id           uuid primary key,  -- la genera el celular: reintentar no duplica
  empresa_id   uuid not null references public.empresas (id),
  viaje_id     uuid not null references public.viajes (id),
  item_id      uuid not null references public.items_viaje (id),
  momento      text not null check (momento in ('retiro', 'entrega')),
  angulo       text not null check (angulo in ('frente', 'trasera', 'lateral_izq', 'lateral_der', 'tablero', 'dano')),
  nota         text check (length(nota) between 1 and 200 and nota !~ '[\x01-\x1f\x7f-\x9f]'),
  ruta         text not null unique,
  bytes        int not null check (bytes between 2000 and 1000000),
  creada_en    timestamptz not null default now(),
  subida_en    timestamptz,
  -- Null mientras el retiro o la entrega no se confirmó ("sueltas")
  registro_id  uuid references public.registros_auto (id),
  link_id      uuid references public.links_entrega (id),
  check (ruta = empresa_id || '/' || viaje_id || '/' || item_id || '/' || id || '.jpg'),
  check (registro_id is null or subida_en is not null)
);
create index if not exists fotos_auto_item on public.fotos_auto (item_id, momento);
create index if not exists fotos_auto_registro on public.fotos_auto (registro_id);

alter table public.registros_auto enable row level security;
alter table public.fotos_auto enable row level security;
drop policy if exists registros_auto_select on public.registros_auto;
create policy registros_auto_select on public.registros_auto for select to authenticated
  using (empresa_id = public.mi_empresa() and public.puedo_editar());
drop policy if exists fotos_auto_select on public.fotos_auto;
create policy fotos_auto_select on public.fotos_auto for select to authenticated
  using (empresa_id = public.mi_empresa() and public.puedo_editar());
-- Sin políticas de escritura: solo con las funciones de abajo.
revoke all on public.registros_auto, public.fotos_auto from anon;
revoke insert, update, delete, truncate on public.registros_auto, public.fotos_auto from authenticated;

drop trigger if exists trg_aud_registros_auto on public.registros_auto;
create trigger trg_aud_registros_auto after insert or update on public.registros_auto
for each row execute function public.registrar_auditoria();

-- Storage: privado, solo JPEG (el celular achica cada foto antes de mandarla), hasta 1 MB.
-- Lo lee la oficina de su empresa; nadie sube directo (lo hace el servidor con su clave).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-autos', 'fotos-autos', false, 1000000, array['image/jpeg'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists fotos_autos_select on storage.objects;
create policy fotos_autos_select on storage.objects for select to authenticated
  using (bucket_id = 'fotos-autos'
         and (storage.foldername(name))[1] = public.mi_empresa()::text
         and public.puedo_editar());

-- -----------------------------------------------------------------------------
-- 4. Funciones internas (no se exponen)
-- -----------------------------------------------------------------------------
-- ¿Faltan fotos obligatorias de este auto en este momento? Devuelve los ángulos que faltan.
create or replace function public.fotos_que_faltan(p_item uuid, p_momento text)
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(a order by o), '{}')
  from unnest(array['frente', 'trasera', 'tablero']) with ordinality x(a, o)
  where not exists (select 1 from public.fotos_auto f
                    where f.item_id = p_item and f.momento = p_momento and f.angulo = x.a
                      and f.subida_en is not null and f.registro_id is null)
$$;

create or replace function public.nombre_angulo(p_angulo text)
returns text
language sql
immutable
as $$
  select case p_angulo when 'frente' then 'frente' when 'trasera' then 'trasera' when 'tablero' then 'tablero'
    when 'lateral_izq' then 'lateral izquierdo' when 'lateral_der' then 'lateral derecho' else 'daño' end
$$;

-- Si la empresa pide fotos y falta alguna, frena con un mensaje claro.
create or replace function public.exigir_fotos(p_empresa uuid, p_item uuid, p_momento text)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_faltan text[];
  v_auto text;
begin
  if not (select fotos_obligatorias from public.empresas where id = p_empresa) then
    return;
  end if;
  v_faltan := public.fotos_que_faltan(p_item, p_momento);
  if cardinality(v_faltan) > 0 then
    select coalesce(nullif(trim(concat_ws(' ', ve.marca, ve.modelo)), ''), 'el auto') into v_auto
    from public.items_viaje i left join public.vehiculos ve on ve.id = i.vehiculo_id where i.id = p_item;
    raise exception 'Faltan fotos de % (%)', v_auto,
      (select string_agg(public.nombre_angulo(a), ', ') from unnest(v_faltan) a) using errcode = '22023';
  end if;
end;
$$;

-- Ubicación válida o nada (un celular puede mandar cualquier cosa)
create or replace function public.ubicacion_valida(p_lat numeric, p_lng numeric, p_precision int)
returns boolean
language sql
immutable
as $$
  select p_lat is not null and p_lng is not null and p_lat between -90 and 90 and p_lng between -180 and 180
    and (p_precision is null or p_precision between 0 and 100000)
$$;

-- -----------------------------------------------------------------------------
-- 5. Fotos con el link del chofer
-- -----------------------------------------------------------------------------
-- Paso 1: valida y reserva la ruta en Storage. Reintentar con el mismo id devuelve la misma ruta.
create or replace function public.preparar_foto_link(
  p_token text, p_id uuid, p_item uuid, p_momento text, p_angulo text, p_nota text, p_bytes int)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link  public.links_entrega%rowtype;
  v_item  public.items_viaje%rowtype;
  v_foto  public.fotos_auto%rowtype;
  v_nota  text := nullif(regexp_replace(trim(coalesce(p_nota, '')), '\s+', ' ', 'g'), '');
begin
  select * into v_link from public.viaje_de_link(p_token);
  if v_link.id is null then
    raise exception 'El link del viaje venció o fue anulado. Pedile uno nuevo a la oficina' using errcode = '42501';
  end if;
  if p_id is null then
    raise exception 'Falta el identificador de la foto' using errcode = '22023';
  end if;

  select * into v_foto from public.fotos_auto where id = p_id;
  if found then
    if v_foto.link_id is distinct from v_link.id or v_foto.item_id <> p_item or v_foto.momento <> p_momento then
      raise exception 'Esa foto no es de este auto' using errcode = '22023';
    end if;
    return v_foto.ruta;  -- reintento
  end if;

  if p_momento not in ('retiro', 'entrega') then
    raise exception 'Momento inválido' using errcode = '22023';
  end if;
  if p_angulo not in ('frente', 'trasera', 'lateral_izq', 'lateral_der', 'tablero', 'dano') then
    raise exception 'Foto inválida' using errcode = '22023';
  end if;
  if p_bytes is null or p_bytes < 2000 or p_bytes > 1000000 then
    raise exception 'La foto pesa demasiado o está vacía. Sacala de nuevo' using errcode = '22023';
  end if;
  if v_nota is not null and (length(v_nota) > 200 or v_nota ~ '[\x01-\x1f\x7f-\x9f]') then
    raise exception 'La nota del daño es muy larga o tiene caracteres raros' using errcode = '22023';
  end if;

  select * into v_item from public.items_viaje where id = p_item and viaje_id = v_link.viaje_id and not cancelado;
  if not found then
    raise exception 'Ese auto no es de este viaje' using errcode = '22023';
  end if;
  if v_item.fecha_entrega is not null then
    raise exception 'Ese auto ya se entregó' using errcode = '22023';
  end if;
  if p_momento = 'retiro' and exists (select 1 from public.registros_auto where item_id = p_item and momento = 'retiro') then
    raise exception 'Ese auto ya se retiró' using errcode = '22023';
  end if;
  -- Límites: 12 fotos sin confirmar por auto y momento, 300 por link (un viaje de 9 autos usa ~130)
  if (select count(*) from public.fotos_auto where item_id = p_item and momento = p_momento and registro_id is null) >= 12 then
    raise exception 'Ya hay 12 fotos de este auto. Confirmá antes de sacar más' using errcode = '22023';
  end if;
  if (select count(*) from public.fotos_auto where link_id = v_link.id) >= 300 then
    raise exception 'Este link ya tiene demasiadas fotos. Avisale a la oficina' using errcode = '22023';
  end if;

  insert into public.fotos_auto (id, empresa_id, viaje_id, item_id, momento, angulo, nota, ruta, bytes, link_id)
  values (p_id, v_link.empresa_id, v_link.viaje_id, p_item, p_momento, p_angulo, v_nota,
          v_link.empresa_id || '/' || v_link.viaje_id || '/' || p_item || '/' || p_id || '.jpg', p_bytes, v_link.id)
  returning * into v_foto;
  return v_foto.ruta;
end;
$$;

-- Paso 2 (después de que el servidor subió el archivo): la foto cuenta solo si el archivo existe.
create or replace function public.confirmar_foto_link(p_token text, p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.links_entrega%rowtype;
  v_foto public.fotos_auto%rowtype;
begin
  select * into v_link from public.viaje_de_link(p_token);
  if v_link.id is null then
    raise exception 'El link del viaje venció o fue anulado. Pedile uno nuevo a la oficina' using errcode = '42501';
  end if;
  select * into v_foto from public.fotos_auto where id = p_id and link_id = v_link.id for update;
  if not found then
    raise exception 'No se encontró la foto' using errcode = 'P0002';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'fotos-autos' and name = v_foto.ruta) then
    raise exception 'La foto no llegó. Probá de nuevo' using errcode = '22023';
  end if;
  update public.fotos_auto set subida_en = coalesce(subida_en, now()) where id = p_id;
  return true;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Retiro con el link (fotos + ubicación + hora)
-- -----------------------------------------------------------------------------
create or replace function public.retirar_con_link(p_token text, p_item uuid, p_lat numeric, p_lng numeric, p_precision int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.links_entrega%rowtype;
  v_item public.items_viaje%rowtype;
  v_ok   boolean := public.ubicacion_valida(p_lat, p_lng, p_precision);
  v_reg  public.registros_auto%rowtype;
begin
  select * into v_link from public.viaje_de_link(p_token);
  if v_link.id is null then
    raise exception 'El link del viaje venció o fue anulado. Pedile uno nuevo a la oficina' using errcode = '42501';
  end if;
  select * into v_item from public.items_viaje where id = p_item and viaje_id = v_link.viaje_id and not cancelado for update;
  if not found then
    raise exception 'Ese auto no es de este viaje' using errcode = '22023';
  end if;
  if v_item.fecha_entrega is not null then
    raise exception 'Ese auto ya se entregó' using errcode = '22023';
  end if;
  if exists (select 1 from public.registros_auto where item_id = p_item and momento = 'retiro') then
    raise exception 'Ese auto ya se retiró' using errcode = '22023';
  end if;
  perform public.exigir_fotos(v_link.empresa_id, p_item, 'retiro');

  insert into public.registros_auto (empresa_id, viaje_id, item_id, momento, lat, lng, precision_m, link_id)
  values (v_link.empresa_id, v_link.viaje_id, p_item, 'retiro',
          case when v_ok then round(p_lat, 5) end, case when v_ok then round(p_lng, 5) end,
          case when v_ok then p_precision end, v_link.id)
  returning * into v_reg;
  update public.fotos_auto set registro_id = v_reg.id
  where item_id = p_item and momento = 'retiro' and registro_id is null and subida_en is not null;

  -- El primer retiro pone el viaje "en retiro"
  update public.viajes set estado = 'en_retiro' where id = v_link.viaje_id and estado in ('programado', 'reprogramado');
  return jsonb_build_object('registrado_en', v_reg.registrado_en, 'con_ubicacion', v_ok);
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Entrega con el link: firma + fotos + ubicación. Reemplaza a la versión sin fotos.
-- -----------------------------------------------------------------------------
drop function if exists public.registrar_constancia_link(text, uuid[], text, text, text, text);
create or replace function public.registrar_constancia_link(
  p_token text, p_items uuid[], p_nombre text, p_dni text, p_observaciones text, p_firma text,
  p_lat numeric default null, p_lng numeric default null, p_precision int default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.links_entrega%rowtype;
  v_res  jsonb;
  v_co   uuid;
  v_item uuid;
  v_reg  uuid;
  v_ok   boolean := public.ubicacion_valida(p_lat, p_lng, p_precision);
begin
  select * into v_link from public.viaje_de_link(p_token);
  if v_link.id is null then
    raise exception 'El link de entrega venció o fue anulado. Pedile uno nuevo a la oficina' using errcode = '42501';
  end if;
  -- Fotos antes que todo: el mensaje dice qué auto y qué foto falta
  foreach v_item in array coalesce(p_items, '{}') loop
    if exists (select 1 from public.items_viaje where id = v_item and viaje_id = v_link.viaje_id and not cancelado and fecha_entrega is null) then
      perform public.exigir_fotos(v_link.empresa_id, v_item, 'entrega');
    end if;
  end loop;

  v_res := public.registrar_constancia_interna(v_link.viaje_id, p_items, p_nombre, p_dni, p_observaciones, p_firma, v_link.id, null);
  select id into v_co from public.constancias where token = v_res ->> 'token';

  foreach v_item in array (select array_agg(distinct x) from unnest(p_items) x) loop
    insert into public.registros_auto (empresa_id, viaje_id, item_id, momento, constancia_id, lat, lng, precision_m, link_id)
    values (v_link.empresa_id, v_link.viaje_id, v_item, 'entrega', v_co,
            case when v_ok then round(p_lat, 5) end, case when v_ok then round(p_lng, 5) end,
            case when v_ok then p_precision end, v_link.id)
    returning id into v_reg;
    update public.fotos_auto set registro_id = v_reg
    where item_id = v_item and momento = 'entrega' and registro_id is null and subida_en is not null;
  end loop;
  return v_res || jsonb_build_object('con_ubicacion', v_ok);
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. Lo que ve el chofer: retiro hecho, fotos ya subidas (para retomar) y si se exigen fotos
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

create or replace function public.chofer_por_link(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_link public.links_entrega%rowtype;
  v_entregas boolean;
begin
  select * into v_link from public.link_para_gastos(p_token);
  if v_link.id is null then
    return null;
  end if;
  v_entregas := (select id from public.viaje_de_link(p_token)) is not null;
  return (
    select jsonb_build_object(
      'empresa', (select nombre from public.empresas where id = v.empresa_id),
      'numero', v.numero,
      'origen', v.origen,
      'destino', v.destino,
      'fecha_salida', v.fecha_salida,
      'estado', v.estado,
      'unidad', (select nombre from public.unidades where id = v.unidad_id),
      'chofer', (select nombre from public.choferes where id = v.chofer_id),
      'autos', case when v_entregas then public.autos_para_entregar(v.id) end,
      'fotos_obligatorias', (select fotos_obligatorias from public.empresas where id = v.empresa_id),
      'gastos', public.gastos_del_link(v_link.id),
      'monedas', coalesce((select jsonb_agg(c.moneda order by c.moneda) from public.cotizaciones c where c.empresa_id = v.empresa_id), '[]'::jsonb),
      'hoy', public.hoy_ar())
    from public.viajes v where v.id = v_link.viaje_id
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 9. La constancia para el cliente: suma las fotos de retiro y entrega de sus autos (rutas
--    para que el servidor las firme), nunca la ubicación.
-- -----------------------------------------------------------------------------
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
                'dominio', ve.dominio,
                'vin', null,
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
              where ci.constancia_id = co.id))
  from public.constancias co
  join public.empresas e on e.id = co.empresa_id
  join public.viajes v on v.id = co.viaje_id
  join public.clientes c on c.id = co.cliente_id
  where co.token = p_token and co.token_anulado_en is null and co.token_vence >= public.hoy_ar()
$$;

-- -----------------------------------------------------------------------------
-- 10. Permisos
-- -----------------------------------------------------------------------------
revoke execute on function public.fotos_que_faltan(uuid, text) from public, anon, authenticated;
revoke execute on function public.exigir_fotos(uuid, uuid, text) from public, anon, authenticated;

revoke execute on function public.guardar_fotos_obligatorias(boolean) from public, anon;
grant  execute on function public.guardar_fotos_obligatorias(boolean) to authenticated;

revoke execute on function public.preparar_foto_link(text, uuid, uuid, text, text, text, int) from public;
revoke execute on function public.confirmar_foto_link(text, uuid) from public;
revoke execute on function public.retirar_con_link(text, uuid, numeric, numeric, int) from public;
revoke execute on function public.registrar_constancia_link(text, uuid[], text, text, text, text, numeric, numeric, int) from public;
grant  execute on function public.preparar_foto_link(text, uuid, uuid, text, text, text, int) to anon, authenticated;
grant  execute on function public.confirmar_foto_link(text, uuid) to anon, authenticated;
grant  execute on function public.retirar_con_link(text, uuid, numeric, numeric, int) to anon, authenticated;
grant  execute on function public.registrar_constancia_link(text, uuid[], text, text, text, text, numeric, numeric, int) to anon, authenticated;

revoke execute on function public.autos_para_entregar(uuid) from public, anon, authenticated;
revoke execute on function public.chofer_por_link(text) from public;
grant  execute on function public.chofer_por_link(text) to anon, authenticated;
revoke execute on function public.constancia_publica(text) from public;
grant  execute on function public.constancia_publica(text) to anon, authenticated;
