-- =============================================================================
-- Notificaciones en el celular (Web Push): resumen de cobros y viajes de mañana
-- =============================================================================
-- Cada usuario activa las notificaciones en cada dispositivo (suscripciones_push) y elige qué
-- recibir (preferencias_notificacion, una por usuario). Una función programada de Netlify, cada
-- 15 minutos, pide a generar_notificaciones() lo que hay que mandar y después informa con
-- marcar_notificaciones() qué salió. Esa función NO usa la clave de servicio: entra con la clave
-- pública (anon) y un secreto compartido que vive en el Vault de Supabase y en Netlify.
--
-- Las funciones con SECURITY DEFINER leen todas las empresas (el dueño de las tablas saltea RLS):
-- por eso cada consulta filtra a mano por la empresa del perfil de cada usuario.
-- Nada se borra: una suscripción se da de baja (baja_en) y una notificación queda como registro.

-- -----------------------------------------------------------------------------
-- 0. Interruptor por empresa (backoffice)
-- -----------------------------------------------------------------------------
insert into public.funciones (clave, nombre, descripcion, por_defecto, depende_de, orden) values
  ('notificaciones', 'Notificaciones', 'Avisos en el celular: cobros pendientes y viajes del día siguiente.', true, null, 10)
on conflict (clave) do nothing;

-- -----------------------------------------------------------------------------
-- 1. Tablas
-- -----------------------------------------------------------------------------
-- Solo servicios de push conocidos: la función de Netlify hace un POST a esta dirección, y no
-- tiene que poder apuntarse a cualquier lado.
create or replace function public.endpoint_push_valido(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is not null and char_length(p) <= 1000
     and p ~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/[^\s]+$'
$$;
revoke execute on function public.endpoint_push_valido(text) from public, anon;
grant  execute on function public.endpoint_push_valido(text) to authenticated;

create table public.suscripciones_push (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null references public.empresas (id),
  user_id          uuid not null references auth.users (id),
  endpoint         text not null unique check (public.endpoint_push_valido(endpoint)),
  p256dh           text not null check (p256dh ~ '^[A-Za-z0-9_-]{40,200}$'),
  auth             text not null check (auth ~ '^[A-Za-z0-9_-]{10,100}$'),
  user_agent       text check (char_length(user_agent) <= 300),
  creado_en        timestamptz not null default now(),
  ultimo_envio_en  timestamptz,
  baja_en          timestamptz
);
create index suscripciones_push_vigentes on public.suscripciones_push (user_id) where baja_en is null;
alter table public.suscripciones_push enable row level security;
revoke all on public.suscripciones_push from public, anon, authenticated;
grant select on public.suscripciones_push to authenticated;
create policy suscripciones_push_propias on public.suscripciones_push for select to authenticated
  using (user_id = auth.uid() and empresa_id = public.mi_empresa());

create table public.preferencias_notificacion (
  user_id             uuid primary key references auth.users (id),
  empresa_id          uuid not null references public.empresas (id),
  resumen_cobros      boolean not null,
  proximo_viaje       boolean not null default true,
  ocultar_montos      boolean not null default false,
  -- Horas enteras de Buenos Aires. desde = hasta: sin silencio. 22 a 8 cruza la medianoche.
  silencio_desde      smallint not null default 22 check (silencio_desde between 0 and 23),
  silencio_hasta      smallint not null default 8 check (silencio_hasta between 0 and 23),
  hora_resumen        smallint not null default 9 check (hora_resumen between 0 and 23),
  hora_proximo_viaje  smallint not null default 19 check (hora_proximo_viaje between 0 and 23),
  cambiado_en         timestamptz not null default now()
);
alter table public.preferencias_notificacion enable row level security;
revoke all on public.preferencias_notificacion from public, anon, authenticated;
grant select on public.preferencias_notificacion to authenticated;
create policy preferencias_notificacion_propias on public.preferencias_notificacion for select to authenticated
  using (user_id = auth.uid() and empresa_id = public.mi_empresa());
create trigger trg_aud_preferencias_notificacion after insert or update on public.preferencias_notificacion
  for each row execute function public.registrar_auditoria();

create table public.notificaciones (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresas (id),
  user_id       uuid not null references auth.users (id),
  tipo          text not null check (tipo in ('resumen_cobros', 'proximo_viaje', 'prueba')),
  clave         text not null,
  -- Datos para armar el texto (sin montos si el usuario pidió ocultarlos). El texto lo arma la app.
  datos         jsonb not null default '{}'::jsonb,
  url           text not null check (url ~ '^/[a-z]'),
  creado_en     timestamptz not null default now(),
  vence_en      timestamptz not null,
  enviado_en    timestamptz,
  intentos      int not null default 0,
  ultimo_error  text check (char_length(ultimo_error) <= 300),
  unique (user_id, tipo, clave)
);
create index notificaciones_pendientes on public.notificaciones (creado_en) where enviado_en is null;
alter table public.notificaciones enable row level security;
revoke all on public.notificaciones from public, anon, authenticated;
grant select on public.notificaciones to authenticated;
create policy notificaciones_propias on public.notificaciones for select to authenticated
  using (user_id = auth.uid() and empresa_id = public.mi_empresa());

-- Corridas de la función programada (de plataforma: sin empresa, nadie la lee directo).
create table public.notificaciones_corridas (
  id        bigint generated always as identity primary key,
  en        timestamptz not null default now(),
  ok        boolean not null,
  cantidad  int not null default 0
);
alter table public.notificaciones_corridas enable row level security;
revoke all on public.notificaciones_corridas from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Ayudas
-- -----------------------------------------------------------------------------
create or replace function public.en_silencio(p_hora int, p_desde int, p_hasta int)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_desde = p_hasta then false
    when p_desde < p_hasta then p_hora >= p_desde and p_hora < p_hasta
    else p_hora >= p_desde or p_hora < p_hasta
  end
$$;
revoke execute on function public.en_silencio(int, int, int) from public, anon;
grant  execute on function public.en_silencio(int, int, int) to authenticated;

-- ¿Es el secreto de la función programada? Sin secreto en el Vault (o corto), nunca.
-- Compara los sha256: no deja adivinar el secreto letra por letra.
create or replace function public.secreto_notificaciones_valido(p_secreto text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_guardado text;
begin
  if p_secreto is null or to_regclass('vault.decrypted_secrets') is null then
    return false;
  end if;
  execute $q$select max(decrypted_secret) from vault.decrypted_secrets where name = 'notificaciones_secreto'$q$ into v_guardado;
  if v_guardado is null or char_length(v_guardado) < 32 then
    return false;
  end if;
  return pg_catalog.sha256(convert_to(p_secreto, 'UTF8')) = pg_catalog.sha256(convert_to(v_guardado, 'UTF8'));
end;
$$;
revoke execute on function public.secreto_notificaciones_valido(text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Lo que hace el usuario desde Más → Notificaciones
-- -----------------------------------------------------------------------------
create or replace function public.exigir_usuario_notificaciones()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_empresa uuid := public.mi_empresa();
begin
  if auth.uid() is null or v_empresa is null or coalesce(public.mi_rol(), '') not in ('dueno', 'administrativo') then
    raise exception 'No tenés permiso para las notificaciones' using errcode = '42501';
  end if;
  if not public.funcion_activa_en(v_empresa, 'notificaciones') then
    raise exception 'Las notificaciones no están disponibles para tu empresa' using errcode = '42501';
  end if;
  return v_empresa;
end;
$$;
revoke execute on function public.exigir_usuario_notificaciones() from public, anon, authenticated;

create or replace function public.suscribir_push(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_empresa uuid := public.exigir_usuario_notificaciones();
  v_actual  public.suscripciones_push%rowtype;
  v_id      uuid;
begin
  if not public.endpoint_push_valido(p_endpoint) then
    raise exception 'Este navegador no es compatible con las notificaciones' using errcode = '22023';
  end if;
  select * into v_actual from public.suscripciones_push where endpoint = p_endpoint for update;
  if not found then
    insert into public.suscripciones_push (empresa_id, user_id, endpoint, p256dh, auth, user_agent)
    values (v_empresa, auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
    returning id into v_id;
  else
  -- El mismo navegador con otro usuario: se pasa solo si prueba que es ese navegador (mismas claves).
    if v_actual.user_id <> auth.uid() and (v_actual.p256dh <> p_p256dh or v_actual.auth <> p_auth) then
      raise exception 'Este dispositivo ya está registrado. Desactivá las notificaciones y volvé a activarlas.' using errcode = '42501';
    end if;
    update public.suscripciones_push
       set user_id = auth.uid(), empresa_id = v_empresa, p256dh = p_p256dh, auth = p_auth,
           user_agent = left(p_user_agent, 300), baja_en = null
     where id = v_actual.id;
    v_id := v_actual.id;
  end if;
  -- Como mucho 5 dispositivos activos por usuario: el más viejo se da de baja.
  update public.suscripciones_push set baja_en = now()
   where user_id = auth.uid() and baja_en is null
     and id not in (select id from public.suscripciones_push
                     where user_id = auth.uid() and baja_en is null
                     order by (id = v_id) desc, creado_en desc limit 5);
end;
$$;
revoke execute on function public.suscribir_push(text, text, text, text) from public, anon;
grant  execute on function public.suscribir_push(text, text, text, text) to authenticated;

-- También al cerrar sesión (en una compu compartida, no le llegan avisos a otra persona).
-- No exige el interruptor: siempre se puede dejar de recibir.
create or replace function public.desuscribir_push(p_endpoint text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.suscripciones_push set baja_en = now()
  where endpoint = p_endpoint and user_id = auth.uid() and baja_en is null
$$;
revoke execute on function public.desuscribir_push(text) from public, anon;
grant  execute on function public.desuscribir_push(text) to authenticated;

-- Preferencias con los valores por defecto (sin fila todavía): el resumen de cobros, para el dueño.
create or replace function public.mis_preferencias_notificacion()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'resumen_cobros', coalesce(pr.resumen_cobros, pf.rol = 'dueno'),
    'proximo_viaje', coalesce(pr.proximo_viaje, true),
    -- Por defecto el dueño no ve la plata con el celular bloqueado; el administrativo sí.
    'ocultar_montos', coalesce(pr.ocultar_montos, pf.rol = 'dueno'),
    'silencio_desde', coalesce(pr.silencio_desde, 22),
    'silencio_hasta', coalesce(pr.silencio_hasta, 8),
    'hora_resumen', coalesce(pr.hora_resumen, 9),
    'hora_proximo_viaje', coalesce(pr.hora_proximo_viaje, 19))
  from public.perfiles pf
  left join public.preferencias_notificacion pr on pr.user_id = pf.user_id and pr.empresa_id = pf.empresa_id
  where pf.user_id = auth.uid() and pf.activo
$$;
revoke execute on function public.mis_preferencias_notificacion() from public, anon;
grant  execute on function public.mis_preferencias_notificacion() to authenticated;

create or replace function public.guardar_preferencias_notificacion(
  p_resumen_cobros boolean,
  p_proximo_viaje  boolean,
  p_ocultar_montos boolean,
  p_silencio_desde int,
  p_silencio_hasta int
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_empresa uuid := public.exigir_usuario_notificaciones();
begin
  if p_resumen_cobros is null or p_proximo_viaje is null or p_ocultar_montos is null
     or p_silencio_desde is null or p_silencio_hasta is null
     or p_silencio_desde not between 0 and 23 or p_silencio_hasta not between 0 and 23 then
    raise exception 'Revisá los datos de las notificaciones' using errcode = '22023';
  end if;
  insert into public.preferencias_notificacion
    (user_id, empresa_id, resumen_cobros, proximo_viaje, ocultar_montos, silencio_desde, silencio_hasta)
  values (auth.uid(), v_empresa, p_resumen_cobros, p_proximo_viaje, p_ocultar_montos, p_silencio_desde, p_silencio_hasta)
  on conflict (user_id) do update
    set empresa_id = excluded.empresa_id, resumen_cobros = excluded.resumen_cobros,
        proximo_viaje = excluded.proximo_viaje, ocultar_montos = excluded.ocultar_montos,
        silencio_desde = excluded.silencio_desde, silencio_hasta = excluded.silencio_hasta,
        cambiado_en = now();
end;
$$;
revoke execute on function public.guardar_preferencias_notificacion(boolean, boolean, boolean, int, int) from public, anon;
grant  execute on function public.guardar_preferencias_notificacion(boolean, boolean, boolean, int, int) to authenticated;

-- «Probar»: una notificación para uno mismo (como mucho una por minuto). La manda la app con las
-- suscripciones que el usuario ya ve por RLS, y después la marca con marcar_mi_prueba().
create or replace function public.probar_push()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_empresa uuid := public.exigir_usuario_notificaciones();
  v_id      uuid;
begin
  if exists (select 1 from public.notificaciones
             where user_id = auth.uid() and tipo = 'prueba' and creado_en > now() - interval '1 minute') then
    raise exception 'Ya mandamos una de prueba: esperá un minuto' using errcode = '22023';
  end if;
  insert into public.notificaciones (empresa_id, user_id, tipo, clave, url, vence_en)
  values (v_empresa, auth.uid(), 'prueba', gen_random_uuid()::text, '/mas/notificaciones', now() + interval '10 minutes')
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.probar_push() from public, anon;
grant  execute on function public.probar_push() to authenticated;

create or replace function public.marcar_mi_prueba(p_id uuid, p_ok boolean, p_error text, p_bajas uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.notificaciones
     set enviado_en = case when p_ok then now() end, intentos = intentos + 1,
         ultimo_error = case when not p_ok then left(p_error, 300) end
   where id = p_id and user_id = auth.uid() and tipo = 'prueba' and enviado_en is null;
  if found and p_bajas is not null then
    update public.suscripciones_push set baja_en = now()
    where id = any (p_bajas) and user_id = auth.uid() and baja_en is null;
  end if;
end;
$$;
revoke execute on function public.marcar_mi_prueba(uuid, boolean, text, uuid[]) from public, anon;
grant  execute on function public.marcar_mi_prueba(uuid, boolean, text, uuid[]) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. La función programada (anon + secreto)
-- -----------------------------------------------------------------------------
-- Arma las notificaciones del momento p_ahora (sin repetir) y devuelve las pendientes con sus
-- dispositivos. La hora se recibe para poder probarla; solo la llama generar_notificaciones().
-- {"notificaciones": [{"id", "tipo", "datos", "url", "suscripciones": [{"id", "endpoint", "p256dh", "auth"}]}]}
create or replace function public.preparar_notificaciones(p_ahora timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hoy     date := (p_ahora at time zone 'America/Argentina/Buenos_Aires')::date;
  v_hora    int := extract(hour from p_ahora at time zone 'America/Argentina/Buenos_Aires')::int;
  v_fin_hoy timestamptz := (v_hoy + 1)::timestamp at time zone 'America/Argentina/Buenos_Aires';
  v_salida  jsonb;
  v_cantidad int;
begin
  create temporary table if not exists destinatarios_notif (
    user_id uuid, empresa_id uuid, resumen_cobros boolean, proximo_viaje boolean, ocultar boolean,
    silencio_desde int, silencio_hasta int, hora_resumen int, hora_proximo_viaje int
  ) on commit drop;
  truncate destinatarios_notif;
  insert into destinatarios_notif
  select pf.user_id, pf.empresa_id,
         coalesce(pr.resumen_cobros, pf.rol = 'dueno'), coalesce(pr.proximo_viaje, true), coalesce(pr.ocultar_montos, pf.rol = 'dueno'),
         coalesce(pr.silencio_desde, 22), coalesce(pr.silencio_hasta, 8),
         coalesce(pr.hora_resumen, 9), coalesce(pr.hora_proximo_viaje, 19)
  from public.perfiles pf
  left join public.preferencias_notificacion pr on pr.user_id = pf.user_id and pr.empresa_id = pf.empresa_id
  where pf.activo and pf.rol in ('dueno', 'administrativo')
    and exists (select 1 from public.suscripciones_push s
                where s.user_id = pf.user_id and s.empresa_id = pf.empresa_id and s.baja_en is null)
    and public.funcion_activa_en(pf.empresa_id, 'notificaciones');

  -- Resumen de cobros: autos entregados con saldo, por moneda, una vez por día.
  insert into public.notificaciones (empresa_id, user_id, tipo, clave, datos, url, vence_en)
  select d.empresa_id, d.user_id, 'resumen_cobros', v_hoy::text,
         case when d.ocultar then jsonb_build_object('clientes', s.clientes, 'vencidos', s.vencidos)
              else jsonb_build_object('clientes', s.clientes, 'vencidos', s.vencidos, 'montos', s.montos) end,
         '/cobros', v_fin_hoy
  from destinatarios_notif d
  cross join lateral (
    select count(distinct i.cliente_id)::int as clientes,
           count(distinct i.cliente_id) filter (where i.vencido)::int as vencidos,
           (select jsonb_object_agg(m.moneda, m.total)
              from (select x.moneda, sum(x.saldo_centavos) as total
                    from public.v_items_saldo x
                    where x.empresa_id = d.empresa_id and x.estado_cobro in ('pendiente', 'parcial')
                      and x.fecha_entrega is not null and x.saldo_centavos > 0
                    group by x.moneda) m) as montos
    from public.v_items_saldo i
    where i.empresa_id = d.empresa_id and i.estado_cobro in ('pendiente', 'parcial')
      and i.fecha_entrega is not null and i.saldo_centavos > 0
  ) s
  where d.resumen_cobros and v_hora >= d.hora_resumen
    and not public.en_silencio(v_hora, d.silencio_desde, d.silencio_hasta)
    and s.clientes > 0
    and not exists (select 1 from public.notificaciones n
                    where n.user_id = d.user_id and n.tipo = 'resumen_cobros' and n.clave = v_hoy::text)
  on conflict (user_id, tipo, clave) do nothing;

  -- Mañana sale un viaje: todos los del día siguiente en una sola notificación.
  insert into public.notificaciones (empresa_id, user_id, tipo, clave, datos, url, vence_en)
  select d.empresa_id, d.user_id, 'proximo_viaje', (v_hoy + 1)::text,
         jsonb_build_object('viajes', vj.lista),
         case when vj.n = 1 then '/viajes/' || vj.primero else '/calendario' end,
         v_fin_hoy
  from destinatarios_notif d
  cross join lateral (
    select count(*)::int as n,
           (array_agg(v.id order by v.numero))[1] as primero,
           jsonb_agg(jsonb_build_object(
             'numero', v.numero, 'origen', v.origen, 'destino', v.destino, 'unidad', u.nombre,
             'autos', (select count(*) from public.items_viaje it where it.viaje_id = v.id and not it.cancelado))
             order by v.numero) as lista
    from public.viajes v
    left join public.unidades u on u.id = v.unidad_id
    where v.empresa_id = d.empresa_id and v.fecha_salida = v_hoy + 1 and v.estado in ('programado', 'reprogramado')
  ) vj
  where d.proximo_viaje and v_hora >= d.hora_proximo_viaje
    and not public.en_silencio(v_hora, d.silencio_desde, d.silencio_hasta)
    and vj.n > 0
    and not exists (select 1 from public.notificaciones n
                    where n.user_id = d.user_id and n.tipo = 'proximo_viaje' and n.clave = (v_hoy + 1)::text)
  on conflict (user_id, tipo, clave) do nothing;

  -- Pendientes (las nuevas y las que fallaron hace poco), de usuarios que siguen activos, con su
  -- rol y la funcionalidad prendida (pueden haber cambiado desde que se armó el aviso).
  -- El intento se cuenta al entregarlas: si la función de Netlify se corta antes de marcar,
  -- cada aviso sale como mucho 3 veces. Tandas de 100 y hasta 10 dispositivos por aviso.
  with elegidas as (
    select n.id
    from public.notificaciones n
    join public.perfiles pf on pf.user_id = n.user_id and pf.empresa_id = n.empresa_id and pf.activo
                            and pf.rol in ('dueno', 'administrativo')
    left join public.preferencias_notificacion pr on pr.user_id = n.user_id and pr.empresa_id = n.empresa_id
    where n.enviado_en is null and n.tipo <> 'prueba' and n.intentos < 3 and n.vence_en > p_ahora
      and public.funcion_activa_en(n.empresa_id, 'notificaciones')
      -- Un reintento respeta las preferencias de ahora: el aviso apagado o el silencio no salen.
      and case n.tipo when 'resumen_cobros' then coalesce(pr.resumen_cobros, pf.rol = 'dueno')
                      when 'proximo_viaje' then coalesce(pr.proximo_viaje, true) else false end
      and not public.en_silencio(v_hora, coalesce(pr.silencio_desde, 22), coalesce(pr.silencio_hasta, 8))
      and exists (select 1 from public.suscripciones_push s
                  where s.user_id = n.user_id and s.empresa_id = n.empresa_id and s.baja_en is null)
    order by n.creado_en
    limit 100
    for update of n skip locked
  ), entregadas as (
    update public.notificaciones n set intentos = n.intentos + 1
      from elegidas e
     where n.id = e.id
    returning n.id, n.user_id, n.empresa_id, n.tipo, n.datos, n.url, n.creado_en
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           -- «No mostrar montos» prendido después de armar el aviso: tampoco sale la plata.
           'id', m.id, 'tipo', m.tipo,
           'datos', case when coalesce((select pr.ocultar_montos from public.preferencias_notificacion pr
                                         where pr.user_id = m.user_id and pr.empresa_id = m.empresa_id),
                                       (select pf.rol = 'dueno' from public.perfiles pf where pf.user_id = m.user_id))
                         then m.datos - 'montos' else m.datos end,
           'url', m.url,
           'suscripciones', (select jsonb_agg(jsonb_build_object('id', x.id, 'endpoint', x.endpoint, 'p256dh', x.p256dh, 'auth', x.auth))
                               from (select s.id, s.endpoint, s.p256dh, s.auth
                                       from public.suscripciones_push s
                                      where s.user_id = m.user_id and s.empresa_id = m.empresa_id and s.baja_en is null
                                      order by s.creado_en desc limit 10) x))
           order by m.creado_en), '[]'::jsonb),
         count(*)::int
    into v_salida, v_cantidad
  from entregadas m;

  return jsonb_build_object('notificaciones', v_salida, 'cantidad', v_cantidad);
end;
$$;
revoke execute on function public.preparar_notificaciones(timestamptz) from public, anon, authenticated;

-- La que llama la función programada de Netlify (clave anon + secreto).
create or replace function public.generar_notificaciones(p_secreto text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_r jsonb;
begin
  -- Con un secreto inválido no se escribe nada: nadie puede llenar la base llamando con la clave pública.
  if not public.secreto_notificaciones_valido(p_secreto) then
    return jsonb_build_object('error', 'no_autorizado');
  end if;
  -- Dos corridas a la vez (o una repetida enseguida) no mandan dos veces.
  perform pg_advisory_xact_lock(hashtext('trakroad_generar_notificaciones'));
  if exists (select 1 from public.notificaciones_corridas where ok and en > now() - interval '5 minutes') then
    return jsonb_build_object('notificaciones', '[]'::jsonb, 'omitido', 'muy_seguido');
  end if;
  v_r := public.preparar_notificaciones(now());
  insert into public.notificaciones_corridas (ok, cantidad) values (true, (v_r ->> 'cantidad')::int);
  return jsonb_build_object('notificaciones', v_r -> 'notificaciones');
end;
$$;
revoke execute on function public.generar_notificaciones(text) from public, authenticated;
grant  execute on function public.generar_notificaciones(text) to anon;

-- Lo que salió: [{"id", "ok", "error", "bajas": [id de suscripción que el servicio dio por vencida]}].
-- Solo toca notificaciones todavía sin mandar, y solo da de baja dispositivos de su mismo usuario.
create or replace function public.marcar_notificaciones(p_secreto text, p_resultados jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fila    jsonb;
  v_id      uuid;
  v_usuario uuid;
  v_n       int := 0;
begin
  if not public.secreto_notificaciones_valido(p_secreto) then
    return -1;
  end if;
  if jsonb_typeof(p_resultados) is distinct from 'array' then
    return 0;
  end if;
  for v_fila in select value from jsonb_array_elements(p_resultados) limit 1000 loop
    continue when coalesce(v_fila ->> 'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
    v_id := (v_fila ->> 'id')::uuid;
    -- El intento ya se contó al entregarla (preparar_notificaciones).
    update public.notificaciones
       set enviado_en = case when v_fila ->> 'ok' = 'true' then now() end,
           ultimo_error = case when v_fila ->> 'ok' = 'true' then null else left(v_fila ->> 'error', 300) end
     where id = v_id and enviado_en is null and tipo <> 'prueba'
    returning user_id into v_usuario;
    continue when v_usuario is null;
    v_n := v_n + 1;
    update public.suscripciones_push s set baja_en = now()
     where s.user_id = v_usuario and s.baja_en is null
       and s.id::text in (select jsonb_array_elements_text(case when jsonb_typeof(v_fila -> 'bajas') = 'array' then v_fila -> 'bajas' else '[]'::jsonb end));
    update public.suscripciones_push s set ultimo_envio_en = now()
     where s.user_id = v_usuario and s.baja_en is null and v_fila ->> 'ok' = 'true';
    v_usuario := null;
  end loop;
  return v_n;
end;
$$;
revoke execute on function public.marcar_notificaciones(text, jsonb) from public, authenticated;
grant  execute on function public.marcar_notificaciones(text, jsonb) to anon;
