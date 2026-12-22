-- Pruebas de fotos guiadas y ubicación: retiro y entrega con el link del chofer, fotos obligatorias,
-- límites, la constancia para el cliente (con fotos y sin ubicación) y aislamiento entre empresas.
-- Base con: stub_supabase.sql → stub_storage.sql → migraciones → seed.sql → reloj fijo (hoy = 25/11/2026).
-- En el seed, el viaje #12 está "en viaje" con 2 autos de 2 clientes, sin entregar.
\set ON_ERROR_STOP 1

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'chofer@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa.com'),
  ('aaaaaaaa-0000-4000-8000-000000000005', 'admin@demo.com')
on conflict do nothing;
insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista') on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno'),
  ('aaaaaaaa-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'Chofer', 'chofer'),
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno'),
  ('aaaaaaaa-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', 'Admin', 'administrativo')
on conflict do nothing;

-- Un viaje y un auto de la otra empresa (ids reales para probar el aislamiento)
insert into public.clientes (id, empresa_id, nombre) values ('dddddddd-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-000000000002', 'Cliente de otra');
insert into public.viajes (id, empresa_id, fecha_salida, origen, destino)
values ('dddddddd-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2026-11-24', 'Rosario', 'Salta');
insert into public.items_viaje (id, empresa_id, viaje_id, cliente_id, precio_centavos)
values ('dddddddd-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-000000000002', 'dddddddd-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-0000000000c1', 100);
-- Entrega 1b: para entregar, cada auto necesita ficha con patente o N.º de chasis (lo que pasa
-- sin identificar se prueba en pruebas_identificacion_obligatoria.sql).
insert into public.vehiculos (id, empresa_id, cliente_id, marca, modelo)
select md5('auto' || i.id::text)::uuid, i.empresa_id, i.cliente_id, 'Auto', 'de prueba'
from public.items_viaje i where i.vehiculo_id is null on conflict do nothing;
update public.items_viaje set vehiculo_id = md5('auto' || id::text)::uuid where vehiculo_id is null;
update public.vehiculos set vin = upper(left(md5(id::text), 12)) where dominio is null and vin is null;

create temp table r as
select (select id from public.viajes where empresa_id = '00000000-0000-4000-8000-000000000001' and numero = 12) as v12,
       array(select id from public.items_viaje where viaje_id = (select id from public.viajes where empresa_id = '00000000-0000-4000-8000-000000000001' and numero = 12) order by id) as items12,
       -- Firma de verdad: PNG en blanco de 600 × 240
       'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADwCAYAAADcthp2AAACRUlEQVR42u3BMQEAAADCoPVPbQwfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgay2gAAWZOb6AAAAAASUVORK5CYII='::text as firma;
grant select on r to anon, authenticated;
create temp table t (cual text primary key, token text);
grant select, insert, update on t to anon, authenticated;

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
-- Lo que hace el servidor de la app: reservar la ruta, "subir" el archivo y confirmar.
create function pg_temp.subir(p_token text, p_id uuid, p_item uuid, p_momento text, p_angulo text, p_nota text default null) returns text
language plpgsql as $$
declare v_ruta text;
begin
  v_ruta := public.preparar_foto_link(p_token, p_id, p_item, p_momento, p_angulo, p_nota, 150000);
  perform pg_temp.archivo(v_ruta);
  perform public.confirmar_foto_link(p_token, p_id);
  return v_ruta;
end $$;
-- El archivo en Storage (lo sube el servidor con su clave, sin RLS)
create function pg_temp.archivo(p_ruta text) returns void language plpgsql security definer as $$
begin
  insert into storage.objects (bucket_id, name, metadata) values ('fotos-autos', p_ruta, '{}') on conflict do nothing;
end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- 1. El dueño genera el link del chofer del #12
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  insert into t values ('v12', public.link_entrega((select v12 from r)));
  if not (select fotos_obligatorias from public.empresas where id = public.mi_empresa()) then raise exception 'FALLA 1: no vienen obligatorias'; end if;
  raise notice 'OK 1: el link está listo y las fotos vienen obligatorias por defecto';
end $$;

-- 2. Reservar una foto: ruta en la carpeta de la empresa; reintentar no duplica; sin archivo no cuenta
set role anon;
set request.jwt.claim.sub = '';
do $$ declare tok text := (select token from t where cual = 'v12'); a text; b text; d jsonb; begin
  a := public.preparar_foto_link(tok, 'f0000000-0000-4000-8000-000000000001', (select items12[1] from r), 'retiro', 'frente', null, 150000);
  b := public.preparar_foto_link(tok, 'f0000000-0000-4000-8000-000000000001', (select items12[1] from r), 'retiro', 'frente', null, 150000);
  if a <> b or a not like '00000000-0000-4000-8000-000000000001/' || (select v12 from r) || '/%.jpg' then raise exception 'FALLA 2: % / %', a, b; end if;
  perform pg_temp.espera_error(format($q$ select public.confirmar_foto_link(%L, 'f0000000-0000-4000-8000-000000000001') $q$, tok), 'La foto no llegó', '2b');
  perform pg_temp.espera_error(format($q$ select public.preparar_foto_link(%L, 'f0000000-0000-4000-8000-000000000001', %L, 'entrega', 'frente', null, 150000) $q$, tok, (select items12[1] from r)), 'Esa foto no es de este auto', '2c');
  d := public.chofer_por_link(tok);
  if jsonb_array_length(d -> 'autos' -> 0 -> 'fotos') + jsonb_array_length(d -> 'autos' -> 1 -> 'fotos') <> 0 then raise exception 'FALLA 2d: %', d -> 'autos'; end if;
  raise notice 'OK 2: la foto se reserva en la carpeta de la empresa, reintentar no duplica y sin archivo no cuenta';
end $$;

-- 3. Validaciones de la foto
do $$ declare tok text := (select token from t where cual = 'v12'); i uuid := (select items12[1] from r); begin
  perform pg_temp.espera_error(format($q$ select public.preparar_foto_link(%L, gen_random_uuid(), %L, 'retiro', 'frente', null, 3000000) $q$, tok, i), 'La foto pesa demasiado', '3a');
  perform pg_temp.espera_error(format($q$ select public.preparar_foto_link(%L, gen_random_uuid(), %L, 'retiro', 'techo', null, 150000) $q$, tok, i), 'Foto inválida', '3b');
  perform pg_temp.espera_error(format($q$ select public.preparar_foto_link(%L, gen_random_uuid(), %L, 'retiro', 'dano', %L, 150000) $q$, tok, i, repeat('x', 201)), 'La nota del daño es muy larga', '3c');
  perform pg_temp.espera_error(format($q$ select public.preparar_foto_link(%L, gen_random_uuid(), 'dddddddd-0000-4000-8000-0000000000a1', 'retiro', 'frente', null, 150000) $q$, tok), 'Ese auto no es de este viaje', '3d');
  perform pg_temp.espera_error(format($q$ select public.preparar_foto_link(%L, gen_random_uuid(), %L, 'retiro', 'frente', null, 150000) $q$, repeat('0', 64), i), 'El link del viaje venció', '3e');
  raise notice 'OK 3: rechaza fotos pesadas, ángulos raros, notas largas, autos de otro viaje o empresa y links falsos';
end $$;

-- 4. Retirar sin las fotos obligatorias no se puede; con frente, trasera y tablero, sí (con ubicación)
do $$ declare tok text := (select token from t where cual = 'v12'); i uuid := (select items12[1] from r); d jsonb; begin
  perform pg_temp.archivo(public.preparar_foto_link(tok, 'f0000000-0000-4000-8000-000000000001', i, 'retiro', 'frente', null, 150000));
  perform public.confirmar_foto_link(tok, 'f0000000-0000-4000-8000-000000000001');
  perform pg_temp.espera_error(format($q$ select public.retirar_con_link(%L, %L, -34.5, -58.7, 12) $q$, tok, i), 'Faltan fotos de', '4a');
  perform pg_temp.subir(tok, 'f0000000-0000-4000-8000-000000000002', i, 'retiro', 'trasera');
  perform pg_temp.subir(tok, 'f0000000-0000-4000-8000-000000000003', i, 'retiro', 'tablero');
  perform pg_temp.subir(tok, 'f0000000-0000-4000-8000-000000000004', i, 'retiro', 'dano', 'Raspón en la puerta izquierda');
  d := public.chofer_por_link(tok);
  if jsonb_array_length((select a -> 'fotos' from jsonb_array_elements(d -> 'autos') a where (a ->> 'item_id')::uuid = i)) <> 4 then
    raise exception 'FALLA 4b: el chofer no ve sus fotos para retomar: %', d -> 'autos';
  end if;
  d := public.retirar_con_link(tok, i, -34.512345678, -58.712345678, 12);
  if not (d ->> 'con_ubicacion')::boolean then raise exception 'FALLA 4c: %', d; end if;
  raise notice 'OK 4: sin frente, trasera y tablero no se retira; con las fotos, se retira con ubicación y hora';
end $$;
reset role;
do $$ declare g public.registros_auto%rowtype; begin
  select * into g from public.registros_auto where item_id = (select items12[1] from r) and momento = 'retiro';
  if g.lat <> -34.51235 or g.lng <> -58.71235 or g.precision_m <> 12 or g.link_id is null then raise exception 'FALLA 4d: %', row_to_json(g); end if;
  if (select count(*) from public.fotos_auto where registro_id = g.id) <> 4 then raise exception 'FALLA 4e: fotos sin atar al retiro'; end if;
  if (select estado from public.viajes where id = (select v12 from r)) <> 'en_viaje' then raise exception 'FALLA 4f: cambió el estado'; end if;
  if not exists (select 1 from public.auditoria where tabla = 'registros_auto' and registro_id = g.id) then raise exception 'FALLA 4g: sin auditoría'; end if;
  raise notice 'OK 4b: la ubicación se guarda redondeada (≈ 1 m), las fotos quedan atadas al retiro y queda en la auditoría';
end $$;

-- 5. Un auto se retira una sola vez; sin permiso de ubicación se guarda igual
set role anon;
do $$ declare tok text := (select token from t where cual = 'v12'); i2 uuid := (select items12[2] from r); d jsonb; begin
  perform pg_temp.espera_error(format($q$ select public.retirar_con_link(%L, %L, null, null, null) $q$, tok, (select items12[1] from r)), 'Ese auto ya se retiró', '5a');
  perform pg_temp.espera_error(format($q$ select public.preparar_foto_link(%L, gen_random_uuid(), %L, 'retiro', 'frente', null, 150000) $q$, tok, (select items12[1] from r)), 'Ese auto ya se retiró', '5b');
  perform pg_temp.subir(tok, gen_random_uuid(), i2, 'retiro', 'frente');
  perform pg_temp.subir(tok, gen_random_uuid(), i2, 'retiro', 'trasera');
  perform pg_temp.subir(tok, gen_random_uuid(), i2, 'retiro', 'tablero');
  d := public.retirar_con_link(tok, i2, 999, -58.7, 5);  -- latitud imposible: sin ubicación
  if (d ->> 'con_ubicacion')::boolean then raise exception 'FALLA 5c: %', d; end if;
  raise notice 'OK 5: un auto se retira una sola vez, y sin ubicación válida se registra igual (sin ubicación)';
end $$;
reset role;
do $$ begin
  if (select lat from public.registros_auto where item_id = (select items12[2] from r) and momento = 'retiro') is not null then raise exception 'FALLA 5d'; end if;
end $$;

-- 6. Entregar con firma exige las fotos de la entrega; con fotos, la entrega guarda ubicación y las ata
set role anon;
do $$ declare tok text := (select token from t where cual = 'v12'); i uuid := (select items12[1] from r); d jsonb; begin
  perform pg_temp.espera_error(format($q$ select public.registrar_constancia_link(%L, array[%L]::uuid[], 'Juan Pérez', '30123456', null, %L, -31.4, -64.18, 20) $q$, tok, i, (select firma from r)), 'Faltan fotos de', '6a');
  perform pg_temp.subir(tok, 'f0000000-0000-4000-8000-000000000011', i, 'entrega', 'frente');
  perform pg_temp.subir(tok, 'f0000000-0000-4000-8000-000000000012', i, 'entrega', 'trasera');
  perform pg_temp.subir(tok, 'f0000000-0000-4000-8000-000000000013', i, 'entrega', 'tablero');
  d := public.registrar_constancia_link(tok, array[i], 'Juan Pérez', '30123456', null, (select firma from r), -31.4, -64.18, 20);
  if d ->> 'numero' is null or not (d ->> 'con_ubicacion')::boolean then raise exception 'FALLA 6b: %', d; end if;
  insert into t values ('constancia', d ->> 'token');
  raise notice 'OK 6: entregar con el link exige las fotos de la entrega y guarda la ubicación';
end $$;
reset role;
do $$ declare g public.registros_auto%rowtype; begin
  select * into g from public.registros_auto where item_id = (select items12[1] from r) and momento = 'entrega';
  if g.constancia_id is null or g.lat <> -31.4 or (select count(*) from public.fotos_auto where registro_id = g.id) <> 3 then raise exception 'FALLA 6c: %', row_to_json(g); end if;
end $$;

-- 7. La constancia para el cliente trae las fotos de retiro y entrega de su auto, y nunca la ubicación
set role anon;
do $$ declare d jsonb; a jsonb; begin
  d := public.constancia_publica((select token from t where cual = 'constancia'));
  a := d -> 'autos' -> 0;
  if jsonb_array_length(a -> 'fotos') <> 7 or a ->> 'retirado_en' is null then raise exception 'FALLA 7a: %', a; end if;
  if (select count(*) from jsonb_array_elements(a -> 'fotos') f where f ->> 'momento' = 'retiro') <> 4 then raise exception 'FALLA 7b'; end if;
  if d::text ~ '"(lat|lng|precision_m)"' or d::text like '%-34.5%' then raise exception 'FALLA 7c: la constancia muestra la ubicación'; end if;
  raise notice 'OK 7: la constancia del cliente trae las 7 fotos (retiro y entrega) y no la ubicación';
end $$;

-- 8. Nadie escribe ni lee las tablas directo sin permiso; la otra empresa y el chofer con usuario no ven nada
do $$ begin
  perform pg_temp.espera_error($q$ select count(*) from public.fotos_auto $q$, 'permission denied', '8a');
  perform pg_temp.espera_error($q$ select count(*) from public.registros_auto $q$, 'permission denied', '8b');
  perform pg_temp.espera_error($q$ select public.exigir_fotos(null, null, 'retiro') $q$, 'permission denied', '8c');
end $$;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform pg_temp.espera_error($q$ insert into public.fotos_auto (id, empresa_id, viaje_id, item_id, momento, angulo, ruta, bytes) values (gen_random_uuid(), public.mi_empresa(), gen_random_uuid(), gen_random_uuid(), 'retiro', 'frente', 'x', 5000) $q$, 'permission denied', '8d');
  perform pg_temp.espera_error($q$ update public.registros_auto set lat = 0 $q$, 'permission denied', '8e');
  if (select count(*) from public.fotos_auto) <> 10 or (select count(*) from public.registros_auto) <> 3 then raise exception 'FALLA 8f: el dueño ve % fotos', (select count(*) from public.fotos_auto); end if;
  if (select count(*) from storage.objects where bucket_id = 'fotos-autos') <> 10 then raise exception 'FALLA 8g: el dueño no ve los archivos'; end if;
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ begin
  if (select count(*) from public.fotos_auto) <> 0 or (select count(*) from public.registros_auto) <> 0
     or (select count(*) from storage.objects where bucket_id = 'fotos-autos') <> 0 then
    raise exception 'FALLA 8h: la otra empresa ve fotos, registros o archivos';
  end if;
  if (select count(*) from public.fotos_auto where empresa_id = '00000000-0000-4000-8000-000000000001') <> 0 then raise exception 'FALLA 8i'; end if;
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
do $$ begin
  if (select count(*) from public.fotos_auto) <> 0 or (select count(*) from storage.objects where bucket_id = 'fotos-autos') <> 0 then raise exception 'FALLA 8j: un usuario chofer ve fotos'; end if;
  raise notice 'OK 8: nadie escribe directo; la otra empresa y el usuario chofer no ven fotos, registros ni archivos';
end $$;

-- 9. Límite: 12 fotos sin confirmar por auto y momento
reset role;
insert into public.items_viaje (id, empresa_id, viaje_id, cliente_id, precio_centavos)
values ('eeeeeeee-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', (select v12 from r), (select cliente_id from public.items_viaje where id = (select items12[1] from r)), 100);
-- Entrega 1b: para entregar, cada auto necesita ficha con patente o N.º de chasis (lo que pasa
-- sin identificar se prueba en pruebas_identificacion_obligatoria.sql).
insert into public.vehiculos (id, empresa_id, cliente_id, marca, modelo)
select md5('auto' || i.id::text)::uuid, i.empresa_id, i.cliente_id, 'Auto', 'de prueba'
from public.items_viaje i where i.vehiculo_id is null on conflict do nothing;
update public.items_viaje set vehiculo_id = md5('auto' || id::text)::uuid where vehiculo_id is null;
update public.vehiculos set vin = upper(left(md5(id::text), 12)) where dominio is null and vin is null;
set role anon;
do $$ declare tok text := (select token from t where cual = 'v12'); begin
  for n in 1..12 loop
    perform public.preparar_foto_link(tok, gen_random_uuid(), 'eeeeeeee-0000-4000-8000-000000000001', 'retiro', 'lateral_izq', null, 150000);
  end loop;
  perform pg_temp.espera_error(format($q$ select public.preparar_foto_link(%L, gen_random_uuid(), 'eeeeeeee-0000-4000-8000-000000000001', 'retiro', 'frente', null, 150000) $q$, tok), 'Ya hay 12 fotos de este auto', '9');
  raise notice 'OK 9: no se pueden acumular más de 12 fotos sin confirmar por auto';
end $$;

-- 10. Con fotos no obligatorias, se retira y entrega sin fotos; solo el dueño cambia el ajuste
reset role;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ begin
  perform pg_temp.espera_error($q$ select public.guardar_fotos_obligatorias(false) $q$, 'Solo el dueño cambia este ajuste', '10a');
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select public.guardar_fotos_obligatorias(false);
set role anon;
set request.jwt.claim.sub = '';
do $$ declare tok text := (select token from t where cual = 'v12'); d jsonb; begin
  if (public.chofer_por_link(tok) ->> 'fotos_obligatorias')::boolean then raise exception 'FALLA 10b'; end if;
  perform public.retirar_con_link(tok, 'eeeeeeee-0000-4000-8000-000000000001', null, null, null);
  d := public.registrar_constancia_link(tok, array['eeeeeeee-0000-4000-8000-000000000001'::uuid], 'Ana Gómez', '28111222', null, (select firma from r));
  if d ->> 'numero' is null or (d ->> 'con_ubicacion')::boolean then raise exception 'FALLA 10c: %', d; end if;
  raise notice 'OK 10: con las fotos opcionales se retira y entrega sin fotos; solo el dueño cambia el ajuste';
end $$;

-- 11. Con el link anulado, no se suben fotos ni se retira
reset role;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select public.anular_link_entrega((select v12 from r));
set role anon;
set request.jwt.claim.sub = '';
do $$ declare tok text := (select token from t where cual = 'v12'); begin
  perform pg_temp.espera_error(format($q$ select public.preparar_foto_link(%L, gen_random_uuid(), %L, 'entrega', 'frente', null, 150000) $q$, tok, (select items12[2] from r)), 'El link del viaje venció', '11a');
  perform pg_temp.espera_error(format($q$ select public.confirmar_foto_link(%L, 'f0000000-0000-4000-8000-000000000011') $q$, tok), 'El link del viaje venció', '11b');
  raise notice 'OK 11: con el link anulado no se suben fotos ni se confirman';
end $$;
reset role;
