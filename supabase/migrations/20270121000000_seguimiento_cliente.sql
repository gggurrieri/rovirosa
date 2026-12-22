-- =============================================================================
-- TrakRoad · Link de seguimiento del cliente (entrega 3), UNO POR CLIENTE
--   1. empresas: whatsapp_contacto (botón «Escribirle a …» de la página pública; sin dato, no
--      hay botón), seguimiento_vence_dias (180: el link se estira a hoy + N en cada envío, sin
--      tope absoluto; «Link nuevo» lo corta) y seguimiento_entregados_dias (30: cuántos días se
--      siguen viendo los autos ya entregados). Son datos de cada empresa, no del código.
--   2. seguimiento_links: un link vigente por cliente (índice único parcial). Nadie la lee ni la
--      escribe directo (ni siquiera select: el token sale solo por función). Nada se borra: un
--      link se anula (anulado_en) y no se «des-anula». La auditoría NO copia el token.
--   3. link_seguimiento(): «📍 Mandar seguimiento» (ficha y viaje) y «Link nuevo» (p_nuevo).
--      Bloquea la fila del cliente (for update) para que dos toques a la vez no choquen. Si el
--      vigente venció, lo anula y crea otro. Anota el último envío (no más de 1 vez por minuto,
--      así un doble toque no se audita dos veces). «Link nuevo» no cuenta como envío.
--      Cuando exista la cuenta en solo lectura (modelo comercial), esta función ESCRIBE: tiene
--      que respetar ese chequeo. La página pública solo lee y sigue andando.
--   4. anular_link_seguimiento() y estado_seguimiento() (sin token) para la oficina.
--   5. seguimiento_publico(): lo único que ve el cliente con el link, sin sesión. El mismo null
--      para token con mal formato, inexistente, anulado, vencido o cliente desactivado (nadie
--      distingue un caso de otro). Origen y destino: solo la localidad (localidad_publica). Patente:
--      «…» y los últimos 3. Une cada tabla por empresa_id del link. No salen: nombre del
--      cliente, número o código de viaje, ids, chofer, unidad, ubicación, fotos, direcciones,
--      contactos, receptor, DNI, precios, saldos ni el chasis completo (si no hay patente, solo
--      …los últimos 6; …los últimos 3 si tiene 6 o menos). Los cancelados no aparecen. Tope de
--      200 autos ("mas": true si hay más). El link de la constancia sale solo si su token está
--      vigente, la constancia no está anulada, es del MISMO cliente y ya se le mandó
--      (constancia_envios).
--   6. guardar_empresa(): copiada completa de 20261214000000, ahora con search_path vacío (nombres
--      calificados); suma p_whatsapp (null = no tocar,
--      '' = borrar). Se borra la versión de 3 parámetros (las llamadas viejas siguen andando por
--      el valor por defecto).
-- Sin contador de intentos (deuda aceptada, como constancia, recibo y link del chofer: ver README).
-- Se puede volver a correr sin error.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Datos de la empresa
-- -----------------------------------------------------------------------------
alter table public.empresas add column if not exists whatsapp_contacto text;
alter table public.empresas add column if not exists seguimiento_vence_dias int not null default 180;
alter table public.empresas add column if not exists seguimiento_entregados_dias int not null default 30;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'empresas_whatsapp_contacto_formato' and conrelid = 'public.empresas'::regclass) then
    -- La misma regla que clientes.whatsapp
    alter table public.empresas add constraint empresas_whatsapp_contacto_formato
      check (whatsapp_contacto is null or whatsapp_contacto ~ '^\+?[0-9]{8,19}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'empresas_seguimiento_vence_dias' and conrelid = 'public.empresas'::regclass) then
    alter table public.empresas add constraint empresas_seguimiento_vence_dias check (seguimiento_vence_dias between 7 and 365);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'empresas_seguimiento_entregados_dias' and conrelid = 'public.empresas'::regclass) then
    alter table public.empresas add constraint empresas_seguimiento_entregados_dias check (seguimiento_entregados_dias between 1 and 90);
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Links de seguimiento
-- -----------------------------------------------------------------------------
create table if not exists public.seguimiento_links (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null default public.mi_empresa() references public.empresas (id),
  cliente_id       uuid not null references public.clientes (id),
  token            text not null unique check (token ~ '^[0-9a-f]{64}$'),
  vence            date not null,
  creado_por       uuid default auth.uid(),
  creado_en        timestamptz not null default now(),
  -- Registro mínimo del último envío; el historial queda en la auditoría
  ultimo_envio_en  timestamptz,
  ultimo_envio_por uuid,
  anulado_en       timestamptz,
  anulado_por      uuid
);
create unique index if not exists seguimiento_links_uno_vigente on public.seguimiento_links (cliente_id) where anulado_en is null;
create index if not exists seguimiento_links_empresa_cliente on public.seguimiento_links (empresa_id, cliente_id);

alter table public.seguimiento_links enable row level security;
drop policy if exists seguimiento_links_select on public.seguimiento_links;
-- La política queda por si algún día se da select; hoy nadie tiene permiso directo.
create policy seguimiento_links_select on public.seguimiento_links for select to authenticated
  using (empresa_id = (select public.mi_empresa()) and (select public.puedo_editar()));
revoke all on public.seguimiento_links from public, anon, authenticated;

-- El cliente es de la misma empresa; no se borra; token, cliente y empresa no cambian; un link
-- anulado no vuelve a andar.
create or replace function public.blindar_seguimiento_link()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Un link de seguimiento no se borra: se anula';
  end if;
  if tg_op = 'UPDATE' then
    if new.token is distinct from old.token or new.cliente_id is distinct from old.cliente_id or new.empresa_id is distinct from old.empresa_id then
      raise exception 'El link de seguimiento no cambia de token, cliente ni empresa';
    end if;
    if old.anulado_en is not null and new.anulado_en is distinct from old.anulado_en then
      raise exception 'Un link de seguimiento anulado no vuelve a andar';
    end if;
    return new;
  end if;
  perform public.verificar_misma_empresa('public.clientes', new.cliente_id, new.empresa_id, 'El cliente');
  return new;
end;
$$;
drop trigger if exists trg_blindar_seguimiento_link on public.seguimiento_links;
create trigger trg_blindar_seguimiento_link before insert or update or delete on public.seguimiento_links
for each row execute function public.blindar_seguimiento_link();

-- Auditoría sin copiar el token (es la llave del link), como auditar_recibo.
create or replace function public.auditar_seguimiento_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.auditoria (empresa_id, tabla, registro_id, accion, antes, despues)
  values (new.empresa_id, 'seguimiento_links', new.id, tg_op,
          case when tg_op = 'UPDATE' then to_jsonb(old) - 'token' end,
          to_jsonb(new) - 'token');
  return new;
end;
$$;
drop trigger if exists trg_aud_seguimiento_links on public.seguimiento_links;
create trigger trg_aud_seguimiento_links after insert or update on public.seguimiento_links
for each row execute function public.auditar_seguimiento_link();

-- -----------------------------------------------------------------------------
-- 3. Mandar seguimiento / Link nuevo
-- -----------------------------------------------------------------------------
create or replace function public.link_seguimiento(p_cliente_id uuid, p_nuevo boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_hoy     date := public.hoy_ar();
  v_nuevo   boolean := coalesce(p_nuevo, false);
  v_activo  boolean;
  v_dias    int;
  v_id      uuid;
  v_token   text;
  v_vence   date;
  v_envio   timestamptz;
  v_hay     boolean := false;
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para mandar el seguimiento' using errcode = '42501';
  end if;
  -- Bloquea al cliente: dos toques a la vez se resuelven de a uno (sin chocar con el índice único).
  select c.activo into v_activo
  from public.clientes c
  where c.id = p_cliente_id and c.empresa_id = v_empresa
  for update;
  if not found then
    raise exception 'No se encontró el cliente' using errcode = 'P0002';
  end if;
  if not v_activo then
    raise exception 'El cliente está desactivado: activalo para mandarle el seguimiento' using errcode = '22023';
  end if;
  select e.seguimiento_vence_dias into v_dias from public.empresas e where e.id = v_empresa;

  select s.id, s.token, s.vence, s.ultimo_envio_en into v_id, v_token, v_vence, v_envio
  from public.seguimiento_links s
  where s.cliente_id = p_cliente_id and s.empresa_id = v_empresa and s.anulado_en is null;
  v_hay := found;

  -- «Link nuevo», o el vigente ya venció: se anula y se hace otro.
  if v_hay and (v_nuevo or v_vence < v_hoy) then
    update public.seguimiento_links set anulado_en = now(), anulado_por = auth.uid() where id = v_id;
    v_hay := false;
  end if;

  if not v_hay then
    v_token := public.token_nuevo();
    v_vence := v_hoy + v_dias;
    insert into public.seguimiento_links (empresa_id, cliente_id, token, vence, creado_por, ultimo_envio_en, ultimo_envio_por)
    values (v_empresa, p_cliente_id, v_token, v_vence, auth.uid(),
            case when v_nuevo then null else now() end, case when v_nuevo then null else auth.uid() end);
  else
    -- El mismo link (no rompe lo ya mandado): dura N días desde hoy; nunca se acorta.
    -- Un doble toque dentro del minuto no vuelve a anotar el envío.
    if v_vence < v_hoy + v_dias or v_envio is null or v_envio < now() - interval '60 seconds' then
      v_vence := greatest(v_vence, v_hoy + v_dias);
      update public.seguimiento_links
      set vence = v_vence,
          ultimo_envio_en = case when v_envio is null or v_envio < now() - interval '60 seconds' then now() else ultimo_envio_en end,
          ultimo_envio_por = case when v_envio is null or v_envio < now() - interval '60 seconds' then auth.uid() else ultimo_envio_por end
      where id = v_id;
    end if;
  end if;
  return jsonb_build_object('token', v_token, 'vence', v_vence);
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Anular y estado (sin token)
-- -----------------------------------------------------------------------------
create or replace function public.anular_link_seguimiento(p_cliente_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_empresa uuid := public.mi_empresa();
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para cambiar el seguimiento' using errcode = '42501';
  end if;
  perform 1 from public.clientes c where c.id = p_cliente_id and c.empresa_id = v_empresa for update;
  if not found then
    raise exception 'No se encontró el cliente' using errcode = 'P0002';
  end if;
  update public.seguimiento_links
  set anulado_en = now(), anulado_por = auth.uid()
  where cliente_id = p_cliente_id and empresa_id = v_empresa and anulado_en is null;
end;
$$;

create or replace function public.estado_seguimiento(p_cliente_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_r       jsonb;
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para ver el seguimiento' using errcode = '42501';
  end if;
  if not exists (select 1 from public.clientes c where c.id = p_cliente_id and c.empresa_id = v_empresa) then
    return null;
  end if;
  select jsonb_build_object('vigente', s.vence >= public.hoy_ar(), 'vence', s.vence, 'ultimo_envio_en', s.ultimo_envio_en)
  into v_r
  from public.seguimiento_links s
  where s.cliente_id = p_cliente_id and s.empresa_id = v_empresa and s.anulado_en is null;
  return coalesce(v_r, jsonb_build_object('vigente', false, 'vence', null, 'ultimo_envio_en', null));
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Lo que ve el cliente con el link (sin sesión)
-- -----------------------------------------------------------------------------
-- Origen y destino son texto libre: a veces traen una dirección («Av. del Libertador 15.000, San
-- Isidro»). Al cliente le sale solo la localidad. Partes separadas por coma (sin espacios ni partes
-- vacías): 1 parte → esa; 2 → la segunda («calle número, localidad»); 3 o más → la penúltima
-- («Juncal 1234, CABA, Buenos Aires» → «CABA»). Si lo elegido tiene un número (una calle con su
-- altura), null: la página muestra «A confirmar». La misma regla está en lib/seguimiento.ts.
create or replace function public.localidad_publica(p_texto text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when e ~ '[0-9]' then null else e end
  from (
    select case when cardinality(a) = 1 then a[1]
                when cardinality(a) = 2 then a[2]
                when cardinality(a) >= 3 then a[cardinality(a) - 1] end as e
    from (
      select array_agg(t order by n) as a
      from unnest(string_to_array(coalesce(p_texto, ''), ',')) with ordinality as u(x, n)
      cross join lateral (select btrim(u.x, E' \t\r\n') as t) b
      where b.t <> ''
    ) partes
  ) elegida
$$;

create or replace function public.seguimiento_publico(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with l as (
    select s.empresa_id, s.cliente_id, e.nombre as empresa, e.whatsapp_contacto, e.seguimiento_entregados_dias as dias
    from public.seguimiento_links s
    join public.clientes c on c.id = s.cliente_id and c.empresa_id = s.empresa_id
    join public.empresas e on e.id = s.empresa_id
    where p_token ~ '^[0-9a-f]{64}$' and s.token = p_token and s.anulado_en is null
      and s.vence >= public.hoy_ar() and c.activo
  ),
  a as (
    select i.id, i.creado_en, i.fecha_entrega, v.estado, v.fecha_salida, v.fecha_llegada_estimada, v.origen, v.destino,
           ve.marca, ve.modelo, ve.dominio, ve.vin, l.empresa_id, l.cliente_id,
           count(*) over () as total,
           row_number() over (order by
             i.fecha_entrega is not null,                                              -- en camino primero
             case when i.fecha_entrega is null then v.fecha_llegada_estimada end nulls last, -- por llegada, sin fecha al final
             case when i.fecha_entrega is null then v.fecha_salida end,
             i.fecha_entrega desc,                                                     -- entregados: el más nuevo primero
             i.creado_en, i.id) as orden
    from l
    join public.items_viaje i on i.cliente_id = l.cliente_id and i.empresa_id = l.empresa_id and not i.cancelado
    join public.viajes v on v.id = i.viaje_id and v.empresa_id = l.empresa_id and v.estado <> 'cancelado'
    left join public.vehiculos ve on ve.id = i.vehiculo_id and ve.empresa_id = l.empresa_id
    where (i.fecha_entrega is null and v.estado in ('programado', 'reprogramado', 'en_retiro', 'en_viaje'))
       or i.fecha_entrega >= public.hoy_ar() - l.dias
  )
  select jsonb_build_object(
    'empresa', l.empresa,
    'whatsapp', l.whatsapp_contacto,
    'dias', l.dias,
    'mas', coalesce((select max(a.total) from a), 0) > 200,
    'autos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'vehiculo', nullif(trim(concat_ws(' ', a.marca, a.modelo)), ''),
               -- Patente parcial: «…» y los últimos 3 (identifica el auto entre los del cliente sin publicar la patente)
               'patente', case when a.dominio is not null then '…' || right(a.dominio, 3) end,
               -- Solo el final: los últimos 6, o los últimos 3 si el chasis tiene 6 o menos (si no, saldría entero)
               'chasis', case when a.dominio is null and a.vin is not null
                              then '…' || right(a.vin, case when length(a.vin) <= 6 then 3 else 6 end) end,
               'estado', case when a.fecha_entrega is not null then 'entregado'
                              when a.estado = 'en_retiro' then 'retirando'
                              else a.estado end,
               'salida', a.fecha_salida,
               'llegada', a.fecha_llegada_estimada,
               'entregado', a.fecha_entrega,
               -- Solo la localidad (los campos son texto libre y pueden traer una dirección)
               'origen', public.localidad_publica(a.origen),
               'destino', public.localidad_publica(a.destino),
               'constancia', (
                 select co.token
                 from public.constancia_items ci
                 join public.constancias co on co.id = ci.constancia_id and co.empresa_id = a.empresa_id
                 where ci.item_id = a.id and ci.empresa_id = a.empresa_id and not ci.anulado
                   and co.cliente_id = a.cliente_id and co.anulada_en is null
                   and co.token_anulado_en is null and co.token_vence >= public.hoy_ar()
                   -- y que ya se le haya mandado a este cliente (no se publica una que la oficina no mandó)
                   and exists (select 1 from public.constancia_envios ce where ce.constancia_id = co.id and ce.empresa_id = a.empresa_id)
                 order by co.entregado_en desc
                 limit 1))
             order by a.orden)
      from a where a.orden <= 200), '[]'::jsonb))
  from l
$$;

-- -----------------------------------------------------------------------------
-- 6. Datos de la empresa: suma el WhatsApp de contacto
--    (copiada completa de 20261214000000_configuracion_solo_dueno.sql)
-- -----------------------------------------------------------------------------
drop function if exists public.guardar_empresa(text, text, int);
create or replace function public.guardar_empresa(p_nombre text, p_cuit text, p_dias_vencimiento int, p_whatsapp text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- null = no tocar; '' (o solo espacios) = borrar
  v_whatsapp text := trim(p_whatsapp);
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
  if v_whatsapp <> '' and v_whatsapp !~ '^\+?[0-9]{8,19}$' then
    raise exception 'Revisá el WhatsApp: con característica, por ejemplo 11 5555 1234' using errcode = '22023';
  end if;
  update public.empresas
  set nombre = trim(p_nombre), cuit = nullif(trim(coalesce(p_cuit, '')), ''), dias_vencimiento = p_dias_vencimiento,
      whatsapp_contacto = case when p_whatsapp is null then whatsapp_contacto else nullif(v_whatsapp, '') end
  where id = public.mi_empresa();
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Permisos
-- -----------------------------------------------------------------------------
revoke all on function public.blindar_seguimiento_link() from public, anon, authenticated;
revoke all on function public.auditar_seguimiento_link() from public, anon, authenticated;
revoke all on function public.localidad_publica(text) from public, anon, authenticated;
revoke all on function public.seguimiento_publico(text) from public;
grant execute on function public.seguimiento_publico(text) to anon, authenticated;
revoke all on function public.link_seguimiento(uuid, boolean) from public, anon;
revoke all on function public.anular_link_seguimiento(uuid) from public, anon;
revoke all on function public.estado_seguimiento(uuid) from public, anon;
grant execute on function public.link_seguimiento(uuid, boolean) to authenticated;
grant execute on function public.anular_link_seguimiento(uuid) to authenticated;
grant execute on function public.estado_seguimiento(uuid) to authenticated;
revoke all on function public.guardar_empresa(text, text, int, text) from public, anon;
grant execute on function public.guardar_empresa(text, text, int, text) to authenticated;
