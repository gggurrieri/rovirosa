-- Pruebas de combustible esperado contra real: consumo por ruta y por unidad, umbrales,
-- combustible por viaje, permisos por rol y aislamiento entre empresas.
-- Base con: stub_supabase.sql → stub_storage.sql → migraciones → seed.sql → reloj fijo (hoy = 25/11/2026).
-- En el seed: tarifa Buenos Aires → Córdoba (700 km) con 462 L esperados para Mosquito 1.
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

-- Ids reales (como superusuario: RLS no los oculta)
create temp table r as
select '6b4aec50-e886-540e-abd4-1acdda6be70c'::uuid as cordoba,
       'b76b4d15-f492-5f03-a9f7-1cd35af0fb9a'::uuid as mosquito1,
       'ace59457-94f7-5432-9631-af53016e3ace'::uuid as camioneta,
       'cccccccc-0000-4000-8000-000000000001'::uuid as viaje,
       'cccccccc-0000-4000-8000-000000000009'::uuid as viaje_otra,
       'cccccccc-0000-4000-8000-000000000008'::uuid as unidad_otra,
       'cccccccc-0000-4000-8000-000000000007'::uuid as tarifa_otra;
grant select on r to anon, authenticated;

-- Un viaje entregado a Córdoba en Mosquito 1, con 3 cargas: 250 L, 230 L y una sin litros, más una anulada
insert into public.viajes (id, empresa_id, fecha_salida, origen, destino, tarifa_id, unidad_id, estado)
select viaje, '00000000-0000-4000-8000-000000000001', '2026-11-20', 'Buenos Aires', 'Córdoba', cordoba, mosquito1, 'entregado' from r;
insert into public.gastos (id, empresa_id, viaje_id, unidad_id, tipo, fecha, monto_centavos, litros, registrado_por, anulado_en, anulado_motivo)
select x.id, '00000000-0000-4000-8000-000000000001', r.viaje, r.mosquito1, 'combustible', '2026-11-20', x.monto, x.litros,
       'aaaaaaaa-0000-4000-8000-000000000001', x.anulado, case when x.anulado is not null then 'Error' end
from r, (values ('eeeeeeee-0000-4000-8000-000000000001'::uuid, 22000000::bigint, 250.0, null::timestamptz),
                ('eeeeeeee-0000-4000-8000-000000000002', 20000000, 230.0, null),
                ('eeeeeeee-0000-4000-8000-000000000003', 5000000, null, null),
                ('eeeeeeee-0000-4000-8000-000000000004', 9900000, 100.0, now())) as x(id, monto, litros, anulado);
-- Un peaje no cuenta como combustible
insert into public.gastos (id, empresa_id, viaje_id, unidad_id, tipo, fecha, monto_centavos, registrado_por)
select 'eeeeeeee-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', viaje, mosquito1, 'peaje', '2026-11-20', 450000, 'aaaaaaaa-0000-4000-8000-000000000001' from r;

-- La otra empresa: su unidad, su tarifa y su viaje
insert into public.unidades (id, empresa_id, nombre, tipo, capacidad_autos) select unidad_otra, '00000000-0000-4000-8000-000000000002', 'Camión ajeno', 'mosquito', 8 from r;
insert into public.tarifas (id, empresa_id, origen, destino, km, precio_base_centavos) select tarifa_otra, '00000000-0000-4000-8000-000000000002', 'Rosario', 'Salta', 900, 100 from r;
insert into public.viajes (id, empresa_id, fecha_salida, origen, destino, tarifa_id, unidad_id, estado)
select viaje_otra, '00000000-0000-4000-8000-000000000002', '2026-11-20', 'Rosario', 'Salta', tarifa_otra, unidad_otra, 'entregado' from r;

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
grant execute on all functions in schema pg_temp to anon, authenticated;

-- 1. El dueño guarda el consumo por unidad, por ruta y los umbrales
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform public.guardar_consumo(
    jsonb_build_array(jsonb_build_object('unidad_id', (select mosquito1 from r), 'litros_cada_100km', 33.25),
                      jsonb_build_object('unidad_id', (select camioneta from r), 'litros_cada_100km', '')),
    jsonb_build_array(jsonb_build_object('tarifa_id', (select cordoba from r), 'unidad_id', (select mosquito1 from r), 'litros', 470)),
    12, 25);
  if (select litros_cada_100km from public.unidades where id = (select mosquito1 from r)) <> 33.3
     or (select litros_cada_100km from public.unidades where id = (select camioneta from r)) is not null then
    raise exception 'FALLA 1: consumo por unidad';
  end if;
  if (select litros_esperados from public.tarifas_consumo where tarifa_id = (select cordoba from r) and unidad_id = (select mosquito1 from r)) <> 470 then
    raise exception 'FALLA 1: consumo por ruta';
  end if;
  if (select combustible_amarillo || '/' || combustible_rojo from public.empresas) <> '12/25' then raise exception 'FALLA 1: umbrales'; end if;
  raise notice 'OK 1: el dueño guarda litros cada 100 km por unidad (redondeado a 1 decimal), litros por ruta y el semáforo';
end $$;

-- 2. Validaciones
do $$ begin
  perform pg_temp.espera_error($q$select public.guardar_consumo('[]', '[]', 20, 20)$q$, 'El rojo tiene que ser', '2a');
  perform pg_temp.espera_error($q$select public.guardar_consumo('[]', '[]', 0, 20)$q$, 'Revisá los porcentajes', '2b');
  perform pg_temp.espera_error(format($q$select public.guardar_consumo(jsonb_build_array(jsonb_build_object('unidad_id', %L, 'litros_cada_100km', -3)), '[]', 10, 20)$q$, (select mosquito1 from r)), 'Revisá los litros cada 100 km', '2c');
  perform pg_temp.espera_error(format($q$select public.guardar_consumo('[]', jsonb_build_array(jsonb_build_object('tarifa_id', %L, 'unidad_id', %L, 'litros', 0)), 10, 20)$q$, (select cordoba from r), (select mosquito1 from r)), 'Revisá los litros de la ruta', '2d');
  perform pg_temp.espera_error($q$select public.guardar_consumo('{"a":1}', '[]', 10, 20)$q$, 'Datos de consumo inválidos', '2e');
  raise notice 'OK 2: rechaza semáforo al revés, porcentajes fuera de rango, litros negativos o en cero y datos raros';
end $$;

-- 3. Vaciar un valor = "no lo sé" (no se inventa nada)
do $$ begin
  perform public.guardar_consumo('[]', jsonb_build_array(jsonb_build_object('tarifa_id', (select cordoba from r), 'unidad_id', (select camioneta from r), 'litros', null)), 12, 25);
  if (select litros_esperados from public.tarifas_consumo where tarifa_id = (select cordoba from r) and unidad_id = (select camioneta from r)) is not null then
    raise exception 'FALLA 3';
  end if;
  raise notice 'OK 3: vaciar los litros de una ruta deja "sin dato" (null), no cero';
end $$;

-- 4. Combustible del viaje: esperado por ruta, cargado sin anulados ni peajes, cargas sin litros
do $$ declare d jsonb; begin
  d := public.combustible_viajes(null, null, (select viaje from r)) -> 0;
  if (d ->> 'litros_ruta')::numeric <> 470 or (d ->> 'litros_cada_100km')::numeric <> 33.3 or (d ->> 'tarifa_km')::int <> 700 then
    raise exception 'FALLA 4: esperado %', d;
  end if;
  if (d ->> 'litros_cargados')::numeric <> 480 or (d ->> 'pesos_combustible')::bigint <> 47000000
     or (d ->> 'cargas')::int <> 3 or (d ->> 'cargas_sin_litros')::int <> 1 or d ->> 'unidad' <> 'Mosquito 1' then
    raise exception 'FALLA 4: cargado %', d;
  end if;
  raise notice 'OK 4: el viaje muestra 470 L esperados y 480 L cargados ($ 470.000), sin la carga anulada ni el peaje; avisa 1 carga sin litros';
end $$;

-- 5. Filtro por fechas y viajes cancelados afuera
do $$ declare n int; begin
  n := jsonb_array_length(public.combustible_viajes(date '2026-11-20', date '2026-11-20', null));
  if n < 1 or exists (select 1 from jsonb_array_elements(public.combustible_viajes(date '2026-11-20', date '2026-11-20', null)) e where e ->> 'fecha_salida' <> '2026-11-20') then
    raise exception 'FALLA 5: %', n;
  end if;
  if exists (select 1 from jsonb_array_elements(public.combustible_viajes()) e where e ->> 'estado' = 'cancelado') then raise exception 'FALLA 5: cancelados'; end if;
  raise notice 'OK 5: filtra por fecha de salida y deja afuera los viajes cancelados';
end $$;

-- 6. gastos_lista trae unidad_id y chofer_id
do $$ declare d jsonb; begin
  d := public.gastos_lista(null, null, (select viaje from r)) -> 0;
  if (d ->> 'unidad_id')::uuid <> (select mosquito1 from r) or not d ? 'chofer_id' then raise exception 'FALLA 6: %', d; end if;
  raise notice 'OK 6: la lista de gastos trae la unidad y el chofer (para el resumen)';
end $$;

-- 7. Administración ve el combustible pero no cambia la configuración
reset role;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ begin
  if jsonb_array_length(public.combustible_viajes(null, null, (select viaje from r))) <> 1 then raise exception 'FALLA 7: no ve'; end if;
  perform pg_temp.espera_error($q$select public.guardar_consumo('[]', '[]', 10, 20)$q$, 'Solo el dueño', '7');
  update public.unidades set litros_cada_100km = 1 where id = (select mosquito1 from r);
  if (select litros_cada_100km from public.unidades where id = (select mosquito1 from r)) <> 33.3 then raise exception 'FALLA 7: update directo'; end if;
  raise notice 'OK 7: administración ve el combustible; no puede cambiar el consumo (ni por la API directo)';
end $$;

-- 8. Un chofer con usuario no ve combustible (ni "0 litros")
reset role;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
do $$ begin
  if public.combustible_viajes() <> '[]'::jsonb then raise exception 'FALLA 8'; end if;
  raise notice 'OK 8: un chofer con usuario no ve el combustible';
end $$;

-- 9. Sin sesión: nada
reset role;
set role anon;
set request.jwt.claim.sub = '';
do $$ begin
  perform pg_temp.espera_error($q$select public.combustible_viajes()$q$, 'permission denied', '9a');
  perform pg_temp.espera_error($q$select public.guardar_consumo('[]', '[]', 10, 20)$q$, 'permission denied', '9b');
  raise notice 'OK 9: sin sesión no se lee ni se cambia nada';
end $$;

-- 10. Aislamiento: la otra empresa no ve ni toca lo nuestro, aun con ids reales
reset role;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ declare d jsonb; begin
  if public.combustible_viajes(null, null, (select viaje from r)) <> '[]'::jsonb then raise exception 'FALLA 10: ve nuestro viaje'; end if;
  d := public.combustible_viajes();
  if exists (select 1 from jsonb_array_elements(d) e where (e ->> 'viaje_id')::uuid <> (select viaje_otra from r)) then raise exception 'FALLA 10: ve viajes ajenos'; end if;
  perform pg_temp.espera_error(format($q$select public.guardar_consumo(jsonb_build_array(jsonb_build_object('unidad_id', %L, 'litros_cada_100km', 99)), '[]', 10, 20)$q$, (select mosquito1 from r)), 'No se encontró la unidad', '10a');
  perform pg_temp.espera_error(format($q$select public.guardar_consumo('[]', jsonb_build_array(jsonb_build_object('tarifa_id', %L, 'unidad_id', %L, 'litros', 1)), 10, 20)$q$, (select cordoba from r), (select mosquito1 from r)), 'No se encontró la ruta', '10b');
  -- Mezcla: su tarifa con nuestra unidad
  perform pg_temp.espera_error(format($q$select public.guardar_consumo('[]', jsonb_build_array(jsonb_build_object('tarifa_id', %L, 'unidad_id', %L, 'litros', 1)), 10, 20)$q$, (select tarifa_otra from r), (select mosquito1 from r)), 'No se encontró la ruta', '10c');
  -- Sus umbrales cambian solo en su empresa
  perform public.guardar_consumo('[]', '[]', 30, 60);
  raise notice 'OK 10: la otra empresa no ve nuestro combustible ni cambia nuestro consumo con ids reales';
end $$;
reset role;
do $$ begin
  if (select litros_cada_100km from public.unidades where id = (select mosquito1 from r)) <> 33.3
     or (select combustible_amarillo from public.empresas where id = '00000000-0000-4000-8000-000000000001') <> 12
     or (select combustible_amarillo from public.empresas where id = '00000000-0000-4000-8000-000000000002') <> 30 then
    raise exception 'FALLA 10: se tocaron datos ajenos';
  end if;
  raise notice 'OK 10b: los umbrales de cada empresa quedaron separados';
end $$;
