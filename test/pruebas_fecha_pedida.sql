-- Pruebas de "Fecha que pidió el cliente" por auto: crear, corregir, límites, cancelado y otra empresa.
-- Base con: stub_supabase.sql → stub_storage.sql → migraciones → seed.sql → reloj fijo (hoy = 25/11/2026).
\set ON_ERROR_STOP 1

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa.com')
on conflict do nothing;
insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista') on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno'),
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno')
on conflict do nothing;

create function pg_temp.espera_error(p_sql text, p_mensaje text, p_caso text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'FALLA %: no dio error (esperaba "%")', p_caso, p_mensaje;
exception when others then
  if sqlerrm like 'FALLA%' then raise; end if;
  if sqlerrm not like p_mensaje || '%' then
    raise exception 'FALLA %: esperaba "%", dio "%"', p_caso, p_mensaje, sqlerrm;
  end if;
end $$;
grant execute on all functions in schema pg_temp to authenticated;

set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';

-- 1. Al crear: cada auto guarda su fecha y su margen; sin fecha no hay margen
do $$
declare
  u uuid := (select id from public.unidades where nombre = 'Mosquito 1');
  auto jsonb := jsonb_build_object('cliente_nuevo', jsonb_build_object('nombre', 'Cliente Fechas (ficticio)', 'whatsapp', '1155550001'),
                                   'identificar_despues', true, 'vehiculo', jsonb_build_object('marca', 'BMW', 'modelo', 'M3'), 'precio_centavos', 50000000);
  v uuid := '99999999-2222-4000-8000-000000000001';
begin
  perform public.crear_viaje(v, public.hoy_ar() + 5, null, 'Buenos Aires', 'Rosario', null, 'ARS', u, null, null,
    jsonb_build_array(
      auto || '{"fecha_deseada": "2026-12-05", "flexibilidad_dias": 2}',
      auto || '{"fecha_deseada": "2026-12-01"}',
      auto || '{"fecha_deseada": "", "flexibilidad_dias": 7}'));
  if (select array_agg(coalesce(fecha_deseada::text, '∅') || '±' || flexibilidad_dias order by fecha_deseada nulls last, flexibilidad_dias)
      from public.items_viaje where viaje_id = v) <> array['2026-12-01±0', '2026-12-05±2', '∅±0'] then
    raise exception 'FALLA 1: %', (select array_agg(fecha_deseada::text || '±' || flexibilidad_dias) from public.items_viaje where viaje_id = v);
  end if;
  raise notice 'OK 1: al crear el viaje, cada auto guarda la fecha que pidió el cliente y su margen (sin fecha, margen 0)';
end $$;

-- 2. Valores inválidos: la base los rechaza y no crea nada
do $$
declare
  u uuid := (select id from public.unidades where nombre = 'Mosquito 1');
  auto jsonb := jsonb_build_object('cliente_nuevo', jsonb_build_object('nombre', 'Cliente Malo (ficticio)'),
                                   'identificar_despues', true, 'vehiculo', jsonb_build_object('marca', 'Fiat', 'modelo', 'Uno'), 'precio_centavos', 1000);
begin
  perform pg_temp.espera_error(format('select public.crear_viaje(%L, public.hoy_ar(), null, %L, %L, null, %L, %L, null, null, %L)',
    '99999999-2222-4000-8000-000000000002', 'A', 'B', 'ARS', u, jsonb_build_array(auto || '{"fecha_deseada": "2026-02-30"}')),
    'Revisá la fecha que pidió el cliente', '2a');
  perform pg_temp.espera_error(format('select public.crear_viaje(%L, public.hoy_ar(), null, %L, %L, null, %L, %L, null, null, %L)',
    '99999999-2222-4000-8000-000000000002', 'A', 'B', 'ARS', u, jsonb_build_array(auto || '{"fecha_deseada": "05/12/2026"}')),
    'Revisá la fecha que pidió el cliente', '2b');
  perform pg_temp.espera_error(format('select public.crear_viaje(%L, public.hoy_ar(), null, %L, %L, null, %L, %L, null, null, %L)',
    '99999999-2222-4000-8000-000000000002', 'A', 'B', 'ARS', u, jsonb_build_array(auto || '{"fecha_deseada": "2026-12-05", "flexibilidad_dias": 31}')),
    'El margen va de 0 a 30 días', '2c');
  perform pg_temp.espera_error(format('select public.crear_viaje(%L, public.hoy_ar(), null, %L, %L, null, %L, %L, null, null, %L)',
    '99999999-2222-4000-8000-000000000002', 'A', 'B', 'ARS', u, jsonb_build_array(auto || '{"fecha_deseada": "2026-12-05", "flexibilidad_dias": -1}')),
    'El margen va de 0 a 30 días', '2d');
  perform pg_temp.espera_error(format('select public.crear_viaje(%L, public.hoy_ar(), null, %L, %L, null, %L, %L, null, null, %L)',
    '99999999-2222-4000-8000-000000000002', 'A', 'B', 'ARS', u, jsonb_build_array(auto || '{"fecha_deseada": "2026-12-05", "flexibilidad_dias": 2.5}')),
    'El margen va de 0 a 30 días', '2e');
  if exists (select 1 from public.viajes where id = '99999999-2222-4000-8000-000000000002') then
    raise exception 'FALLA 2: quedó un viaje a medias';
  end if;
  raise notice 'OK 2: fecha inexistente o mal escrita y margen fuera de 0 a 30 se rechazan sin crear nada';
end $$;

-- 3. Al editar: se corrige con "pedidos", queda en la auditoría, y un auto agregado trae su fecha
do $$
declare
  v uuid := '99999999-2222-4000-8000-000000000001';
  item uuid := (select id from public.items_viaje where viaje_id = '99999999-2222-4000-8000-000000000001' and fecha_deseada is null order by id limit 1);
  r jsonb;
begin
  r := public.editar_viaje(v, public.version_viaje(v), jsonb_build_object(
    'pedidos', jsonb_build_array(jsonb_build_object('item_id', item, 'fecha_deseada', '2026-12-10', 'flexibilidad_dias', 3))));
  if (r ->> 'cambios')::int <> 1 or (select fecha_deseada::text || '±' || flexibilidad_dias from public.items_viaje where id = item) <> '2026-12-10±3' then
    raise exception 'FALLA 3: %', r;
  end if;
  if not exists (select 1 from public.auditoria where tabla = 'items_viaje' and registro_id = item and despues ->> 'fecha_deseada' = '2026-12-10') then
    raise exception 'FALLA 3: el cambio no quedó en la auditoría';
  end if;

  -- Borrar la fecha deja el margen en 0
  perform public.editar_viaje(v, public.version_viaje(v), jsonb_build_object(
    'pedidos', jsonb_build_array(jsonb_build_object('item_id', item, 'fecha_deseada', null, 'flexibilidad_dias', 3))));
  if (select coalesce(fecha_deseada::text, '∅') || '±' || flexibilidad_dias from public.items_viaje where id = item) <> '∅±0' then
    raise exception 'FALLA 3b: %', (select fecha_deseada::text || '±' || flexibilidad_dias from public.items_viaje where id = item);
  end if;

  -- Un auto agregado al editar trae su fecha (se quita otro para que entre en la unidad de 3)
  perform public.editar_viaje(v, public.version_viaje(v), jsonb_build_object(
    'quitar', jsonb_build_array((select id from public.items_viaje where viaje_id = v and fecha_deseada = '2026-12-01')),
    'agregar', jsonb_build_array(jsonb_build_object(
    'cliente_nuevo', jsonb_build_object('nombre', 'Cliente Fechas (ficticio)'), 'identificar_despues', true, 'vehiculo', jsonb_build_object('marca', 'Audi', 'modelo', 'A4'),
    'precio_centavos', 1000, 'fecha_deseada', '2026-12-07', 'flexibilidad_dias', 1))));
  if not exists (select 1 from public.items_viaje i join public.vehiculos x on x.id = i.vehiculo_id
                 where i.viaje_id = v and x.modelo = 'A4' and i.fecha_deseada = '2026-12-07' and i.flexibilidad_dias = 1) then
    raise exception 'FALLA 3c: el auto agregado no guardó su fecha';
  end if;
  raise notice 'OK 3: la fecha se corrige desde Editar viaje (auditada), borrarla deja el margen en 0 y un auto agregado trae la suya';

  perform pg_temp.espera_error(format('select public.editar_viaje(%L, public.version_viaje(%L), %L)', v, v,
    jsonb_build_object('pedidos', jsonb_build_array(jsonb_build_object('item_id', (select min(id::text) from public.items_viaje where viaje_id <> v), 'fecha_deseada', '2026-12-10')))),
    'El auto no es de este viaje', '4');
  perform pg_temp.espera_error(format('select public.editar_viaje(%L, public.version_viaje(%L), %L)', v, v,
    jsonb_build_object('pedidos', jsonb_build_array(jsonb_build_object('item_id', item, 'fecha_deseada', '2026-12-10', 'flexibilidad_dias', 99)))),
    'El margen va de 0 a 30 días', '4b');
  perform pg_temp.espera_error(format('select public.editar_viaje(%L, public.version_viaje(%L), %L)', v, v,
    jsonb_build_object('pedidos', jsonb_build_object('item_id', item))),
    'No pudimos leer los cambios', '4c');
  raise notice 'OK 4: solo autos de ese viaje, margen de 0 a 30, y "pedidos" tiene que ser una lista';
end $$;

-- 5. Un viaje cancelado no se toca
do $$
declare
  u uuid := (select id from public.unidades where nombre = 'Camioneta');
  v uuid := '99999999-2222-4000-8000-000000000003';
  item uuid;
begin
  perform public.crear_viaje(v, public.hoy_ar() + 2, null, 'Pilar', 'Tigre', null, 'ARS', u, null, null,
    jsonb_build_array(jsonb_build_object('cliente_nuevo', jsonb_build_object('nombre', 'Cliente Cancela (ficticio)'),
      'identificar_despues', true, 'vehiculo', jsonb_build_object('marca', 'Ford', 'modelo', 'Ka'), 'precio_centavos', 1000, 'fecha_deseada', '2026-12-03')));
  perform public.cancelar_viaje(v, 'programado', null, 'El cliente lo suspendió', 'cliente_desistio');
  item := (select id from public.items_viaje where viaje_id = v);
  perform pg_temp.espera_error(format('select public.editar_viaje(%L, public.version_viaje(%L), %L)', v, v,
    jsonb_build_object('pedidos', jsonb_build_array(jsonb_build_object('item_id', item, 'fecha_deseada', '2026-12-10')))),
    'El viaje está cancelado: solo se pueden cambiar las notas', '5');
  -- Tampoco por un UPDATE directo (trigger en la tabla)
  perform pg_temp.espera_error(format('update public.items_viaje set fecha_deseada = %L where id = %L', '2026-12-10', item),
    'El auto o el viaje está cancelado', '5b');
  perform pg_temp.espera_error(format('update public.items_viaje set entrega_direccion = %L where id = %L', 'Otra', item),
    'El auto o el viaje está cancelado', '5c');
  if (select fecha_deseada from public.items_viaje where id = item) <> '2026-12-03'::date then
    raise exception 'FALLA 5: cambió la fecha de un viaje cancelado';
  end if;
  raise notice 'OK 5: en un viaje cancelado no se cambia la fecha pedida ni dónde se entrega, ni por la función ni directo';
end $$;

-- 7 (antes de cambiar de usuario). La tabla valida aunque se actualice directo por la API
do $$
declare
  item uuid := (select id from public.items_viaje where viaje_id = '99999999-2222-4000-8000-000000000001' and not cancelado order by id limit 1);
begin
  perform pg_temp.espera_error(format('update public.items_viaje set flexibilidad_dias = 500 where id = %L', item), 'new row for relation', '7a');
  perform pg_temp.espera_error(format('update public.items_viaje set fecha_deseada = null, flexibilidad_dias = 3 where id = %L', item), 'new row for relation', '7b');
  perform pg_temp.espera_error(format('update public.items_viaje set fecha_deseada = %L where id = %L', '0001-01-01', item), 'new row for relation', '7c');
  perform pg_temp.espera_error(format('select public.crear_viaje(%L, public.hoy_ar(), null, %L, %L, null, %L, %L, null, null, %L)',
    '99999999-2222-4000-8000-000000000009', 'A', 'B', 'ARS', (select id from public.unidades where nombre = 'Camioneta'),
    jsonb_build_array(jsonb_build_object('cliente_nuevo', jsonb_build_object('nombre', 'X'), 'identificar_despues', true, 'vehiculo', jsonb_build_object('marca', 'A', 'modelo', 'B'),
      'precio_centavos', 1, 'fecha_deseada', '2101-01-01'))),
    'Revisá la fecha que pidió el cliente', '7d');
  raise notice 'OK 7: margen de 0 a 30, sin fecha no hay margen y años 2020 a 2100, también en un UPDATE directo';
end $$;

-- 6. Otra empresa no toca los autos de Rovirosa (id real, guardado antes de cambiar de usuario)
create temp table ids_ajenos as
  select id as item_id, viaje_id from public.items_viaje where viaje_id = '99999999-2222-4000-8000-000000000001' order by id limit 1;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$
declare
  item uuid := (select item_id from ids_ajenos);
  v uuid := (select viaje_id from ids_ajenos);
begin
  perform pg_temp.espera_error(format('select public.editar_viaje(%L, %L, %L)', v, 'x',
    jsonb_build_object('pedidos', jsonb_build_array(jsonb_build_object('item_id', item, 'fecha_deseada', '2027-01-01')))),
    'No se encontró el viaje', '6');
  -- Su propio viaje, pero con el id real de un auto de Rovirosa
  insert into public.unidades (nombre, tipo, capacidad_autos) values ('Otra camioneta', 'camioneta_carro', 1);
  perform public.crear_viaje('99999999-3333-4000-8000-000000000001', public.hoy_ar() + 3, null, 'Córdoba', 'Salta', null, 'ARS',
    (select id from public.unidades where nombre = 'Otra camioneta'), null, null,
    jsonb_build_array(jsonb_build_object('cliente_nuevo', jsonb_build_object('nombre', 'Cliente Otra'), 'identificar_despues', true, 'vehiculo', jsonb_build_object('marca', 'Fiat', 'modelo', 'Cronos'), 'precio_centavos', 1)));
  perform pg_temp.espera_error(format('select public.editar_viaje(%L, public.version_viaje(%L), %L)', '99999999-3333-4000-8000-000000000001', '99999999-3333-4000-8000-000000000001',
    jsonb_build_object('pedidos', jsonb_build_array(jsonb_build_object('item_id', item, 'fecha_deseada', '2027-01-01')))),
    'El auto no es de este viaje', '6b');
  raise notice 'OK 6: otra empresa no puede cambiar la fecha pedida de un auto ajeno, ni desde su propio viaje';
end $$;
reset role;
do $$
begin
  if exists (select 1 from public.items_viaje where id = (select item_id from ids_ajenos) and fecha_deseada = '2027-01-01') then
    raise exception 'FALLA 6: otra empresa cambió una fecha';
  end if;
end $$;
