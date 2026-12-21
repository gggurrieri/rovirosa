-- Pruebas de «Buscar autos por patente o N.º de chasis» (20270116): normalización (con tildes),
-- cargar patente y chasis al crear y editar un viaje (y reusar el auto del mismo cliente),
-- identificar_auto (completar, corregir, borrar, null no toca, versión, motivo con constancia
-- firmada, repetidos, auditoría), buscar_autos (exactas desde 2, parciales desde 3, hay_mas,
-- viajes entregados con su constancia), constancia firmada fija y chasis enmascarado, permisos
-- por rol (también usuario inactivo), aislamiento entre empresas con ids reales y constraints.
-- Base con: stub_supabase.sql → stub_storage.sql → migraciones → seed.sql → reloj fijo (hoy = 25/11/2026).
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

-- Ids reales (como superusuario: RLS no los oculta)
create temp table r as
select '99999999-5555-4000-8000-000000000001'::uuid as viaje,
       '99999999-5555-4000-8000-000000000002'::uuid as viaje_entregado,
       '99999999-5555-4000-8000-0000000000c9'::uuid as cliente_otra,
       '99999999-5555-4000-8000-0000000000e9'::uuid as vehiculo_otra,
       '99999999-5555-4000-8000-0000000000a9'::uuid as unidad_otra,
       '99999999-5555-4000-8000-000000000009'::uuid as viaje_otra,
       (select v.id from public.vehiculos v join public.clientes c on c.id = v.cliente_id
         where c.nombre = 'Colección Ruiz (ficticia)' and v.modelo = 'Mustang GT') as mustang,
       (select v.id from public.vehiculos v join public.clientes c on c.id = v.cliente_id
         where c.nombre = 'Colección Ruiz (ficticia)' and v.modelo = '911 Carrera') as porsche,
       (select id from public.clientes where nombre = 'Colección Ruiz (ficticia)') as ruiz,
       (select id from public.unidades where nombre = 'Mosquito 1') as unidad,
       'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADwCAYAAADcthp2AAACRUlEQVR42u3BMQEAAADCoPVPbQwfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgay2gAAWZOb6AAAAAASUVORK5CYII='::text as firma;
grant select on r to anon, authenticated;

-- La otra empresa: un auto con la MISMA patente que vamos a cargar en la nuestra, su unidad y un viaje
insert into public.clientes (id, empresa_id, nombre) select cliente_otra, '00000000-0000-4000-8000-000000000002', 'Cliente ajeno' from r;
insert into public.vehiculos (id, empresa_id, cliente_id, marca, modelo, dominio, vin)
select vehiculo_otra, '00000000-0000-4000-8000-000000000002', cliente_otra, 'Ferrari', 'Roma', 'AB123CD', 'ZFF00000000000001' from r;
insert into public.unidades (id, empresa_id, nombre, tipo, capacidad_autos)
select unidad_otra, '00000000-0000-4000-8000-000000000002', 'Mosquito ajeno', 'mosquito', 8 from r;
insert into public.viajes (id, empresa_id, fecha_salida, origen, destino, unidad_id)
select viaje_otra, '00000000-0000-4000-8000-000000000002', '2026-12-10', 'Rosario', 'Salta', unidad_otra from r;
insert into public.items_viaje (empresa_id, viaje_id, cliente_id, vehiculo_id, precio_centavos)
select '00000000-0000-4000-8000-000000000002', viaje_otra, cliente_otra, vehiculo_otra, 1000 from r;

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
-- Además del mensaje, el código (22023 = dato inválido, 42501 = sin permiso)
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
grant execute on all functions in schema pg_temp to anon, authenticated;

-- 1. Normalización: sin tildes, mayúsculas, solo letras y números, vacío → null
do $$ begin
  if public.normalizar_identificacion('ab-123 cd') is distinct from 'AB123CD' then raise exception 'FALLA 1: %', public.normalizar_identificacion('ab-123 cd'); end if;
  if public.normalizar_identificacion(' abc.123 ') is distinct from 'ABC123' then raise exception 'FALLA 1b'; end if;
  if public.normalizar_identificacion('ÁB 123 CD') is distinct from 'AB123CD'
     or public.normalizar_identificacion('éíóúü ñ Ç') is distinct from 'EIOUUNC' then
    raise exception 'FALLA 1c: tildes: %', public.normalizar_identificacion('éíóúü ñ Ç');
  end if;
  if public.normalizar_identificacion(' - . ') is not null or public.normalizar_identificacion('') is not null or public.normalizar_identificacion(null) is not null then
    raise exception 'FALLA 1d: vacío no da null';
  end if;
  raise notice 'OK 1: normaliza «ab-123 cd» y «ÁB 123 CD» → AB123CD, ñ → N, y vacío → null';
end $$;

-- 2. crear_viaje: auto nuevo con patente y chasis (normalizados); auto existente sin patente → se completa
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$
declare
  d jsonb;
begin
  d := public.crear_viaje((select viaje from r), public.hoy_ar() + 5, null, 'Buenos Aires', 'Rosario', null, 'ARS', (select unidad from r), null, null,
    jsonb_build_array(
      jsonb_build_object('cliente_nuevo', jsonb_build_object('nombre', 'Juan Patentes (ficticio)', 'whatsapp', ''),
                         'vehiculo', jsonb_build_object('marca', 'Audi', 'modelo', 'R8', 'dominio', 'ab 123 cd', 'chasis', 'wua-zzz 4s123456789'),
                         'precio_centavos', 50000000),
      jsonb_build_object('cliente_id', (select ruiz from r), 'vehiculo_id', (select mustang from r),
                         'vehiculo', jsonb_build_object('dominio', 'ac-456-de'), 'precio_centavos', 40000000)));
  if (d ->> 'duplicado')::boolean then raise exception 'FALLA 2: duplicado'; end if;
end $$;
reset role;
do $$ begin
  if not exists (select 1 from public.vehiculos v join public.items_viaje i on i.vehiculo_id = v.id
                  where i.viaje_id = (select viaje from r) and v.marca = 'Audi' and v.dominio = 'AB123CD' and v.vin = 'WUAZZZ4S123456789') then
    raise exception 'FALLA 2: no guardó patente y chasis normalizados';
  end if;
  if (select dominio from public.vehiculos where id = (select mustang from r)) is distinct from 'AC456DE' then
    raise exception 'FALLA 2b: no completó la patente del auto existente';
  end if;
  raise notice 'OK 2: crear_viaje guarda patente y chasis normalizados y completa los de un auto existente';
end $$;

-- 2c. Un auto existente que ya tenía patente: no se pisa al cargarlo en otro viaje
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select public.crear_viaje('99999999-5555-4000-8000-000000000003', public.hoy_ar() + 9, null, 'Buenos Aires', 'Córdoba', null, 'ARS', (select unidad from r), null, null,
  jsonb_build_array(jsonb_build_object('cliente_id', (select ruiz from r), 'vehiculo_id', (select mustang from r),
                                       'vehiculo', jsonb_build_object('dominio', 'ZZ999ZZ'), 'precio_centavos', 1000))) is not null as ok \gset
reset role;
do $$ begin
  if (select dominio from public.vehiculos where id = (select mustang from r)) is distinct from 'AC456DE' then
    raise exception 'FALLA 2c: pisó la patente que ya tenía';
  end if;
  raise notice 'OK 2c: no pisa la patente que el auto ya tenía (para corregir está identificar_auto)';
end $$;

-- 2d. Largos fuera de rango: error claro en español, y no se guarda nada
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$
declare
  base jsonb := jsonb_build_object('cliente_id', (select ruiz from r), 'precio_centavos', 1000);
begin
  perform pg_temp.espera_error(format('select public.crear_viaje(gen_random_uuid(), public.hoy_ar(), null, %L, %L, null, %L, %L, null, null, %L)',
    'Buenos Aires', 'Salta', 'ARS', (select unidad from r), jsonb_build_array(base || '{"vehiculo": {"marca": "Fiat", "modelo": "Uno", "dominio": "AB-1"}}')),
    'Revisá la patente: tiene que tener entre 5 y 10 letras y números', '2d');
  perform pg_temp.espera_codigo(format('select public.crear_viaje(gen_random_uuid(), public.hoy_ar(), null, %L, %L, null, %L, %L, null, null, %L)',
    'Buenos Aires', 'Salta', 'ARS', (select unidad from r), jsonb_build_array(base || '{"vehiculo": {"marca": "Fiat", "modelo": "Uno", "dominio": "ABCDEFGHIJK"}}')),
    '22023', '2d-largo');
  perform pg_temp.espera_error(format('select public.crear_viaje(gen_random_uuid(), public.hoy_ar(), null, %L, %L, null, %L, %L, null, null, %L)',
    'Buenos Aires', 'Salta', 'ARS', (select unidad from r), jsonb_build_array(base || jsonb_build_object('vehiculo', jsonb_build_object('marca', 'Fiat', 'modelo', 'Uno', 'chasis', repeat('9', 26))))),
    'Revisá el N.º de chasis: tiene que tener hasta 25 letras y números', '2d-chasis');
  if exists (select 1 from public.vehiculos where marca = 'Fiat' and modelo = 'Uno') then raise exception 'FALLA 2d: guardó el auto con datos inválidos'; end if;
  raise notice 'OK 2d: patente o chasis con largo inválido dan un error claro y no guardan nada';
end $$;
reset role;

-- 2e. Auto "nuevo" con la patente exacta de uno que ya tiene ese cliente: se usa ese (no se duplica)
--     y se completa lo que le falte. Con otro cliente, la misma patente crea otro auto (solo avisa).
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select public.crear_viaje('99999999-5555-4000-8000-000000000005', public.hoy_ar() + 12, null, 'Buenos Aires', 'Mendoza', null, 'ARS', (select unidad from r), null, null,
  jsonb_build_array(
    jsonb_build_object('cliente_id', (select ruiz from r), 'vehiculo', jsonb_build_object('marca', 'Ford', 'modelo', 'Mustang', 'dominio', 'AC 456 DE', 'chasis', '1FA6P8CF0H5'), 'precio_centavos', 1000),
    jsonb_build_object('cliente_nuevo', jsonb_build_object('nombre', 'Otro dueño (ficticio)'), 'vehiculo', jsonb_build_object('marca', 'Ford', 'modelo', 'Mustang', 'dominio', 'AC456DE'), 'precio_centavos', 1000)
  )) is not null as ok \gset
reset role;
do $$ begin
  if (select vehiculo_id from public.items_viaje i join public.clientes c on c.id = i.cliente_id
       where i.viaje_id = '99999999-5555-4000-8000-000000000005' and c.id = (select ruiz from r)) <> (select mustang from r) then
    raise exception 'FALLA 2e: creó otro auto en vez de usar el del cliente';
  end if;
  if (select vin from public.vehiculos where id = (select mustang from r)) is distinct from '1FA6P8CF0H5' then
    raise exception 'FALLA 2e: no completó el chasis del auto reusado';
  end if;
  if (select count(*) from public.vehiculos where dominio = 'AC456DE' and empresa_id = '00000000-0000-4000-8000-000000000001') <> 2 then
    raise exception 'FALLA 2e: con otro cliente tenía que crear otro auto';
  end if;
  raise notice 'OK 2e: auto «nuevo» con la patente de uno del mismo cliente reusa ese (y completa el chasis); otro cliente crea el suyo';
end $$;

-- 3. editar_viaje: agregar un auto con patente; y otro «nuevo» con esa patente reusa el auto
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005'; -- el administrativo también puede
do $$ begin
  perform public.editar_viaje((select viaje from r), public.version_viaje((select viaje from r)), jsonb_build_object('agregar', jsonb_build_array(
    jsonb_build_object('cliente_id', (select ruiz from r), 'vehiculo', jsonb_build_object('marca', 'Lamborghini', 'modelo', 'Urus', 'dominio', 'ae 789 fg'),
                       'precio_centavos', 30000000))));
  perform pg_temp.espera_error(format('select public.editar_viaje(%L, public.version_viaje(%L), %L)', (select viaje from r), (select viaje from r),
    jsonb_build_object('agregar', jsonb_build_array(jsonb_build_object('cliente_id', (select ruiz from r),
      'vehiculo', jsonb_build_object('marca', 'Fiat', 'modelo', 'Uno', 'chasis', repeat('1', 26)), 'precio_centavos', 1000)))),
    'Revisá el N.º de chasis', '3b');
  perform public.editar_viaje('99999999-5555-4000-8000-000000000003', public.version_viaje('99999999-5555-4000-8000-000000000003'),
    jsonb_build_object('agregar', jsonb_build_array(jsonb_build_object('cliente_id', (select ruiz from r),
      'vehiculo', jsonb_build_object('marca', 'Lambo', 'modelo', 'Urus', 'dominio', 'AE-789-FG'), 'precio_centavos', 1000))));
end $$;
reset role;
do $$ begin
  if not exists (select 1 from public.vehiculos v join public.items_viaje i on i.vehiculo_id = v.id
                  where i.viaje_id = (select viaje from r) and v.modelo = 'Urus' and v.dominio = 'AE789FG' and v.vin is null) then
    raise exception 'FALLA 3: editar_viaje no guardó la patente del auto agregado';
  end if;
  if (select count(*) from public.vehiculos where dominio = 'AE789FG') <> 1 then
    raise exception 'FALLA 3c: editar_viaje duplicó el auto del cliente';
  end if;
  raise notice 'OK 3: editar_viaje agrega un auto con patente, valida el chasis y no duplica el auto del mismo cliente';
end $$;

-- 4. identificar_auto: completar, corregir, borrar con vacío, null no toca, versión, repetidos
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$
declare
  d jsonb;
begin
  -- completar (el Porsche no tenía nada)
  d := public.identificar_auto((select porsche from r), 'af-001-gh', '', null, '|');
  if d ->> 'dominio' is distinct from 'AF001GH' or d ->> 'chasis' is not null or d -> 'repetidos' <> '[]'::jsonb or d ->> 'version' <> 'AF001GH|' then raise exception 'FALLA 4: %', d; end if;
  -- corregir la patente y cargar el chasis
  d := public.identificar_auto((select porsche from r), 'AF001GJ', 'wp0zzz99zts392124', null, 'AF001GH|');
  if d ->> 'dominio' is distinct from 'AF001GJ' or d ->> 'chasis' is distinct from 'WP0ZZZ99ZTS392124' then raise exception 'FALLA 4b: %', d; end if;
  -- null = no se toca
  d := public.identificar_auto((select porsche from r), null, null);
  if d ->> 'dominio' is distinct from 'AF001GJ' or d ->> 'chasis' is distinct from 'WP0ZZZ99ZTS392124' then raise exception 'FALLA 4c: %', d; end if;
  -- vacío = se borra (un dato mal cargado)
  d := public.identificar_auto((select porsche from r), ' ', null);
  if d ->> 'dominio' is not null or d ->> 'chasis' is distinct from 'WP0ZZZ99ZTS392124' then raise exception 'FALLA 4d: %', d; end if;
  -- largo inválido
  perform pg_temp.espera_codigo(format('select public.identificar_auto(%L, %L, null)', (select porsche from r), 'A1'), '22023', '4e');
  perform pg_temp.espera_error(format('select public.identificar_auto(%L, null, %L)', (select porsche from r), repeat('x', 26)), 'Revisá el N.º de chasis', '4e-chasis');
  -- chasis cortos (autos viejos): desde 1 carácter
  d := public.identificar_auto((select porsche from r), null, 'w');
  if d ->> 'chasis' <> 'W' then raise exception 'FALLA 4e-corto: %', d; end if;
  perform public.identificar_auto((select porsche from r), null, 'WP0ZZZ99ZTS392124');
  -- repetido: la patente del Audi en el Porsche avisa (sin bloquear) y dice de quién es; el de la otra empresa no aparece
  d := public.identificar_auto((select porsche from r), 'AB 123 CD', null);
  if d ->> 'dominio' is distinct from 'AB123CD' then raise exception 'FALLA 4f: no guardó el repetido'; end if;
  if jsonb_array_length(d -> 'repetidos') <> 1
     or d -> 'repetidos' -> 0 ->> 'marca' <> 'Audi' or d -> 'repetidos' -> 0 ->> 'modelo' <> 'R8'
     or d -> 'repetidos' -> 0 ->> 'cliente' <> 'Juan Patentes (ficticio)'
     or not (d -> 'repetidos' -> 0 ->> 'patente')::boolean or (d -> 'repetidos' -> 0 ->> 'chasis')::boolean then
    raise exception 'FALLA 4f: repetidos %', d -> 'repetidos';
  end if;
  -- se deja como corresponde
  perform public.identificar_auto((select porsche from r), 'AF001GJ', null);
  raise notice 'OK 4: identificar_auto completa, corrige, borra con vacío, no toca con null, acepta chasis cortos y avisa repetidos sin bloquear';
end $$;

-- 4h. Concurrencia: si el auto cambió mientras se editaba (otra versión), se rechaza y no se toca
do $$ begin
  perform pg_temp.espera_error(format('select public.identificar_auto(%L, %L, null, null, %L)', (select porsche from r), 'AF001ZZ', 'AF001GH|'),
    'El auto cambió mientras lo editabas. Recargá la página', '4h');
  perform pg_temp.espera_codigo(format('select public.identificar_auto(%L, null, %L, null, %L)', (select porsche from r), '', '|'), 'P0001', '4h-vacío');
  if (select dominio || '|' || vin from public.vehiculos where id = (select porsche from r)) <> 'AF001GJ|WP0ZZZ99ZTS392124' then
    raise exception 'FALLA 4h: cambió el auto con una versión vieja';
  end if;
  raise notice 'OK 4h: con la versión vieja («el auto cambió mientras lo editabas») no se pisa lo que cargó otro';
end $$;
reset role;
do $$ begin
  if not exists (select 1 from public.auditoria where tabla = 'vehiculos' and registro_id = (select porsche from r)
                  and antes ->> 'dominio' = 'AF001GH' and despues ->> 'dominio' = 'AF001GJ'
                  and usuario = 'aaaaaaaa-0000-4000-8000-000000000001') then
    raise exception 'FALLA 4g: la corrección no quedó en la auditoría';
  end if;
  if not exists (select 1 from public.auditoria where tabla = 'vehiculos' and registro_id = (select porsche from r)
                  and antes ->> 'dominio' = 'AF001GJ' and despues ->> 'dominio' is null) then
    raise exception 'FALLA 4g: el borrado no quedó en la auditoría';
  end if;
  -- null, null no cambió nada: no deja una línea vacía en la auditoría
  if exists (select 1 from public.auditoria where tabla = 'vehiculos' and registro_id = (select porsche from r) and antes = despues) then
    raise exception 'FALLA 4g: auditoría sin cambios';
  end if;
  raise notice 'OK 4g: cada cambio de patente o chasis queda en la auditoría con quién lo hizo';
end $$;

-- Un viaje del Porsche que se entrega con firma desde la app (constancia nueva, con la copia fija)
-- y uno cancelado (para la búsqueda). El Audi tiene una constancia anterior a esta versión (sin copia).
do $$
declare
  it uuid;
  co uuid;
begin
  insert into public.viajes (id, empresa_id, fecha_salida, origen, destino, estado)
  select viaje_entregado, '00000000-0000-4000-8000-000000000001', '2026-11-10', 'Buenos Aires', 'Mendoza', 'en_viaje' from r;
  insert into public.items_viaje (empresa_id, viaje_id, cliente_id, vehiculo_id, precio_centavos)
  select '00000000-0000-4000-8000-000000000001', viaje_entregado, ruiz, porsche, 90000000 from r;

  insert into public.viajes (id, empresa_id, fecha_salida, origen, destino, estado)
  values ('99999999-5555-4000-8000-000000000004', '00000000-0000-4000-8000-000000000001', '2026-10-01', 'Buenos Aires', 'Neuquén', 'cancelado');
  insert into public.items_viaje (empresa_id, viaje_id, cliente_id, vehiculo_id, precio_centavos, cancelado)
  select '00000000-0000-4000-8000-000000000001', '99999999-5555-4000-8000-000000000004', ruiz, porsche, 1000, true from r;

  -- Constancia "vieja" del Audi: sin copia firmada (identificacion_firmada = false)
  select i.id into it from public.items_viaje i join public.vehiculos v on v.id = i.vehiculo_id where i.viaje_id = (select viaje from r) and v.marca = 'Audi';
  insert into public.constancias (empresa_id, viaje_id, cliente_id, receptor_nombre, receptor_dni, firma, fecha, registrado_por, token, token_vence)
  select '00000000-0000-4000-8000-000000000001', viaje, (select cliente_id from public.items_viaje where id = it), 'Pedro López', '20333444',
         'data:image/png;base64,' || repeat('A', 300), '2026-11-20', 'aaaaaaaa-0000-4000-8000-000000000001', repeat('a', 64), '2027-02-01'
  from r returning id into co;
  insert into public.constancia_items (constancia_id, item_id, empresa_id) values (co, it, '00000000-0000-4000-8000-000000000001');
end $$;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select (public.registrar_constancia((select viaje_entregado from r),
          array(select id from public.items_viaje where viaje_id = (select viaje_entregado from r)),
          'Ana Gómez', '27888999', '', (select firma from r)) ->> 'token') as token_porsche \gset
reset role;

-- 9. Constancia firmada: copia fija de patente y chasis; el chasis sale enmascarado
create temp table tok as select :'token_porsche'::text as porsche;
do $$
declare
  d jsonb := public.constancia_publica((select porsche from tok));
begin
  if not (select identificacion_firmada and dominio_firmado = 'AF001GJ' and vin_firmado = 'WP0ZZZ99ZTS392124'
            from public.constancia_items where item_id = (select id from public.items_viaje where viaje_id = (select viaje_entregado from r))) then
    raise exception 'FALLA 9: no guardó la copia firmada';
  end if;
  if d -> 'autos' -> 0 ->> 'dominio' is distinct from 'AF001GJ' or d -> 'autos' -> 0 ->> 'vin' is distinct from '…392124' then
    raise exception 'FALLA 9: %', d -> 'autos';
  end if;
  if d::text like '%WP0ZZZ99ZTS392124%' then raise exception 'FALLA 9: la constancia muestra el chasis completo'; end if;
  raise notice 'OK 9: al firmar se guarda la patente y el chasis; la constancia muestra el chasis enmascarado («…392124»)';
end $$;

-- 3·1. Con constancia firmada: cambiar o borrar un dato que ya estaba pide motivo; completar uno vacío no
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform pg_temp.espera_error(format('select public.identificar_auto(%L, %L, null)', (select porsche from r), 'AF001GK'),
    'Escribí el motivo: este auto ya tiene una constancia firmada', 'M1');
  perform pg_temp.espera_error(format('select public.identificar_auto(%L, null, %L, %L)', (select porsche from r), '', '  '),
    'Escribí el motivo: este auto ya tiene una constancia firmada', 'M2 borrar');
  perform public.identificar_auto((select porsche from r), 'AF001GK', null, 'Error de tipeo al cargar');
  -- borrar el chasis con motivo y volver a completarlo sin motivo (estaba vacío)
  perform public.identificar_auto((select porsche from r), null, '', 'Chasis de otro auto');
  perform public.identificar_auto((select porsche from r), null, 'WP0ZZZ99ZTS392124');
end $$;
reset role;
do $$
declare
  d jsonb := public.constancia_publica((select porsche from tok));
begin
  if not exists (select 1 from public.auditoria where tabla = 'vehiculos' and registro_id = (select porsche from r)
                  and despues ->> 'dominio' = 'AF001GK' and motivo = 'Error de tipeo al cargar') then
    raise exception 'FALLA M3: el motivo no quedó en la auditoría';
  end if;
  -- 1. La constancia firmada no cambió
  if d -> 'autos' -> 0 ->> 'dominio' is distinct from 'AF001GJ' or d -> 'autos' -> 0 ->> 'vin' is distinct from '…392124' then
    raise exception 'FALLA 1·fija: la constancia firmada cambió: %', d -> 'autos';
  end if;
  raise notice 'OK 3·1: con constancia firmada, cambiar o borrar pide motivo (queda en la auditoría), completar no; la constancia firmada no cambia';
end $$;

-- 9b. Una constancia anterior a esta versión (sin copia) sigue leyendo el auto, enmascarado
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select public.identificar_auto((select id from public.vehiculos where marca = 'Audi' and modelo = 'R8'), 'AB123CE', null, 'Corrección') is not null as ok \gset
reset role;
do $$
declare
  d jsonb := public.constancia_publica(repeat('a', 64));
begin
  if d -> 'autos' -> 0 ->> 'dominio' is distinct from 'AB123CE' or d -> 'autos' -> 0 ->> 'vin' is distinct from '…456789' then
    raise exception 'FALLA 9b: %', d -> 'autos';
  end if;
  raise notice 'OK 9b: una constancia anterior (sin copia) muestra los datos del auto, con el chasis enmascarado';
end $$;

-- 5. buscar_autos
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$
declare
  d jsonb;
  a jsonb;
  v jsonb;
begin
  -- 5a. patente parcial (con guiones y minúsculas): encuentra el Audi, no el auto de la otra empresa
  d := public.buscar_autos('b-123') -> 'autos';
  if jsonb_array_length(d) <> 1 or d -> 0 ->> 'marca' <> 'Audi' or d -> 0 ->> 'dominio' <> 'AB123CE' or d -> 0 ->> 'chasis' <> 'WUAZZZ4S123456789'
     or d -> 0 -> 'cliente' ->> 'nombre' <> 'Juan Patentes (ficticio)' or (d -> 0 -> 'cliente' ->> 'id') is null then
    raise exception 'FALLA 5a: %', d;
  end if;
  if jsonb_array_length(d -> 0 -> 'viajes') <> 1 or (d -> 0 -> 'viajes' -> 0 ->> 'viaje_id')::uuid <> (select viaje from r)
     or d -> 0 -> 'viajes' -> 0 ->> 'estado' <> 'programado' or (d -> 0 -> 'viajes' -> 0 ->> 'item_id') is null then
    raise exception 'FALLA 5a viajes: %', d -> 0 -> 'viajes';
  end if;
  -- 5b. chasis completo
  d := public.buscar_autos('WP0ZZZ99ZTS392124') -> 'autos';
  if jsonb_array_length(d) <> 1 or (d -> 0 ->> 'id')::uuid <> (select porsche from r) then raise exception 'FALLA 5b: %', d; end if;
  -- 5c. los últimos 6 del chasis
  d := public.buscar_autos('392124') -> 'autos';
  if jsonb_array_length(d) <> 1 or (d -> 0 ->> 'id')::uuid <> (select porsche from r) then raise exception 'FALLA 5c: %', d; end if;
  -- 5e. viajes del Porsche: el más reciente primero, con el entregado (fecha y constancia) y el cancelado
  a := public.buscar_autos('AF001GK') -> 'autos' -> 0;
  -- (el Porsche ya tenía viajes en el seed: se buscan los nuestros por id y se mira el orden)
  if exists (select 1 from jsonb_array_elements(a -> 'viajes') with ordinality x(e, n)
               join jsonb_array_elements(a -> 'viajes') with ordinality y(e, n) on y.n = x.n + 1
              where x.e ->> 'fecha_salida' < y.e ->> 'fecha_salida') then
    raise exception 'FALLA 5e: los viajes no van del más reciente al más viejo: %', a -> 'viajes';
  end if;
  select e into v from jsonb_array_elements(a -> 'viajes') e where (e ->> 'viaje_id')::uuid = (select viaje_entregado from r);
  if v is null or v ->> 'estado' <> 'entregado' or v ->> 'fecha_entrega' <> public.hoy_ar()::text
     or (v ->> 'constancia') is null or v ->> 'origen' <> 'Buenos Aires' or v ->> 'destino' <> 'Mendoza' or v ->> 'fecha_salida' <> '2026-11-10'
     or (v ->> 'numero') is null or (v ->> 'cancelado')::boolean then
    raise exception 'FALLA 5e entregado: %', v;
  end if;
  select e into v from jsonb_array_elements(a -> 'viajes') e where (e ->> 'viaje_id')::uuid = '99999999-5555-4000-8000-000000000004';
  if v is null or v ->> 'estado' <> 'cancelado' or not (v ->> 'cancelado')::boolean or (v ->> 'constancia') is not null then raise exception 'FALLA 5e cancelado: %', v; end if;
  -- 5f. menos de 2 letras o números: error claro
  perform pg_temp.espera_error($q$ select public.buscar_autos('a-') $q$, 'Escribí al menos 2 letras o números', '5f');
  perform pg_temp.espera_codigo($q$ select public.buscar_autos('  ') $q$, '22023', '5f-vacío');
  perform pg_temp.espera_codigo($q$ select public.buscar_autos(null) $q$, '22023', '5f-null');
  -- 5g. sin resultados: lista vacía y sin "hay más"
  if public.buscar_autos('QQQ999') <> '{"autos": [], "hay_mas": false}'::jsonb then raise exception 'FALLA 5g: %', public.buscar_autos('QQQ999'); end if;
  raise notice 'OK 5: buscar_autos por patente parcial, chasis completo y sus últimos 6, con viajes entregados (constancia) y cancelados';
end $$;

-- 5i. Con 2 caracteres solo exactas (chasis viejos cortos); con 3, además parciales
do $$
declare
  urus uuid := (select id from public.vehiculos where dominio = 'AE789FG');
begin
  perform public.identificar_auto(urus, null, 'z-9');
  if (public.buscar_autos('z9') -> 'autos' -> 0 ->> 'id')::uuid is distinct from urus then raise exception 'FALLA 5i: no encuentra el chasis exacto de 2'; end if;
  if jsonb_array_length(public.buscar_autos('AF') -> 'autos') <> 0 then raise exception 'FALLA 5i: con 2 caracteres buscó parciales'; end if;
  if not exists (select 1 from jsonb_array_elements(public.buscar_autos('F00') -> 'autos') x where (x ->> 'id')::uuid = (select porsche from r)) then
    raise exception 'FALLA 5i: con 3 caracteres no busca parciales';
  end if;
  raise notice 'OK 5i: con 2 letras o números busca exactas (un chasis «Z9»), con 3 o más también parciales';
end $$;

do $$
declare
  d jsonb;
begin
  -- 5h. Mustang (viajes de +5, +9 y +12 días) y Audi (+5) con chasis parecidos: primero el del viaje más reciente
  perform public.identificar_auto((select mustang from r), null, 'ORDEN0001');
  perform public.identificar_auto((select id from public.vehiculos where marca = 'Audi' and modelo = 'R8'), null, 'ORDEN0002', 'Prueba de orden');
  d := public.buscar_autos('ORDEN000') -> 'autos';
  if jsonb_array_length(d) <> 2 or (d -> 0 ->> 'id')::uuid <> (select mustang from r) then raise exception 'FALLA 5h: %', d; end if;
  if jsonb_array_length(d -> 0 -> 'viajes') < 2 or (d -> 0 -> 'viajes' -> 0 ->> 'fecha_salida') < (d -> 0 -> 'viajes' -> 1 ->> 'fecha_salida')
     or (d -> 0 -> 'viajes' -> 0 ->> 'viaje_id')::uuid <> '99999999-5555-4000-8000-000000000005' then
    raise exception 'FALLA 5h viajes: %', d -> 0 -> 'viajes';
  end if;
  raise notice 'OK 5h: primero el auto con el viaje más reciente, y sus viajes del más nuevo al más viejo';
end $$;
reset role;

-- 10. Más de 20: muestra 20 y avisa que hay más
insert into public.vehiculos (empresa_id, cliente_id, marca, modelo, dominio)
select '00000000-0000-4000-8000-000000000001', (select ruiz from r), 'Fiat', 'Cronos', 'MAS' || lpad(n::text, 4, '0') from generate_series(1, 21) n;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$
declare
  d jsonb := public.buscar_autos('MAS00');
begin
  if jsonb_array_length(d -> 'autos') <> 20 or not (d ->> 'hay_mas')::boolean then raise exception 'FALLA 10: % autos, hay_mas %', jsonb_array_length(d -> 'autos'), d ->> 'hay_mas'; end if;
  d := public.buscar_autos('MAS001');
  if jsonb_array_length(d -> 'autos') <> 10 or (d ->> 'hay_mas')::boolean then raise exception 'FALLA 10b: % autos, hay_mas %', jsonb_array_length(d -> 'autos'), d ->> 'hay_mas'; end if;
  raise notice 'OK 10: con 21 coincidencias devuelve 20 y hay_mas; con 10, hay_mas = false';
end $$;
reset role;

-- 6. Aislamiento entre empresas, con ids reales
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$
declare
  d jsonb;
begin
  -- Busca la patente que tienen las dos empresas: ve solo su Ferrari, no el Audi ni el Porsche
  d := public.buscar_autos('AB123CD') -> 'autos';
  if jsonb_array_length(d) <> 1 or (d -> 0 ->> 'id')::uuid <> (select vehiculo_otra from r) then raise exception 'FALLA 6: %', d; end if;
  if public.buscar_autos('392124') -> 'autos' <> '[]'::jsonb or public.buscar_autos('AF001GK') -> 'autos' <> '[]'::jsonb then raise exception 'FALLA 6: encuentra autos de otra empresa'; end if;
  -- Con el id real del Porsche: no lo encuentra ni lo cambia
  perform pg_temp.espera_error(format('select public.identificar_auto(%L, %L, %L)', (select porsche from r), 'HACK123', ''), 'No se encontró el auto', '6b');
  -- crear_viaje y editar_viaje con el id real del Porsche y una patente: rechazan, con cliente ajeno o propio
  perform pg_temp.espera_error(format('select public.crear_viaje(gen_random_uuid(), public.hoy_ar(), null, %L, %L, null, %L, %L, null, null, %L)',
    'Rosario', 'Salta', 'ARS', (select unidad_otra from r), jsonb_build_array(jsonb_build_object('cliente_id', (select ruiz from r), 'vehiculo_id', (select porsche from r),
      'vehiculo', jsonb_build_object('dominio', 'QQ111QQ', 'chasis', 'QQQQ1111'), 'precio_centavos', 1))),
    'El vehículo no es de ese cliente', '6c crear cliente ajeno');
  perform pg_temp.espera_error(format('select public.crear_viaje(gen_random_uuid(), public.hoy_ar(), null, %L, %L, null, %L, %L, null, null, %L)',
    'Rosario', 'Salta', 'ARS', (select unidad_otra from r), jsonb_build_array(jsonb_build_object('cliente_id', (select cliente_otra from r), 'vehiculo_id', (select porsche from r),
      'vehiculo', jsonb_build_object('dominio', 'QQ111QQ', 'chasis', 'QQQQ1111'), 'precio_centavos', 1))),
    'El vehículo no es de ese cliente', '6c crear cliente propio');
  perform pg_temp.espera_error(format('select public.editar_viaje(%L, public.version_viaje(%L), %L)', (select viaje_otra from r), (select viaje_otra from r),
    jsonb_build_object('agregar', jsonb_build_array(jsonb_build_object('cliente_id', (select cliente_otra from r), 'vehiculo_id', (select porsche from r),
      'vehiculo', jsonb_build_object('dominio', 'QQ111QQ'), 'precio_centavos', 1)))),
    'El vehículo no es de ese cliente', '6c editar');
  -- Un auto «nuevo» con nuestra patente para su cliente: crea el suyo, no toca ni reusa el nuestro
  perform public.crear_viaje(gen_random_uuid(), public.hoy_ar(), null, 'Rosario', 'Salta', null, 'ARS', (select unidad_otra from r), null, null,
    jsonb_build_array(jsonb_build_object('cliente_id', (select cliente_otra from r),
      'vehiculo', jsonb_build_object('marca', 'F', 'modelo', 'R', 'dominio', 'AF001GK', 'chasis', 'WP0ZZZ99ZTS392124'), 'precio_centavos', 1)));
  -- Su repetido no avisa del Audi de la otra empresa
  d := public.identificar_auto((select vehiculo_otra from r), 'AB123CD', null);
  if d -> 'repetidos' <> '[]'::jsonb then raise exception 'FALLA 6d: los repetidos muestran autos de otra empresa: %', d; end if;
  raise notice 'OK 6: otra empresa no encuentra, no identifica ni completa nuestros autos (con el id real, en crear y editar viaje)';
end $$;
reset role;
do $$ begin
  if (select dominio from public.vehiculos where id = (select porsche from r)) <> 'AF001GK'
     or (select vin from public.vehiculos where id = (select porsche from r)) <> 'WP0ZZZ99ZTS392124' then
    raise exception 'FALLA 6b: la otra empresa cambió nuestro auto';
  end if;
  if (select count(*) from public.vehiculos where dominio = 'AF001GK') <> 2
     or exists (select 1 from public.items_viaje i where i.vehiculo_id = (select porsche from r) and i.empresa_id <> '00000000-0000-4000-8000-000000000001') then
    raise exception 'FALLA 6b: la otra empresa usó nuestro auto';
  end if;
  raise notice 'OK 6b: nuestro auto quedó intacto y la otra empresa tiene el suyo';
end $$;

-- 7. Sin permiso: chofer con usuario, usuario sin perfil, usuario inactivo y anon
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
do $$ begin
  perform pg_temp.espera_codigo($q$ select public.buscar_autos('AB123CD') $q$, '42501', '7 chofer busca');
  perform pg_temp.espera_error(format('select public.identificar_auto(%L, %L, null)', (select porsche from r), 'AA000AA'), 'No tenés permiso', '7 chofer identifica');
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000004';
do $$ begin
  perform pg_temp.espera_codigo($q$ select public.buscar_autos('AB123CD') $q$, '42501', '7 sin perfil busca');
  perform pg_temp.espera_codigo(format('select public.identificar_auto(%L, %L, null)', (select porsche from r), 'AA000AA'), '42501', '7 sin perfil identifica');
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000006';
do $$ begin
  perform pg_temp.espera_codigo($q$ select public.buscar_autos('AB123CD') $q$, '42501', '7 inactivo busca');
  perform pg_temp.espera_codigo(format('select public.identificar_auto(%L, %L, null)', (select porsche from r), 'AA000AA'), '42501', '7 inactivo identifica');
  perform pg_temp.espera_codigo(format('select public.crear_viaje(gen_random_uuid(), public.hoy_ar(), null, %L, %L, null, %L, %L, null, null, %L)',
    'Buenos Aires', 'Salta', 'ARS', (select unidad from r), jsonb_build_array(jsonb_build_object('cliente_id', (select ruiz from r), 'vehiculo_id', (select porsche from r),
      'vehiculo', jsonb_build_object('dominio', 'AA000AA'), 'precio_centavos', 1))), '42501', '7 inactivo crea');
end $$;
reset role;
set role anon;
do $$ begin
  perform pg_temp.espera_error($q$ select public.buscar_autos('AB123CD') $q$, 'permission denied', '7 anon busca');
  perform pg_temp.espera_error(format('select public.identificar_auto(%L, %L, null)', (select porsche from r), 'AA000AA'), 'permission denied', '7 anon identifica');
end $$;
reset role;
do $$ begin
  if has_function_privilege('anon', 'public.buscar_autos(text)', 'execute')
     or has_function_privilege('anon', 'public.identificar_auto(uuid, text, text, text, text)', 'execute')
     or has_function_privilege('anon', 'public.auto_del_cliente(uuid, text, text)', 'execute')
     or has_function_privilege('authenticated', 'public.registrar_constancia_interna(uuid, uuid[], text, text, text, text, uuid, uuid)', 'execute')
     or not has_function_privilege('authenticated', 'public.buscar_autos(text)', 'execute')
     or not has_function_privilege('authenticated', 'public.identificar_auto(uuid, text, text, text, text)', 'execute') then
    raise exception 'FALLA 7: permisos de las funciones';
  end if;
  if (select dominio from public.vehiculos where id = (select porsche from r)) <> 'AF001GK' then raise exception 'FALLA 7: alguien sin permiso cambió el auto'; end if;
  raise notice 'OK 7: chofer, usuario sin perfil, usuario inactivo y anon no buscan ni identifican autos';
end $$;

-- 8. Constraints de la tabla: valen también para un UPDATE directo (superusuario o por la API).
--    El Porsche tiene constancia firmada: con motivo (trg_proteger_identificacion, 20270118) para
--    que lo que se pruebe sean los CHECK.
do $$ begin
  perform set_config('rovirosa.motivo', 'Prueba de los CHECK', true);
  perform pg_temp.espera_error(format('update public.vehiculos set dominio = %L where id = %L', 'AB', (select porsche from r)), 'new row for relation "vehiculos" violates check constraint "vehiculos_dominio_normalizado"', '8');
  perform pg_temp.espera_error(format('update public.vehiculos set dominio = %L where id = %L', 'af-001 gj', (select porsche from r)), 'new row for relation "vehiculos" violates check constraint', '8b');
  perform pg_temp.espera_error(format('update public.vehiculos set vin = %L where id = %L', 'ab1', (select porsche from r)), 'new row for relation "vehiculos" violates check constraint "vehiculos_vin_normalizado"', '8c');
  perform pg_temp.espera_error(format('update public.vehiculos set vin = %L where id = %L', '', (select porsche from r)), 'new row for relation "vehiculos" violates check constraint', '8c-vacío');
  perform pg_temp.espera_error(format('update public.vehiculos set vin = %L where id = %L', repeat('A', 26), (select porsche from r)), 'new row for relation "vehiculos" violates check constraint', '8d');
end $$;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform set_config('rovirosa.motivo', 'Prueba de los CHECK', true);
  perform pg_temp.espera_error(format('update public.vehiculos set dominio = %L where id = %L', 'AB', (select porsche from r)), 'new row for relation "vehiculos" violates check constraint', '8e');
  raise notice 'OK 8: la tabla rechaza una patente de 2 caracteres, valores sin normalizar o un chasis fuera de largo, también por UPDATE directo';
end $$;
reset role;
