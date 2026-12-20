-- Pruebas de ganancia real por viaje: lo que entró (precio, dólares, seña retenida), gastos por tipo
-- sin anulados, revisiones pendientes, costo del chofer por empresa, permisos por rol y aislamiento.
-- Base con: stub_supabase.sql → stub_storage.sql → migraciones → seed.sql → reloj fijo (hoy = 25/11/2026).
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
select 'cccccccc-0000-4000-8000-000000000001'::uuid as viaje,
       'cccccccc-0000-4000-8000-0000000000c1'::uuid as cliente,
       'cccccccc-0000-4000-8000-0000000000a1'::uuid as auto_ars,
       'cccccccc-0000-4000-8000-0000000000a2'::uuid as auto_usd,
       'cccccccc-0000-4000-8000-0000000000a3'::uuid as auto_cancelado,
       'cccccccc-0000-4000-8000-000000000009'::uuid as viaje_otra,
       'cccccccc-0000-4000-8000-0000000000c9'::uuid as cliente_otra;
grant select on r to anon, authenticated;

-- Un viaje entregado con 3 autos: $ 1.000.000, USD 2.000 y uno cancelado que retuvo $ 50.000 de seña
insert into public.clientes (id, empresa_id, nombre) select cliente, '00000000-0000-4000-8000-000000000001', 'Cliente ganancia' from r;
insert into public.viajes (id, empresa_id, fecha_salida, fecha_llegada_estimada, origen, destino, estado)
select viaje, '00000000-0000-4000-8000-000000000001', '2026-11-20', '2026-11-22', 'José C. Paz', 'Córdoba', 'entregado' from r;
insert into public.items_viaje (id, empresa_id, viaje_id, cliente_id, precio_centavos, moneda)
select x.id, '00000000-0000-4000-8000-000000000001', r.viaje, r.cliente, x.precio, x.moneda
from r, lateral (values (r.auto_ars, 100000000::bigint, 'ARS'), (r.auto_usd, 200000, 'USD'), (r.auto_cancelado, 30000000, 'ARS')) as x(id, precio, moneda);
insert into public.pagos (id, empresa_id, cliente_id, monto_centavos) select 'cccccccc-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-000000000001', cliente, 5000000 from r;
insert into public.aplicaciones_pago (empresa_id, pago_id, item_id, monto_centavos)
select '00000000-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-0000000000b1', auto_cancelado, 5000000 from r;
update public.items_viaje set cancelado = true, precio_centavos = 5000000 where id = (select auto_cancelado from r);

-- Gastos: 2 cargas de combustible ($ 200.000 y $ 100.000, esta pendiente), un peaje observado,
-- un viático aprobado y una carga anulada que no cuenta
insert into public.gastos (id, empresa_id, viaje_id, tipo, fecha, monto_centavos, registrado_por, revision, revision_nota, anulado_en, anulado_motivo)
select x.id, '00000000-0000-4000-8000-000000000001', r.viaje, x.tipo, '2026-11-20', x.monto, 'aaaaaaaa-0000-4000-8000-000000000001',
       x.revision, case when x.revision = 'observado' then 'Ticket borroso' end, x.anulado, case when x.anulado is not null then 'Error' end
from r, (values ('eeeeeeee-0000-4000-8000-000000000001'::uuid, 'combustible', 20000000::bigint, 'aprobado', null::timestamptz),
                ('eeeeeeee-0000-4000-8000-000000000002', 'combustible', 10000000, 'pendiente', null),
                ('eeeeeeee-0000-4000-8000-000000000003', 'peaje', 1500000, 'observado', null),
                ('eeeeeeee-0000-4000-8000-000000000004', 'viatico', 3000000, 'aprobado', null),
                ('eeeeeeee-0000-4000-8000-000000000005', 'combustible', 99900000, 'pendiente', now())) as x(id, tipo, monto, revision, anulado);

-- La otra empresa: un viaje con precio y gastos
insert into public.clientes (id, empresa_id, nombre) select cliente_otra, '00000000-0000-4000-8000-000000000002', 'Cliente ajeno' from r;
insert into public.viajes (id, empresa_id, fecha_salida, origen, destino, estado)
select viaje_otra, '00000000-0000-4000-8000-000000000002', '2026-11-20', 'Rosario', 'Salta', 'entregado' from r;
insert into public.items_viaje (empresa_id, viaje_id, cliente_id, precio_centavos)
select '00000000-0000-4000-8000-000000000002', viaje_otra, cliente_otra, 777700 from r;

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

-- 1. Los números del viaje
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ declare d jsonb; begin
  d := public.ganancia_viajes(null, null, (select viaje from r)) -> 0;
  if (d ->> 'ingresos_ars')::bigint <> 105000000 or (d ->> 'ingresos_usd')::bigint <> 200000 then
    raise exception 'FALLA 1: ingresos %', d;
  end if;
  raise notice 'OK 1: lo que entró: $ 1.000.000 más la seña retenida de $ 50.000 (no el precio del auto cancelado), y USD 2.000 aparte';
end $$;

do $$ declare d jsonb; begin
  d := public.ganancia_viajes(null, null, (select viaje from r)) -> 0;
  if d -> 'gastos' <> '{"combustible": 30000000, "peaje": 1500000, "viatico": 3000000, "otro": 0}'::jsonb then
    raise exception 'FALLA 2: gastos %', d -> 'gastos';
  end if;
  if (d ->> 'gastos_pendientes')::int <> 1 or (d ->> 'gastos_observados')::int <> 1 or (d ->> 'cargas_combustible')::int <> 2 then
    raise exception 'FALLA 2: revisión %', d;
  end if;
  if d ->> 'fecha_llegada_estimada' <> '2026-11-22' or d ->> 'estado' <> 'entregado' then raise exception 'FALLA 2: viaje %', d; end if;
  raise notice 'OK 2: gastos por tipo sin la carga anulada; 1 pendiente, 1 observado y 2 cargas de combustible';
end $$;

-- 3. Filtro por fecha de salida
do $$ begin
  if exists (select 1 from jsonb_array_elements(public.ganancia_viajes(date '2026-11-20', date '2026-11-20', null)) e where e ->> 'fecha_salida' <> '2026-11-20')
     or not exists (select 1 from jsonb_array_elements(public.ganancia_viajes(date '2026-11-20', date '2026-11-20', null)) e where (e ->> 'viaje_id')::uuid = (select viaje from r))
     or exists (select 1 from jsonb_array_elements(public.ganancia_viajes(date '2026-11-21', null, null)) e where (e ->> 'viaje_id')::uuid = (select viaje from r)) then
    raise exception 'FALLA 3';
  end if;
  raise notice 'OK 3: filtra por fecha de salida';
end $$;

-- 4. El dueño elige cómo se paga al chofer
do $$ begin
  if (select costo_chofer_modo || '/' || costo_chofer_valor from public.empresas) <> 'ninguno/0' then raise exception 'FALLA 4: por defecto'; end if;
  perform public.guardar_costo_chofer('por_dia', 5000000);
  if (select costo_chofer_modo || '/' || costo_chofer_valor from public.empresas) <> 'por_dia/5000000' then raise exception 'FALLA 4: por día'; end if;
  perform public.guardar_costo_chofer('porcentaje', 1250);
  perform public.guardar_costo_chofer('ninguno', 999);
  if (select costo_chofer_modo || '/' || costo_chofer_valor from public.empresas) <> 'ninguno/0' then raise exception 'FALLA 4: ninguno guarda 0'; end if;
  if not exists (select 1 from public.auditoria where tabla = 'empresas' and despues ->> 'costo_chofer_modo' = 'porcentaje') then
    raise exception 'FALLA 4: auditoría';
  end if;
  raise notice 'OK 4: el dueño guarda el costo del chofer (por defecto no se descuenta) y queda en la auditoría';
end $$;

do $$ begin
  perform pg_temp.espera_error($q$ select public.guardar_costo_chofer('por_km', 100) $q$, 'Elegí una forma de pago', '5a');
  perform pg_temp.espera_error($q$ select public.guardar_costo_chofer(null, 100) $q$, 'Elegí una forma de pago', '5b');
  perform pg_temp.espera_error($q$ select public.guardar_costo_chofer('porcentaje', 0) $q$, 'El porcentaje', '5c');
  perform pg_temp.espera_error($q$ select public.guardar_costo_chofer('porcentaje', 10001) $q$, 'El porcentaje', '5d');
  perform pg_temp.espera_error($q$ select public.guardar_costo_chofer('por_viaje', 0) $q$, 'Cargá un monto', '5e');
  perform pg_temp.espera_error($q$ select public.guardar_costo_chofer('por_dia', -5) $q$, 'Cargá un monto', '5f');
  perform pg_temp.espera_error($q$ select public.guardar_costo_chofer('por_viaje', null) $q$, 'Cargá un monto', '5g');
  perform pg_temp.espera_error($q$ update public.empresas set costo_chofer_modo = 'porcentaje', costo_chofer_valor = 0 $q$, 'new row for relation "empresas" violates check constraint', '5h');
  perform pg_temp.espera_error($q$ update public.empresas set costo_chofer_modo = 'ninguno', costo_chofer_valor = 500 $q$, 'new row for relation "empresas" violates check constraint', '5i');
  raise notice 'OK 5: rechaza formas inventadas, porcentajes y montos imposibles, también por la API directo';
end $$;
reset role;

-- 6. Administración no ve la ganancia por defecto (20270114: lo habilita el dueño) ni cambia el costo del chofer
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ begin
  if public.ganancia_viajes(null, null, (select viaje from r)) <> '[]'::jsonb then raise exception 'FALLA 6: ve la ganancia sin permiso'; end if;
  perform pg_temp.espera_error($q$ select public.guardar_costo_chofer('por_viaje', 100) $q$, 'Solo el dueño', '6');
  update public.empresas set costo_chofer_modo = 'por_viaje', costo_chofer_valor = 100;
  raise notice 'OK 6: administración no ve la ganancia por defecto; no puede cambiar cómo se paga al chofer';
end $$;
reset role;
do $$ begin
  if (select costo_chofer_modo from public.empresas where id = '00000000-0000-4000-8000-000000000001') <> 'ninguno' then
    raise exception 'FALLA 6b: administración cambió el costo por la API';
  end if;
  raise notice 'OK 6b: el cambio directo de administración por la API no tiene efecto';
end $$;

-- 7. Un chofer con usuario no ve nada
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
do $$ begin
  if public.ganancia_viajes() <> '[]'::jsonb then raise exception 'FALLA 7'; end if;
  perform pg_temp.espera_error($q$ select public.guardar_costo_chofer('por_viaje', 100) $q$, 'Solo el dueño', '7');
  raise notice 'OK 7: un chofer con usuario no ve ganancias ni cambia el costo';
end $$;
reset role;

-- 8. Sin sesión
set role anon;
set request.jwt.claim.sub = '';
do $$ begin
  perform pg_temp.espera_error($q$ select public.ganancia_viajes() $q$, 'permission denied', '8a');
  perform pg_temp.espera_error($q$ select public.guardar_costo_chofer('por_viaje', 100) $q$, 'permission denied', '8b');
  raise notice 'OK 8: sin sesión no se lee ni se cambia nada';
end $$;
reset role;

-- 9. La otra empresa: no ve nuestros viajes (ni pidiéndolos con el id real) y su ajuste queda aparte
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ declare d jsonb; begin
  if public.ganancia_viajes(null, null, (select viaje from r)) <> '[]'::jsonb then raise exception 'FALLA 9: ve nuestro viaje'; end if;
  d := public.ganancia_viajes();
  if jsonb_array_length(d) <> 1 or (d -> 0 ->> 'viaje_id')::uuid <> (select viaje_otra from r) or (d -> 0 ->> 'ingresos_ars')::bigint <> 777700 then
    raise exception 'FALLA 9: %', d;
  end if;
  perform public.guardar_costo_chofer('por_viaje', 4200000);
  raise notice 'OK 9: la otra empresa ve solo lo suyo, aun con el id real de nuestro viaje';
end $$;
reset role;
do $$ begin
  if (select costo_chofer_modo from public.empresas where id = '00000000-0000-4000-8000-000000000001') <> 'ninguno'
     or (select costo_chofer_valor from public.empresas where id = '00000000-0000-4000-8000-000000000002') <> 4200000 then
    raise exception 'FALLA 9b';
  end if;
  raise notice 'OK 9b: el costo del chofer de cada empresa quedó separado';
end $$;
