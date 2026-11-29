-- =============================================================================
-- TrakRoad · Constancia de entrega con firma
--   1. links_entrega: link secreto por viaje para el chofer (sin usuario). Vence 3 días
--      después de la llegada estimada (o la salida), se puede anular, y deja de andar
--      si el viaje se cierra o se cancela.
--   2. constancias + constancia_items: una por parada y cliente, con nombre y número de
--      DNI de quien recibe (sin foto del documento, Ley 25.326), observaciones y firma.
--      Cada auto se entrega una sola vez. Nada se borra.
--   3. RPCs: el chofer ve el viaje SIN precios ni cobros y registra la entrega solo con el
--      link; el dueño o administración, desde la app. La constancia para el cliente se
--      lee con su propio link secreto (vence a los 90 días, se puede renovar y anular) y
--      muestra la ciudad de entrega, nunca la dirección exacta.
--   4. Una constancia mal cargada se anula con motivo (no se borra) y libera los autos.
-- Se puede volver a correr sin error.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Links de entrega para el chofer
-- -----------------------------------------------------------------------------
create table if not exists public.links_entrega (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null default public.mi_empresa() references public.empresas (id),
  viaje_id     uuid not null references public.viajes (id),
  token        text not null unique check (token ~ '^[0-9a-f]{64}$'),
  vence        date not null,
  creado_por   uuid default auth.uid(),
  creado_en    timestamptz not null default now(),
  revocado_en  timestamptz
);
create unique index if not exists links_entrega_uno_vigente on public.links_entrega (viaje_id) where revocado_en is null;

alter table public.links_entrega enable row level security;
drop policy if exists links_entrega_select on public.links_entrega;
create policy links_entrega_select on public.links_entrega for select to authenticated
  using (empresa_id = public.mi_empresa() and public.puedo_editar());

drop trigger if exists trg_aud_links_entrega on public.links_entrega;
create trigger trg_aud_links_entrega after insert or update on public.links_entrega
for each row execute function public.registrar_auditoria();

-- -----------------------------------------------------------------------------
-- 2. Constancias
-- -----------------------------------------------------------------------------
create table if not exists public.constancias (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null references public.empresas (id),
  numero           bigint generated always as identity,
  viaje_id         uuid not null references public.viajes (id),
  cliente_id       uuid not null references public.clientes (id),
  receptor_nombre  text not null check (length(trim(receptor_nombre)) between 3 and 120 and receptor_nombre !~ '[\x01-\x1f\x7f-\x9f]'),
  receptor_dni     text not null check (receptor_dni ~ '^[0-9]{7,8}$'),
  observaciones    text check (length(observaciones) <= 1000 and observaciones !~ '[\x01-\x09\x0b-\x1f\x7f-\x9f]'),
  firma            text not null check (firma like 'data:image/png;base64,%' and length(firma) between 200 and 300000),
  fecha            date not null,
  entregado_en     timestamptz not null default now(),
  -- Quién la cargó: el chofer con su link, o un usuario desde la app
  link_id          uuid references public.links_entrega (id),
  registrado_por   uuid,
  -- Link secreto para mandarle la constancia (PDF) al cliente: vence y se puede anular o renovar
  token            text not null unique check (token ~ '^[0-9a-f]{64}$'),
  token_vence      date not null,
  token_anulado_en timestamptz,
  -- Anulación (nada se borra): libera los autos para volver a entregarlos
  anulada_en       timestamptz,
  anulada_motivo   text,
  anulada_por      uuid,
  check ((link_id is null) <> (registrado_por is null)),
  check ((anulada_en is null) = (anulada_motivo is null))
);
create index if not exists constancias_viaje on public.constancias (viaje_id);

create table if not exists public.constancia_items (
  constancia_id  uuid not null references public.constancias (id),
  item_id        uuid not null references public.items_viaje (id),
  empresa_id     uuid not null references public.empresas (id),
  anulado        boolean not null default false,
  primary key (constancia_id, item_id)
);
-- Un auto, una sola entrega vigente (si se anula la constancia, se puede volver a entregar)
create unique index if not exists constancia_items_una_vigente on public.constancia_items (item_id) where not anulado;

alter table public.constancias enable row level security;
alter table public.constancia_items enable row level security;
drop policy if exists constancias_select on public.constancias;
create policy constancias_select on public.constancias for select to authenticated
  using (empresa_id = public.mi_empresa() and public.puedo_editar());
drop policy if exists constancia_items_select on public.constancia_items;
create policy constancia_items_select on public.constancia_items for select to authenticated
  using (empresa_id = public.mi_empresa() and public.puedo_editar());
-- Sin políticas de insert/update/delete: solo se escriben con las funciones de abajo. Además,
-- sin permisos directos sobre las tablas (tokens, DNI y firmas): todo pasa por las funciones.
revoke all on public.links_entrega, public.constancias, public.constancia_items from anon;
revoke insert, update, delete, truncate on public.links_entrega, public.constancias, public.constancia_items from authenticated;

-- Auditoría sin copiar la firma ni el token (dato personal y llave de acceso)
create or replace function public.registrar_auditoria_constancia()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.auditoria (empresa_id, tabla, registro_id, accion, antes, despues, motivo)
  values (new.empresa_id, tg_table_name, new.id, tg_op,
          case when tg_op = 'UPDATE' then to_jsonb(old) - 'firma' - 'token' end,
          to_jsonb(new) - 'firma' - 'token',
          coalesce(new.anulada_motivo, nullif(current_setting('rovirosa.motivo', true), '')));
  return new;
end;
$$;
drop trigger if exists trg_aud_constancias on public.constancias;
create trigger trg_aud_constancias after insert or update on public.constancias
for each row execute function public.registrar_auditoria_constancia();

-- La firma tiene que ser un PNG de verdad y de tamaño razonable (si no, el PDF no se podría armar).
create or replace function public.firma_valida(p_firma text)
returns boolean
language plpgsql
immutable
as $$
declare
  b bytea;
  ancho int;
  alto int;
begin
  if coalesce(p_firma, '') not like 'data:image/png;base64,%' or length(p_firma) not between 200 and 300000 then
    return false;
  end if;
  b := decode(substr(p_firma, 23), 'base64');
  if length(b) < 33 or substr(b, 1, 8) <> '\x89504e470d0a1a0a'::bytea or substr(b, 13, 4) <> '\x49484452'::bytea then
    return false;
  end if;
  ancho := (get_byte(b, 16) << 24) | (get_byte(b, 17) << 16) | (get_byte(b, 18) << 8) | get_byte(b, 19);
  alto  := (get_byte(b, 20) << 24) | (get_byte(b, 21) << 16) | (get_byte(b, 22) << 8) | get_byte(b, 23);
  return ancho between 1 and 1200 and alto between 1 and 600;
exception when others then
  return false;
end;
$$;

-- Token de 64 caracteres hexadecimales (244 bits al azar).
create or replace function public.token_nuevo()
returns text
language sql
volatile
as $$ select replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '') $$;

-- -----------------------------------------------------------------------------
-- 3a. Link del chofer: crear (o devolver el vigente) y anular
-- -----------------------------------------------------------------------------
create or replace function public.link_entrega(p_viaje_id uuid, p_nuevo boolean default false)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_viaje public.viajes%rowtype;
  v_token text;
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para mandar links de entrega' using errcode = '42501';
  end if;
  select * into v_viaje from public.viajes where id = p_viaje_id and empresa_id = public.mi_empresa();
  if not found then
    raise exception 'No se encontró el viaje' using errcode = 'P0002';
  end if;
  if v_viaje.estado in ('cerrado', 'cancelado', 'entregado') then
    raise exception 'El viaje ya no tiene autos para entregar' using errcode = '22023';
  end if;
  if p_nuevo then
    update public.links_entrega set revocado_en = now() where viaje_id = p_viaje_id and revocado_en is null;
  end if;
  select token into v_token from public.links_entrega
  where viaje_id = p_viaje_id and revocado_en is null and vence >= public.hoy_ar();
  if v_token is null then
    update public.links_entrega set revocado_en = now() where viaje_id = p_viaje_id and revocado_en is null;
    v_token := public.token_nuevo();
    insert into public.links_entrega (empresa_id, viaje_id, token, vence)
    values (v_viaje.empresa_id, p_viaje_id, v_token,
            least(greatest(coalesce(v_viaje.fecha_llegada_estimada, v_viaje.fecha_salida), public.hoy_ar()) + 3, public.hoy_ar() + 30));
  end if;
  return v_token;
end;
$$;

create or replace function public.anular_link_entrega(p_viaje_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para anular links de entrega' using errcode = '42501';
  end if;
  update public.links_entrega set revocado_en = now()
  where viaje_id = p_viaje_id and empresa_id = public.mi_empresa() and revocado_en is null;
end;
$$;

-- Viaje del link, si el link sirve (existe, no se anuló, no venció, y quedan autos por entregar).
create or replace function public.viaje_de_link(p_token text)
returns public.links_entrega
language sql
stable
security definer
set search_path = public
as $$
  select l.* from public.links_entrega l
  join public.viajes v on v.id = l.viaje_id
  where l.token = p_token and l.revocado_en is null and l.vence >= public.hoy_ar()
    and v.estado not in ('cerrado', 'cancelado', 'entregado')
$$;

-- Autos del viaje tal como los ve el chofer: SIN precios ni cobros.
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
           -- Dirección y contacto solo de lo que falta entregar
           'entrega', case when i.fecha_entrega is null then coalesce(public.texto_entrega(i.entrega_direccion), v.destino) else v.destino end,
           'contacto', case when i.fecha_entrega is null then i.entrega_contacto end,
           'entregado', i.fecha_entrega is not null,
           'constancia', (select co.numero from public.constancia_items ci join public.constancias co on co.id = ci.constancia_id
                          where ci.item_id = i.id and not ci.anulado))
         order by c.nombre, i.creado_en), '[]'::jsonb)
  from public.items_viaje i
  join public.viajes v on v.id = i.viaje_id
  join public.clientes c on c.id = i.cliente_id
  left join public.vehiculos ve on ve.id = i.vehiculo_id
  where i.viaje_id = p_viaje_id and not i.cancelado
$$;

-- Lo que ve el chofer al abrir el link. Null si el link no sirve.
create or replace function public.entrega_por_link(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_link public.links_entrega%rowtype;
begin
  select * into v_link from public.viaje_de_link(p_token);
  if v_link.id is null then
    return null;
  end if;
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
      'autos', public.autos_para_entregar(v.id))
    from public.viajes v where v.id = v_link.viaje_id
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 3b. Registrar la entrega (núcleo común, no se expone)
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

  insert into public.constancias (empresa_id, viaje_id, cliente_id, receptor_nombre, receptor_dni, observaciones,
                                  firma, fecha, link_id, registrado_por, token, token_vence)
  values (v_viaje.empresa_id, p_viaje_id, v_cliente, v_nombre, v_dni, nullif(trim(coalesce(p_observaciones, '')), ''),
          p_firma, greatest(public.hoy_ar(), v_viaje.fecha_salida), p_link_id, p_usuario, v_token, public.hoy_ar() + 90)
  returning id, numero into v_id, v_numero;
  insert into public.constancia_items (constancia_id, item_id, empresa_id)
  select v_id, x, v_viaje.empresa_id from (select distinct unnest(p_items) x) s;

  update public.items_viaje set fecha_entrega = greatest(public.hoy_ar(), v_viaje.fecha_salida)
  where id = any(p_items);

  v_estado := 'en_viaje';
  if not exists (select 1 from public.items_viaje where viaje_id = p_viaje_id and not cancelado and fecha_entrega is null) then
    update public.viajes set estado = 'entregado' where id = p_viaje_id;
    v_estado := 'entregado';
  end if;
  return jsonb_build_object('numero', v_numero, 'token', v_token, 'estado_viaje', v_estado);
end;
$$;

-- El chofer, con su link (sin usuario)
create or replace function public.registrar_constancia_link(
  p_token text, p_items uuid[], p_nombre text, p_dni text, p_observaciones text, p_firma text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.links_entrega%rowtype;
begin
  select * into v_link from public.viaje_de_link(p_token);
  if v_link.id is null then
    raise exception 'El link de entrega venció o fue anulado. Pedile uno nuevo a la oficina' using errcode = '42501';
  end if;
  return public.registrar_constancia_interna(v_link.viaje_id, p_items, p_nombre, p_dni, p_observaciones, p_firma, v_link.id, null);
end;
$$;

-- El dueño o administración, desde la app
create or replace function public.registrar_constancia(
  p_viaje_id uuid, p_items uuid[], p_nombre text, p_dni text, p_observaciones text, p_firma text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para registrar entregas' using errcode = '42501';
  end if;
  if not exists (select 1 from public.viajes where id = p_viaje_id and empresa_id = public.mi_empresa()) then
    raise exception 'No se encontró el viaje' using errcode = 'P0002';
  end if;
  return public.registrar_constancia_interna(p_viaje_id, p_items, p_nombre, p_dni, p_observaciones, p_firma, null, auth.uid());
end;
$$;

-- Autos del viaje para la pantalla de entrega en la app (misma forma que ve el chofer)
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
  return public.autos_para_entregar(p_viaje_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- 3c. La constancia (para el PDF): con su link secreto (vigente), sin precios ni direcciones exactas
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
                -- La ciudad de destino, nunca la dirección exacta: el link se puede reenviar
                'entrega', v.destino) order by i.creado_en)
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

-- Link nuevo para la constancia (anula el anterior y vale 90 días más)
create or replace function public.renovar_link_constancia(p_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := public.token_nuevo();
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para cambiar constancias' using errcode = '42501';
  end if;
  update public.constancias set token = v_token, token_vence = public.hoy_ar() + 90, token_anulado_en = null
  where id = p_id and empresa_id = public.mi_empresa();
  if not found then
    raise exception 'No se encontró la constancia' using errcode = 'P0002';
  end if;
  return v_token;
end;
$$;

-- Anular el link de la constancia (por ejemplo, si se mandó a quien no correspondía)
create or replace function public.anular_link_constancia(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para cambiar constancias' using errcode = '42501';
  end if;
  update public.constancias set token_anulado_en = now()
  where id = p_id and empresa_id = public.mi_empresa() and token_anulado_en is null;
end;
$$;

-- Anular una constancia mal cargada (nada se borra): libera sus autos para volver a entregarlos.
create or replace function public.anular_constancia(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_co public.constancias%rowtype;
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para anular constancias' using errcode = '42501';
  end if;
  select * into v_co from public.constancias where id = p_id and empresa_id = public.mi_empresa() for update;
  if not found then
    raise exception 'No se encontró la constancia' using errcode = 'P0002';
  end if;
  if v_co.anulada_en is not null then
    raise exception 'La constancia ya estaba anulada' using errcode = '22023';
  end if;
  if v_motivo is null or length(v_motivo) < 5 then
    raise exception 'Escribí el motivo de la anulación' using errcode = '22023';
  end if;
  if (select estado from public.viajes where id = v_co.viaje_id) in ('cerrado', 'cancelado') then
    raise exception 'El viaje está cerrado: reabrilo para anular una constancia' using errcode = '22023';
  end if;
  update public.constancias set anulada_en = now(), anulada_motivo = v_motivo, anulada_por = auth.uid() where id = p_id;
  update public.constancia_items set anulado = true where constancia_id = p_id;
  update public.items_viaje set fecha_entrega = null
  where id in (select item_id from public.constancia_items where constancia_id = p_id);
  update public.viajes set estado = 'en_viaje' where id = v_co.viaje_id and estado = 'entregado';
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Permisos
-- -----------------------------------------------------------------------------
revoke execute on function public.token_nuevo() from public, anon, authenticated;
revoke execute on function public.viaje_de_link(text) from public, anon, authenticated;
revoke execute on function public.autos_para_entregar(uuid) from public, anon, authenticated;
revoke execute on function public.registrar_constancia_interna(uuid, uuid[], text, text, text, text, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.registrar_auditoria_constancia() from public, anon, authenticated;
revoke execute on function public.renovar_link_constancia(uuid) from public, anon;
revoke execute on function public.anular_link_constancia(uuid) from public, anon;
revoke execute on function public.anular_constancia(uuid, text) from public, anon;
grant  execute on function public.renovar_link_constancia(uuid) to authenticated;
grant  execute on function public.anular_link_constancia(uuid) to authenticated;
grant  execute on function public.anular_constancia(uuid, text) to authenticated;

revoke execute on function public.link_entrega(uuid, boolean) from public, anon;
revoke execute on function public.anular_link_entrega(uuid) from public, anon;
revoke execute on function public.registrar_constancia(uuid, uuid[], text, text, text, text) from public, anon;
revoke execute on function public.autos_para_entregar_app(uuid) from public, anon;
grant  execute on function public.link_entrega(uuid, boolean) to authenticated;
grant  execute on function public.anular_link_entrega(uuid) to authenticated;
grant  execute on function public.registrar_constancia(uuid, uuid[], text, text, text, text) to authenticated;
grant  execute on function public.autos_para_entregar_app(uuid) to authenticated;

-- Con link (sin sesión): el chofer y el cliente
revoke execute on function public.entrega_por_link(text) from public;
revoke execute on function public.registrar_constancia_link(text, uuid[], text, text, text, text) from public;
revoke execute on function public.constancia_publica(text) from public;
grant  execute on function public.entrega_por_link(text) to anon, authenticated;
grant  execute on function public.registrar_constancia_link(text, uuid[], text, text, text, text) to anon, authenticated;
grant  execute on function public.constancia_publica(text) to anon, authenticated;
