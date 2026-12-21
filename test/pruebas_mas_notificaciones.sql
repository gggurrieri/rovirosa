-- Pruebas de los avisos nuevos (20270106): pago recibido, auto entregado, viaje agregado para
-- mañana y mantenimiento. Sin repetir, sin avisarle al que hizo la acción, sin cruzar empresas,
-- respetando silencio, tope diario, preferencias y «No mostrar montos» al momento de mandar.
-- Base con: stub_supabase.sql → stub_storage.sql → migraciones → seed.sql → reloj fijo (hoy 25/11/2026).
\set ON_ERROR_STOP 1

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'admin@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa.com')
on conflict do nothing;
insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista') on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol, activo) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'Admin demo', 'administrativo', true),
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno', true)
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
create function pg_temp.ep(p text) returns text language sql as $$ select 'https://fcm.googleapis.com/fcm/send/' || p $$;
create function pg_temp.clave(p text) returns text language sql as $$ select rpad(p, 87, 'A') $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Ids reales (no buscados con RLS)
create temp table r as
select '00000000-0000-4000-8000-000000000001'::uuid as e1,
       '00000000-0000-4000-8000-000000000002'::uuid as e2,
       'aaaaaaaa-0000-4000-8000-000000000001'::uuid as dueno,
       'aaaaaaaa-0000-4000-8000-000000000002'::uuid as admin,
       'aaaaaaaa-0000-4000-8000-000000000003'::uuid as otra,
       (select id from public.clientes where empresa_id = '00000000-0000-4000-8000-000000000001' order by nombre limit 1) as cliente1,
       (select nombre from public.clientes where empresa_id = '00000000-0000-4000-8000-000000000001' order by nombre limit 1) as nombre_cliente1;
insert into public.clientes (id, empresa_id, nombre) values ('cccccccc-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002', 'Cliente de la otra');
grant select on r to authenticated;

-- Pagos y constancias con hora fija (las funciones de la app usan now(): acá se fija a mano)
create function pg_temp.pago(p_empresa uuid, p_cliente uuid, p_monto bigint, p_por uuid, p_en timestamptz) returns uuid language sql as $$
  insert into public.pagos (empresa_id, cliente_id, monto_centavos, moneda, creado_por, creado_en)
  values (p_empresa, p_cliente, p_monto, 'ARS', p_por, p_en) returning id
$$;
create function pg_temp.correr(p timestamptz) returns jsonb language sql as $$ select public.preparar_notificaciones(p) $$;
create function pg_temp.avisos(p_user uuid, p_tipo text) returns int language sql as $$
  select count(*)::int from public.notificaciones where user_id = p_user and tipo = p_tipo and clave not like 'tope-%'
$$;
-- Lo que sale para un usuario en una corrida (datos ya armados para mandar)
create function pg_temp.salida(p jsonb, p_user uuid, p_tipo text) returns jsonb language sql as $$
  select x from jsonb_array_elements(p -> 'notificaciones') x
  join public.notificaciones n on n.id = (x ->> 'id')::uuid
  where n.user_id = p_user and n.tipo = p_tipo
  order by n.creado_en desc limit 1
$$;

-- 0. Los mismos casos que lib/mantenimiento.ts (test/casos/mantenimiento.json)
\set casos `cat test/casos/mantenimiento.json`
select set_config('t.casos', :'casos', false) is not null as casos_cargados \gset
do $$
declare
  c jsonb;
  v jsonb;
  n int := 0;
begin
  for c in select * from jsonb_array_elements(current_setting('t.casos')::jsonb -> 'km') loop
    v := public.km_actual_lecturas(c -> 'lecturas');
    if v is distinct from (c -> 'esperado') and not (v is null and c -> 'esperado' = 'null'::jsonb) then
      raise exception 'FALLA 0: km «%»: dio % y esperaba %', c ->> 'nombre', v, c -> 'esperado';
    end if;
    n := n + 1;
  end loop;
  for c in select * from jsonb_array_elements(current_setting('t.casos')::jsonb -> 'controles') loop
    v := public.estado_control_calc(c -> 'control', c -> 'mantenimientos', (c ->> 'km')::bigint, (c ->> 'hoy')::date);
    if v is distinct from (c -> 'esperado') then
      raise exception 'FALLA 0: control «%»: dio % y esperaba %', c ->> 'nombre', v, c -> 'esperado';
    end if;
    n := n + 1;
  end loop;
  raise notice 'OK 0: % casos de km y de controles dan igual que en la app', n;
end $$;

-- Cada uno activa un dispositivo (hace una semana) y queda con montos visibles para probar
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform public.suscribir_push(pg_temp.ep('dueno'), pg_temp.clave('p1'), pg_temp.clave('a1'), null);
  if (public.mis_preferencias_notificacion() ->> 'pagos')::boolean is not true then raise exception 'FALLA 1: el dueño arranca con los pagos'; end if;
  if (public.mis_preferencias_notificacion() ->> 'entregas')::boolean is not true then raise exception 'FALLA 1: el dueño arranca con las entregas'; end if;
  if (public.mis_preferencias_notificacion() ->> 'mantenimiento')::boolean is not true then raise exception 'FALLA 1: el dueño arranca con mantenimiento'; end if;
  perform public.guardar_preferencias_notificacion(true, true, false, true, true, true, 22, 8);
  -- La versión vieja (app en caché) no pisa las preferencias nuevas
  perform public.guardar_preferencias_notificacion(true, true, false, 22, 8);
  if (public.mis_preferencias_notificacion() ->> 'pagos')::boolean is not true then raise exception 'FALLA 1: la versión vieja cambió los pagos'; end if;
  perform pg_temp.espera_error($q$select public.guardar_preferencias_notificacion(true, true, false, null, true, true, 22, 8)$q$, 'Revisá los datos', '1b');
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
do $$ begin
  perform public.suscribir_push(pg_temp.ep('admin'), pg_temp.clave('p2'), pg_temp.clave('a2'), null);
  if (public.mis_preferencias_notificacion() ->> 'pagos')::boolean then raise exception 'FALLA 1: el administrativo arranca sin los pagos'; end if;
  if (public.mis_preferencias_notificacion() ->> 'entregas')::boolean is not true then raise exception 'FALLA 1: el administrativo arranca con las entregas'; end if;
  raise notice 'OK 1: pagos para el dueño y no para el administrativo; entregas y mantenimiento para los dos; la versión vieja no pisa nada';
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
select public.suscribir_push(pg_temp.ep('otra'), pg_temp.clave('p3'), pg_temp.clave('a3'), null);
reset role;
update public.suscripciones_push set creado_en = timestamptz '2026-11-18 10:00-03';

-- 2. Pago que registra el administrativo: le llega al dueño, no a él (y no tiene los pagos prendidos)
do $$
declare
  p1 uuid; p2 uuid; s jsonb; d jsonb;
begin
  p1 := pg_temp.pago((select e1 from r), (select cliente1 from r), 125000000, (select admin from r), timestamptz '2026-11-25 10:02-03');
  p2 := pg_temp.pago((select e1 from r), (select cliente1 from r), 5000000, (select admin from r), timestamptz '2026-11-25 10:05-03');
  s := pg_temp.correr(timestamptz '2026-11-25 10:15-03');
  if pg_temp.avisos((select dueno from r), 'pago_recibido') <> 1 then raise exception 'FALLA 2: el dueño tiene % avisos de pago', pg_temp.avisos((select dueno from r), 'pago_recibido'); end if;
  if pg_temp.avisos((select admin from r), 'pago_recibido') <> 0 then raise exception 'FALLA 2: al administrativo no le toca'; end if;
  d := pg_temp.salida(s, (select dueno from r), 'pago_recibido');
  if jsonb_array_length(d -> 'datos' -> 'pagos') <> 2 then raise exception 'FALLA 2: los dos pagos juntos: %', d; end if;
  if (d -> 'datos' -> 'pagos' -> 0 ->> 'monto')::bigint <> 125000000 or d -> 'datos' -> 'pagos' -> 0 ->> 'cliente' <> (select nombre_cliente1 from r) then
    raise exception 'FALLA 2: datos del pago %', d;
  end if;
  if d ->> 'url' <> '/cobros' then raise exception 'FALLA 2: lleva a Cobros'; end if;
  raise notice 'OK 2: dos pagos del administrativo salen en un solo aviso al dueño, con cliente y monto; al administrativo no';
end $$;

-- 3. No se repite; el que registra el mismo dueño no se le avisa; otra empresa no se cruza
do $$
declare s jsonb;
begin
  perform pg_temp.pago((select e1 from r), (select cliente1 from r), 1000000, (select dueno from r), timestamptz '2026-11-25 10:20-03');
  perform pg_temp.pago((select e2 from r), 'cccccccc-0000-4000-8000-000000000002', 7000000, null, timestamptz '2026-11-25 10:21-03');
  s := pg_temp.correr(timestamptz '2026-11-25 10:30-03');
  if pg_temp.avisos((select dueno from r), 'pago_recibido') <> 1 then raise exception 'FALLA 3: se repitió o le avisó su propio pago'; end if;
  if pg_temp.avisos((select otra from r), 'pago_recibido') <> 1 then raise exception 'FALLA 3: la otra empresa tiene su aviso'; end if;
  if exists (select 1 from public.notificaciones n where n.user_id = (select dueno from r)
             and exists (select 1 from public.pagos p where p.id = any (n.refs) and p.empresa_id <> (select e1 from r))) then
    raise exception 'FALLA 3: un pago de otra empresa en el aviso del dueño';
  end if;
  if (select count(*) from public.notificaciones_eventos where tipo = 'pago' and user_id = (select dueno from r)) <> 2 then
    raise exception 'FALLA 3: eventos del dueño %', (select count(*) from public.notificaciones_eventos where tipo = 'pago' and user_id = (select dueno from r));
  end if;
  raise notice 'OK 3: dos corridas no repiten, su propio pago no se le avisa y cada empresa ve lo suyo';
end $$;

-- 4. «No mostrar montos» prendido después de armar el aviso: el reintento sale sin plata
update public.preferencias_notificacion set ocultar_montos = true where user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$
declare s jsonb; d jsonb;
begin
  s := pg_temp.correr(timestamptz '2026-11-25 10:45-03');
  d := pg_temp.salida(s, (select dueno from r), 'pago_recibido');
  if d is null then raise exception 'FALLA 4: el reintento no salió'; end if;
  if (d -> 'datos')::text like '%monto%' then raise exception 'FALLA 4: salió la plata con montos ocultos: %', d; end if;
  if d -> 'datos' -> 'pagos' -> 0 ->> 'cliente' is null then raise exception 'FALLA 4: el cliente sí va'; end if;
  raise notice 'OK 4: con «No mostrar montos» prendido después, el aviso sale sin plata';
end $$;
update public.notificaciones set enviado_en = timestamptz '2026-11-25 10:46-03' where tipo = 'pago_recibido';

-- 5. Pagos anulados: si se anulan todos antes de mandar, el aviso queda descartado; si se anula uno, sale sin él
do $$
declare p1 uuid; p2 uuid; p3 uuid; s jsonb; d jsonb;
begin
  p1 := pg_temp.pago((select e1 from r), (select cliente1 from r), 300000, (select admin from r), timestamptz '2026-11-25 11:01-03');
  -- Se arma el aviso de p1 (y sale una vez sin marcar)
  s := pg_temp.correr(timestamptz '2026-11-25 11:05-03');
  update public.pagos set anulado_en = now(), anulado_motivo = 'Error de carga', anulado_por = (select admin from r) where id = p1;
  s := pg_temp.correr(timestamptz '2026-11-25 11:20-03');
  if pg_temp.salida(s, (select dueno from r), 'pago_recibido') is not null then raise exception 'FALLA 5: salió un aviso de un pago anulado'; end if;
  if not exists (select 1 from public.notificaciones where p1 = any (refs) and descartada_en is not null and descartada_motivo = 'pagos anulados') then
    raise exception 'FALLA 5: el aviso no quedó descartado';
  end if;
  p2 := pg_temp.pago((select e1 from r), (select cliente1 from r), 200000, (select admin from r), timestamptz '2026-11-25 11:31-03');
  p3 := pg_temp.pago((select e1 from r), (select cliente1 from r), 400000, (select admin from r), timestamptz '2026-11-25 11:32-03');
  s := pg_temp.correr(timestamptz '2026-11-25 11:35-03');
  update public.pagos set anulado_en = now(), anulado_motivo = 'Duplicado', anulado_por = (select admin from r) where id = p2;
  s := pg_temp.correr(timestamptz '2026-11-25 11:50-03');
  d := pg_temp.salida(s, (select dueno from r), 'pago_recibido');
  if jsonb_array_length(d -> 'datos' -> 'pagos') <> 1 then raise exception 'FALLA 5: tenía que salir solo el pago vigente: %', d; end if;
  raise notice 'OK 5: todo anulado → aviso descartado (sin borrar); uno anulado → sale solo el vigente';
end $$;
update public.notificaciones set enviado_en = timestamptz '2026-11-25 11:51-03' where tipo = 'pago_recibido' and enviado_en is null and descartada_en is null;

-- 6. Silencio: un pago de noche no se arma hasta que termina el silencio, y sale una sola vez
do $$
declare s jsonb; antes int;
begin
  antes := pg_temp.avisos((select dueno from r), 'pago_recibido');
  perform pg_temp.pago((select e1 from r), (select cliente1 from r), 900000, (select admin from r), timestamptz '2026-11-25 22:40-03');
  s := pg_temp.correr(timestamptz '2026-11-25 22:45-03');
  if pg_temp.avisos((select dueno from r), 'pago_recibido') <> antes then raise exception 'FALLA 6: se armó en silencio'; end if;
  s := pg_temp.correr(timestamptz '2026-11-26 09:00-03');
  s := pg_temp.correr(timestamptz '2026-11-26 09:15-03');
  if pg_temp.avisos((select dueno from r), 'pago_recibido') <> antes + 1 then raise exception 'FALLA 6: al terminar el silencio sale una vez (hay %)', pg_temp.avisos((select dueno from r), 'pago_recibido') - antes; end if;
  raise notice 'OK 6: lo de la noche se junta y sale una sola vez al terminar el silencio';
end $$;
update public.notificaciones set enviado_en = timestamptz '2026-11-26 09:16-03' where enviado_en is null;

-- 7. Tope de 8 por día: sin aviso ni evento; al día siguiente sale
do $$
declare p uuid; s jsonb;
begin
  insert into public.notificaciones (empresa_id, user_id, tipo, clave, url, vence_en, creado_en, enviado_en)
  select (select e1 from r), (select dueno from r), 'viaje_agregado', 'tope-' || g, '/calendario', timestamptz '2026-11-27 00:00-03',
         timestamptz '2026-11-26 10:00-03', timestamptz '2026-11-26 10:00-03'
  from generate_series(1, 8) g;
  p := pg_temp.pago((select e1 from r), (select cliente1 from r), 100000, (select admin from r), timestamptz '2026-11-26 10:10-03');
  s := pg_temp.correr(timestamptz '2026-11-26 10:15-03');
  if exists (select 1 from public.notificaciones where p = any (refs)) then raise exception 'FALLA 7: pasó el tope'; end if;
  if exists (select 1 from public.notificaciones_eventos where ref_id = p and user_id = (select dueno from r)) then raise exception 'FALLA 7: quedó como avisado sin avisar'; end if;
  s := pg_temp.correr(timestamptz '2026-11-27 09:00-03');
  if not exists (select 1 from public.notificaciones where p = any (refs) and user_id = (select dueno from r)) then raise exception 'FALLA 7: al día siguiente no salió'; end if;
  raise notice 'OK 7: con 8 avisos en el día no se arma ni se marca nada; sale al día siguiente';
end $$;
update public.notificaciones set enviado_en = timestamptz '2026-11-27 09:01-03' where enviado_en is null;

-- 8. Auto entregado: constancia que carga el chofer (link) → a los dos; sin nombre ni DNI de quien recibe
create temp table ent as
select v.id as viaje, v.numero, it.id as item, it.cliente_id
from public.viajes v join public.items_viaje it on it.viaje_id = v.id
join public.vehiculos ve on ve.id = it.vehiculo_id
where v.empresa_id = '00000000-0000-4000-8000-000000000001'
  and not exists (select 1 from public.constancia_items ci where ci.item_id = it.id and not ci.anulado)
order by v.numero, it.id limit 1;
update public.vehiculos set dominio = 'AB123CD' where id = (select it.vehiculo_id from public.items_viaje it where it.id = (select item from ent));
insert into public.links_entrega (id, empresa_id, viaje_id, token, vence, creado_por)
select 'dddddddd-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', viaje, repeat('a', 64),
       date '2026-12-31', 'aaaaaaaa-0000-4000-8000-000000000001' from ent;
insert into public.constancias (id, empresa_id, viaje_id, cliente_id, receptor_nombre, receptor_dni, firma, fecha, entregado_en, link_id, token, token_vence)
select 'eeeeeeee-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', viaje, cliente_id, 'Ana Gómez Receptora', '27888999',
       'data:image/png;base64,' || repeat('A', 300), date '2026-11-27', timestamptz '2026-11-27 12:00-03',
       'dddddddd-0000-4000-8000-000000000001', repeat('b', 64), date '2026-12-27' from ent;
insert into public.constancia_items (constancia_id, item_id, empresa_id)
select 'eeeeeeee-0000-4000-8000-000000000001', item, '00000000-0000-4000-8000-000000000001' from ent;
do $$
declare s jsonb; d jsonb;
begin
  s := pg_temp.correr(timestamptz '2026-11-27 12:10-03');
  if pg_temp.avisos((select dueno from r), 'auto_entregado') <> 1 or pg_temp.avisos((select admin from r), 'auto_entregado') <> 1 then
    raise exception 'FALLA 8: le llega al dueño y al administrativo';
  end if;
  if pg_temp.avisos((select otra from r), 'auto_entregado') <> 0 then raise exception 'FALLA 8: a la otra empresa no'; end if;
  d := pg_temp.salida(s, (select dueno from r), 'auto_entregado');
  if (d -> 'datos' -> 'entregas' -> 0 ->> 'viaje')::int <> (select numero from ent) then raise exception 'FALLA 8: número de viaje %', d; end if;
  if d -> 'datos' -> 'entregas' -> 0 -> 'autos' -> 0 ->> 'dominio' is null then raise exception 'FALLA 8: lleva la patente %', d; end if;
  if d::text like '%Ana Gómez%' or d::text like '%27888999%' then raise exception 'FALLA 8: salió el nombre o el DNI de quien recibe'; end if;
  if d ->> 'url' <> '/viajes/' || (select viaje from ent) then raise exception 'FALLA 8: lleva al viaje (%)', d ->> 'url'; end if;
  s := pg_temp.correr(timestamptz '2026-11-27 12:25-03');
  if pg_temp.avisos((select dueno from r), 'auto_entregado') <> 1 then raise exception 'FALLA 8: se repitió'; end if;
  raise notice 'OK 8: la entrega del chofer le llega a los dos, con viaje y patente, sin nombre ni DNI, y no se repite';
end $$;

-- 9. Constancia anulada antes de mandar: el aviso queda descartado; con «entregas» apagado tampoco sale
update public.notificaciones set enviado_en = null, intentos = 1 where tipo = 'auto_entregado' and user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
update public.notificaciones set enviado_en = timestamptz '2026-11-27 12:11-03' where tipo = 'auto_entregado' and user_id = 'aaaaaaaa-0000-4000-8000-000000000002';
update public.constancias set anulada_en = now(), anulada_motivo = 'Mal cargada', anulada_por = 'aaaaaaaa-0000-4000-8000-000000000001'
 where id = 'eeeeeeee-0000-4000-8000-000000000001';
do $$
declare s jsonb;
begin
  s := pg_temp.correr(timestamptz '2026-11-27 12:40-03');
  if pg_temp.salida(s, (select dueno from r), 'auto_entregado') is not null then raise exception 'FALLA 9: salió una entrega anulada'; end if;
  if not exists (select 1 from public.notificaciones where tipo = 'auto_entregado' and user_id = (select dueno from r) and descartada_motivo = 'entregas anuladas') then
    raise exception 'FALLA 9: no quedó descartado';
  end if;
  raise notice 'OK 9: si se anula la constancia antes de mandar, el aviso queda descartado';
end $$;

-- 10. Viaje agregado: después del aviso de las 19, otro viaje para mañana (lo carga el administrativo)
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select public.crear_viaje('77770000-0000-4000-8000-000000000001', date '2026-11-28', null, 'Buenos Aires', 'Rosario', null, 'ARS',
  (select id from public.unidades where nombre = 'Mosquito 1'), null, null,
  jsonb_build_array(jsonb_build_object('cliente_id', (select cliente1 from r), 'identificar_despues', true, 'vehiculo', jsonb_build_object('marca', 'Ford', 'modelo', 'Focus'), 'precio_centavos', 100000)));
reset role;
select pg_temp.correr(timestamptz '2026-11-27 19:30-03') is not null as aviso_19 \gset
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
select public.crear_viaje('77770000-0000-4000-8000-000000000002', date '2026-11-28', null, 'Córdoba', 'Mendoza', null, 'ARS',
  (select id from public.unidades where nombre = 'Mosquito 2'), null, null,
  jsonb_build_array(jsonb_build_object('cliente_id', (select cliente1 from r), 'identificar_despues', true, 'vehiculo', jsonb_build_object('marca', 'VW', 'modelo', 'Gol'), 'precio_centavos', 100000)));
reset role;
do $$
declare s jsonb; d jsonb;
begin
  if pg_temp.avisos((select dueno from r), 'proximo_viaje') < 1 then raise exception 'FALLA 10: no salió el aviso de las 19'; end if;
  s := pg_temp.correr(timestamptz '2026-11-27 19:45-03');
  d := pg_temp.salida(s, (select dueno from r), 'viaje_agregado');
  if d is null or jsonb_array_length(d -> 'datos' -> 'viajes') <> 1 or d -> 'datos' -> 'viajes' -> 0 ->> 'origen' <> 'Córdoba' then
    raise exception 'FALLA 10: el dueño recibe solo el viaje nuevo: %', d;
  end if;
  if pg_temp.avisos((select admin from r), 'viaje_agregado') <> 0 then raise exception 'FALLA 10: al que lo cargó no se le avisa'; end if;
  s := pg_temp.correr(timestamptz '2026-11-27 20:00-03');
  if pg_temp.avisos((select dueno from r), 'viaje_agregado') <> 1 then raise exception 'FALLA 10: se repitió'; end if;
  raise notice 'OK 10: el viaje cargado después de las 19 le llega al dueño una vez, sin repetir los del aviso; al que lo cargó no';
end $$;
update public.notificaciones set enviado_en = timestamptz '2026-11-27 20:01-03' where enviado_en is null;

-- 11. Mantenimiento: un control vencido de la empresa 1 (y uno de la otra) → una vez por estado
insert into public.unidades (id, empresa_id, nombre, tipo, capacidad_autos) values ('99999999-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002', 'Camión de la otra', 'mosquito', 8);
insert into public.controles_mantenimiento (id, empresa_id, unidad_id, nombre, cada_km, cada_meses, ultimo_fecha, aviso_km, aviso_dias)
values
  ('bbbbbbbb-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001',
   (select id from public.unidades where nombre = 'Mosquito 1' and empresa_id = '00000000-0000-4000-8000-000000000001'), 'RTO / VTV', null, 12, date '2025-11-01', 0, 30),
  ('bbbbbbbb-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002',
   '99999999-0000-4000-8000-000000000002', 'Seguro', null, 12, date '2025-11-01', 0, 30);
do $$
declare s jsonb; d jsonb;
begin
  s := pg_temp.correr(timestamptz '2026-11-28 08:30-03');
  if pg_temp.avisos((select dueno from r), 'mantenimiento') <> 0 then raise exception 'FALLA 11: antes de la hora del resumen no'; end if;
  s := pg_temp.correr(timestamptz '2026-11-28 09:15-03');
  d := pg_temp.salida(s, (select dueno from r), 'mantenimiento');
  if d is null or d -> 'datos' -> 'controles' -> 0 ->> 'estado' <> 'vencido' or d -> 'datos' -> 'controles' -> 0 ->> 'por' <> 'dias'
     or jsonb_array_length(d -> 'datos' -> 'controles') <> 1 then
    raise exception 'FALLA 11: aviso del dueño %', d;
  end if;
  if d ->> 'url' not like '/mantenimiento/%' then raise exception 'FALLA 11: lleva a la unidad'; end if;
  if pg_temp.avisos((select admin from r), 'mantenimiento') <> 1 then raise exception 'FALLA 11: al administrativo también'; end if;
  if pg_temp.avisos((select otra from r), 'mantenimiento') <> 1 then raise exception 'FALLA 11: la otra empresa tiene el suyo'; end if;
  if (select (datos -> 'controles' -> 0 ->> 'control') from public.notificaciones where user_id = (select otra from r) and tipo = 'mantenimiento') <> 'Seguro' then
    raise exception 'FALLA 11: se cruzaron los controles entre empresas';
  end if;
  update public.notificaciones set enviado_en = timestamptz '2026-11-28 09:16-03' where enviado_en is null;
  s := pg_temp.correr(timestamptz '2026-11-29 09:15-03');
  if pg_temp.avisos((select dueno from r), 'mantenimiento') <> 1 then raise exception 'FALLA 11: el mismo vencido se avisó dos veces'; end if;
  raise notice 'OK 11: el control vencido se avisa una vez desde la hora del resumen, a cada empresa lo suyo';
end $$;

-- 12. Preferencias apagadas: lo pendiente no sale; anon no puede llamar a nada nuevo
update public.preferencias_notificacion set mantenimiento = false where user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
update public.notificaciones set enviado_en = null, intentos = 1 where tipo = 'mantenimiento' and user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$
declare s jsonb;
begin
  s := pg_temp.correr(timestamptz '2026-11-29 09:30-03');
  if pg_temp.salida(s, (select dueno from r), 'mantenimiento') is not null then raise exception 'FALLA 12: salió con mantenimiento apagado'; end if;
  raise notice 'OK 12: con el aviso apagado, lo pendiente no sale';
end $$;
set role anon;
do $$ begin
  perform pg_temp.espera_error($q$select public.preparar_notificaciones(now())$q$, 'permission denied', '13');
  perform pg_temp.espera_error($q$select public.estado_controles_empresa('00000000-0000-4000-8000-000000000001', '2026-11-25')$q$, 'permission denied', '13b');
  perform pg_temp.espera_error($q$select public.datos_notificacion('pago_recibido', '00000000-0000-4000-8000-000000000001', null, '{}', false)$q$, 'permission denied', '13c');
  perform pg_temp.espera_error($q$select * from public.preferencias_efectivas()$q$, 'permission denied', '13d');
  perform pg_temp.espera_error($q$select count(*) from public.notificaciones_eventos$q$, 'permission denied', '13e');
end $$;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ begin
  perform pg_temp.espera_error($q$select public.estado_controles_empresa('00000000-0000-4000-8000-000000000001', '2026-11-25')$q$, 'permission denied', '13f');
  perform pg_temp.espera_error($q$select public.lecturas_km_unidad('00000000-0000-4000-8000-000000000001', gen_random_uuid())$q$, 'permission denied', '13g');
  if exists (select 1 from public.notificaciones_eventos where user_id <> auth.uid()) then raise exception 'FALLA 13: ve eventos de otros'; end if;
  if (select count(*) from public.notificaciones_eventos) = 0 then raise exception 'FALLA 13: ve los suyos'; end if;
  raise notice 'OK 13: las funciones internas no se pueden llamar desde la API y cada uno ve solo sus eventos';
end $$;
reset role;

-- 14. Una fecha infinita no entra; y si ya estaba (dato viejo), no frena los avisos de nadie
do $$ begin
  perform pg_temp.espera_error($q$insert into public.controles_mantenimiento (empresa_id, unidad_id, nombre, cada_meses, ultimo_fecha, aviso_km, aviso_dias)
    values ('00000000-0000-4000-8000-000000000002', '99999999-0000-4000-8000-000000000002', 'Trampa', 12, '-infinity', 0, 30)$q$, 'new row for relation "controles_mantenimiento" violates check constraint "controles_mantenimiento_ultimo_fecha_finita"', '14');
end $$;
alter table public.controles_mantenimiento drop constraint controles_mantenimiento_ultimo_fecha_finita;
insert into public.controles_mantenimiento (empresa_id, unidad_id, nombre, cada_meses, ultimo_fecha, aviso_km, aviso_dias)
values ('00000000-0000-4000-8000-000000000002', '99999999-0000-4000-8000-000000000002', 'Trampa', 12, '-infinity', 0, 30);
insert into public.controles_mantenimiento (id, empresa_id, unidad_id, nombre, cada_meses, ultimo_fecha, aviso_km, aviso_dias)
values ('bbbbbbbb-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001',
        (select id from public.unidades where nombre = 'Mosquito 1' and empresa_id = '00000000-0000-4000-8000-000000000001'), 'Matafuegos', 12, date '2025-10-01', 0, 30);
do $$
declare s jsonb; d jsonb;
begin
  if public.estado_control_calc('{"id":"x","cada_meses":12,"ultimo_fecha":"-infinity","aviso_km":0,"aviso_dias":30}', '[]', null, date '2026-11-30') ->> 'estado' <> 'sin_datos' then
    raise exception 'FALLA 14: la fecha infinita no se toma como sin fecha';
  end if;
  s := pg_temp.correr(timestamptz '2026-11-30 09:15-03');
  d := pg_temp.salida(s, (select admin from r), 'mantenimiento');
  if d is null or not (d -> 'datos' -> 'controles') @> '[{"control":"Matafuegos"}]' then
    raise exception 'FALLA 14: con un dato raro en otra empresa, la primera no recibió su aviso: %', d;
  end if;
  raise notice 'OK 14: una fecha infinita no entra, y un dato viejo raro de una empresa no corta los avisos de las demás';
end $$;
alter table public.controles_mantenimiento add constraint controles_mantenimiento_ultimo_fecha_finita
  check (ultimo_fecha is null or isfinite(ultimo_fecha)) not valid;

-- Viajes sin autor (como postgres): la app anota creado_en y la auditoría con el reloj real, y
-- acá las corridas usan una fecha fija.
create function pg_temp.viaje(p_id uuid, p_fecha date, p_origen text) returns uuid language sql as $$
  select set_config('request.jwt.claim.sub', '', false);
  insert into public.viajes (id, empresa_id, fecha_salida, origen, destino, unidad_id)
  values (p_id, '00000000-0000-4000-8000-000000000001', p_fecha, p_origen, 'Mendoza',
          (select id from public.unidades where nombre = 'Mosquito 1' and empresa_id = '00000000-0000-4000-8000-000000000001'))
  returning id
$$;
grant execute on all functions in schema pg_temp to authenticated;

-- 15. Con «Entró un pago» apagado no se acumula: al prenderlo no llega lo de antes
do $$
declare p1 uuid; p2 uuid; s jsonb; d jsonb;
begin
  p1 := pg_temp.pago((select e1 from r), (select cliente1 from r), 500000, (select dueno from r), timestamptz '2026-12-01 10:00-03');
  s := pg_temp.correr(timestamptz '2026-12-01 10:15-03');
  if exists (select 1 from public.notificaciones where p1 = any (refs) and user_id = (select admin from r)) then raise exception 'FALLA 15: con los pagos apagados se avisó'; end if;
end $$;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
select public.guardar_preferencias_notificacion(false, true, false, true, true, true, 22, 8) is null as prendio_pagos \gset
reset role;
do $$
declare p2 uuid; s jsonb; d jsonb;
begin
  s := pg_temp.correr(timestamptz '2026-12-01 10:30-03');
  if pg_temp.salida(s, (select admin from r), 'pago_recibido') is not null then raise exception 'FALLA 15: al prender llegó el pago de cuando estaba apagado'; end if;
  p2 := pg_temp.pago((select e1 from r), (select cliente1 from r), 700000, (select dueno from r), timestamptz '2026-12-01 10:40-03');
  s := pg_temp.correr(timestamptz '2026-12-01 10:45-03');
  d := pg_temp.salida(s, (select admin from r), 'pago_recibido');
  if d is null or jsonb_array_length(d -> 'datos' -> 'pagos') <> 1 then raise exception 'FALLA 15: después de prender, llega solo el nuevo: %', d; end if;
  raise notice 'OK 15: lo de cuando el aviso estaba apagado no se acumula; lo nuevo sí llega';
end $$;
update public.notificaciones set enviado_en = timestamptz '2026-12-01 10:46-03' where enviado_en is null;

-- 16. Un viaje movido a mañana: le llega al dueño, no al que lo movió
select pg_temp.viaje('77770000-0000-4000-8000-000000000016', date '2026-12-03', 'Tandil') is not null as a16,
       pg_temp.viaje('77770000-0000-4000-8000-000000000017', date '2026-12-10', 'Azul') is not null as b16 \gset
select pg_temp.correr(timestamptz '2026-12-02 19:30-03') is not null as aviso_19 \gset
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
select public.editar_viaje('77770000-0000-4000-8000-000000000017', public.version_viaje('77770000-0000-4000-8000-000000000017'),
                           '{"viaje": {"fecha_salida": "2026-12-03"}}', null) is null as movido \gset
reset role;
do $$
declare s jsonb; d jsonb;
begin
  if pg_temp.avisos((select admin from r), 'proximo_viaje') < 1 then raise exception 'FALLA 16: el administrativo tuvo su aviso de las 19'; end if;
  s := pg_temp.correr(timestamptz '2026-12-02 19:45-03');
  d := pg_temp.salida(s, (select dueno from r), 'viaje_agregado');
  if d is null or d -> 'datos' -> 'viajes' -> 0 ->> 'origen' <> 'Azul' or d -> 'datos' -> 'viajes' -> 0 ->> 'cuando' <> 'manana' then
    raise exception 'FALLA 16: el dueño recibe el viaje movido: %', d;
  end if;
  if exists (select 1 from public.notificaciones where user_id = (select admin from r) and tipo = 'viaje_agregado'
             and '77770000-0000-4000-8000-000000000017' = any (refs)) then
    raise exception 'FALLA 16: al que lo movió no se le avisa';
  end if;
  raise notice 'OK 16: el viaje movido a mañana le llega al dueño y no al que lo movió';
end $$;
update public.notificaciones set enviado_en = timestamptz '2026-12-02 19:46-03' where enviado_en is null;

-- 17. Un viaje para mañana cargado en el silencio sale a la mañana, como «para hoy»
select pg_temp.viaje('77770000-0000-4000-8000-000000000018', date '2026-12-04', 'Junín') is not null as c17 \gset
select pg_temp.correr(timestamptz '2026-12-03 19:30-03') is not null as aviso_19 \gset
update public.notificaciones set enviado_en = timestamptz '2026-12-03 19:31-03' where enviado_en is null;
select pg_temp.viaje('77770000-0000-4000-8000-000000000019', date '2026-12-04', 'Pergamino') is not null as d17 \gset
do $$
declare s jsonb; d jsonb;
begin
  s := pg_temp.correr(timestamptz '2026-12-03 23:15-03');
  if pg_temp.salida(s, (select dueno from r), 'viaje_agregado') is not null then raise exception 'FALLA 17: salió en el silencio'; end if;
  s := pg_temp.correr(timestamptz '2026-12-04 08:15-03');
  d := pg_temp.salida(s, (select dueno from r), 'viaje_agregado');
  if d is null or d -> 'datos' -> 'viajes' -> 0 ->> 'origen' <> 'Pergamino' or d -> 'datos' -> 'viajes' -> 0 ->> 'cuando' <> 'hoy'
     or jsonb_array_length(d -> 'datos' -> 'viajes') <> 1 then
    raise exception 'FALLA 17: al terminar el silencio sale el de la noche, para hoy: %', d;
  end if;
  raise notice 'OK 17: el viaje cargado de noche para el día siguiente sale al terminar el silencio, como «para hoy»';
end $$;

-- 18. Un reintento de un viaje que ya no sale ese día: queda descartado (no manda datos viejos)
update public.notificaciones set intentos = 1 where tipo = 'viaje_agregado' and enviado_en is null;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select public.editar_viaje('77770000-0000-4000-8000-000000000019', public.version_viaje('77770000-0000-4000-8000-000000000019'),
                           '{"viaje": {"fecha_salida": "2026-12-20"}}', null) is null as movido \gset
reset role;
do $$
declare s jsonb;
begin
  s := pg_temp.correr(timestamptz '2026-12-04 08:30-03');
  if pg_temp.salida(s, (select dueno from r), 'viaje_agregado') is not null then raise exception 'FALLA 18: salió un viaje que ya no es para hoy'; end if;
  if not exists (select 1 from public.notificaciones where user_id = (select dueno from r) and tipo = 'viaje_agregado'
                 and descartada_motivo = 'viajes cambiados') then
    raise exception 'FALLA 18: no quedó descartado';
  end if;
  raise notice 'OK 18: un aviso de un viaje que se movió antes de salir queda descartado';
end $$;
