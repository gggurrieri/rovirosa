-- =============================================================================
-- TrakRoad · Salud y rendimiento de la plataforma, con avisos por Telegram
--   1. Chequeo cada 10 minutos: la base visita la app (/login y /api/salud) con
--      pg_net y anota si respondió y cuánto tardó (chequeos_salud).
--   2. Flujos clave medidos en el servidor (eventos_flujo): login, Face ID, cargar
--      viaje, registrar cobro, recordatorio y el link del chofer. Solo el flujo, el
--      tiempo, el resultado, la empresa y el rol: sin nombres ni montos.
--   3. Reglas de alerta (salud_problemas) cada 10 minutos: un aviso a Telegram cuando
--      empieza un problema y otro cuando se resuelve, nunca repetido (alertas_salud).
--      Manda la propia base: si se cae Netlify, el aviso sale igual.
--   4. Resumen diario a las 8:45 de Argentina.
--   El token del bot y el chat van en el Vault de Supabase (encriptados), nunca acá.
--   Todo se lee solo con salud_plataforma() (admin de plataforma que entró con Face ID).
--   Nada se borra: los registros quedan (son pocos: ~300 chequeos por día).
-- pg_cron y pg_net solo existen en Supabase: si no están (pruebas), se saltean.
-- Se puede volver a correr sin error.
-- =============================================================================

do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Tablas (RLS sin políticas: nadie las lee ni las escribe directo desde la app)
-- -----------------------------------------------------------------------------
create table if not exists public.plataforma_config (
  id       boolean primary key default true check (id),
  url_app  text not null check (url_app ~ '^https://[a-z0-9.-]+$')
);
insert into public.plataforma_config (url_app) values ('https://trakroad.netlify.app') on conflict do nothing;

create table if not exists public.chequeos_salud (
  id          bigint generated always as identity primary key,
  en          timestamptz not null default now(),
  objetivo    text not null check (objetivo in ('app', 'salud')),
  request_id  bigint,
  estado      text not null default 'pendiente' check (estado in ('pendiente', 'ok', 'error')),
  http        int,
  ms          int,
  base_ms     int,
  error       text
);
create index if not exists chequeos_salud_en on public.chequeos_salud (objetivo, en desc);
create index if not exists chequeos_salud_pendientes on public.chequeos_salud (request_id) where estado = 'pendiente';

create table if not exists public.eventos_flujo (
  id          bigint generated always as identity primary key,
  empresa_id  uuid references public.empresas (id),
  rol         text,
  -- Quién (usuario o link del chofer, sin nombre): solo para los topes contra abuso.
  quien       uuid,
  flujo       text not null check (flujo in ('login', 'desbloqueo_llave', 'cargar_viaje',
                                             'registrar_cobro', 'recordatorio', 'entrega_link', 'foto_link')),
  ms          int not null check (ms between 0 and 600000),
  resultado   text not null check (resultado in ('ok', 'error_servidor', 'rechazado')),
  codigo      text check (length(codigo) <= 60),
  en          timestamptz not null default now()
);
create index if not exists eventos_flujo_en on public.eventos_flujo (flujo, en desc);
create index if not exists eventos_flujo_empresa on public.eventos_flujo (empresa_id, en desc);
create index if not exists eventos_flujo_quien on public.eventos_flujo (quien, flujo, en desc);

create table if not exists public.alertas_salud (
  id           bigint generated always as identity primary key,
  clave        text not null,
  gravedad     text not null check (gravedad in ('grave', 'leve')),
  texto        text not null,
  desde        timestamptz not null default now(),
  resuelta_en  timestamptz
);
create unique index if not exists alertas_salud_abierta on public.alertas_salud (clave) where resuelta_en is null;

create table if not exists public.avisos_telegram (
  id          bigint generated always as identity primary key,
  en          timestamptz not null default now(),
  texto       text not null,
  request_id  bigint,
  enviado     boolean not null,          -- quedó en la cola de pg_net
  entregado   boolean,                   -- Telegram contestó que sí (null: todavía no se sabe)
  error       text
);

do $$
declare t text;
begin
  foreach t in array array['plataforma_config', 'chequeos_salud', 'eventos_flujo', 'alertas_salud', 'avisos_telegram'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- Umbrales (cambiarlos acá; lib/salud.ts los repite para mostrarlos)
-- -----------------------------------------------------------------------------
-- p75 (lo que tardan 3 de cada 4 intentos) por encima de esto = lento.
create or replace function public.umbral_flujo_ms(p_flujo text)
returns int
language sql
immutable
set search_path = ''
as $$
  select case p_flujo
    when 'login' then 3000
    when 'desbloqueo_llave' then 5000
    when 'entrega_link' then 8000
    when 'foto_link' then 8000
    else 2000
  end
$$;

-- -----------------------------------------------------------------------------
-- La app responde (lo llama /api/salud con la clave pública)
-- -----------------------------------------------------------------------------
create or replace function public.salud_ping()
returns int
language sql
stable
security definer
set search_path = ''
as $$
  -- Minutos desde el último chequeo automático (9999 si nunca hubo): el respaldo de GitHub
  -- avisa si el chequeo de la base se frenó. No dice nada más.
  select coalesce(floor(extract(epoch from (now() - max(c.en))) / 60)::int, 9999)
  from public.chequeos_salud c where c.estado <> 'pendiente'
$$;
revoke execute on function public.salud_ping() from public;
grant execute on function public.salud_ping() to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Registrar un flujo (lo llama el servidor de la app después de responder)
-- -----------------------------------------------------------------------------
-- Con sesión: la empresa y el rol salen del usuario. Tope de 120 por minuto por
-- empresa: si alguien llama a mano para ensuciar los números, no puede inundar.
create or replace function public.registrar_flujo(p_flujo text, p_ms int, p_resultado text, p_codigo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_quien   uuid := auth.uid();
begin
  -- Datos que no corresponden: se ignoran sin error (medir nunca rompe la acción)
  if v_empresa is null or v_quien is null or p_resultado is null or p_resultado not in ('ok', 'error_servidor', 'rechazado')
     or p_flujo is null or p_flujo not in ('login', 'desbloqueo_llave', 'cargar_viaje', 'registrar_cobro', 'recordatorio') then
    return;
  end if;
  -- Topes: 30 por hora por persona y flujo (nadie carga 30 cobros en una hora) y 2000 por día
  -- por empresa. Así nadie puede ensuciar los números ni llenar la base llamando a mano.
  if (select count(*) from public.eventos_flujo e
      where e.quien = v_quien and e.flujo = p_flujo and e.en > now() - interval '1 hour') >= 30
     or (select count(*) from public.eventos_flujo e
         where e.empresa_id = v_empresa and e.en > now() - interval '1 day') >= 2000 then
    return;
  end if;
  insert into public.eventos_flujo (empresa_id, quien, rol, flujo, ms, resultado, codigo)
  values (v_empresa, v_quien, public.mi_rol(), p_flujo, least(greatest(coalesce(p_ms, 0), 0), 600000), p_resultado, left(p_codigo, 60));
end;
$$;
revoke execute on function public.registrar_flujo(text, int, text, text) from public, anon;
grant  execute on function public.registrar_flujo(text, int, text, text) to authenticated;

-- Link del chofer (sin usuario): solo con un link vigente, y solo flujos del link.
create or replace function public.registrar_flujo_link(p_token text, p_flujo text, p_ms int, p_resultado text, p_codigo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link    uuid;
  v_empresa uuid;
  v_tope    int := case p_flujo when 'foto_link' then 120 else 30 end;
begin
  if p_flujo is null or p_flujo not in ('entrega_link', 'foto_link')
     or p_resultado is null or p_resultado not in ('ok', 'error_servidor', 'rechazado') or p_token !~ '^[0-9a-f]{64}$' then
    return;
  end if;
  select l.id, l.empresa_id into v_link, v_empresa
  from public.links_entrega l
  where l.token = p_token and l.revocado_en is null and l.vence >= public.hoy_ar();
  if v_link is null then
    return;
  end if;
  -- Topes por link: un camión de 9 autos son unas 60 fotos (retiro y entrega), con reintentos.
  if (select count(*) from public.eventos_flujo e
      where e.quien = v_link and e.flujo = p_flujo and e.en > now() - interval '1 hour') >= v_tope
     or (select count(*) from public.eventos_flujo e
         where e.empresa_id = v_empresa and e.en > now() - interval '1 day') >= 2000 then
    return;
  end if;
  insert into public.eventos_flujo (empresa_id, quien, rol, flujo, ms, resultado, codigo)
  values (v_empresa, v_link, 'chofer', p_flujo, least(greatest(coalesce(p_ms, 0), 0), 600000), p_resultado, left(p_codigo, 60));
end;
$$;
revoke execute on function public.registrar_flujo_link(text, text, int, text, text) from public;
grant  execute on function public.registrar_flujo_link(text, text, int, text, text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Telegram: manda un mensaje con el bot guardado en el Vault
-- -----------------------------------------------------------------------------
-- Secretos en el Vault: telegram_token y telegram_chat_id. Sin ellos no manda nada
-- (queda anotado como no enviado, para que el tablero lo muestre).
create or replace function public.enviar_telegram(p_texto text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text;
  v_chat  text;
  v_id    bigint;
  v_texto text := left(p_texto, 3900); -- Telegram acepta hasta 4096 caracteres
begin
  if to_regnamespace('net') is null or to_regclass('vault.decrypted_secrets') is null then
    insert into public.avisos_telegram (texto, enviado, error) values (v_texto, false, 'sin pg_net o sin Vault');
    return false;
  end if;
  execute $q$select max(decrypted_secret) filter (where name = 'telegram_token'),
                    max(decrypted_secret) filter (where name = 'telegram_chat_id')
             from vault.decrypted_secrets where name in ('telegram_token', 'telegram_chat_id')$q$
    into v_token, v_chat;
  if v_token is null or v_chat is null then
    insert into public.avisos_telegram (texto, enviado, error) values (v_texto, false, 'falta configurar el bot');
    return false;
  end if;
  execute $q$select net.http_post(url := $1, body := $2, headers := '{"Content-Type": "application/json"}'::jsonb, timeout_milliseconds := 10000)$q$
    into v_id
    using 'https://api.telegram.org/bot' || v_token || '/sendMessage',
          jsonb_build_object('chat_id', v_chat, 'text', v_texto, 'disable_web_page_preview', true);
  insert into public.avisos_telegram (texto, request_id, enviado) values (v_texto, v_id, true);
  return true;
end;
$$;
revoke execute on function public.enviar_telegram(text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Chequeos: pedir (cada 10 minutos) y recoger las respuestas
-- -----------------------------------------------------------------------------
create or replace function public.salud_chequear()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text := (select c.url_app from public.plataforma_config c);
  v_id  bigint;
begin
  if v_url is null or to_regnamespace('net') is null then
    return;
  end if;
  execute 'select net.http_get(url := $1, timeout_milliseconds := 10000)' into v_id using v_url || '/login';
  insert into public.chequeos_salud (objetivo, request_id) values ('app', v_id);
  execute 'select net.http_get(url := $1, timeout_milliseconds := 10000)' into v_id using v_url || '/api/salud';
  insert into public.chequeos_salud (objetivo, request_id) values ('salud', v_id);
end;
$$;
revoke execute on function public.salud_chequear() from public, anon, authenticated;

create or replace function public.salud_recoger()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if to_regclass('net._http_response') is not null then
    -- base_ms solo si es un número entero (una respuesta rara no puede trabar la recolección)
    execute $q$
      update public.chequeos_salud c
      set estado  = case when r.status_code between 200 and 399 and not coalesce(r.timed_out, false) then 'ok' else 'error' end,
          http    = r.status_code,
          ms      = greatest(0, least(600000, round(extract(epoch from (r.created - c.en)) * 1000)))::int,
          base_ms = case when c.objetivo = 'salud' then (substring(r.content from '"base_ms"\s*:\s*(\d{1,6})[,}\s]'))::int end,
          error   = case when r.timed_out then 'tardó más de 10 s' else left(r.error_msg, 200) end
      from net._http_response r
      where c.estado = 'pendiente' and r.id = c.request_id
    $q$;
    -- ¿Telegram recibió el aviso? (un token revocado o un chat equivocado contestan 401/400/403)
    execute $q$
      update public.avisos_telegram t
      set entregado = (r.status_code = 200),
          error     = case when r.status_code = 200 then null
                           else left(coalesce('Telegram contestó ' || r.status_code, r.error_msg, 'sin respuesta'), 200) end
      from net._http_response r
      where t.enviado and t.entregado is null and r.id = t.request_id
    $q$;
  end if;
  -- Sin respuesta a los 5 minutos: cuenta como caído
  update public.chequeos_salud
  set estado = 'error', error = coalesce(error, 'sin respuesta')
  where estado = 'pendiente' and en < now() - interval '5 minutes';
  update public.avisos_telegram
  set entregado = false, error = coalesce(error, 'Telegram no contestó')
  where enviado and entregado is null and en < now() - interval '10 minutes';
end;
$$;
revoke execute on function public.salud_recoger() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Reglas: qué problemas hay ahora (clave, gravedad, texto)
-- -----------------------------------------------------------------------------
create or replace function public.nombre_flujo(p_flujo text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_flujo
    when 'login' then 'Iniciar sesión'
    when 'desbloqueo_llave' then 'Desbloquear con Face ID'
    when 'cargar_viaje' then 'Cargar viaje'
    when 'registrar_cobro' then 'Registrar cobro'
    when 'recordatorio' then 'Recordatorio de cobro'
    when 'entrega_link' then 'Entrega con el link del chofer'
    when 'foto_link' then 'Fotos con el link del chofer'
    else p_flujo
  end
$$;

create or replace function public.salud_problemas()
returns table (clave text, gravedad text, texto text)
language sql
stable
security definer
set search_path = ''
as $$
  with
  ultimos as (
    select c.objetivo, c.estado, row_number() over (partition by c.objetivo order by c.en desc) as n
    from public.chequeos_salud c
    where c.estado <> 'pendiente' and c.en > now() - interval '1 hour'
  ),
  caidos as (
    select u.objetivo from ultimos u where u.n <= 2
    group by u.objetivo having count(*) = 2 and bool_and(u.estado = 'error')
  ),
  flujos as (
    select e.flujo,
           count(*) filter (where e.resultado in ('ok', 'error_servidor')) as intentos,
           count(*) filter (where e.resultado = 'error_servidor') as errores,
           count(*) filter (where e.resultado = 'ok') as oks,
           percentile_cont(0.75) within group (order by e.ms) filter (where e.resultado = 'ok') as p75
    from public.eventos_flujo e
    where e.en > now() - interval '1 hour'
    group by e.flujo
  )
  -- Sin chequeos hace 25 minutos: el chequeo automático se frenó (no hay datos, no "todo bien")
  select 'chequeo_detenido', 'grave', '🔴 El chequeo automático no corre hace más de 25 minutos: sin él no llegan avisos'
  where not exists (select 1 from public.chequeos_salud c where c.estado <> 'pendiente' and c.en > now() - interval '25 minutes')
    and exists (select 1 from public.chequeos_salud) -- recién instalado: todavía no hubo ninguno
  union all
  select 'app_caida', 'grave', '🔴 La app no responde (2 chequeos seguidos fallaron)'
  where exists (select 1 from caidos where objetivo = 'app')
  union all
  -- La base: solo si la app responde (si no, ya avisa lo de arriba)
  select 'base_caida', 'grave', '🔴 La base de datos no responde: la app abre pero no puede leer ni guardar'
  where exists (select 1 from caidos where objetivo = 'salud') and not exists (select 1 from caidos where objetivo = 'app')
  union all
  select 'flujo_roto:' || f.flujo, 'grave',
         format('🔴 Falla "%s": %s de %s intentos con error en la última hora', public.nombre_flujo(f.flujo), f.errores, f.intentos)
  from flujos f
  where f.intentos >= 5 and f.errores * 5 > f.intentos
  union all
  select 'flujo_lento:' || f.flujo, 'leve',
         format('🟠 Lento: "%s" tarda %s s (3 de cada 4 veces; lo normal es menos de %s s)',
                public.nombre_flujo(f.flujo), to_char(f.p75 / 1000.0, 'FM990.0'), public.umbral_flujo_ms(f.flujo) / 1000)
  from flujos f
  where f.oks >= 5 and f.p75 > public.umbral_flujo_ms(f.flujo)
$$;
revoke execute on function public.salud_problemas() from public, anon, authenticated;

-- ¿El problema de una alerta abierta sigue? Más exigente para cerrar que para abrir (así no
-- abre y cierra a cada rato) y nunca se da por resuelto por falta de datos.
create or replace function public.salud_sigue(p_clave text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_flujo text := split_part(p_clave, ':', 2);
  v_ultimo text;
  v_intentos int;
  v_errores int;
  v_oks int;
  v_p75 float;
begin
  if p_clave = 'chequeo_detenido' then
    return not exists (select 1 from public.chequeos_salud c where c.estado <> 'pendiente' and c.en > now() - interval '25 minutes');
  end if;
  if p_clave in ('app_caida', 'base_caida') then
    -- Se resuelve con un chequeo bien reciente; sin chequeos recientes, sigue
    select c.estado into v_ultimo from public.chequeos_salud c
    where c.objetivo = case p_clave when 'app_caida' then 'app' else 'salud' end
      and c.estado <> 'pendiente' and c.en > now() - interval '25 minutes'
    order by c.en desc limit 1;
    return v_ultimo is distinct from 'ok';
  end if;
  select count(*) filter (where e.resultado in ('ok', 'error_servidor')),
         count(*) filter (where e.resultado = 'error_servidor'),
         count(*) filter (where e.resultado = 'ok'),
         percentile_cont(0.75) within group (order by e.ms) filter (where e.resultado = 'ok')
  into v_intentos, v_errores, v_oks, v_p75
  from public.eventos_flujo e where e.flujo = v_flujo and e.en > now() - interval '1 hour';
  if p_clave like 'flujo_roto:%' then
    -- Se resuelve con al menos 3 intentos bien y menos de 1 de cada 10 con falla
    return v_oks < 3 or v_errores * 10 >= v_intentos;
  end if;
  if p_clave like 'flujo_lento:%' then
    -- Se resuelve con al menos 3 intentos y 3 de cada 4 por debajo del 80 % del umbral
    return v_oks < 3 or v_p75 > public.umbral_flujo_ms(v_flujo) * 0.8;
  end if;
  return false;
end;
$$;
revoke execute on function public.salud_sigue(text) from public, anon, authenticated;

-- Abre las alertas nuevas y cierra las resueltas, avisando una sola vez cada cosa.
create or replace function public.salud_evaluar()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p record;
  a record;
begin
  for p in select * from public.salud_problemas() t
           where not exists (select 1 from public.alertas_salud s where s.clave = t.clave and s.resuelta_en is null) loop
    insert into public.alertas_salud (clave, gravedad, texto) values (p.clave, p.gravedad, p.texto);
    perform public.enviar_telegram('TrakRoad · ' || p.texto);
  end loop;

  for a in select * from public.alertas_salud s where s.resuelta_en is null loop
    if not public.salud_sigue(a.clave) then
      update public.alertas_salud set resuelta_en = now() where id = a.id;
      perform public.enviar_telegram(format('TrakRoad · ✅ Resuelto (duró %s min): %s',
        greatest(1, round(extract(epoch from (now() - a.desde)) / 60)), regexp_replace(a.texto, '^\S+ ', '')));
    end if;
  end loop;
end;
$$;
revoke execute on function public.salud_evaluar() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Resumen diario (8:45 de Argentina): la plataforma ayer y la adopción de cada empresa
-- Versión corta de las alertas del tablero (lib/plataforma.ts): el detalle está en /plataforma.
-- -----------------------------------------------------------------------------
create or replace function public.salud_resumen_texto()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ayer  date := public.hoy_ar() - 1;
  v_desde timestamptz := (public.hoy_ar() - 1)::timestamp at time zone 'America/Argentina/Buenos_Aires';
  v_hasta timestamptz := public.hoy_ar()::timestamp at time zone 'America/Argentina/Buenos_Aires';
  v_txt   text;
  v_total int;
  v_ok    int;
  v_caidas int;
  e       record;
  v_linea text;
  v_avisos text[];
  v_empresas int := 0;
begin
  select count(*), count(*) filter (where estado = 'ok') into v_total, v_ok
  from public.chequeos_salud where objetivo = 'app' and en >= v_desde and en < v_hasta and estado <> 'pendiente';
  select count(*) into v_caidas from public.alertas_salud
  where gravedad = 'grave' and desde < v_hasta and coalesce(resuelta_en, now()) >= v_desde;

  v_txt := format('☀️ TrakRoad · resumen del %s', to_char(v_ayer, 'DD/MM')) || E'\n'
        || case
             when v_total = 0 then '⚠️ Plataforma: no hubo chequeos (¿el chequeo automático está andando?)'
             when v_caidas = 0 then format('✅ Plataforma: sin problemas (%s de %s chequeos bien)', v_ok, v_total)
             else format('🔴 Plataforma: %s %s (%s de %s chequeos bien)', v_caidas, case when v_caidas = 1 then 'problema' else 'problemas' end, v_ok, v_total)
           end;

  for e in
    select em.id, em.nombre, em.creado_en,
           (select count(*) from public.viajes v where v.empresa_id = em.id and v.creado_en >= v_desde and v.creado_en < v_hasta
              and (v.creado_por is null or v.creado_por not in (select user_id from public.admins_plataforma))) as viajes,
           (select count(*) from public.pagos p where p.empresa_id = em.id and p.anulado_en is null and p.creado_en >= v_desde and p.creado_en < v_hasta
              and (p.creado_por is null or p.creado_por not in (select user_id from public.admins_plataforma))) as cobros,
           (select max((v.creado_en at time zone 'America/Argentina/Buenos_Aires')::date) from public.viajes v where v.empresa_id = em.id
              and (v.creado_por is null or v.creado_por not in (select user_id from public.admins_plataforma))) as ultimo_viaje
    from public.empresas em
    order by em.creado_en
  loop
    v_avisos := array[]::text[];
    -- Roles sin nadie (sin contar soporte) y cuántos no entran hace 3 días o más
    if not exists (select 1 from public.perfiles pf where pf.empresa_id = e.id and pf.rol = 'dueno' and pf.activo
                   and pf.user_id not in (select user_id from public.admins_plataforma)) then
      v_avisos := array_append(v_avisos, 'Sin usuario dueño');
    end if;
    if not exists (select 1 from public.perfiles pf where pf.empresa_id = e.id and pf.rol = 'administrativo' and pf.activo
                   and pf.user_id not in (select user_id from public.admins_plataforma)) then
      v_avisos := array_append(v_avisos, 'Sin usuario administrativo');
    end if;
    if public.hoy_ar() - (e.creado_en at time zone 'America/Argentina/Buenos_Aires')::date >= 3 then
      -- Solo cuántos (el resumen sale a Telegram, un tercero): quién, en /plataforma.
      select case when count(*) = 0 then v_avisos
                  else array_append(v_avisos, count(*) || case when count(*) = 1 then ' usuario no entra' else ' usuarios no entran' end
                                              || ' hace 3 días o más')
             end
      into v_avisos
      from public.perfiles pf
      left join lateral (select max(ac.dia) as ultimo from public.accesos ac where ac.user_id = pf.user_id and ac.empresa_id = e.id) u on true
      where pf.empresa_id = e.id and pf.activo and pf.rol in ('dueno', 'administrativo')
        and pf.user_id not in (select user_id from public.admins_plataforma)
        and (u.ultimo is null or public.hoy_ar() - u.ultimo >= 3);
    end if;
    if public.hoy_ar() - (e.creado_en at time zone 'America/Argentina/Buenos_Aires')::date >= 7
       and (e.ultimo_viaje is null or public.hoy_ar() - e.ultimo_viaje >= 7) then
      v_avisos := array_append(v_avisos, case when e.ultimo_viaje is null then 'Todavía no cargó viajes'
                                   else 'No carga viajes hace ' || (public.hoy_ar() - e.ultimo_viaje) || ' días' end);
    end if;

    v_empresas := v_empresas + 1;
    if v_empresas > 15 then
      continue; -- con muchas empresas, el detalle queda en /plataforma
    end if;
    v_linea := format('%s: %s %s · %s %s', e.nombre, e.viajes, case when e.viajes = 1 then 'viaje' else 'viajes' end,
                      e.cobros, case when e.cobros = 1 then 'cobro' else 'cobros' end);
    if array_length(v_avisos, 1) > 0 then
      v_linea := v_linea || E'\n   ⚠️ ' || array_to_string(v_avisos, E'\n   ⚠️ ');
    end if;
    v_txt := v_txt || E'\n\n' || v_linea;
  end loop;

  if v_empresas > 15 then
    v_txt := v_txt || E'\n\n…y ' || (v_empresas - 15) || ' empresas más: el detalle está en Más → Adopción y salud.';
  end if;
  return v_txt;
end;
$$;
revoke execute on function public.salud_resumen_texto() from public, anon, authenticated;

create or replace function public.salud_resumen_diario()
returns void
language sql
security definer
set search_path = ''
as $$ select public.enviar_telegram(public.salud_resumen_texto()) $$;
revoke execute on function public.salud_resumen_diario() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Para el tablero (/plataforma): solo admins que entraron con Face ID
-- -----------------------------------------------------------------------------
create or replace function public.salud_plataforma()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_lentas jsonb := '[]'::jsonb;
  v_config boolean := false;
begin
  if not public.soy_admin_plataforma() then
    return null;
  end if;
  if not exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) m where m ->> 'method' = 'passkey'
  ) then
    return jsonb_build_object('requiere_llave', true);
  end if;

  -- Consultas más lentas (Postgres las registra con los valores reemplazados por $1, $2…)
  begin
    execute $q$
      select coalesce(jsonb_agg(x order by x.promedio_ms desc), '[]'::jsonb) from (
        select left(regexp_replace(s.query, '\s+', ' ', 'g'), 140) as consulta, s.calls as veces,
               round(s.mean_exec_time)::int as promedio_ms
        from extensions.pg_stat_statements s
        where s.calls >= 5 and s.toplevel and s.query ~* '^\s*(select|with|insert|update)\M' and s.query ~ '\$1'
          and s.query ~* '\m(public\.)?(viajes|items_viaje|pagos|v_items_saldo|clientes|gastos|metricas|buscar_viajes|adopcion_plataforma)\M'
        order by s.mean_exec_time desc limit 5
      ) x $q$ into v_lentas;
  exception when others then
    v_lentas := '[]'::jsonb; -- sin pg_stat_statements (pruebas) o sin permiso
  end;

  if to_regclass('vault.decrypted_secrets') is not null then
    execute $q$select count(*) = 2 from vault.decrypted_secrets where name in ('telegram_token', 'telegram_chat_id')$q$ into v_config;
  end if;

  return jsonb_build_object(
    'ahora', now(),
    'telegram_configurado', v_config,
    'ultimo_chequeo', (select max(en) from public.chequeos_salud where estado <> 'pendiente'),
    -- Por hora, últimas 24 h: cuántos chequeos de la app salieron bien y el tiempo típico
    'horas', coalesce((
      select jsonb_agg(jsonb_build_object('hora', h.hora, 'total', h.total, 'ok', h.ok, 'ms', h.ms) order by h.hora)
      from (
        select date_trunc('hour', c.en) as hora, count(*) as total, count(*) filter (where c.estado = 'ok') as ok,
               round(percentile_cont(0.5) within group (order by c.ms) filter (where c.estado = 'ok'))::int as ms
        from public.chequeos_salud c
        where c.objetivo = 'app' and c.estado <> 'pendiente' and c.en > now() - interval '24 hours'
        group by 1
      ) h
    ), '[]'::jsonb),
    'abiertas', coalesce((
      select jsonb_agg(jsonb_build_object('clave', a.clave, 'gravedad', a.gravedad, 'texto', a.texto, 'desde', a.desde) order by a.desde)
      from public.alertas_salud a where a.resuelta_en is null
    ), '[]'::jsonb),
    'recientes', coalesce((
      select jsonb_agg(jsonb_build_object('gravedad', a.gravedad, 'texto', a.texto, 'desde', a.desde, 'resuelta_en', a.resuelta_en) order by a.desde desc)
      from (select * from public.alertas_salud where desde > now() - interval '7 days' order by desde desc limit 10) a
    ), '[]'::jsonb),
    'flujos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'flujo', f.flujo, 'intentos', f.intentos, 'errores', f.errores, 'rechazados', f.rechazados,
               'p75_ms', f.p75, 'umbral_ms', public.umbral_flujo_ms(f.flujo)) order by f.flujo)
      from (
        select e.flujo,
               count(*) filter (where e.resultado in ('ok', 'error_servidor')) as intentos,
               count(*) filter (where e.resultado = 'error_servidor') as errores,
               count(*) filter (where e.resultado = 'rechazado') as rechazados,
               round(percentile_cont(0.75) within group (order by e.ms) filter (where e.resultado = 'ok'))::int as p75
        from public.eventos_flujo e
        where e.en > now() - interval '7 days'
        group by e.flujo
      ) f
    ), '[]'::jsonb),
    'lentas', v_lentas,
    'ultimo_aviso', (
      select jsonb_build_object('en', t.en, 'enviado', t.enviado and t.entregado is not false, 'error', t.error)
      from public.avisos_telegram t order by t.en desc limit 1
    )
  );
end;
$$;
revoke execute on function public.salud_plataforma() from public, anon;
grant  execute on function public.salud_plataforma() to authenticated;

-- -----------------------------------------------------------------------------
-- Tareas programadas (solo en Supabase, donde existe pg_cron). Horario en UTC.
-- -----------------------------------------------------------------------------
do $$ begin
  if to_regnamespace('cron') is not null then
    perform cron.schedule('trakroad-salud-chequear', '*/10 * * * *', 'select public.salud_chequear()');
    perform cron.schedule('trakroad-salud-recoger', '2-59/10 * * * *', 'select public.salud_recoger()');
    perform cron.schedule('trakroad-salud-evaluar', '3-59/10 * * * *', 'select public.salud_evaluar()');
    perform cron.schedule('trakroad-resumen-diario', '45 11 * * *', 'select public.salud_resumen_diario()'); -- 8:45 de Argentina
  end if;
end $$;

-- pg_net solo lo usan estas funciones (dueño postgres): nadie desde la app puede pedir URLs
-- ni leer la cola o las respuestas (la cola lleva la URL con el token del bot unos segundos).
do $$ begin
  if to_regnamespace('net') is not null then
    execute 'revoke all on all tables in schema net from public, anon, authenticated';
    execute 'revoke execute on all functions in schema net from public, anon, authenticated';
    execute 'revoke usage on schema net from public, anon, authenticated';
  end if;
end $$;
