-- Pruebas de salud y rendimiento: chequeos, flujos medidos, alertas por Telegram (una sola
-- vez por problema), resumen diario y quién puede ver o escribir cada cosa.
-- Base con: stub_supabase.sql (pg_net y Vault simulados) → migraciones → seed → reloj fijo (hoy = 25/11/2026).
\set ON_ERROR_STOP 1

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa.com'),
  ('aaaaaaaa-0000-4000-8000-000000000009', 'plataforma@trakroad.com')
on conflict do nothing;
insert into public.empresas (id, nombre, creado_en) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista', now() - interval '30 days') on conflict do nothing;
update public.empresas set creado_en = now() - interval '30 days';
insert into public.perfiles (user_id, empresa_id, nombre, rol, activo) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000009', '00000000-0000-4000-8000-000000000001', 'Soporte', 'dueno', true)
on conflict do nothing;
insert into public.admins_plataforma (user_id) values ('aaaaaaaa-0000-4000-8000-000000000009');
insert into public.links_entrega (empresa_id, viaje_id, token, vence) values
  ('00000000-0000-4000-8000-000000000001', '586be599-0e45-5e8c-8595-762dcbbb1ce6', repeat('a', 64), date '2026-12-31'),
  ('00000000-0000-4000-8000-000000000001', '93ffa728-3297-5d7c-b958-d2d7176d0596', repeat('b', 64), date '2026-11-01');

-- 1. Desde la app nadie lee ni escribe las tablas, ni dispara avisos o chequeos
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$
declare t text; f text;
begin
  foreach t in array array['plataforma_config', 'chequeos_salud', 'eventos_flujo', 'alertas_salud', 'avisos_telegram'] loop
    begin
      execute format('select count(*) from public.%I', t);
      raise exception 'FALLA 1: un usuario lee %', t;
    exception when insufficient_privilege then null;
    end;
  end loop;
  foreach f in array array['enviar_telegram(''hola'')', 'salud_chequear()', 'salud_evaluar()', 'salud_resumen_diario()', 'salud_problemas()', 'salud_resumen_texto()'] loop
    begin
      execute 'select public.' || f;
      raise exception 'FALLA 1: un usuario ejecuta %', f;
    exception when insufficient_privilege then null;
    end;
  end loop;
  raise notice 'OK 1: las tablas y las funciones de avisos no se usan desde la app';
end $$;
reset role;

-- 2. Un flujo con sesión: empresa y rol salen del usuario; lo inválido se ignora sin error; tope por minuto
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select public.registrar_flujo('cargar_viaje', 850, 'ok');
select public.registrar_flujo('inventado', 10, 'ok');
select public.registrar_flujo('cargar_viaje', 10, 'cualquiera');
select public.registrar_flujo('entrega_link', 10, 'ok'); -- el del link solo con el link
select public.registrar_flujo('registrar_cobro', 99999999, 'error_servidor', repeat('x', 500));
reset role;
do $$ begin
  if (select count(*) from public.eventos_flujo) <> 2 then raise exception 'FALLA 2: se anotaron % flujos (esperaba 2)', (select count(*) from public.eventos_flujo); end if;
  if not exists (select 1 from public.eventos_flujo where flujo = 'cargar_viaje' and empresa_id = '00000000-0000-4000-8000-000000000001' and rol = 'dueno' and ms = 850) then
    raise exception 'FALLA 2: no tomó la empresa y el rol del usuario';
  end if;
  if not exists (select 1 from public.eventos_flujo where flujo = 'registrar_cobro' and ms = 600000 and length(codigo) = 60) then
    raise exception 'FALLA 2: no recortó el tiempo o el código';
  end if;
  raise notice 'OK 2: los flujos con sesión se anotan con la empresa y el rol del usuario';
end $$;
-- Tope: 120 por minuto por empresa
set role authenticated;
select public.registrar_flujo('recordatorio', 100, 'ok') from generate_series(1, 150);
reset role;
do $$ begin
  if (select count(*) from public.eventos_flujo where empresa_id = '00000000-0000-4000-8000-000000000001') <> 120 then
    raise exception 'FALLA 2b: el tope por minuto no funcionó (%)', (select count(*) from public.eventos_flujo where empresa_id = '00000000-0000-4000-8000-000000000001');
  end if;
  raise notice 'OK 2b: con más de 120 por minuto, deja de anotar (nadie puede inundar los números)';
end $$;
delete from public.eventos_flujo; -- solo en la base de pruebas

-- 3. Link del chofer: solo con un link vigente
set role anon;
select public.registrar_flujo_link(repeat('a', 64), 'entrega_link', 3000, 'ok');
select public.registrar_flujo_link(repeat('b', 64), 'entrega_link', 3000, 'ok'); -- vencido
select public.registrar_flujo_link(repeat('c', 64), 'foto_link', 3000, 'ok');    -- no existe
select public.registrar_flujo_link(repeat('a', 64), 'registrar_cobro', 3000, 'ok'); -- flujo que no es del link
select public.registrar_flujo_link('no es un token', 'foto_link', 3000, 'ok');
do $$ begin
  begin
    perform public.registrar_flujo('cargar_viaje', 1, 'ok');
    raise exception 'FALLA 3: alguien sin sesión usa registrar_flujo';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.eventos_flujo) <> 1
     or not exists (select 1 from public.eventos_flujo where rol = 'chofer' and empresa_id = '00000000-0000-4000-8000-000000000001') then
    raise exception 'FALLA 3: el link anotó % flujos', (select count(*) from public.eventos_flujo);
  end if;
  raise notice 'OK 3: el link del chofer anota solo con un link vigente y solo sus flujos';
end $$;
delete from public.eventos_flujo;

-- 4. Chequeo: dos pedidos (app y base); las respuestas se recogen con estado y tiempos
select public.salud_chequear();
do $$
declare v_app bigint; v_salud bigint;
begin
  select request_id into v_app from public.chequeos_salud where objetivo = 'app';
  select request_id into v_salud from public.chequeos_salud where objetivo = 'salud';
  if (select url from net.pedidos where id = v_app) <> 'https://trakroad.netlify.app/login'
     or (select url from net.pedidos where id = v_salud) <> 'https://trakroad.netlify.app/api/salud' then
    raise exception 'FALLA 4: pidió otras direcciones';
  end if;
  insert into net._http_response (id, status_code, content, timed_out, created)
  values (v_app, 200, '<html>', false, (select en from public.chequeos_salud where request_id = v_app) + interval '420 ms'),
         (v_salud, 200, '{"ok":true,"base_ms":35}', false, (select en from public.chequeos_salud where request_id = v_salud) + interval '600 ms');
  perform public.salud_recoger();
  if not exists (select 1 from public.chequeos_salud where objetivo = 'app' and estado = 'ok' and http = 200 and ms = 420)
     or not exists (select 1 from public.chequeos_salud where objetivo = 'salud' and estado = 'ok' and base_ms = 35 and ms = 600) then
    raise exception 'FALLA 4: no recogió bien las respuestas';
  end if;
  -- Un pedido sin respuesta a los 5 minutos cuenta como caído; uno con 502, también
  insert into public.chequeos_salud (en, objetivo, request_id) values (now() - interval '6 minutes', 'app', 999001);
  insert into public.chequeos_salud (en, objetivo, request_id) values (now() - interval '1 minute', 'app', 999002);
  insert into net._http_response (id, status_code, content, timed_out) values (999002, 502, 'Bad gateway', false);
  perform public.salud_recoger();
  if (select estado from public.chequeos_salud where request_id = 999001) <> 'error'
     or (select estado from public.chequeos_salud where request_id = 999002) <> 'error' then
    raise exception 'FALLA 4: no marcó como caído lo que no respondió o respondió con error';
  end if;
  raise notice 'OK 4: el chequeo pide la app y la base, y anota estado y tiempos';
end $$;

-- 5. Alerta: la app cae (2 chequeos seguidos mal) → un solo aviso, aunque se evalúe de nuevo; al volver, "Resuelto"
insert into vault.decrypted_secrets values ('telegram_token', '123:SECRETO'), ('telegram_chat_id', '555');
delete from public.chequeos_salud;
insert into public.chequeos_salud (en, objetivo, estado) values
  (now() - interval '25 minutes', 'app', 'ok'),
  (now() - interval '15 minutes', 'app', 'error'),
  (now() - interval '5 minutes', 'app', 'error'),
  (now() - interval '5 minutes', 'salud', 'error');
select public.salud_evaluar();
select public.salud_evaluar();
do $$
declare v_body jsonb;
begin
  if (select count(*) from public.alertas_salud where resuelta_en is null) <> 1
     or not exists (select 1 from public.alertas_salud where clave = 'app_caida') then
    raise exception 'FALLA 5: alertas abiertas: %', (select string_agg(clave, ', ') from public.alertas_salud);
  end if;
  if (select count(*) from net.pedidos where metodo = 'POST') <> 1 then
    raise exception 'FALLA 5: mandó % avisos (esperaba 1)', (select count(*) from net.pedidos where metodo = 'POST');
  end if;
  select body into v_body from net.pedidos where metodo = 'POST';
  if (select url from net.pedidos where metodo = 'POST') <> 'https://api.telegram.org/bot123:SECRETO/sendMessage'
     or v_body ->> 'chat_id' <> '555' or v_body ->> 'text' not like 'TrakRoad · 🔴 La app no responde%' then
    raise exception 'FALLA 5: el aviso salió mal: %', v_body;
  end if;
  if exists (select 1 from public.avisos_telegram where texto like '%SECRETO%') then
    raise exception 'FALLA 5: el token quedó guardado en el historial';
  end if;
end $$;
insert into public.chequeos_salud (en, objetivo, estado) values (now(), 'app', 'ok');
select public.salud_evaluar();
do $$ begin
  if exists (select 1 from public.alertas_salud where resuelta_en is null) then raise exception 'FALLA 5: no cerró la alerta'; end if;
  if (select body ->> 'text' from net.pedidos where metodo = 'POST' order by id desc limit 1) not like 'TrakRoad · ✅ Resuelto (duró % min): La app no responde%' then
    raise exception 'FALLA 5: el aviso de resuelto salió mal: %', (select body ->> 'text' from net.pedidos where metodo = 'POST' order by id desc limit 1);
  end if;
  raise notice 'OK 5: la caída avisa una sola vez y avisa cuando se resuelve';
end $$;

-- 6. Base caída con la app andando; flujo roto (más de 1 de cada 5 con error) y flujo lento
delete from public.chequeos_salud;
insert into public.chequeos_salud (en, objetivo, estado) values
  (now() - interval '15 minutes', 'app', 'ok'), (now() - interval '5 minutes', 'app', 'ok'),
  (now() - interval '15 minutes', 'salud', 'error'), (now() - interval '5 minutes', 'salud', 'error');
insert into public.eventos_flujo (empresa_id, rol, flujo, ms, resultado)
select '00000000-0000-4000-8000-000000000001', 'administrativo', 'registrar_cobro', 500,
       case when g <= 2 then 'error_servidor' else 'ok' end from generate_series(1, 8) g;
-- Rechazos de negocio (cobrar de más) no cuentan como falla
insert into public.eventos_flujo (empresa_id, rol, flujo, ms, resultado)
select '00000000-0000-4000-8000-000000000001', 'administrativo', 'cargar_viaje', 300, 'rechazado' from generate_series(1, 10);
-- Lento: 3 de cada 4 tardan más de 2 s
insert into public.eventos_flujo (empresa_id, rol, flujo, ms, resultado)
select '00000000-0000-4000-8000-000000000001', 'dueno', 'recordatorio', case when g = 1 then 500 else 4000 end, 'ok' from generate_series(1, 6) g;
-- Pocos intentos: no alcanza para decir que está roto
insert into public.eventos_flujo (empresa_id, rol, flujo, ms, resultado)
select '00000000-0000-4000-8000-000000000001', 'dueno', 'login', 100, 'error_servidor' from generate_series(1, 4);
-- Viejo (hace 2 horas): no cuenta
insert into public.eventos_flujo (empresa_id, rol, flujo, ms, resultado, en)
select '00000000-0000-4000-8000-000000000001', 'dueno', 'login_llave', 100, 'error_servidor', now() - interval '2 hours' from generate_series(1, 10);
do $$
declare v text;
begin
  select string_agg(clave, ',' order by clave) into v from public.salud_problemas();
  if v is distinct from 'base_caida,flujo_lento:recordatorio,flujo_roto:registrar_cobro' then
    raise exception 'FALLA 6: problemas: %', v;
  end if;
  if (select texto from public.salud_problemas() where clave = 'flujo_lento:recordatorio') not like '%"Recordatorio de cobro" tarda 4.0 s%' then
    raise exception 'FALLA 6: texto del lento: %', (select texto from public.salud_problemas() where clave = 'flujo_lento:recordatorio');
  end if;
  raise notice 'OK 6: base caída, flujo roto y flujo lento; rechazos, pocos intentos y lo viejo no cuentan';
end $$;

-- 7. Sin el bot configurado no manda nada, pero queda anotado
delete from vault.decrypted_secrets;
do $$ begin
  if public.enviar_telegram('prueba') then raise exception 'FALLA 7: dijo que mandó sin bot'; end if;
  if not exists (select 1 from public.avisos_telegram where texto = 'prueba' and not enviado and error = 'falta configurar el bot') then
    raise exception 'FALLA 7: no anotó que falta configurar';
  end if;
  raise notice 'OK 7: sin el bot configurado no manda y queda anotado';
end $$;

-- 8. Resumen diario: plataforma ayer y, por empresa, lo cargado y lo que preocupa (sin nombres)
delete from public.chequeos_salud;
delete from public.alertas_salud;
insert into public.chequeos_salud (en, objetivo, estado)
select ((date '2026-11-24')::timestamp at time zone 'America/Argentina/Buenos_Aires') + g * interval '10 minutes', 'app',
       case when g = 3 then 'error' else 'ok' end
from generate_series(0, 143) g;
-- Un viaje cargado ayer por el dueño y otro por la admin de soporte (no cuenta)
update public.viajes set creado_en = (date '2026-11-24')::timestamp at time zone 'America/Argentina/Buenos_Aires' + interval '10 hours',
                         creado_por = 'aaaaaaaa-0000-4000-8000-000000000001'
where id = '586be599-0e45-5e8c-8595-762dcbbb1ce6';
update public.viajes set creado_en = (date '2026-11-24')::timestamp at time zone 'America/Argentina/Buenos_Aires' + interval '11 hours',
                         creado_por = 'aaaaaaaa-0000-4000-8000-000000000009'
where id = '93ffa728-3297-5d7c-b958-d2d7176d0596';
update public.viajes set creado_en = now() - interval '30 days' where id not in ('586be599-0e45-5e8c-8595-762dcbbb1ce6', '93ffa728-3297-5d7c-b958-d2d7176d0596');
update public.pagos set creado_en = now() - interval '30 days';
insert into public.accesos (empresa_id, user_id, dia) values
  ('00000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', date '2026-11-20'),
  ('00000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000003', date '2026-11-25');
do $$
declare v text := public.salud_resumen_texto();
begin
  if v not like '☀️ TrakRoad · resumen del 24/11%' then raise exception 'FALLA 8: encabezado: %', v; end if;
  if v not like '%✅ Plataforma: sin problemas (143 de 144 chequeos bien)%' then raise exception 'FALLA 8: plataforma: %', v; end if;
  if v not like '%Rovirosa (demo): 1 viaje · 0 cobros%' then raise exception 'FALLA 8: carga de Rovirosa: %', v; end if;
  if v not like '%Dueño no entra hace 5 días%' or v not like '%Sin usuario administrativo%' then raise exception 'FALLA 8: avisos de Rovirosa: %', v; end if;
  if v not like '%Otra transportista: 0 viajes · 0 cobros%Todavía no cargó viajes%' then raise exception 'FALLA 8: otra empresa: %', v; end if;
  if v like '%Soporte%' or v like '%Dueño demo%' then raise exception 'FALLA 8: aparecen nombres: %', v; end if;
  raise notice 'OK 8: el resumen diario muestra la plataforma y la adopción por empresa, sin nombres';
end $$;
select public.salud_resumen_diario();
do $$ begin
  if not exists (select 1 from public.avisos_telegram where texto like '☀️ TrakRoad · resumen del 24/11%') then
    raise exception 'FALLA 8: el resumen no pasó por Telegram';
  end if;
end $$;

-- 9. El tablero de salud: solo la admin de plataforma, y solo entrando con Face ID
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001", "amr": [{"method": "passkey"}]}';
do $$ begin
  if public.salud_plataforma() is not null then raise exception 'FALLA 9: el dueño de una empresa ve la salud de la plataforma'; end if;
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000009';
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000009", "amr": [{"method": "password"}]}';
do $$ begin
  if public.salud_plataforma() <> '{"requiere_llave": true}'::jsonb then raise exception 'FALLA 9: con contraseña ve la salud'; end if;
end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000009", "amr": [{"method": "passkey"}]}';
do $$
declare s jsonb := public.salud_plataforma();
begin
  if not (s ? 'horas' and s ? 'abiertas' and s ? 'recientes' and s ? 'flujos' and s ? 'lentas' and s ? 'telegram_configurado') then
    raise exception 'FALLA 9: faltan datos: %', s;
  end if;
  if (s ->> 'telegram_configurado')::boolean then raise exception 'FALLA 9: dice que el bot está configurado'; end if;
  if s::text like '%SECRETO%' then raise exception 'FALLA 9: el tablero muestra el token'; end if;
  raise notice 'OK 9: la salud solo la ve la admin de plataforma entrando con Face ID';
end $$;
reset role;
