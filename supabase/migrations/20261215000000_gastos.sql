-- =============================================================================
-- TrakRoad · Gastos de viaje (combustible, peajes, viáticos)
--   1. gastos: un gasto de un viaje, con tipo, fecha, monto en centavos, litros y km del
--      tablero (solo combustible), quién lo cargó (el chofer con su link o un usuario),
--      la unidad y el chofer del viaje en ese momento, y la revisión de la oficina
--      (pendiente → aprobado u observado). Nada se borra: se anula con motivo.
--   2. gastos_fotos: la foto del ticket (JPEG achicado en el celular), aparte para que
--      las grillas no la carguen. Se guarda en la base porque el chofer no tiene usuario
--      y no puede subir archivos a Storage sin la service role key (prohibida).
--   3. RPCs: el chofer carga y anula SUS gastos con el link del viaje (sirve también
--      después de la entrega, hasta que el link vence o el viaje se cierra); la oficina
--      carga, revisa y anula desde la app. Aviso de posible duplicado (mismo viaje, tipo,
--      día y monto). Reintentos seguros: el id lo genera el celular.
-- Se puede volver a correr sin error.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tablas
-- -----------------------------------------------------------------------------
create table if not exists public.gastos (
  id               uuid primary key,
  empresa_id       uuid not null references public.empresas (id),
  viaje_id         uuid not null references public.viajes (id),
  unidad_id        uuid references public.unidades (id),
  chofer_id        uuid references public.choferes (id),
  tipo             text not null check (tipo in ('combustible', 'peaje', 'viatico', 'otro')),
  fecha            date not null,
  monto_centavos   bigint not null check (monto_centavos between 1 and 100000000000),
  litros           numeric(7, 1) check (litros > 0 and litros <= 3000),
  km_tablero       int check (km_tablero between 0 and 9999999),
  detalle          text check (length(detalle) <= 200 and detalle !~ '[\x01-\x1f\x7f-\x9f]'),
  -- Quién lo cargó: el chofer con su link, o un usuario desde la app
  link_id          uuid references public.links_entrega (id),
  registrado_por   uuid,
  creado_en        timestamptz not null default now(),
  -- Revisión de la oficina
  revision         text not null default 'pendiente' check (revision in ('pendiente', 'aprobado', 'observado')),
  revision_nota    text check (length(revision_nota) <= 300 and revision_nota !~ '[\x01-\x1f\x7f-\x9f]'),
  revisado_por     uuid,
  revisado_en      timestamptz,
  -- Anulación (nada se borra)
  anulado_en       timestamptz,
  anulado_motivo   text,
  anulado_por      uuid,
  check ((link_id is null) <> (registrado_por is null)),
  check ((anulado_en is null) = (anulado_motivo is null)),
  check (tipo = 'combustible' or (litros is null and km_tablero is null)),
  check (revision <> 'observado' or revision_nota is not null)
);
create index if not exists gastos_viaje on public.gastos (viaje_id);
create index if not exists gastos_empresa_fecha on public.gastos (empresa_id, fecha desc);

create table if not exists public.gastos_fotos (
  gasto_id    uuid primary key references public.gastos (id),
  empresa_id  uuid not null references public.empresas (id),
  foto        text not null check (foto like 'data:image/jpeg;base64,%' and length(foto) between 500 and 380000)
);

alter table public.gastos enable row level security;
alter table public.gastos_fotos enable row level security;
drop policy if exists gastos_select on public.gastos;
create policy gastos_select on public.gastos for select to authenticated
  using (empresa_id = public.mi_empresa() and public.puedo_editar());
drop policy if exists gastos_fotos_select on public.gastos_fotos;
create policy gastos_fotos_select on public.gastos_fotos for select to authenticated
  using (empresa_id = public.mi_empresa() and public.puedo_editar());
-- Sin políticas de escritura: todo pasa por las funciones de abajo (validan y auditan).
revoke all on public.gastos, public.gastos_fotos from anon;
revoke insert, update, delete, truncate on public.gastos, public.gastos_fotos from authenticated;

drop trigger if exists trg_aud_gastos on public.gastos;
create trigger trg_aud_gastos after insert or update on public.gastos
for each row execute function public.registrar_auditoria();

-- La foto del ticket tiene que ser un JPEG de verdad (empieza con FF D8 FF).
create or replace function public.foto_ticket_valida(p_foto text)
returns boolean
language plpgsql
immutable
as $$
declare
  b bytea;
begin
  if coalesce(p_foto, '') not like 'data:image/jpeg;base64,%' or length(p_foto) not between 500 and 380000 then
    return false;
  end if;
  b := decode(substr(p_foto, 24, 8), 'base64');
  return substr(b, 1, 3) = '\xffd8ff'::bytea;
exception when others then
  return false;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Núcleo común (no se expone)
-- -----------------------------------------------------------------------------
create or replace function public.registrar_gasto_interno(
  p_viaje_id uuid, p_id uuid, p_tipo text, p_fecha date, p_monto_centavos bigint,
  p_litros numeric, p_km int, p_detalle text, p_foto text, p_aceptar_duplicado boolean,
  p_link_id uuid, p_usuario uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_viaje   public.viajes%rowtype;
  v_detalle text := nullif(regexp_replace(trim(coalesce(p_detalle, '')), '\s+', ' ', 'g'), '');
  v_previo  public.gastos%rowtype;
begin
  if p_id is null then
    raise exception 'Falta el identificador del gasto' using errcode = '22023';
  end if;
  -- Reintento del mismo envío (por ejemplo, se cortó la señal): no se duplica
  select * into v_previo from public.gastos where id = p_id;
  if found then
    if v_previo.viaje_id <> p_viaje_id then
      raise exception 'No se pudo guardar el gasto' using errcode = '22023';
    end if;
    return jsonb_build_object('id', v_previo.id, 'repetido', true);
  end if;

  select * into v_viaje from public.viajes where id = p_viaje_id;
  if v_viaje.estado in ('cerrado', 'cancelado') then
    raise exception 'El viaje está cerrado: ya no se cargan gastos' using errcode = '22023';
  end if;
  if p_tipo is null or p_tipo not in ('combustible', 'peaje', 'viatico', 'otro') then
    raise exception 'Elegí el tipo de gasto' using errcode = '22023';
  end if;
  if coalesce(p_monto_centavos, 0) <= 0 then
    raise exception 'Escribí el monto del gasto' using errcode = '22023';
  end if;
  if p_monto_centavos > 100000000000 then
    raise exception 'El monto es demasiado grande. Revisalo' using errcode = '22023';
  end if;
  if p_fecha is null or p_fecha > public.hoy_ar() then
    raise exception 'La fecha del gasto no puede ser futura' using errcode = '22023';
  end if;
  if p_fecha < v_viaje.fecha_salida - 7 then
    raise exception 'La fecha del gasto es muy anterior a la salida del viaje' using errcode = '22023';
  end if;
  if p_tipo <> 'combustible' and (p_litros is not null or p_km is not null) then
    raise exception 'Litros y kilómetros van solo con combustible' using errcode = '22023';
  end if;
  if p_litros is not null and (p_litros <= 0 or p_litros > 3000) then
    raise exception 'Revisá los litros' using errcode = '22023';
  end if;
  if p_km is not null and (p_km < 0 or p_km > 9999999) then
    raise exception 'Revisá los kilómetros del tablero' using errcode = '22023';
  end if;
  if p_tipo = 'otro' and v_detalle is null then
    raise exception 'Contá en una línea qué fue el gasto' using errcode = '22023';
  end if;
  if p_foto is not null and not public.foto_ticket_valida(p_foto) then
    raise exception 'La foto del ticket no se pudo leer. Sacala de nuevo' using errcode = '22023';
  end if;

  -- Posible duplicado: mismo viaje, tipo, día y monto, sin anular
  if not coalesce(p_aceptar_duplicado, false) and exists (
    select 1 from public.gastos
    where viaje_id = p_viaje_id and tipo = p_tipo and fecha = p_fecha
      and monto_centavos = p_monto_centavos and anulado_en is null
  ) then
    return jsonb_build_object('duplicado', true);
  end if;

  insert into public.gastos (id, empresa_id, viaje_id, unidad_id, chofer_id, tipo, fecha, monto_centavos,
                             litros, km_tablero, detalle, link_id, registrado_por)
  values (p_id, v_viaje.empresa_id, p_viaje_id, v_viaje.unidad_id, v_viaje.chofer_id, p_tipo, p_fecha, p_monto_centavos,
          p_litros, p_km, v_detalle, p_link_id, p_usuario);
  if p_foto is not null then
    insert into public.gastos_fotos (gasto_id, empresa_id, foto) values (p_id, v_viaje.empresa_id, p_foto);
  end if;
  return jsonb_build_object('id', p_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- 3a. El chofer, con el link del viaje (sin usuario)
-- -----------------------------------------------------------------------------
-- El link sirve para gastos aunque el viaje ya esté entregado (la vuelta también gasta),
-- mientras no venza, no se anule y el viaje no se cierre ni se cancele.
create or replace function public.link_para_gastos(p_token text)
returns public.links_entrega
language sql
stable
security definer
set search_path = public
as $$
  select l.* from public.links_entrega l
  join public.viajes v on v.id = l.viaje_id
  where l.token = p_token and l.revocado_en is null and l.vence >= public.hoy_ar()
    and v.estado not in ('cerrado', 'cancelado')
$$;

-- Gastos que cargó el chofer con este link (sin la foto, sin la revisión de la oficina).
create or replace function public.gastos_del_link(p_link_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', g.id, 'tipo', g.tipo, 'fecha', g.fecha, 'monto_centavos', g.monto_centavos,
           'litros', g.litros, 'km_tablero', g.km_tablero, 'detalle', g.detalle,
           'con_foto', exists (select 1 from public.gastos_fotos f where f.gasto_id = g.id))
         order by g.fecha desc, g.creado_en desc), '[]'::jsonb)
  from public.gastos g
  where g.link_id = p_link_id and g.anulado_en is null
$$;

-- Lo que ve el chofer al abrir el link: el viaje, los autos (si todavía hay entregas) y
-- sus gastos. Null si el link no sirve. Sin precios ni cobros.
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
  -- viaje_de_link devuelve una fila vacía (no cero filas) cuando el link ya no sirve para entregar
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
      -- Con todo entregado, ya no se muestran direcciones ni contactos
      'autos', case when v_entregas then public.autos_para_entregar(v.id) end,
      'gastos', public.gastos_del_link(v_link.id),
      'hoy', public.hoy_ar())
    from public.viajes v where v.id = v_link.viaje_id
  );
end;
$$;

create or replace function public.registrar_gasto_link(
  p_token text, p_id uuid, p_tipo text, p_fecha date, p_monto_centavos bigint,
  p_litros numeric, p_km int, p_detalle text, p_foto text, p_aceptar_duplicado boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.links_entrega%rowtype;
begin
  select * into v_link from public.link_para_gastos(p_token);
  if v_link.id is null then
    raise exception 'El link del viaje venció o fue anulado. Pedile uno nuevo a la oficina' using errcode = '42501';
  end if;
  -- Topes del link público (si se filtra, nadie llena la base con fotos): 30 gastos por día y
  -- 150 por link. Un viaje normal carga entre 5 y 20.
  if (select count(*) from public.gastos where link_id = v_link.id and creado_en > now() - interval '1 day') >= 30
     or (select count(*) from public.gastos where link_id = v_link.id) >= 150 then
    raise exception 'Llegaste al máximo de gastos con este link. Avisale a la oficina' using errcode = 'P0001';
  end if;
  return public.registrar_gasto_interno(v_link.viaje_id, p_id, p_tipo, p_fecha, p_monto_centavos, p_litros, p_km,
                                        p_detalle, p_foto, p_aceptar_duplicado, v_link.id, null);
end;
$$;

-- El chofer anula un gasto que cargó mal, solo si la oficina todavía no lo revisó.
create or replace function public.anular_gasto_link(p_token text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.links_entrega%rowtype;
begin
  select * into v_link from public.link_para_gastos(p_token);
  if v_link.id is null then
    raise exception 'El link del viaje venció o fue anulado. Pedile uno nuevo a la oficina' using errcode = '42501';
  end if;
  update public.gastos set anulado_en = now(), anulado_motivo = 'Anulado por el chofer: cargado por error'
  where id = p_id and link_id = v_link.id and anulado_en is null and revision = 'pendiente';
  if not found then
    raise exception 'Ese gasto ya lo revisó la oficina: pediles que lo anulen' using errcode = '22023';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3b. La oficina, desde la app
-- -----------------------------------------------------------------------------
create or replace function public.registrar_gasto(
  p_viaje_id uuid, p_id uuid, p_tipo text, p_fecha date, p_monto_centavos bigint,
  p_litros numeric, p_km int, p_detalle text, p_foto text, p_aceptar_duplicado boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para cargar gastos' using errcode = '42501';
  end if;
  if not exists (select 1 from public.viajes where id = p_viaje_id and empresa_id = public.mi_empresa()) then
    raise exception 'No se encontró el viaje' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.gastos where id = p_id and empresa_id <> public.mi_empresa()) then
    raise exception 'No se pudo guardar el gasto' using errcode = '22023';
  end if;
  return public.registrar_gasto_interno(p_viaje_id, p_id, p_tipo, p_fecha, p_monto_centavos, p_litros, p_km,
                                        p_detalle, p_foto, p_aceptar_duplicado, null, auth.uid());
end;
$$;

-- Aprobar u observar (con nota). Se puede cambiar de opinión; un gasto anulado no se revisa.
create or replace function public.revisar_gasto(p_id uuid, p_revision text, p_nota text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nota text := nullif(regexp_replace(trim(coalesce(p_nota, '')), '\s+', ' ', 'g'), '');
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para revisar gastos' using errcode = '42501';
  end if;
  if p_revision not in ('pendiente', 'aprobado', 'observado') then
    raise exception 'Revisión inválida' using errcode = '22023';
  end if;
  if p_revision = 'observado' and v_nota is null then
    raise exception 'Escribí qué hay que revisar del gasto' using errcode = '22023';
  end if;
  update public.gastos
  set revision = p_revision,
      revision_nota = case when p_revision = 'pendiente' then null else v_nota end,
      revisado_por = case when p_revision = 'pendiente' then null else auth.uid() end,
      revisado_en = case when p_revision = 'pendiente' then null else now() end
  where id = p_id and empresa_id = public.mi_empresa() and anulado_en is null;
  if not found then
    raise exception 'No se encontró el gasto (o está anulado)' using errcode = 'P0002';
  end if;
end;
$$;

create or replace function public.anular_gasto(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_motivo text := nullif(regexp_replace(trim(coalesce(p_motivo, '')), '\s+', ' ', 'g'), '');
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para anular gastos' using errcode = '42501';
  end if;
  if v_motivo is null or length(v_motivo) < 3 then
    raise exception 'Escribí el motivo de la anulación' using errcode = '22023';
  end if;
  update public.gastos set anulado_en = now(), anulado_motivo = left(v_motivo, 300), anulado_por = auth.uid()
  where id = p_id and empresa_id = public.mi_empresa() and anulado_en is null;
  if not found then
    raise exception 'No se encontró el gasto (o ya estaba anulado)' using errcode = 'P0002';
  end if;
end;
$$;

-- Lista de gastos para la oficina (grilla y viaje), con viaje, unidad, chofer y quién cargó.
-- Security invoker: RLS decide qué se ve (solo la propia empresa, solo dueño y administración).
create or replace function public.gastos_lista(
  p_desde date default null, p_hasta date default null, p_viaje_id uuid default null,
  p_unidad_id uuid default null, p_chofer_id uuid default null, p_tipo text default null,
  p_revision text default null, p_anulados boolean default false)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', g.id, 'viaje_id', g.viaje_id, 'viaje_numero', v.numero, 'origen', v.origen, 'destino', v.destino,
           'unidad', u.nombre, 'chofer', c.nombre, 'tipo', g.tipo, 'fecha', g.fecha,
           'monto_centavos', g.monto_centavos, 'litros', g.litros, 'km_tablero', g.km_tablero, 'detalle', g.detalle,
           'con_foto', exists (select 1 from public.gastos_fotos f where f.gasto_id = g.id),
           'cargado_por', case when g.link_id is not null then 'Chofer (link)'
                               else coalesce((select p.nombre from public.perfiles p where p.user_id = g.registrado_por), 'Oficina') end,
           'revision', g.revision, 'revision_nota', g.revision_nota,
           'anulado_en', g.anulado_en, 'anulado_motivo', g.anulado_motivo, 'creado_en', g.creado_en)
         order by g.fecha desc, g.creado_en desc), '[]'::jsonb)
  from public.gastos g
  join public.viajes v on v.id = g.viaje_id
  left join public.unidades u on u.id = g.unidad_id
  left join public.choferes c on c.id = g.chofer_id
  where (p_desde is null or g.fecha >= p_desde)
    and (p_hasta is null or g.fecha <= p_hasta)
    and (p_viaje_id is null or g.viaje_id = p_viaje_id)
    and (p_unidad_id is null or g.unidad_id = p_unidad_id)
    and (p_chofer_id is null or g.chofer_id = p_chofer_id)
    and (p_tipo is null or g.tipo = p_tipo)
    and (p_revision is null or (g.revision = p_revision and g.anulado_en is null))
    and (p_anulados or g.anulado_en is null)
$$;

-- -----------------------------------------------------------------------------
-- 4. Permisos de las funciones
-- -----------------------------------------------------------------------------
revoke execute on function public.registrar_gasto_interno(uuid, uuid, text, date, bigint, numeric, int, text, text, boolean, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.link_para_gastos(text) from public, anon, authenticated;
revoke execute on function public.gastos_del_link(uuid) from public, anon, authenticated;

revoke execute on function public.chofer_por_link(text) from public;
revoke execute on function public.registrar_gasto_link(text, uuid, text, date, bigint, numeric, int, text, text, boolean) from public;
revoke execute on function public.anular_gasto_link(text, uuid) from public;
grant  execute on function public.chofer_por_link(text) to anon, authenticated;
grant  execute on function public.registrar_gasto_link(text, uuid, text, date, bigint, numeric, int, text, text, boolean) to anon, authenticated;
grant  execute on function public.anular_gasto_link(text, uuid) to anon, authenticated;

revoke execute on function public.registrar_gasto(uuid, uuid, text, date, bigint, numeric, int, text, text, boolean) from public, anon;
revoke execute on function public.revisar_gasto(uuid, text, text) from public, anon;
revoke execute on function public.anular_gasto(uuid, text) from public, anon;
grant  execute on function public.registrar_gasto(uuid, uuid, text, date, bigint, numeric, int, text, text, boolean) to authenticated;
grant  execute on function public.revisar_gasto(uuid, text, text) to authenticated;
grant  execute on function public.anular_gasto(uuid, text) to authenticated;
revoke execute on function public.gastos_lista(date, date, uuid, uuid, uuid, text, text, boolean) from public, anon;
grant  execute on function public.gastos_lista(date, date, uuid, uuid, uuid, text, text, boolean) to authenticated;
