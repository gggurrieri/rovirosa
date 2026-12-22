-- Pruebas de la entrega 1b «cada auto con patente o N.º de chasis» (20270117 y ajustes 20270118): crear y editar
-- viajes exigen patente o chasis (o «Lo completo después», solo el JSON true), toda entrega
-- (con firma, por link y sin firma) exige identificación sin dejar nada a medias, lo ya entregado
-- sin datos sigue andando, el chofer completa lo vacío con su link (sin pisar, con auditoría y sin
-- ver datos de otros clientes), el chasis enmascarado en el link, autos_sin_identificar, permisos
-- por rol y aislamiento entre empresas con ids reales.
-- Base con: stub_supabase.sql → stub_storage.sql → migraciones → seed.sql → reloj fijo (hoy = 25/11/2026).
-- En el seed, el viaje #12 está «en viaje» con 2 autos sin patente ni chasis (Porsche 911 Carrera de
-- Colección Ruiz y Ford Mustang GT de Equipo Rally Andino) y el #11 está entregado sin datos.
\set ON_ERROR_STOP 1

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'chofer@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa.com'),
  ('aaaaaaaa-0000-4000-8000-000000000004', 'sinperfil@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000005', 'admin@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000006', 'inactivo@demo.com')
on conflict do nothing;
insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista') on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol, activo) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'Chofer', 'chofer', true),
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', 'Admin', 'administrativo', true),
  ('aaaaaaaa-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000001', 'Admin inactivo', 'administrativo', false)
on conflict do nothing;
-- Estas pruebas son de la identificación: las fotos se prueban en pruebas_fotos.sql.
update public.empresas set fotos_obligatorias = false;

-- Ids reales (como superusuario: RLS no los oculta)
create temp table r as
select '77777777-1b00-4000-8000-000000000001'::uuid as v1,   -- programado: Audi R8 «lo completo después»
       '77777777-1b00-4000-8000-000000000002'::uuid as v2,   -- programado: 3 autos de un cliente (patente, chasis, nada)
       '77777777-1b00-4000-8000-000000000003'::uuid as v3,   -- se cancela con un auto sin datos
       (select id from public.viajes where empresa_id = '00000000-0000-4000-8000-000000000001' and numero = 12) as v12,
       (select id from public.viajes where empresa_id = '00000000-0000-4000-8000-000000000001' and numero = 11) as v11,
       (select i.id from public.items_viaje i join public.vehiculos ve on ve.id = i.vehiculo_id
         where ve.modelo = '911 Carrera' and i.fecha_entrega is null) as porsche_item,
       (select i.id from public.items_viaje i join public.vehiculos ve on ve.id = i.vehiculo_id
         where ve.modelo = 'Mustang GT' and i.fecha_entrega is null) as mustang_item,
       (select i.vehiculo_id from public.items_viaje i join public.vehiculos ve on ve.id = i.vehiculo_id
         where ve.modelo = '911 Carrera' and i.fecha_entrega is null) as porsche,
       (select i.vehiculo_id from public.items_viaje i join public.vehiculos ve on ve.id = i.vehiculo_id
         where ve.modelo = 'Mustang GT' and i.fecha_entrega is null) as mustang,
       (select min(id::text)::uuid from public.vehiculos where modelo = 'Torino') as torino,
       (select cliente_id from public.vehiculos where id = (select min(id::text)::uuid from public.vehiculos where modelo = 'Torino')) as juan,
       (select min(id::text)::uuid from public.vehiculos where modelo = '208') as peugeot,
       (select cliente_id from public.vehiculos where id = (select min(id::text)::uuid from public.vehiculos where modelo = '208')) as sur,
       (select id from public.unidades where nombre = 'Mosquito 1') as unidad,
       '77777777-1b00-4000-8000-0000000000c9'::uuid as cliente_otra,
       '77777777-1b00-4000-8000-0000000000e8'::uuid as vehiculo_otra,       -- sin datos (pendiente de B)
       '77777777-1b00-4000-8000-0000000000e9'::uuid as vehiculo_otra_vin,   -- chasis OTRAEMPRESA1
       '77777777-1b00-4000-8000-0000000000a9'::uuid as unidad_otra,
       '77777777-1b00-4000-8000-000000000009'::uuid as viaje_otra,
       '77777777-1b00-4000-8000-0000000000b9'::uuid as item_otra,
       'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADwCAYAAADcthp2AAACRUlEQVR42u3BMQEAAADCoPVPbQwfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgay2gAAWZOb6AAAAAASUVORK5CYII='::text as firma;
grant select on r to anon, authenticated;
-- Lo que se va guardando entre pasos (items del viaje 2, links)
create temp table t (cual text primary key, valor text);
grant select, insert, update on t to anon, authenticated;

-- La otra empresa: un auto sin datos (pendiente), otro con chasis OTRAEMPRESA1, su unidad y un viaje programado
insert into public.clientes (id, empresa_id, nombre) select cliente_otra, '00000000-0000-4000-8000-000000000002', 'Cliente ajeno' from r;
insert into public.vehiculos (id, empresa_id, cliente_id, marca, modelo)
select vehiculo_otra, '00000000-0000-4000-8000-000000000002', cliente_otra, 'Ferrari', 'Roma' from r;
insert into public.vehiculos (id, empresa_id, cliente_id, marca, modelo, vin)
select vehiculo_otra_vin, '00000000-0000-4000-8000-000000000002', cliente_otra, 'Ferrari', 'F8', 'OTRAEMPRESA1' from r;
insert into public.unidades (id, empresa_id, nombre, tipo, capacidad_autos)
select unidad_otra, '00000000-0000-4000-8000-000000000002', 'Mosquito ajeno', 'mosquito', 8 from r;
insert into public.viajes (id, empresa_id, fecha_salida, origen, destino, unidad_id)
select viaje_otra, '00000000-0000-4000-8000-000000000002', '2026-12-10', 'Rosario', 'Salta', unidad_otra from r;
insert into public.items_viaje (id, empresa_id, viaje_id, cliente_id, vehiculo_id, precio_centavos)
select item_otra, '00000000-0000-4000-8000-000000000002', viaje_otra, cliente_otra, vehiculo_otra, 1000 from r;
insert into public.links_entrega (empresa_id, viaje_id, token, vence)
select '00000000-0000-4000-8000-000000000002', viaje_otra, repeat('b', 64), '2026-12-31' from r;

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
create function pg_temp.espera_codigo(p_sql text, p_codigo text, p_caso text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'FALLA %: no dio error (esperaba código %)', p_caso, p_codigo;
exception when others then
  if sqlerrm like 'FALLA%' then raise; end if;
  if sqlstate <> p_codigo then
    raise exception 'FALLA %: código % ("%"), esperaba %', p_caso, sqlstate, sqlerrm, p_codigo;
  end if;
end $$;
-- Un auto nuevo para crear_viaje / editar_viaje
create function pg_temp.auto(p_cliente uuid, p_marca text, p_modelo text, p_extra jsonb default '{}'::jsonb, p_vehiculo jsonb default '{}'::jsonb) returns jsonb
language sql as $$
  select jsonb_build_object('cliente_id', p_cliente, 'precio_centavos', 1000,
                            'vehiculo', jsonb_build_object('marca', p_marca, 'modelo', p_modelo) || p_vehiculo) || p_extra $$;
create function pg_temp.item(p_viaje uuid, p_modelo text) returns uuid language sql as $$
  select i.id from public.items_viaje i join public.vehiculos ve on ve.id = i.vehiculo_id
  where i.viaje_id = p_viaje and ve.modelo = p_modelo $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. crear_viaje: un auto nuevo sin patente ni chasis y sin el flag → 22023, y no queda nada
-- -----------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform pg_temp.espera_codigo(format($q$select public.crear_viaje(%L, public.hoy_ar() + 5, null, 'Buenos Aires', 'Rosario', null, 'ARS', %L, null, null,
    jsonb_build_array(jsonb_build_object('cliente_nuevo', jsonb_build_object('nombre', 'No debe quedar (ficticio)', 'whatsapp', ''),
                                         'vehiculo', jsonb_build_object('marca', 'Audi', 'modelo', 'R8'), 'precio_centavos', 1000)))$q$,
    (select v1 from r), (select unidad from r)), '22023', '1');
  perform pg_temp.espera_error(format($q$select public.crear_viaje(%L, public.hoy_ar() + 5, null, 'Buenos Aires', 'Rosario', null, 'ARS', %L, null, null,
    jsonb_build_array(pg_temp.auto(%L, 'Audi', 'R8')))$q$, (select v1 from r), (select unidad from r), (select juan from r)),
    'Falta la patente o el N.º de chasis del Audi R8. Cargá uno de los dos o marcá «Lo completo después»', '1b');
end $$;
reset role;
do $$ begin
  if exists (select 1 from public.viajes where id = (select v1 from r))
     or exists (select 1 from public.clientes where nombre = 'No debe quedar (ficticio)')
     or exists (select 1 from public.vehiculos where modelo = 'R8') then
    raise exception 'FALLA 1: quedó algo a medias';
  end if;
  raise notice 'OK 1: crear_viaje rechaza un auto sin patente ni chasis (22023, nombra el auto) y no deja viaje, cliente ni vehículo';
end $$;

-- -----------------------------------------------------------------------------
-- 2. «Lo completo después»: solo el JSON true; "true" (texto) o 1 no valen. No se guarda.
-- 3. Solo patente o solo chasis alcanzan.
-- -----------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform pg_temp.espera_error(format($q$select public.crear_viaje(%L, public.hoy_ar() + 5, null, 'Buenos Aires', 'Rosario', null, 'ARS', %L, null, null,
    jsonb_build_array(pg_temp.auto(%L, 'Audi', 'R8', '{"identificar_despues": "true"}')))$q$, (select v1 from r), (select unidad from r), (select juan from r)),
    'Falta la patente o el N.º de chasis', '2a');
  perform pg_temp.espera_error(format($q$select public.crear_viaje(%L, public.hoy_ar() + 5, null, 'Buenos Aires', 'Rosario', null, 'ARS', %L, null, null,
    jsonb_build_array(pg_temp.auto(%L, 'Audi', 'R8', '{"identificar_despues": 1}')))$q$, (select v1 from r), (select unidad from r), (select juan from r)),
    'Falta la patente o el N.º de chasis', '2b');
  perform public.crear_viaje((select v1 from r), public.hoy_ar() + 5, null, 'Buenos Aires', 'Rosario', null, 'ARS', (select unidad from r), null, null,
    jsonb_build_array(pg_temp.auto((select juan from r), 'Audi', 'R8', '{"identificar_despues": true}')));
  -- Viaje 2: tres autos de Autos del Sur: solo patente, solo chasis y uno «lo completo después»
  perform public.crear_viaje((select v2 from r), public.hoy_ar() + 6, null, 'Buenos Aires', 'Córdoba', null, 'ARS', (select unidad from r), null, null,
    jsonb_build_array(
      pg_temp.auto((select sur from r), 'Fiat', 'Cronos', '{}', '{"dominio": "ab 123 cd"}'),
      pg_temp.auto((select sur from r), 'Fiat', 'Toro', '{}', '{"chasis": "9bd-11111-22222"}'),
      pg_temp.auto((select sur from r), 'Fiat', 'Uno', '{"identificar_despues": true}')));
end $$;
reset role;
insert into t
select 'a', pg_temp.item(v2, 'Cronos')::text from r union all
select 'b', pg_temp.item(v2, 'Toro')::text from r union all
select 'c', pg_temp.item(v2, 'Uno')::text from r;
do $$ begin
  if (select count(*) from public.items_viaje where viaje_id = (select v1 from r)) <> 1
     or (select count(*) from public.items_viaje where viaje_id = (select v2 from r)) <> 3 then
    raise exception 'FALLA 2: no se crearon los viajes';
  end if;
  if (select dominio from public.vehiculos where modelo = 'Cronos') is distinct from 'AB123CD'
     or (select vin from public.vehiculos where modelo = 'Toro') is distinct from '9BD1111122222'
     or (select dominio is not null or vin is not null from public.vehiculos where modelo = 'Uno') then
    raise exception 'FALLA 3: patente o chasis mal guardados';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and column_name ilike '%identificar%') then
    raise exception 'FALLA 2c: el flag se guarda en alguna columna';
  end if;
  raise notice 'OK 2: «Lo completo después» solo con el JSON true ("true" o 1 se rechazan), y no se guarda';
  raise notice 'OK 3: con solo la patente o solo el chasis alcanza';
end $$;

-- -----------------------------------------------------------------------------
-- 4. Auto existente (vehiculo_id): con patente pasa; viejo sin datos rechaza; con dominio lo completa; con flag pasa
-- -----------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  -- Viejo sin datos (Renault Torino de Juan Pérez)
  perform pg_temp.espera_error(format($q$select public.crear_viaje(gen_random_uuid(), public.hoy_ar() + 7, null, 'A', 'B', null, 'ARS', %L, null, null,
    jsonb_build_array(jsonb_build_object('cliente_id', %L, 'vehiculo_id', %L, 'precio_centavos', 1)))$q$,
    (select unidad from r), (select juan from r), (select torino from r)),
    'Falta la patente o el N.º de chasis del Renault Torino. Cargá uno de los dos o marcá «Lo completo después»', '4a');
  -- Con flag pasa (y queda sin datos)
  perform public.crear_viaje('77777777-1b00-4000-8000-000000000004', public.hoy_ar() + 7, null, 'A', 'B', null, 'ARS', (select unidad from r), null, null,
    jsonb_build_array(jsonb_build_object('cliente_id', (select juan from r), 'vehiculo_id', (select torino from r), 'identificar_despues', true, 'precio_centavos', 1)));
  -- Con dominio: lo completa
  perform public.crear_viaje('77777777-1b00-4000-8000-000000000005', public.hoy_ar() + 7, null, 'A', 'B', null, 'ARS', (select unidad from r), null, null,
    jsonb_build_array(jsonb_build_object('cliente_id', (select juan from r), 'vehiculo_id', (select torino from r),
                                         'vehiculo', jsonb_build_object('dominio', 'TOR 001'), 'precio_centavos', 1)));
  -- Ya tiene patente: pasa sin nada más
  perform public.crear_viaje('77777777-1b00-4000-8000-000000000006', public.hoy_ar() + 7, null, 'A', 'B', null, 'ARS', (select unidad from r), null, null,
    jsonb_build_array(jsonb_build_object('cliente_id', (select juan from r), 'vehiculo_id', (select torino from r), 'precio_centavos', 1)));
end $$;
reset role;
do $$ begin
  if (select dominio from public.vehiculos where id = (select torino from r)) is distinct from 'TOR001' then
    raise exception 'FALLA 4: no completó la patente del auto existente';
  end if;
  if (select count(*) from public.viajes where id in ('77777777-1b00-4000-8000-000000000004', '77777777-1b00-4000-8000-000000000005', '77777777-1b00-4000-8000-000000000006')) <> 3 then
    raise exception 'FALLA 4: no se crearon los tres viajes';
  end if;
  raise notice 'OK 4: auto existente: sin datos se rechaza (nombra el auto), con flag pasa, con patente la completa y si ya tiene, pasa';
end $$;

-- -----------------------------------------------------------------------------
-- 5. Lo mismo en editar_viaje → agregar
-- -----------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$
declare
  v uuid := (select v1 from r);
begin
  perform pg_temp.espera_error(format($q$select public.editar_viaje(%L, public.version_viaje(%L), jsonb_build_object('agregar', jsonb_build_array(pg_temp.auto(%L, 'BMW', 'X5'))))$q$,
    v, v, (select juan from r)), 'Falta la patente o el N.º de chasis del BMW X5', '5a');
  perform pg_temp.espera_error(format($q$select public.editar_viaje(%L, public.version_viaje(%L), jsonb_build_object('agregar', jsonb_build_array(
      jsonb_build_object('cliente_id', %L, 'vehiculo_id', %L, 'precio_centavos', 1))))$q$,
    v, v, (select sur from r), (select peugeot from r)), 'Falta la patente o el N.º de chasis del Peugeot 208', '5b');
  perform public.editar_viaje(v, public.version_viaje(v), jsonb_build_object('agregar', jsonb_build_array(
    pg_temp.auto((select juan from r), 'BMW', 'X5', '{"identificar_despues": true}'))));
  perform public.editar_viaje(v, public.version_viaje(v), jsonb_build_object('agregar', jsonb_build_array(
    jsonb_build_object('cliente_id', (select sur from r), 'vehiculo_id', (select peugeot from r), 'vehiculo', jsonb_build_object('chasis', 'PEU208X'), 'precio_centavos', 1))));
end $$;
reset role;
do $$ begin
  if (select count(*) from public.items_viaje where viaje_id = (select v1 from r)) <> 3
     or (select vin from public.vehiculos where id = (select peugeot from r)) is distinct from 'PEU208X'
     or not exists (select 1 from public.vehiculos where modelo = 'X5' and dominio is null and vin is null) then
    raise exception 'FALLA 5: agregar no quedó como se esperaba';
  end if;
  raise notice 'OK 5: editar_viaje → agregar: mismas reglas (nuevo y existente sin datos se rechazan; flag o chasis pasan y completan)';
end $$;
insert into t select 'x5', pg_temp.item(v1, 'X5')::text from r;

-- -----------------------------------------------------------------------------
-- T. Entrega SIN firma (trigger): rechaza de a un auto, todos y por UPDATE directo; pasa al identificar
-- -----------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform pg_temp.espera_error(format($q$select public.entregar_auto(%L)$q$, (select porsche_item from r)),
    'Cargá la patente o el N.º de chasis de Porsche 911 Carrera antes de entregar', 'T1');
  perform pg_temp.espera_codigo(format($q$select public.cambiar_estado_viaje(%L, 'en_viaje', 'entregado')$q$, (select v12 from r)), '22023', 'T2');
  -- Un solo mensaje con TODOS los autos que faltan (control previo, no el primero que encuentra el trigger)
  perform pg_temp.espera_error(format($q$select public.cambiar_estado_viaje(%L, 'en_viaje', 'entregado')$q$, (select v12 from r)),
    'Cargá la patente o el N.º de chasis de ' || (select string_agg(n, ', ' order by i) from (values
      ((select porsche_item from r), 'Porsche 911 Carrera'), ((select mustang_item from r), 'Ford Mustang GT')) x(i, n)) || ' antes de entregar', 'T2b');
  perform pg_temp.espera_error(format($q$update public.items_viaje set fecha_entrega = public.hoy_ar() where id = %L$q$, (select mustang_item from r)),
    'Cargá la patente o el N.º de chasis de Ford Mustang GT antes de entregarlo', 'T3');
end $$;
reset role;
do $$ begin
  if (select estado from public.viajes where id = (select v12 from r)) <> 'en_viaje'
     or exists (select 1 from public.items_viaje where viaje_id = (select v12 from r) and fecha_entrega is not null) then
    raise exception 'FALLA T: quedó algo entregado';
  end if;
  -- Lo ya entregado sin datos (#11) no se toca: cambiar su fecha (de fecha a fecha) o deshacerla anda
  update public.items_viaje set fecha_entrega = fecha_entrega - 1 where viaje_id = (select v11 from r);
  raise notice 'OK T: sin firma (de a un auto, todos o UPDATE directo) no se entrega un auto sin patente ni chasis; lo ya entregado no se toca';
end $$;

-- -----------------------------------------------------------------------------
-- 6. registrar_constancia con un auto sin datos: rechaza sin efectos (estado, salida, constancia, entrega)
-- 7. Dos autos, uno sin datos: rechaza y lo nombra; un ítem sin ficha (vehiculo_id null) también
-- -----------------------------------------------------------------------------
insert into public.items_viaje (id, empresa_id, viaje_id, cliente_id, precio_centavos)
select '77777777-1b00-4000-8000-0000000000d1', '00000000-0000-4000-8000-000000000001', v2, sur, 1 from r;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform pg_temp.espera_error(format($q$select public.registrar_constancia(%L, array[pg_temp.item(%L, 'R8')], 'Ana Gómez', '27888999', null, %L)$q$,
    (select v1 from r), (select v1 from r), (select firma from r)),
    'Cargá la patente o el N.º de chasis de Audi R8 antes de registrar la entrega', '6');
  perform pg_temp.espera_error(format($q$select public.registrar_constancia(%L, array[%L, %L]::uuid[], 'Ana Gómez', '27888999', null, %L)$q$,
    (select v2 from r), (select valor from t where cual = 'a'), (select valor from t where cual = 'c'), (select firma from r)),
    'Cargá la patente o el N.º de chasis de Fiat Uno antes de registrar la entrega', '7a');
  perform pg_temp.espera_error(format($q$select public.registrar_constancia(%L, array[%L, %L, %L]::uuid[], 'Ana Gómez', '27888999', null, %L)$q$,
    (select v2 from r), (select valor from t where cual = 'a'), (select valor from t where cual = 'b'), (select valor from t where cual = 'c'), (select firma from r)),
    'Cargá la patente o el N.º de chasis de Fiat Uno antes de registrar la entrega', '7b');
  perform pg_temp.espera_error(format($q$select public.registrar_constancia(%L, array[%L, '77777777-1b00-4000-8000-0000000000d1']::uuid[], 'Ana Gómez', '27888999', null, %L)$q$,
    (select v2 from r), (select valor from t where cual = 'a'), (select firma from r)),
    'Cargá la patente o el N.º de chasis de un auto antes de registrar la entrega', '7c');
end $$;
reset role;
do $$ begin
  if (select estado from public.viajes where id = (select v1 from r)) <> 'programado'
     or (select fecha_salida from public.viajes where id = (select v1 from r)) <> public.hoy_ar() + 5
     or (select estado from public.viajes where id = (select v2 from r)) <> 'programado'
     or exists (select 1 from public.constancias where viaje_id in ((select v1 from r), (select v2 from r)))
     or exists (select 1 from public.items_viaje where viaje_id in ((select v1 from r), (select v2 from r)) and fecha_entrega is not null) then
    raise exception 'FALLA 6: quedaron efectos de una entrega rechazada';
  end if;
  raise notice 'OK 6: con firma, un auto sin datos se rechaza y no cambia estado, salida, constancias ni entregas';
  raise notice 'OK 7: con varios autos nombra los que faltan; un ítem sin ficha también se rechaza';
end $$;

-- -----------------------------------------------------------------------------
-- 8. registrar_constancia_link: igual
-- -----------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  insert into t values ('link2', public.link_entrega((select v2 from r)));
  insert into t values ('link1', public.link_entrega((select v1 from r)));
  insert into t values ('link12', public.link_entrega((select v12 from r)));
end $$;
reset role;
set role anon;
set request.jwt.claim.sub = '';
do $$ begin
  perform pg_temp.espera_error(format($q$select public.registrar_constancia_link(%L, array[%L, %L]::uuid[], 'Ana Gómez', '27888999', null, %L)$q$,
    (select valor from t where cual = 'link2'), (select valor from t where cual = 'a'), (select valor from t where cual = 'c'), (select firma from r)),
    'Cargá la patente o el N.º de chasis de Fiat Uno antes de registrar la entrega', '8');
  raise notice 'OK 8: con el link del chofer, igual: un auto sin datos no se entrega';
end $$;

-- -----------------------------------------------------------------------------
-- 12. identificar_auto_link: completa lo vacío (auditoría con motivo y sin usuario); distinto no
--     pisa (ya_cargado); igual no hace nada; completa el chasis con la patente cargada; errores
-- 14. La respuesta no trae clientes, ids ajenos ni precios; repetido cuando corresponde
-- -----------------------------------------------------------------------------
do $$
declare
  tok text := (select valor from t where cual = 'link2');
  c uuid := (select valor::uuid from t where cual = 'c');
  a uuid := (select valor::uuid from t where cual = 'a');
  d jsonb;
begin
  -- Fiat Uno sin datos: el chofer copia el chasis de la plaquita (el mismo del Toro: repetido)
  d := public.identificar_auto_link(tok, c, null, '9bd 11111 22222');
  if d ->> 'chasis' <> '…122222' or not (d ->> 'identificado')::boolean or d ? 'repetido'
     or (d ->> 'ya_cargado')::boolean then
    raise exception 'FALLA 12a: %', d;
  end if;
  if (select array_agg(k order by k) from jsonb_object_keys(d) k)
     <> array['chasis', 'dominio', 'identificado', 'ya_cargado', 'ya_cargado_chasis', 'ya_cargado_patente'] then
    raise exception 'FALLA 14: claves de más o de menos: %', d;
  end if;
  -- Otro chasis: no pisa, avisa ya_cargado y devuelve el que quedó
  d := public.identificar_auto_link(tok, c, null, 'OTRO000000001');
  if not (d ->> 'ya_cargado')::boolean or not (d ->> 'ya_cargado_chasis')::boolean or (d ->> 'ya_cargado_patente')::boolean
     or d ->> 'chasis' <> '…122222' then
    raise exception 'FALLA 12b: %', d;
  end if;
  -- El mismo valor: tampoco escribe y responde igual que con otro (ya_cargado): el link no
  -- sirve para adivinar un chasis comparando respuestas (M1)
  d := public.identificar_auto_link(tok, c, null, '9BD1111122222');
  if not (d ->> 'ya_cargado')::boolean or d ->> 'chasis' <> '…122222' then raise exception 'FALLA 12c: %', d; end if;
  if d <> public.identificar_auto_link(tok, c, null, 'OTRO000000001') then raise exception 'FALLA 12c: igual y distinto responden distinto'; end if;
  -- Cronos tiene patente: con el link NO se completa el chasis (M2: queda para la oficina)
  d := public.identificar_auto_link(tok, a, null, 'CRONOS0000001');
  if d ->> 'dominio' <> 'AB123CD' or d ->> 'chasis' is not null or not (d ->> 'ya_cargado')::boolean
     or not (d ->> 'ya_cargado_patente')::boolean or (d ->> 'ya_cargado_chasis')::boolean then raise exception 'FALLA 12d: %', d; end if;
  perform pg_temp.espera_error(format($q$select public.identificar_auto_link(%L, %L, ' - ', '')$q$, tok, c), 'Escribí la patente o el N.º de chasis', '12e');
  perform pg_temp.espera_error(format($q$select public.identificar_auto_link(%L, %L, 'ab12', null)$q$, tok, c), 'Revisá la patente', '12f');
  perform pg_temp.espera_error(format($q$select public.identificar_auto_link(%L, %L, null, repeat('A', 26))$q$, tok, c), 'Revisá el N.º de chasis', '12g');
end $$;
reset role;
do $$
declare
  uno uuid := (select id from public.vehiculos where modelo = 'Uno');
begin
  if (select vin from public.vehiculos where id = uno) <> '9BD1111122222' then raise exception 'FALLA 12: pisó el chasis'; end if;
  if (select vin from public.vehiculos where modelo = 'Cronos') is not null then raise exception 'FALLA 12d: el link completó el chasis de un auto con patente'; end if;
  if (select count(*) from public.auditoria where tabla = 'vehiculos' and registro_id = uno and accion = 'UPDATE') <> 1
     or not exists (select 1 from public.auditoria where tabla = 'vehiculos' and registro_id = uno and accion = 'UPDATE'
                     and motivo = format('Cargado por el chofer en el link %s', (select id from public.links_entrega where token = (select valor from t where cual = 'link2')))
                     and usuario is null) then
    raise exception 'FALLA 12: auditoría % ', (select json_agg(a) from public.auditoria a where tabla = 'vehiculos' and registro_id = uno);
  end if;
  raise notice 'OK 12: el chofer carga solo un auto sin datos (auditoría con el id del link y sin usuario); si ya tiene algo no escribe y responde ya_cargado sin comparar (igual o distinto); no completa el chasis de un auto con patente; errores de patente, chasis y vacío';
  raise notice 'OK 14: la respuesta trae solo dominio, chasis enmascarado, identificado y ya_cargado (sin clientes, ids, precios ni aviso de repetido: aunque el chasis del Uno es el del Toro)';
end $$;

-- Repetido con un auto de OTRA empresa: no cuenta (el chofer no se entera de autos ajenos)
set role anon;
set request.jwt.claim.sub = '';
do $$ declare d jsonb; begin
  d := public.identificar_auto_link((select valor from t where cual = 'link1'), (select valor::uuid from t where cual = 'x5'), null, 'OTRAEMPRESA1');
  if d ? 'repetido' then raise exception 'FALLA 14b: el link dice si se repite: %', d; end if;
  raise notice 'OK 14b: el link no dice si el chasis está en otro auto (ni de su empresa ni de otra)';
end $$;

-- -----------------------------------------------------------------------------
-- 15. chofer_por_link: el chasis siempre enmascarado y cada auto con «identificado»
-- -----------------------------------------------------------------------------
do $$ declare d jsonb := public.chofer_por_link((select valor from t where cual = 'link2')); begin
  if d::text like '%9BD1111122222%' or d::text like '%CRONOS0000001%' then raise exception 'FALLA 15: el link muestra el chasis completo'; end if;
  if exists (select 1 from jsonb_array_elements(d -> 'autos') x where not (x ? 'identificado'))
     or (select x ->> 'chasis' from jsonb_array_elements(d -> 'autos') x where x ->> 'vehiculo' = 'Fiat Toro') <> '…122222'
     or (select (x ->> 'identificado')::boolean from jsonb_array_elements(d -> 'autos') x where x ->> 'item_id' = '77777777-1b00-4000-8000-0000000000d1') then
    raise exception 'FALLA 15: %', d -> 'autos';
  end if;
  raise notice 'OK 15: el link del chofer muestra el chasis enmascarado (…122222) e «identificado» en cada auto';
end $$;

-- -----------------------------------------------------------------------------
-- 9. Ya identificados, se entregan con el link y la constancia guarda la copia
-- -----------------------------------------------------------------------------
do $$ declare d jsonb; begin
  d := public.registrar_constancia_link((select valor from t where cual = 'link2'),
    array[(select valor from t where cual = 'a'), (select valor from t where cual = 'b'), (select valor from t where cual = 'c')]::uuid[],
    'Ana Gómez', '27888999', null, (select firma from r));
  insert into t values ('constancia', d ->> 'token');
end $$;
reset role;
do $$ begin
  if (select vin_firmado from public.constancia_items where item_id = (select valor::uuid from t where cual = 'c')) <> '9BD1111122222'
     or (select dominio_firmado from public.constancia_items where item_id = (select valor::uuid from t where cual = 'a')) <> 'AB123CD'
     or (select vin_firmado from public.constancia_items where item_id = (select valor::uuid from t where cual = 'a')) is not null then
    raise exception 'FALLA 9: la constancia no copió patente y chasis';
  end if;
  raise notice 'OK 9: identificados, se entregan y la constancia copia patente y chasis';
end $$;

-- -----------------------------------------------------------------------------
-- 13. identificar_auto_link: link vencido, anulado o de viaje cerrado → 42501; ítem entregado,
--     cancelado, de otro viaje o sin ficha → rechaza
-- -----------------------------------------------------------------------------
insert into public.items_viaje (id, empresa_id, viaje_id, cliente_id, precio_centavos, cancelado)
select '77777777-1b00-4000-8000-0000000000d2', '00000000-0000-4000-8000-000000000001', v12,
       (select cliente_id from public.items_viaje where id = porsche_item), 1, true from r;
insert into public.links_entrega (empresa_id, viaje_id, token, vence)
select '00000000-0000-4000-8000-000000000001', v11, repeat('c', 64), '2026-12-31' from r;   -- viaje entregado
set role anon;
set request.jwt.claim.sub = '';
do $$
declare
  tok2 text := (select valor from t where cual = 'link2');
  tok12 text := (select valor from t where cual = 'link12');
begin
  perform pg_temp.espera_codigo(format($q$select public.identificar_auto_link(%L, %L, 'AB123CD', null)$q$, repeat('c', 64), (select porsche_item from r)), '42501', '13a');
  perform pg_temp.espera_error(format($q$select public.identificar_auto_link(%L, %L, 'AB999CD', null)$q$, tok2, (select valor from t where cual = 'a')), 'Ese auto ya se entregó', '13b');
  perform pg_temp.espera_error(format($q$select public.identificar_auto_link(%L, '77777777-1b00-4000-8000-0000000000d2', 'AB999CD', null)$q$, tok12), 'Ese auto no es de este viaje', '13c');
  perform pg_temp.espera_error(format($q$select public.identificar_auto_link(%L, %L, 'AB999CD', null)$q$, tok2, (select porsche_item from r)), 'Ese auto no es de este viaje', '13d');
  perform pg_temp.espera_error(format($q$select public.identificar_auto_link(%L, '77777777-1b00-4000-8000-0000000000d1', 'AB999CD', null)$q$, tok2), 'Este auto no tiene ficha', '13e');
  perform pg_temp.espera_codigo(format($q$select public.identificar_auto_link(%L, %L, 'AB999CD', null)$q$, repeat('0', 64), (select porsche_item from r)), '42501', '13f');
end $$;
reset role;
update public.links_entrega set vence = '2026-11-24' where token = (select valor from t where cual = 'link12');
set role anon;
do $$ begin
  perform pg_temp.espera_codigo(format($q$select public.identificar_auto_link(%L, %L, 'AB999CD', null)$q$, (select valor from t where cual = 'link12'), (select porsche_item from r)), '42501', '13g');
end $$;
reset role;
update public.links_entrega set vence = '2026-12-31', revocado_en = now() where token = (select valor from t where cual = 'link12');
set role anon;
do $$ begin
  perform pg_temp.espera_codigo(format($q$select public.identificar_auto_link(%L, %L, 'AB999CD', null)$q$, (select valor from t where cual = 'link12'), (select porsche_item from r)), '42501', '13h');
end $$;
reset role;
-- B1: con la entrega con firma y las fotos apagadas, el link no carga nada (con una sola prendida, sí)
update public.links_entrega set revocado_en = null where token = (select valor from t where cual = 'link12');
insert into public.funciones_empresa (empresa_id, funcion, activa, cambiado_por) values
  ('00000000-0000-4000-8000-000000000001', 'constancia', false, 'aaaaaaaa-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000001', 'fotos', false, 'aaaaaaaa-0000-4000-8000-000000000001')
on conflict (empresa_id, funcion) do update set activa = false;
set role anon;
do $$ begin
  perform pg_temp.espera_codigo(format($q$select public.identificar_auto_link(%L, %L, 'AB999CD', null)$q$, (select valor from t where cual = 'link12'), (select porsche_item from r)), '42501', '13i');
end $$;
reset role;
-- Las fotos dependen de la entrega con firma: con solo «fotos» prendida sigue apagado. Con la
-- entrega con firma prendida (y las fotos apagadas) el link vuelve a cargar.
update public.funciones_empresa set activa = true where empresa_id = '00000000-0000-4000-8000-000000000001' and funcion = 'fotos';
set role anon;
do $$ begin
  perform pg_temp.espera_codigo(format($q$select public.identificar_auto_link(%L, %L, 'AB999CD', null)$q$, (select valor from t where cual = 'link12'), (select porsche_item from r)), '42501', '13i2');
end $$;
reset role;
update public.funciones_empresa set activa = (funcion = 'constancia') where empresa_id = '00000000-0000-4000-8000-000000000001' and funcion in ('constancia', 'fotos');
set role anon;
do $$ begin
  -- Pasa la validación de función (el error es el del dato, no el permiso)
  perform pg_temp.espera_error(format($q$select public.identificar_auto_link(%L, %L, ' ', null)$q$, (select valor from t where cual = 'link12'), (select porsche_item from r)), 'Escribí la patente o el N.º de chasis', '13j');
end $$;
reset role;
update public.funciones_empresa set activa = true where empresa_id = '00000000-0000-4000-8000-000000000001' and funcion in ('constancia', 'fotos');
update public.links_entrega set revocado_en = now() where token = (select valor from t where cual = 'link12');
do $$ begin
  if (select dominio from public.vehiculos where id = (select porsche from r)) is not null then raise exception 'FALLA 13: cambió el Porsche'; end if;
  raise notice 'OK 13b: con la entrega con firma apagada (y por lo tanto las fotos), el link no carga patente ni chasis (42501); con la entrega con firma prendida, sí';
  raise notice 'OK 13: link vencido, anulado, inventado o de un viaje entregado → 42501; auto entregado, cancelado, de otro viaje o sin ficha → rechaza';
end $$;

-- -----------------------------------------------------------------------------
-- 10. Lo entregado sin datos sigue andando: constancia_publica, buscar_autos, precio con motivo, cierre
-- 11. Una constancia anulada: volver a entregar pide identificación
-- -----------------------------------------------------------------------------
-- Como una constancia «vieja» (anterior a la regla): al Cronos se le borran patente y chasis
-- después de firmar. Hoy trg_proteger_identificacion no lo deja: se simula sin el trigger.
alter table public.vehiculos disable trigger trg_proteger_identificacion;
update public.vehiculos set dominio = null, vin = null where modelo = 'Cronos';
alter table public.vehiculos enable trigger trg_proteger_identificacion;
set role anon;
do $$ declare d jsonb := public.constancia_publica((select valor from t where cual = 'constancia')); begin
  if d is null or jsonb_array_length(d -> 'autos') <> 3
     or not exists (select 1 from jsonb_array_elements(d -> 'autos') x where x ->> 'dominio' = 'AB123CD') then
    raise exception 'FALLA 10a: %', d;
  end if;
end $$;
reset role;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$
declare
  v11 uuid := (select r.v11 from r);
  it uuid := (select id from public.items_viaje where viaje_id = (select r.v11 from r) order by creado_en limit 1);
begin
  if jsonb_array_length(public.buscar_autos('9BD1111122222') -> 'autos') <> 2 then raise exception 'FALLA 10b: buscar_autos'; end if;
  perform public.editar_viaje(v11, public.version_viaje(v11),
    jsonb_build_object('precios', jsonb_build_array(jsonb_build_object('item_id', it, 'precio_centavos', 51000000))), 'Ajuste de precio');
  perform public.cambiar_estado_viaje(v11, 'entregado', 'cerrado');
  if (select estado from public.viajes where id = v11) <> 'cerrado' then raise exception 'FALLA 10c'; end if;
  raise notice 'OK 10: lo entregado sin datos sigue andando: constancia (con la copia firmada), búsqueda, precio con motivo y cierre';

  perform public.anular_constancia((select id from public.constancias where token = (select valor from t where cual = 'constancia')), 'Se firmó mal');
  perform pg_temp.espera_error(format($q$select public.registrar_constancia(%L, array[%L]::uuid[], 'Ana Gómez', '27888999', null, %L)$q$,
    (select v2 from r), (select valor from t where cual = 'a'), (select firma from r)),
    'Cargá la patente o el N.º de chasis de Fiat Cronos antes de registrar la entrega', '11');
  raise notice 'OK 11: anulada la constancia, volver a entregar un auto que quedó sin datos pide identificación';
end $$;
reset role;

-- -----------------------------------------------------------------------------
-- 16. autos_sin_identificar: excluye cancelados, entregados y viajes que no están activos;
--     incluye los ítems sin ficha; baja al identificar
-- -----------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  -- Viaje 3, con un auto sin datos, se cancela: no cuenta
  perform public.crear_viaje((select v3 from r), public.hoy_ar() + 9, null, 'Buenos Aires', 'Mendoza', null, 'ARS', (select unidad from r), null, null,
    jsonb_build_array(pg_temp.auto((select juan from r), 'Ford', 'Ka', '{"identificar_despues": true}')));
  perform public.cancelar_viaje((select v3 from r), 'programado', null, null, 'cliente_desistio');
end $$;
do $$
declare
  d jsonb := public.autos_sin_identificar();
  esperado int;
  ids uuid[] := array(select (x ->> 'viaje_id')::uuid from jsonb_array_elements(d -> 'viajes') x);
begin
  -- Pendientes: #12 (Porsche y Mustang), viaje 1 (Audi R8; el X5 ya tiene chasis), viaje 2 (Cronos
  -- de nuevo sin datos e ítem sin ficha), viaje 4 (Torino con flag; después se completó: no cuenta)
  esperado := 2 + 1 + 2;
  if (d ->> 'total')::int <> esperado then raise exception 'FALLA 16: total % (esperaba %): %', d ->> 'total', esperado, d; end if;
  if (select v3 from r) = any(ids) or (select v11 from r) = any(ids) or (select viaje_otra from r) = any(ids) then
    raise exception 'FALLA 16: incluye un viaje cancelado, cerrado o de otra empresa: %', d;
  end if;
  if (select (x ->> 'autos')::int from jsonb_array_elements(d -> 'viajes') x where (x ->> 'viaje_id')::uuid = (select v2 from r)) <> 2 then
    raise exception 'FALLA 16: el viaje 2 tiene que contar el ítem sin ficha: %', d;
  end if;
  if (select array_agg(x ->> 'numero') from jsonb_array_elements(d -> 'viajes') x)
     <> (select array_agg(numero::text order by fecha_salida, numero) from public.viajes where id = any(ids)) then
    raise exception 'FALLA 16: no está ordenado por salida: %', d;
  end if;
  if jsonb_array_length(public.autos_sin_identificar(1) -> 'viajes') <> 1 or (public.autos_sin_identificar(1) ->> 'total')::int <> esperado then
    raise exception 'FALLA 16: el límite corta los viajes pero no el total';
  end if;
  perform public.identificar_auto((select porsche from r), 'POR911A', null);
  if (public.autos_sin_identificar() ->> 'total')::int <> esperado - 1 then raise exception 'FALLA 16: no bajó al identificar'; end if;
  raise notice 'OK 16: autos_sin_identificar cuenta solo los pendientes (sin cancelados, entregados ni viajes cancelados o cerrados), con los ítems sin ficha, y baja al identificar';
end $$;

-- Con el Porsche identificado se entrega sin firma; el Mustang sigue bloqueando «todos»
do $$ begin
  perform public.entregar_auto((select porsche_item from r));
  perform pg_temp.espera_error(format($q$select public.cambiar_estado_viaje(%L, 'en_viaje', 'entregado')$q$, (select v12 from r)),
    'Cargá la patente o el N.º de chasis de Ford Mustang GT antes de entregar', 'T4');
  raise notice 'OK T2: identificado, el auto se entrega sin firma; el que falta sigue bloqueando «entregado (todos)»';
end $$;
reset role;

-- -----------------------------------------------------------------------------
-- 17. Permisos
-- -----------------------------------------------------------------------------
set role anon;
set request.jwt.claim.sub = '';
do $$ begin
  perform pg_temp.espera_error('select public.autos_sin_identificar()', 'permission denied', '17a');
  perform pg_temp.espera_error(format($q$select public.registrar_constancia_interna(%L, array[]::uuid[], 'x', 'x', null, 'x', null, null)$q$, (select v2 from r)), 'permission denied', '17b');
  perform pg_temp.espera_error('select public.autos_para_entregar(gen_random_uuid())', 'permission denied', '17c');
end $$;
reset role;
set role authenticated;
do $$
declare u text;
begin
  foreach u in array array['aaaaaaaa-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000006', 'aaaaaaaa-0000-4000-8000-000000000004'] loop
    perform set_config('request.jwt.claim.sub', u, false);
    perform pg_temp.espera_codigo('select public.autos_sin_identificar()', '42501', '17d ' || u);
  end loop;
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000001', false);
  perform pg_temp.espera_error(format($q$select public.registrar_constancia_interna(%L, array[]::uuid[], 'x', 'x', null, 'x', null, null)$q$, (select v2 from r)), 'permission denied', '17e');
  -- El administrativo sí ve el aviso
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000005', false);
  if (public.autos_sin_identificar() ->> 'total')::int < 1 then raise exception 'FALLA 17f: el administrativo no ve los pendientes'; end if;
  raise notice 'OK 17: anon no ejecuta autos_sin_identificar ni las internas; chofer, inactivo y sin perfil → 42501; dueño y administración sí';
end $$;
reset role;

-- -----------------------------------------------------------------------------
-- Aislamiento entre empresas (ids reales)
-- -----------------------------------------------------------------------------
set role anon;
set request.jwt.claim.sub = '';
do $$ begin
  -- 18. Token de A con un ítem real de B
  perform pg_temp.espera_error(format($q$select public.identificar_auto_link(%L, %L, 'AB777CD', null)$q$, (select valor from t where cual = 'link1'), (select item_otra from r)),
    'Ese auto no es de este viaje', '18');
  -- 19. Link de B con un ítem de A
  perform pg_temp.espera_error(format($q$select public.identificar_auto_link(%L, %L, 'AB777CD', null)$q$, repeat('b', 64), (select mustang_item from r)),
    'Ese auto no es de este viaje', '19');
end $$;
reset role;
do $$ begin
  if (select dominio from public.vehiculos where id = (select vehiculo_otra from r)) is not null
     or (select dominio from public.vehiculos where id = (select mustang from r)) is not null then
    raise exception 'FALLA 18: cambió un auto de la otra empresa';
  end if;
  raise notice 'OK 18: el link de una empresa no completa autos de otra';
  raise notice 'OK 19: el link de la otra empresa no completa autos de esta';
end $$;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$
declare d jsonb := public.autos_sin_identificar();
begin
  -- 20. B ve solo su auto pendiente
  if (d ->> 'total')::int <> 1 or (d -> 'viajes' -> 0 ->> 'viaje_id')::uuid <> (select viaje_otra from r) then
    raise exception 'FALLA 20: B ve %', d;
  end if;
  -- 21. B no puede usar ni completar un auto de A
  perform pg_temp.espera_error(format($q$select public.crear_viaje(gen_random_uuid(), public.hoy_ar() + 3, null, 'A', 'B', null, 'ARS', %L, null, null,
    jsonb_build_array(jsonb_build_object('cliente_id', %L, 'vehiculo_id', %L, 'vehiculo', jsonb_build_object('dominio', 'AB777CD'), 'precio_centavos', 1)))$q$,
    (select unidad_otra from r), (select cliente_otra from r), (select mustang from r)), 'El vehículo no es de ese cliente', '21a');
  perform pg_temp.espera_error(format($q$select public.editar_viaje(%L, public.version_viaje(%L), jsonb_build_object('agregar', jsonb_build_array(
      jsonb_build_object('cliente_id', %L, 'vehiculo_id', %L, 'vehiculo', jsonb_build_object('dominio', 'AB777CD'), 'precio_centavos', 1))))$q$,
    (select viaje_otra from r), (select viaje_otra from r), (select cliente_otra from r), (select porsche from r)), 'El vehículo no es de ese cliente', '21c');
  -- 22. B no registra entregas de un viaje de A
  perform pg_temp.espera_error(format($q$select public.registrar_constancia(%L, array[%L]::uuid[], 'Ana Gómez', '27888999', null, %L)$q$,
    (select v12 from r), (select mustang_item from r), (select firma from r)), 'No se encontró el viaje', '22');
end $$;
reset role;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  if exists (select 1 from jsonb_array_elements(public.autos_sin_identificar(200) -> 'viajes') x where (x ->> 'viaje_id')::uuid = (select viaje_otra from r)) then
    raise exception 'FALLA 20b: A ve el pendiente de B';
  end if;
end $$;
reset role;
do $$ begin
  if (select dominio from public.vehiculos where id = (select mustang from r)) is not null or (select dominio from public.vehiculos where id = (select porsche from r)) <> 'POR911A' then
    raise exception 'FALLA 21: B completó un auto de A';
  end if;
  raise notice 'OK 20: autos_sin_identificar de cada empresa no cuenta los de la otra';
  raise notice 'OK 21: crear y editar viaje de B con un auto de A se rechaza y no lo completa';
  raise notice 'OK 22: B no registra una entrega de un viaje de A («No se encontró el viaje»)';
end $$;

-- -----------------------------------------------------------------------------
-- 23. (QA 3) INSERT de un ítem ya entregado: por la API (authenticated) exige patente o chasis;
--     como dueño de la base (seed, demo) no
-- -----------------------------------------------------------------------------
insert into public.vehiculos (id, empresa_id, cliente_id, marca, modelo)
select '77777777-1b00-4000-8000-0000000000f1', '00000000-0000-4000-8000-000000000001', juan, 'Renault', 'Torino Insert' from r;
-- Como en Supabase: PostgREST se conecta como authenticator y cambia a authenticated
do $$ begin
  if not exists (select from pg_roles where rolname = 'authenticator') then create role authenticator noinherit nologin; end if;
end $$;
grant anon, authenticated to authenticator;
set session authorization authenticator;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform pg_temp.espera_error(format($q$insert into public.items_viaje (empresa_id, viaje_id, cliente_id, vehiculo_id, precio_centavos, fecha_entrega)
    values ('00000000-0000-4000-8000-000000000001', %L, %L, '77777777-1b00-4000-8000-0000000000f1', 1, public.hoy_ar())$q$, (select v1 from r), (select juan from r)),
    'Cargá la patente o el N.º de chasis de Renault Torino Insert antes de entregarlo', '23a');
end $$;
reset role;
reset session authorization;
do $$ begin
  insert into public.items_viaje (empresa_id, viaje_id, cliente_id, vehiculo_id, precio_centavos, fecha_entrega)
  select '00000000-0000-4000-8000-000000000001', v11, juan, '77777777-1b00-4000-8000-0000000000f1', 1, public.hoy_ar() - 3 from r;
  raise notice 'OK 23: un ítem ya entregado sin patente ni chasis no se inserta por la API (session_user authenticator); el seed (dueño de la base) sí';
end $$;

-- -----------------------------------------------------------------------------
-- 24. (QA 6) identificar_auto: un auto entregado no puede quedar sin patente ni chasis
--     (corregir el dato sí se puede; borrarlo en un auto sin entregar, también)
-- -----------------------------------------------------------------------------
update public.vehiculos set dominio = 'AE240AA' where id = '77777777-1b00-4000-8000-0000000000f1';
insert into public.vehiculos (id, empresa_id, cliente_id, marca, modelo, dominio)
select '77777777-1b00-4000-8000-0000000000f2', '00000000-0000-4000-8000-000000000001', juan, 'Renault', 'Sin viaje', 'AE241AA' from r;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ declare d jsonb; begin
  perform pg_temp.espera_error($q$select public.identificar_auto('77777777-1b00-4000-8000-0000000000f1', '', null, 'Se cargó mal', 'AE240AA|')$q$,
    'Este auto ya se entregó: no puede quedar sin patente ni N.º de chasis', '24a');
  d := public.identificar_auto('77777777-1b00-4000-8000-0000000000f1', 'AE240AB', null, 'Se cargó mal', 'AE240AA|');
  if d ->> 'dominio' <> 'AE240AB' then raise exception 'FALLA 24b: %', d; end if;
  d := public.identificar_auto('77777777-1b00-4000-8000-0000000000f2', '', null, null, 'AE241AA|');
  if d ->> 'dominio' is not null then raise exception 'FALLA 24c: %', d; end if;
  raise notice 'OK 24: un auto entregado no queda sin patente ni chasis (corregirlo sí); uno sin entregar se puede vaciar';
end $$;
reset role;

-- -----------------------------------------------------------------------------
-- 25. (Seguridad M1) UPDATE directo por la API (authenticator → authenticated):
--     vehículos: borrar los dos datos de un auto entregado no; cambiar un dato con constancia
--     vigente pide motivo. Ítems: un ítem entregado no pasa a un auto sin datos.
-- -----------------------------------------------------------------------------
insert into public.vehiculos (id, empresa_id, cliente_id, marca, modelo)
select '77777777-1b00-4000-8000-0000000000f3', '00000000-0000-4000-8000-000000000001',
       (select cliente_id from public.items_viaje where id = (select valor::uuid from t where cual = 'c')), 'Fiat', 'Sin datos';
set session authorization authenticator;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$
declare
  c uuid := (select valor::uuid from t where cual = 'c');
  uno uuid := (select vehiculo_id from public.items_viaje where id = (select valor::uuid from t where cual = 'c'));
begin
  -- El Uno (chasis 9BD1111122222) se entrega con firma: queda con constancia vigente
  perform public.registrar_constancia((select v2 from r), array[c], 'Ana Gómez', '27888999', null, (select firma from r));
  perform pg_temp.espera_error(format($q$update public.vehiculos set vin = '9BD1111199999' where id = %L$q$, uno),
    'Escribí el motivo: este auto ya tiene una constancia firmada', '25a');
  perform pg_temp.espera_error(format($q$update public.vehiculos set dominio = null, vin = null where id = %L$q$, uno),
    'Este auto ya se entregó: no puede quedar sin patente ni N.º de chasis', '25b');
  perform pg_temp.espera_error(format($q$update public.items_viaje set vehiculo_id = '77777777-1b00-4000-8000-0000000000f3' where id = %L$q$, c),
    'Cargá la patente o el N.º de chasis de Fiat Sin datos antes de entregarlo', '25c');
  -- Con motivo, corregir el dato sí se puede (y completar uno vacío no pide motivo)
  perform set_config('rovirosa.motivo', 'Mal copiado de la plaquita', true);
  update public.vehiculos set vin = '9BD1111199999' where id = uno;
  perform set_config('rovirosa.motivo', '', true);
  update public.vehiculos set dominio = 'AE250AA' where id = uno;
  if (select vin || ' ' || dominio from public.vehiculos where id = uno) <> '9BD1111199999 AE250AA' then
    raise exception 'FALLA 25d: %', (select vin || ' ' || dominio from public.vehiculos where id = uno);
  end if;
  raise notice 'OK 25: por UPDATE directo, un auto entregado no queda sin datos, cambiar un dato con constancia pide motivo (con motivo sí) y un ítem entregado no pasa a un auto sin datos';
end $$;
reset role;
reset session authorization;
