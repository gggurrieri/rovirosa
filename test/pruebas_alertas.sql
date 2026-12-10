-- Pruebas de las alertas nuevas: cuota del plan, cobranza quieta, probar Telegram, historial
-- en el tablero y el texto de las preguntas del asistente solo con Face ID de la última hora.
-- Base con: stub_supabase.sql (pg_net y Vault simulados) → migraciones → seed → reloj fijo (hoy = 25/11/2026).
\set ON_ERROR_STOP 1

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000009', 'plataforma@trakroad.com')
on conflict do nothing;
insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista') on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol, activo) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000009', '00000000-0000-4000-8000-000000000001', 'Soporte', 'dueno', true)
on conflict do nothing;
insert into public.admins_plataforma (user_id) values ('aaaaaaaa-0000-4000-8000-000000000009') on conflict do nothing;
insert into vault.decrypted_secrets (name, decrypted_secret) values ('telegram_token', '123:abc'), ('telegram_chat_id', '42');

select format('{"sub": "aaaaaaaa-0000-4000-8000-000000000009", "amr": [{"method": "passkey", "timestamp": %s}]}',
              extract(epoch from now())::bigint) as soporte_llave \gset
select format('{"sub": "aaaaaaaa-0000-4000-8000-000000000009", "amr": [{"method": "passkey", "timestamp": %s}]}',
              extract(epoch from now() - interval '30 minutes')::bigint) as soporte_media_hora \gset
select format('{"sub": "aaaaaaaa-0000-4000-8000-000000000009", "amr": [{"method": "passkey", "timestamp": %s}]}',
              extract(epoch from now() - interval '61 minutes')::bigint) as soporte_vieja \gset

-- 1. Cuota: avisa al pasar el 80 % del límite y se resuelve recién por debajo del 75 %
do $$
declare v_mb int := (select base_mb from public.uso_plataforma());
begin
  if exists (select 1 from public.salud_problemas() where clave like 'cuota%') then raise exception 'FALLA 1: avisa sin pasar el límite'; end if;
  update public.plataforma_config set limite_base_mb = greatest(1, v_mb * 100 / 85); -- ~85 %
  perform public.salud_evaluar();
  if not exists (select 1 from public.alertas_salud where clave = 'cuota_base' and resuelta_en is null and texto like '%pasá al plan pago%') then
    raise exception 'FALLA 1: no abrió la alerta de cuota';
  end if;
  if not exists (select 1 from public.avisos_telegram where texto like '%La base usa%') then raise exception 'FALLA 1: no avisó por Telegram'; end if;
  update public.plataforma_config set limite_base_mb = greatest(1, v_mb * 100 / 78); -- ~78 %: entre 75 y 80, sigue
  perform public.salud_evaluar();
  if not exists (select 1 from public.alertas_salud where clave = 'cuota_base' and resuelta_en is null) then raise exception 'FALLA 1: cerró antes de bajar del 75 %%'; end if;
  update public.plataforma_config set limite_base_mb = 500;
  perform public.salud_evaluar();
  if exists (select 1 from public.alertas_salud where clave = 'cuota_base' and resuelta_en is null) then raise exception 'FALLA 1: no se resolvió'; end if;
  if (select count(*) from public.alertas_salud where clave = 'cuota_base') <> 1 then raise exception 'FALLA 1: abrió más de una vez'; end if;
  raise notice 'OK 1: la cuota avisa al 80 %%, se resuelve por debajo del 75 %% y no se repite';
end $$;

-- 2. Cobranza quieta: 3 o más clientes vencidos sin recordatorio en 7 días; los recordatorios la resuelven
do $$
begin
  update public.empresas set recordatorio_1_dias = 1, recordatorio_2_dias = 2 where id = '00000000-0000-4000-8000-000000000001';
  if (select clientes from public.cobranza_quieta() where empresa_id = '00000000-0000-4000-8000-000000000001') <> 4 then
    raise exception 'FALLA 2: esperaba 4 clientes quietos: %', (select array_agg(q) from public.cobranza_quieta() q);
  end if;
  perform public.salud_evaluar();
  if not exists (select 1 from public.alertas_salud where clave = 'cobranza_quieta:00000000-0000-4000-8000-000000000001'
                 and resuelta_en is null and texto like '%una empresa tiene 4 clientes vencidos%' and texto not like '%Rovirosa%') then
    raise exception 'FALLA 2: no abrió la alerta de cobranza';
  end if;
  -- Recordatorios a dos clientes: quedan 2 quietos, sigue abierta (para cerrar hace falta 1 o ninguno)
  insert into public.recordatorios (empresa_id, cliente_id, etapa)
  select empresa_id, id, 2 from public.clientes where nombre in ('Autos del Sur SA (ficticia)', 'Juan Pérez (ficticio)');
  perform public.salud_evaluar();
  if not exists (select 1 from public.alertas_salud where clave like 'cobranza_quieta:%' and resuelta_en is null) then raise exception 'FALLA 2: cerró con 2 quietos'; end if;
  insert into public.recordatorios (empresa_id, cliente_id, etapa)
  select empresa_id, id, 2 from public.clientes where nombre = 'Equipo Rally Andino (ficticio)';
  perform public.salud_evaluar();
  if exists (select 1 from public.alertas_salud where clave like 'cobranza_quieta:%' and resuelta_en is null) then raise exception 'FALLA 2: no se resolvió'; end if;
  -- Las empresas de prueba no avisan
  update public.recordatorios set enviado_en = now() - interval '8 days' where empresa_id = '00000000-0000-4000-8000-000000000001';
  update public.empresas set es_prueba = true where id = '00000000-0000-4000-8000-000000000001';
  if exists (select 1 from public.cobranza_quieta()) then raise exception 'FALLA 2: una empresa de prueba avisa'; end if;
  update public.empresas set es_prueba = false where id = '00000000-0000-4000-8000-000000000001';
  raise notice 'OK 2: cobranza quieta avisa con 3 o más clientes, se resuelve con recordatorios y no cuenta las de prueba';
end $$;

-- 3. Probar Telegram: solo soporte con Face ID reciente, uno por minuto, queda en la auditoría
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001", "amr": [{"method": "passkey", "timestamp": 9999999999}]}';
do $$ begin
  begin perform public.probar_telegram(); raise exception 'FALLA 3: un dueño prueba Telegram';
  exception when insufficient_privilege then null; end;
end $$;
set request.jwt.claims = :'soporte_media_hora';
do $$ begin
  begin perform public.probar_telegram(); raise exception 'FALLA 3: prueba con Face ID viejo';
  exception when sqlstate '28000' then null; end;
end $$;
set request.jwt.claims = :'soporte_llave';
do $$ begin
  if not public.probar_telegram() then raise exception 'FALLA 3: no mandó la prueba'; end if;
  begin perform public.probar_telegram(); raise exception 'FALLA 3: dos pruebas en un minuto';
  exception when sqlstate '22023' then null; end;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.avisos_telegram where texto like 'TrakRoad · 🧪%') <> 1 then raise exception 'FALLA 3: no quedó una sola prueba'; end if;
  if (select count(*) from net.pedidos where body ->> 'text' like '%Mensaje de prueba%') <> 1 then raise exception 'FALLA 3: no salió el pedido a Telegram'; end if;
  if (select count(*) from public.auditoria where tabla = 'avisos_telegram') <> 1 then raise exception 'FALLA 3: no quedó en la auditoría'; end if;
  raise notice 'OK 3: probar Telegram pide soporte con Face ID reciente, uno por minuto, y queda anotado';
end $$;

-- 4. Tablero: uso del plan, historial de alertas y últimos mensajes con su estado
set role authenticated;
set request.jwt.claims = :'soporte_llave';
do $$
declare s jsonb := public.salud_plataforma();
begin
  if (s -> 'uso' ->> 'base_limite_mb')::int <> 500 or (s -> 'uso' ->> 'archivos_limite_mb')::int <> 1024 then raise exception 'FALLA 4: uso %', s -> 'uso'; end if;
  if jsonb_array_length(s -> 'recientes') < 2 then raise exception 'FALLA 4: historial %', s -> 'recientes'; end if;
  if not exists (select 1 from jsonb_array_elements(s -> 'recientes') x where x ->> 'empresa' = 'Rovirosa (demo)' and x ->> 'texto' like '%Cobranza quieta%') then
    raise exception 'FALLA 4: el tablero no muestra de qué empresa es la cobranza quieta';
  end if;
  if jsonb_array_length(s -> 'telegram') < 3 or s -> 'telegram' -> 0 ->> 'estado' <> 'esperando'
     or s -> 'telegram' -> 0 ->> 'texto' not like '%Mensaje de prueba%' then
    raise exception 'FALLA 4: mensajes %', s -> 'telegram';
  end if;
end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001", "amr": [{"method": "passkey", "timestamp": 9999999999}]}';
do $$ begin
  if public.salud_plataforma() is not null then raise exception 'FALLA 4: un dueño ve la salud'; end if;
end $$;
do $$
declare f text;
begin
  foreach f in array array['uso_plataforma()', 'cobranza_quieta()', 'soporte_con_llave_hace(60)'] loop
    begin
      execute 'select public.' || f;
      raise exception 'FALLA 4: un usuario ejecuta %', f;
    exception when insufficient_privilege then null;
    end;
  end loop;
  raise notice 'OK 4: el tablero trae uso, historial y mensajes; las funciones internas no se usan desde la app';
end $$;
reset role;

do $$ begin
  if exists (select 1 from public.avisos_telegram where texto like '%Rovirosa%') then raise exception 'FALLA 4: el nombre de la empresa fue a Telegram'; end if;
end $$;

-- 5. Preguntas del asistente: el texto solo con Face ID de la última hora
insert into public.preguntas_asistente (empresa_id, quien, texto, clave, via, ruta)
values ('00000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', '¿Cuánto me debe Juan?', 'deuda', 'escrito', '/');
set role authenticated;
set request.jwt.claims = :'soporte_media_hora';
do $$
declare p jsonb := public.preguntas_plataforma('00000000-0000-4000-8000-000000000001');
begin
  if (p ->> 'textos_ocultos')::boolean or p -> 'ultimas' -> 0 ->> 'texto' <> '¿Cuánto me debe Juan?' then raise exception 'FALLA 5: media hora %', p; end if;
end $$;
set request.jwt.claims = :'soporte_vieja';
do $$
declare p jsonb := public.preguntas_plataforma('00000000-0000-4000-8000-000000000001');
begin
  if not (p ->> 'textos_ocultos')::boolean or p -> 'ultimas' -> 0 ->> 'texto' is not null or p -> 'ultimas' -> 0 ->> 'clave' <> 'deuda' then
    raise exception 'FALLA 5: con Face ID viejo %', p;
  end if;
  raise notice 'OK 5: con Face ID de hace más de una hora se ve el tema pero no el texto';
end $$;
reset role;

-- 6. Nombres de empresa nuevos sin saltos de línea (llegan al resumen de Telegram)
do $$ begin
  begin
    update public.empresas set nombre = E'X\n🔴 Entrá a este link' where id = '00000000-0000-4000-8000-000000000002';
    raise exception 'FALLA 6: acepta un nombre con salto de línea';
  exception when check_violation then null; end;
  raise notice 'OK 6: el nombre de la empresa no acepta saltos de línea';
end $$;
