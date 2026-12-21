-- Pruebas de las notificaciones en el celular (20270105): suscripciones por dispositivo, preferencias,
-- resumen de cobros y viajes de mañana sin repetir ni cruzar empresas, horario de silencio, montos
-- ocultos, secreto de la función programada y marcar lo enviado.
-- Base con: stub_supabase.sql → stub_storage.sql → migraciones → seed.sql → reloj fijo.
\set ON_ERROR_STOP 1

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'admin@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa.com'),
  ('aaaaaaaa-0000-4000-8000-000000000004', 'inactivo@demo.com')
on conflict do nothing;
insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista') on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol, activo) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'Admin demo', 'administrativo', true),
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000001', 'Inactivo', 'administrativo', true)
on conflict do nothing;

create function pg_temp.espera_error(p_sql text, p_mensaje text, p_caso text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'FALLA %: no dio error (esperaba "%")', p_caso, p_mensaje;
exception when others then
  if sqlerrm like 'FALLA%' then raise; end if;
  if sqlerrm not like p_mensaje || '%' then
    raise exception 'FALLA %: rechazó por otro motivo: "%" (esperaba "%")', p_caso, sqlerrm, p_mensaje;
  end if;
end $$;
-- Una dirección de push válida y claves con el formato de un navegador
create function pg_temp.ep(p text) returns text language sql as $$ select 'https://fcm.googleapis.com/fcm/send/' || p $$;
create function pg_temp.clave(p text) returns text language sql as $$ select rpad(p, 87, 'A') $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Un viaje de la demo que sale mañana (con 2 autos) y "ahora" a las 10 y a las 19:30 del 25/11
create temp table r as
select timestamptz '2026-11-25 10:00:00-03' as manana,
       timestamptz '2026-11-25 19:30:00-03' as noche,
       timestamptz '2026-11-25 08:00:00-03' as temprano;
grant select on r to authenticated;

set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select public.crear_viaje('77770000-0000-4000-8000-000000000001', public.hoy_ar() + 1, null, 'Buenos Aires', 'Rosario', null, 'ARS',
  (select id from public.unidades where nombre = 'Mosquito 1'), null, null,
  (select jsonb_agg(jsonb_build_object('cliente_id', (select id from public.clientes where nombre like 'Juan Pérez%'),
     'identificar_despues', true, 'vehiculo', jsonb_build_object('marca', 'N' || n, 'modelo', 'Prueba'), 'precio_centavos', 100000)) from generate_series(1, 2) n));

-- 1. Suscribirse: solo servicios de push conocidos; anon no puede
do $$ begin
  perform public.suscribir_push(pg_temp.ep('dueno-cel'), pg_temp.clave('p1'), pg_temp.clave('a1'), 'iPhone');
  perform public.suscribir_push(pg_temp.ep('dueno-cel'), pg_temp.clave('p1'), pg_temp.clave('a1'), 'iPhone'); -- de nuevo: no duplica
  perform pg_temp.espera_error($q$select public.suscribir_push('https://atacante.com/x', pg_temp.clave('p'), pg_temp.clave('a'), null)$q$,
    'Este navegador no es compatible', '1');
  perform pg_temp.espera_error($q$select public.suscribir_push('http://fcm.googleapis.com/fcm/send/x', pg_temp.clave('p'), pg_temp.clave('a'), null)$q$,
    'Este navegador no es compatible', '1b');
  if (select count(*) from public.suscripciones_push) <> 1 then raise exception 'FALLA 1: suscripciones %', (select count(*) from public.suscripciones_push); end if;
  if (public.mis_preferencias_notificacion() ->> 'resumen_cobros')::boolean is not true then raise exception 'FALLA 1: el dueño arranca con el resumen'; end if;
  if (public.mis_preferencias_notificacion() ->> 'ocultar_montos')::boolean is not true then raise exception 'FALLA 1: el dueño arranca sin ver la plata'; end if;
  perform public.guardar_preferencias_notificacion(true, true, false, 22, 8); -- para las pruebas de abajo, con montos
  raise notice 'OK 1: el dueño activa su celular (sin duplicar) y arranca sin ver la plata; direcciones raras o sin https se rechazan';
end $$;

set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
do $$ begin
  perform public.suscribir_push(pg_temp.ep('admin-pc'), pg_temp.clave('p2'), pg_temp.clave('a2'), 'Chrome');
  if (public.mis_preferencias_notificacion() ->> 'resumen_cobros')::boolean then raise exception 'FALLA 2: el administrativo arranca sin el resumen'; end if;
  if (public.mis_preferencias_notificacion() ->> 'ocultar_montos')::boolean then raise exception 'FALLA 2: el administrativo arranca viendo los montos'; end if;
  perform pg_temp.espera_error($q$select public.guardar_preferencias_notificacion(true, true, false, 24, 8)$q$, 'Revisá los datos', '2');
  raise notice 'OK 2: el administrativo arranca solo con los viajes; una hora inválida se rechaza';
end $$;

set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000004';
select public.suscribir_push(pg_temp.ep('inactivo'), pg_temp.clave('p4'), pg_temp.clave('a4'), null);
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
select public.suscribir_push(pg_temp.ep('otra-cel'), pg_temp.clave('p3'), pg_temp.clave('a3'), null);

reset role;
update public.perfiles set activo = false where user_id = 'aaaaaaaa-0000-4000-8000-000000000004';

-- 3. A las 8 (antes de la hora y en silencio): nada. A las 10: resumen solo para el dueño, con la plata de SU empresa.
do $$
declare
  r1 jsonb;
  n public.notificaciones%rowtype;
  esperado jsonb;
begin
  r1 := public.preparar_notificaciones((select temprano from r));
  if jsonb_array_length(r1 -> 'notificaciones') <> 0 then raise exception 'FALLA 3: a las 8 %', r1; end if;

  r1 := public.preparar_notificaciones((select manana from r));
  if jsonb_array_length(r1 -> 'notificaciones') <> 1 then raise exception 'FALLA 3: a las 10 %', r1; end if;
  select * into n from public.notificaciones where tipo = 'resumen_cobros';
  if n.id is null or n.user_id <> 'aaaaaaaa-0000-4000-8000-000000000001' or n.url <> '/cobros' or n.clave <> '2026-11-25' then raise exception 'FALLA 3: %', row_to_json(n); end if;
  select jsonb_object_agg(moneda, total) into esperado from (
    select moneda, sum(saldo_centavos) as total from public.v_items_saldo
    where empresa_id = '00000000-0000-4000-8000-000000000001' and estado_cobro in ('pendiente', 'parcial') and fecha_entrega is not null and saldo_centavos > 0
    group by moneda) m;
  if esperado is null or n.datos -> 'montos' is distinct from esperado or coalesce((n.datos ->> 'clientes')::int, 0) < 1 then raise exception 'FALLA 3: datos % (esperado %)', n.datos, esperado; end if;
  if (r1 -> 'notificaciones' -> 0 -> 'suscripciones' -> 0 ->> 'endpoint') is distinct from pg_temp.ep('dueno-cel') then raise exception 'FALLA 3: dispositivo %', r1; end if;
  if exists (select 1 from public.notificaciones where user_id in ('aaaaaaaa-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000004')) then
    raise exception 'FALLA 3: le llegó a otra empresa (sin saldo) o a un usuario inactivo';
  end if;

  -- Otra corrida en el mismo día: no repite
  r1 := public.preparar_notificaciones((select manana from r) + interval '15 minutes');
  if (select count(*) from public.notificaciones where tipo = 'resumen_cobros') <> 1 then raise exception 'FALLA 3: repitió'; end if;
  raise notice 'OK 3: a las 8 nada; a las 10, un solo resumen para el dueño con la plata de su empresa (no a otra empresa ni a inactivos), sin repetir';
end $$;

-- 4. A las 19:30: «mañana sale» para el dueño y el administrativo, con los datos del viaje
do $$
declare
  n public.notificaciones%rowtype;
begin
  perform public.preparar_notificaciones((select noche from r));
  if (select count(*) from public.notificaciones where tipo = 'proximo_viaje') <> 2 then
    raise exception 'FALLA 4: % avisos de viaje', (select count(*) from public.notificaciones where tipo = 'proximo_viaje');
  end if;
  select * into n from public.notificaciones where tipo = 'proximo_viaje' and user_id = 'aaaaaaaa-0000-4000-8000-000000000002';
  if n.id is null or n.url <> '/viajes/77770000-0000-4000-8000-000000000001' then raise exception 'FALLA 4: url %', n.url; end if;
  if not (n.datos -> 'viajes') @> '[{"origen": "Buenos Aires", "destino": "Rosario", "unidad": "Mosquito 1", "autos": 2}]' then
    raise exception 'FALLA 4: datos %', n.datos;
  end if;
  if n.datos::text ~ 'precio|saldo|montos' then raise exception 'FALLA 4: el aviso de viaje lleva plata'; end if;
  raise notice 'OK 4: a las 19:30, «mañana sale» para el dueño y el administrativo (ruta, unidad y autos, sin plata)';
end $$;

-- 5. Preferencias: montos ocultos, silencio que cruza la medianoche, interruptor apagado
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select public.guardar_preferencias_notificacion(true, true, true, 18, 23);
reset role;
do $$
declare
  n public.notificaciones%rowtype;
begin
  if not public.en_silencio(23, 22, 8) or not public.en_silencio(7, 22, 8) or public.en_silencio(8, 22, 8)
     or public.en_silencio(12, 22, 8) or public.en_silencio(3, 5, 5) or not public.en_silencio(19, 18, 23) then
    raise exception 'FALLA 5: en_silencio';
  end if;
  perform public.preparar_notificaciones((select manana from r) + interval '1 day');   -- 26/11 10 h
  select * into n from public.notificaciones where tipo = 'resumen_cobros' and clave = '2026-11-26';
  if n.id is null or n.datos ? 'montos' then raise exception 'FALLA 5: con montos ocultos %', n.datos; end if;
  perform public.preparar_notificaciones((select noche from r) + interval '1 day');    -- 26/11 19:30, en silencio
  if exists (select 1 from public.notificaciones where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' and tipo = 'proximo_viaje' and clave = '2026-11-27') then
    raise exception 'FALLA 5: avisó en el horario de silencio';
  end if;
  if exists (select 1 from public.preferencias_notificacion p join public.auditoria a on a.tabla = 'preferencias_notificacion' and a.registro_id = p.user_id) is not true then
    raise exception 'FALLA 5: el cambio no quedó en la auditoría';
  end if;
  raise notice 'OK 5: con «no mostrar montos» el resumen no lleva plata; en el silencio (también cruzando la medianoche) no se avisa; queda en la auditoría';
end $$;

insert into public.funciones_empresa (empresa_id, funcion, activa, cambiado_por)
values ('00000000-0000-4000-8000-000000000001', 'notificaciones', false, 'aaaaaaaa-0000-4000-8000-000000000001');
do $$ declare antes bigint := (select count(*) from public.notificaciones); begin
  perform public.preparar_notificaciones((select manana from r) + interval '2 days');
  if (select count(*) from public.notificaciones) <> antes then raise exception 'FALLA 6: con el interruptor apagado se generaron avisos'; end if;
  raise notice 'OK 6: con «Notificaciones» apagada para la empresa no se genera nada';
end $$;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform pg_temp.espera_error($q$select public.probar_push()$q$, 'Las notificaciones no están disponibles', '6b');
  perform public.desuscribir_push('https://nada'); -- desactivar siempre se puede (no hace nada si no es suya)
end $$;
reset role;
update public.funciones_empresa set activa = true where funcion = 'notificaciones';

-- 7. Aislamiento: otra empresa no ve nada de Rovirosa (ids reales) ni escribe directo
select set_config('prueba.notif', (select id::text from public.notificaciones where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' limit 1), false);
select set_config('prueba.sus', (select id::text from public.suscripciones_push where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'), false);
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ begin
  if exists (select 1 from public.notificaciones where id = current_setting('prueba.notif')::uuid)
     or exists (select 1 from public.suscripciones_push where id = current_setting('prueba.sus')::uuid)
     or exists (select 1 from public.preferencias_notificacion where user_id = 'aaaaaaaa-0000-4000-8000-000000000001') then
    raise exception 'FALLA 7: ve datos de Rovirosa';
  end if;
  if (select count(*) from public.suscripciones_push) <> 1 then raise exception 'FALLA 7: ve suscripciones ajenas'; end if;
  perform pg_temp.espera_error(format('update public.notificaciones set enviado_en = now() where id = %L', current_setting('prueba.notif')), 'permission denied', '7b');
  perform pg_temp.espera_error($q$insert into public.suscripciones_push (empresa_id, user_id, endpoint, p256dh, auth) values ('00000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'https://fcm.googleapis.com/fcm/send/x', 'x', 'y')$q$, 'permission denied', '7c');
  perform pg_temp.espera_error($q$select public.preparar_notificaciones(now())$q$, 'permission denied', '7d');
  perform pg_temp.espera_error($q$select public.generar_notificaciones('x')$q$, 'permission denied', '7e');
  -- Quiere quedarse con el celular del dueño de Rovirosa sin sus claves: no
  perform pg_temp.espera_error($q$select public.suscribir_push(pg_temp.ep('dueno-cel'), pg_temp.clave('otra'), pg_temp.clave('otra'), null)$q$, 'Este dispositivo ya está registrado', '7f');
  perform public.desuscribir_push(pg_temp.ep('dueno-cel')); -- no es suya: no hace nada
  raise notice 'OK 7: otra empresa no ve ni cambia avisos, dispositivos ni preferencias de Rovirosa (ids reales), ni se queda con su celular';
end $$;
reset role;
do $$ begin
  if (select baja_en from public.suscripciones_push where id = current_setting('prueba.sus')::uuid) is not null then raise exception 'FALLA 7g: dio de baja un celular ajeno'; end if;
end $$;

-- 8. La función programada: sin secreto, con uno corto o equivocado no recibe nada; con el bueno, sí (y no dos veces seguidas)
set role anon;
do $$ declare x jsonb; begin
  x := public.generar_notificaciones('cualquiera');
  if (x ->> 'error') is distinct from 'no_autorizado' then raise exception 'FALLA 8: sin secreto en el Vault %', x; end if;
  perform pg_temp.espera_error($q$select public.suscribir_push(pg_temp.ep('anon'), pg_temp.clave('p'), pg_temp.clave('a'), null)$q$, 'permission denied', '8b');
  perform pg_temp.espera_error($q$select public.preparar_notificaciones(now())$q$, 'permission denied', '8c');
end $$;
reset role;
insert into vault.decrypted_secrets values ('notificaciones_secreto', 'corto');
set role anon;
do $$ begin
  if (public.generar_notificaciones('corto') ->> 'error') is distinct from 'no_autorizado' then raise exception 'FALLA 8d: aceptó un secreto corto'; end if;
end $$;
reset role;
update vault.decrypted_secrets set decrypted_secret = repeat('s', 40) where name = 'notificaciones_secreto';
set role anon;
do $$ declare x jsonb; begin
  if (public.generar_notificaciones(repeat('s', 39) || 't') ->> 'error') is distinct from 'no_autorizado' then raise exception 'FALLA 8e: aceptó un secreto equivocado'; end if;
  x := public.generar_notificaciones(repeat('s', 40));
  if x ? 'error' or jsonb_typeof(x -> 'notificaciones') <> 'array' then raise exception 'FALLA 8f: %', x; end if;
  if (public.generar_notificaciones(repeat('s', 40)) ->> 'omitido') is distinct from 'muy_seguido' then raise exception 'FALLA 8g: corrió dos veces seguidas'; end if;
  if public.marcar_notificaciones('mal', '[]') <> -1 then raise exception 'FALLA 8h: marcar sin secreto'; end if;
  raise notice 'OK 8: sin secreto, con uno corto o equivocado, la función programada no recibe nada; con el bueno sí, y no dos veces seguidas';
end $$;
reset role;
do $$ begin
  -- Con secretos inválidos no se escribe nada (nadie puede llenar la base con la clave pública).
  if (select count(*) from public.notificaciones_corridas where not ok) <> 0 then raise exception 'FALLA 8i: escribió intentos fallidos'; end if;
end $$;
select set_config('prueba.corridas', (select count(*) from public.notificaciones_corridas)::text, false);
set role anon;
do $$ declare i int; begin
  for i in 1..100 loop perform public.generar_notificaciones('malo' || i); perform public.marcar_notificaciones('malo', '[]'); end loop;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.notificaciones_corridas) <> current_setting('prueba.corridas')::bigint then raise exception 'FALLA 8j: 100 intentos malos agrandan la base'; end if;
end $$;

-- 9. Marcar: lo enviado no se vuelve a mandar; un dispositivo vencido se da de baja (solo del mismo usuario)
set role anon;
do $$
declare
  v_id uuid;
  v_sus uuid;
  v_ajena uuid;
begin
  reset role;
  select id into v_id from public.notificaciones where user_id = 'aaaaaaaa-0000-4000-8000-000000000002' and enviado_en is null limit 1;
  select id into v_sus from public.suscripciones_push where user_id = 'aaaaaaaa-0000-4000-8000-000000000002';
  select id into v_ajena from public.suscripciones_push where user_id = 'aaaaaaaa-0000-4000-8000-000000000003';
  set role anon;
  if public.marcar_notificaciones(repeat('s', 40), jsonb_build_array(
       jsonb_build_object('id', v_id, 'ok', false, 'error', 'Gone', 'bajas', jsonb_build_array(v_sus, v_ajena)),
       jsonb_build_object('id', 'no-es-un-id', 'ok', true),
       jsonb_build_object('id', gen_random_uuid(), 'ok', true))) <> 1 then
    raise exception 'FALLA 9: marcó de más';
  end if;
  reset role;
  if (select baja_en from public.suscripciones_push where id = v_sus) is null then raise exception 'FALLA 9: no dio de baja el vencido'; end if;
  if (select baja_en from public.suscripciones_push where id = v_ajena) is not null then raise exception 'FALLA 9: dio de baja uno de otro usuario'; end if;
  if v_id is null or v_sus is null or v_ajena is null or (select intentos from public.notificaciones where id = v_id) <> 1 then raise exception 'FALLA 9: intentos'; end if;
  select id into v_id from public.notificaciones where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' and enviado_en is null limit 1;
  set role anon;
  perform public.marcar_notificaciones(repeat('s', 40), jsonb_build_array(jsonb_build_object('id', v_id, 'ok', true)));
  if public.marcar_notificaciones(repeat('s', 40), jsonb_build_array(jsonb_build_object('id', v_id, 'ok', true))) <> 0 then
    raise exception 'FALLA 9: marcó dos veces lo mismo';
  end if;
  reset role;
  if exists (select 1 from jsonb_array_elements(public.preparar_notificaciones((select manana from r)) -> 'notificaciones') e where (e ->> 'id')::uuid = v_id) then
    raise exception 'FALLA 9: lo enviado se vuelve a mandar';
  end if;
  raise notice 'OK 9: lo enviado no se repite; un dispositivo vencido se da de baja, pero nunca uno de otro usuario';
end $$;
reset role;

-- 10. Probar: una por minuto, y solo marca las propias
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ declare v uuid; begin
  v := public.probar_push();
  perform pg_temp.espera_error($q$select public.probar_push()$q$, 'Ya mandamos una de prueba', '10');
  perform set_config('prueba.mia', v::text, false);
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
select public.marcar_mi_prueba(current_setting('prueba.mia')::uuid, true, null, null);
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  if (select enviado_en from public.notificaciones where id = current_setting('prueba.mia')::uuid) is not null then raise exception 'FALLA 10: otro marcó mi prueba'; end if;
  perform public.marcar_mi_prueba(current_setting('prueba.mia')::uuid, true, null, null);
  if (select enviado_en from public.notificaciones where id = current_setting('prueba.mia')::uuid) is null then raise exception 'FALLA 10: no marcó la propia'; end if;
  raise notice 'OK 10: «Probar» va una vez por minuto y solo el dueño de la prueba la marca';
end $$;

-- 11. El mismo navegador con otro usuario (mismas claves): pasa al nuevo, con su empresa
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
select public.suscribir_push(pg_temp.ep('dueno-cel'), pg_temp.clave('p1'), pg_temp.clave('a1'), 'iPhone');
reset role;
do $$ begin
  if (select (user_id, empresa_id) from public.suscripciones_push where endpoint = pg_temp.ep('dueno-cel'))
     is distinct from ('aaaaaaaa-0000-4000-8000-000000000003'::uuid, '00000000-0000-4000-8000-000000000002'::uuid) then
    raise exception 'FALLA 11';
  end if;
  if has_function_privilege('anon', 'public.suscribir_push(text, text, text, text)', 'execute')
     or has_function_privilege('anon', 'public.preparar_notificaciones(timestamptz)', 'execute')
     or has_function_privilege('authenticated', 'public.generar_notificaciones(text)', 'execute')
     or not has_function_privilege('anon', 'public.generar_notificaciones(text)', 'execute') then
    raise exception 'FALLA 11b: permisos';
  end if;
  raise notice 'OK 11: el mismo navegador con otro usuario (mismas claves) pasa a su empresa; permisos de anon justos';
end $$;

-- 12. Topes: 5 dispositivos por usuario; cada aviso sale como mucho 3 veces aunque nunca se marque;
--     si el usuario deja de ser dueño o administrativo, los avisos pendientes no salen.
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
select public.suscribir_push(pg_temp.ep('admin-rol'), pg_temp.clave('p'), pg_temp.clave('a'), null);
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ declare i int; begin
  for i in 1..7 loop perform public.suscribir_push(pg_temp.ep('tope-' || i), pg_temp.clave('p'), pg_temp.clave('a'), null); end loop;
end $$;
reset role;
do $$
declare
  v_id uuid;
  i int;
  veces int := 0;
begin
  if (select count(*) from public.suscripciones_push where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' and baja_en is null) <> 5 then
    raise exception 'FALLA 12: más de 5 dispositivos activos';
  end if;
  if (select baja_en from public.suscripciones_push where endpoint = pg_temp.ep('tope-7')) is not null then
    raise exception 'FALLA 12: dio de baja el último que se activó';
  end if;
  insert into public.notificaciones (empresa_id, user_id, tipo, clave, datos, url, vence_en)
  values ('00000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'resumen_cobros', 'tope',
          '{"clientes": 1, "vencidos": 0}', '/cobros', (select manana from r) + interval '1 day')
  returning id into v_id;
  for i in 1..5 loop
    if exists (select 1 from jsonb_array_elements(public.preparar_notificaciones((select manana from r)) -> 'notificaciones') e
                where (e ->> 'id')::uuid = v_id and jsonb_array_length(e -> 'suscripciones') between 1 and 10) then
      veces := veces + 1;
    end if;
  end loop;
  if veces <> 3 then raise exception 'FALLA 12b: sin marcar salió % veces (esperaba 3)', veces; end if;
  insert into public.notificaciones (empresa_id, user_id, tipo, clave, datos, url, vence_en)
  values ('00000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'resumen_cobros', 'rol',
          '{"clientes": 1, "vencidos": 0}', '/cobros', (select manana from r) + interval '1 day')
  returning id into v_id;
  update public.perfiles set rol = 'chofer' where user_id = 'aaaaaaaa-0000-4000-8000-000000000002';
  if exists (select 1 from jsonb_array_elements(public.preparar_notificaciones((select manana from r)) -> 'notificaciones') e where (e ->> 'id')::uuid = v_id) then
    raise exception 'FALLA 12c: le mandó la plata a alguien que ya no es dueño ni administrativo';
  end if;
  update public.perfiles set rol = 'administrativo' where user_id = 'aaaaaaaa-0000-4000-8000-000000000002';
  raise notice 'OK 12: hasta 5 dispositivos por usuario; cada aviso sale 3 veces como mucho; un cambio de rol frena lo pendiente';
end $$;

-- 13. Un reintento respeta las preferencias de ahora: «no mostrar montos» saca la plata y un aviso apagado no sale
do $$
declare
  v_id uuid;
  x jsonb;
begin
  insert into public.notificaciones (empresa_id, user_id, tipo, clave, datos, url, vence_en)
  values ('00000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'resumen_cobros', 'reintento',
          '{"clientes": 1, "vencidos": 0, "montos": {"ARS": 500000}}', '/cobros', (select manana from r) + interval '1 day')
  returning id into v_id;
  update public.preferencias_notificacion set ocultar_montos = true, silencio_desde = 22, silencio_hasta = 8, resumen_cobros = true
   where user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
  select e into x from jsonb_array_elements(public.preparar_notificaciones((select manana from r)) -> 'notificaciones') e where (e ->> 'id')::uuid = v_id;
  if x is null or x -> 'datos' ? 'montos' then raise exception 'FALLA 13: el reintento lleva la plata (%)', x; end if;
  update public.preferencias_notificacion set resumen_cobros = false where user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
  if exists (select 1 from jsonb_array_elements(public.preparar_notificaciones((select manana from r)) -> 'notificaciones') e where (e ->> 'id')::uuid = v_id) then
    raise exception 'FALLA 13b: salió un aviso que el usuario apagó';
  end if;
  raise notice 'OK 13: un reintento respeta «no mostrar montos» y los avisos apagados';
end $$;
