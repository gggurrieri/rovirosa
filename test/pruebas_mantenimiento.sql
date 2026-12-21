-- Pruebas de mantenimiento (plan por unidad, registros, km del tablero) y de gastos en
-- moneda extranjera (cotizaciones), con permisos por rol y aislamiento entre empresas.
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

create temp table r as
select 'b76b4d15-f492-5f03-a9f7-1cd35af0fb9a'::uuid as mosquito1,
       '7c8e8d2a-034a-5d35-bb78-ed9a23a7c2ce'::uuid as mosquito2,
       'cccccccc-0000-4000-8000-000000000008'::uuid as unidad_otra,
       (select id from public.viajes where empresa_id = '00000000-0000-4000-8000-000000000001' and numero = 12) as v12,
       'data:image/jpeg;base64,/9j/4AAQSkZJRg' || repeat('A', 600) as foto;
insert into public.unidades (id, empresa_id, nombre, tipo, capacidad_autos) select unidad_otra, '00000000-0000-4000-8000-000000000002', 'Camión ajeno', 'mosquito', 8 from r;
grant select on r to anon, authenticated;
create temp table t (cual text primary key, valor text);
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
grant execute on all functions in schema pg_temp to anon, authenticated;

-- 1. El dueño arma el plan: service cada 20.000 km o 12 meses, y la RTO cada 12 meses
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ declare s uuid; rto uuid; begin
  s := public.guardar_control(null, (select mosquito1 from r), '  Service  ', 20000, 12, date '2026-06-01', 140000);
  rto := public.guardar_control(null, (select mosquito1 from r), 'RTO / VTV', null, 12, date '2026-03-10', null, 0, 30);
  insert into t values ('service', s), ('rto', rto);
  if (select nombre || '|' || cada_km || '|' || cada_meses || '|' || aviso_km from public.controles_mantenimiento where id = s) <> 'Service|20000|12|1500' then
    raise exception 'FALLA 1: %', (select row_to_json(c) from public.controles_mantenimiento c where id = s);
  end if;
  -- Cambiarlo (sigue siendo el mismo control)
  perform public.guardar_control(s, (select mosquito1 from r), 'Service', 25000, 12, date '2026-06-01', 140000);
  if (select cada_km from public.controles_mantenimiento where id = s) <> 25000 then raise exception 'FALLA 1: no cambió'; end if;
  raise notice 'OK 1: el dueño arma el plan (service por km o meses, RTO por meses) y lo puede cambiar';
end $$;

-- 2. Validaciones del plan
do $$ begin
  perform pg_temp.espera_error(format($q$select public.guardar_control(null, %L, 'Service', null, null, null, null)$q$, (select mosquito1 from r)), 'Poné cada cuántos km', '2a');
  perform pg_temp.espera_error(format($q$select public.guardar_control(null, %L, 'S', 1000, null, null, null)$q$, (select mosquito1 from r)), 'Escribí el nombre', '2b');
  perform pg_temp.espera_error(format($q$select public.guardar_control(null, %L, 'Service', 1000, null, date '2026-12-01', null)$q$, (select mosquito1 from r)), 'La fecha del último no puede ser futura', '2c');
  perform pg_temp.espera_error(format($q$select public.guardar_control(null, %L, 'Service', 10, null, null, null)$q$, (select mosquito1 from r)), 'Revisá cada cuántos km', '2d');
  -- Mover un control a otra unidad cambiando el parámetro: no
  perform pg_temp.espera_error(format($q$select public.guardar_control(%L, %L, 'Service', 1000, null, null, null)$q$, (select valor from t where cual = 'service'), (select mosquito2 from r)), 'No se encontró el control', '2e');
  raise notice 'OK 2: el plan pide km o meses, un nombre, fechas pasadas y valores razonables';
end $$;

-- 3. Administración no cambia el plan, pero registra el service (con foto) y corrige km
reset role;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ declare d jsonb; begin
  perform pg_temp.espera_error(format($q$select public.guardar_control(null, %L, 'Frenos', 40000, null, null, null)$q$, (select mosquito1 from r)), 'Solo el dueño', '3a');
  d := public.registrar_mantenimiento('dddddddd-0000-4000-8000-000000000001', (select mosquito1 from r), (select valor::uuid from t where cual = 'service'),
                                      date '2026-11-20', 161000, 45000000, ' Taller  Pérez ', null, (select foto from r));
  if d ->> 'id' <> 'dddddddd-0000-4000-8000-000000000001' then raise exception 'FALLA 3: %', d; end if;
  d := public.registrar_mantenimiento('dddddddd-0000-4000-8000-000000000001', (select mosquito1 from r), (select valor::uuid from t where cual = 'service'),
                                      date '2026-11-20', 161000, 45000000, 'Taller Pérez', null, (select foto from r));
  if (d ->> 'repetido')::boolean is not true then raise exception 'FALLA 3: reintento %', d; end if;
  if (select proveedor || '|' || registrado_por from public.mantenimientos where id = 'dddddddd-0000-4000-8000-000000000001') <> 'Taller Pérez|aaaaaaaa-0000-4000-8000-000000000005'
     or (select count(*) from public.mantenimientos_fotos where mantenimiento_id = 'dddddddd-0000-4000-8000-000000000001') <> 1 then
    raise exception 'FALLA 3: datos';
  end if;
  -- Una reparación sin control necesita detalle
  perform pg_temp.espera_error(format($q$select public.registrar_mantenimiento(gen_random_uuid(), %L, null, date '2026-11-20', null, 1000, null, null, null)$q$, (select mosquito1 from r)), 'Contá qué se hizo', '3b');
  perform public.registrar_mantenimiento('dddddddd-0000-4000-8000-000000000002', (select mosquito1 from r), null, date '2026-11-22', 161500, 12000000, null, 'Cambio de embrague', null);
  -- El control de una unidad no se usa en otra
  perform pg_temp.espera_error(format($q$select public.registrar_mantenimiento(gen_random_uuid(), %L, %L, date '2026-11-20', null, 1000, null, null, null)$q$, (select mosquito2 from r), (select valor from t where cual = 'service')), 'Ese control no es de esta unidad', '3c');
  perform pg_temp.espera_error(format($q$select public.registrar_mantenimiento(gen_random_uuid(), %L, null, date '2026-11-26', null, 1000, null, 'x', null)$q$, (select mosquito1 from r)), 'La fecha no puede ser futura', '3d');
  perform pg_temp.espera_error(format($q$select public.registrar_mantenimiento(gen_random_uuid(), %L, null, date '2026-11-20', null, 1000, null, 'x', 'data:image/png;base64,AAAA')$q$, (select mosquito1 from r)), 'La foto de la factura', '3e');
  perform public.corregir_km_unidad((select mosquito2 from r), 98000);
  if (select km_actuales || '|' || km_actuales_fecha from public.unidades where id = (select mosquito2 from r)) <> '98000|2026-11-25' then raise exception 'FALLA 3: km'; end if;
  raise notice 'OK 3: administración registra el service (con foto, sin duplicar al reintentar) y una reparación, y corrige km; no cambia el plan';
end $$;

-- 4. Anular un mantenimiento pide motivo; no se borra
do $$ begin
  perform pg_temp.espera_error($q$select public.anular_mantenimiento('dddddddd-0000-4000-8000-000000000002', ' ')$q$, 'Escribí el motivo', '4a');
  perform public.anular_mantenimiento('dddddddd-0000-4000-8000-000000000002', 'Era de otra unidad');
  perform pg_temp.espera_error($q$select public.anular_mantenimiento('dddddddd-0000-4000-8000-000000000002', 'Otra vez')$q$, 'No se encontró el mantenimiento', '4b');
  if (select count(*) from public.mantenimientos) <> 2 then raise exception 'FALLA 4: se borró'; end if;
  raise notice 'OK 4: anular pide motivo, no se anula dos veces y nada se borra';
end $$;

-- 5. Lecturas de km: ticket, viaje, mantenimiento y manual; lo anulado no cuenta
reset role;
insert into public.gastos (id, empresa_id, viaje_id, unidad_id, tipo, fecha, monto_centavos, litros, km_tablero, registrado_por)
select 'eeeeeeee-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', v12, mosquito1, 'combustible', '2026-11-24', 1000, 10, 161900, 'aaaaaaaa-0000-4000-8000-000000000001' from r;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ declare d jsonb; begin
  d := public.lecturas_km((select mosquito1 from r));
  if not exists (select 1 from jsonb_array_elements(d) e where e ->> 'fuente' = 'ticket' and (e ->> 'km')::int = 161900)
     or not exists (select 1 from jsonb_array_elements(d) e where e ->> 'fuente' = 'mantenimiento' and (e ->> 'km')::int = 161000)
     or exists (select 1 from jsonb_array_elements(d) e where (e ->> 'km')::int = 161500) then
    raise exception 'FALLA 5: %', d;
  end if;
  if not exists (select 1 from jsonb_array_elements(public.lecturas_km((select mosquito2 from r))) e where e ->> 'fuente' = 'manual' and (e ->> 'km')::int = 98000) then
    raise exception 'FALLA 5: manual';
  end if;
  if exists (select 1 from jsonb_array_elements(public.lecturas_km()) e where (e ->> 'unidad_id')::uuid = (select unidad_otra from r)) then raise exception 'FALLA 5: ajena'; end if;
  raise notice 'OK 5: los km salen de tickets, viajes, mantenimientos y la corrección manual; lo anulado no cuenta';
end $$;

-- 6. Cotizaciones y gastos en otra moneda (el chofer con su link)
reset role;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  insert into t values ('link', public.link_entrega((select v12 from r)));
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ begin
  perform public.guardar_cotizacion('CLP', 1.25);
  perform public.guardar_cotizacion('CLP', 1.3);
  perform pg_temp.espera_error($q$select public.guardar_cotizacion('EUR', 1000)$q$, 'Moneda inválida', '6a');
  perform pg_temp.espera_error($q$select public.guardar_cotizacion('BRL', 0)$q$, 'Revisá la cotización', '6b');
  if (select valor from public.cotizaciones where moneda = 'CLP') <> 1.3 then raise exception 'FALLA 6: cotización'; end if;
end $$;
reset role;
set role anon;
set request.jwt.claim.sub = '';
do $$ declare tok text := (select valor from t where cual = 'link'); d jsonb; begin
  d := public.registrar_gasto_link(tok, 'eeeeeeee-0000-4000-8000-000000000010', 'peaje', date '2026-11-25', 500000, null, null, 'Peaje Los Andes', null, false, 'CLP');
  if (d ->> 'monto_centavos')::bigint <> 650000 then raise exception 'FALLA 6: conversión %', d; end if;
  perform pg_temp.espera_error(format($q$select public.registrar_gasto_link(%L, gen_random_uuid(), 'peaje', date '2026-11-25', 1000, null, null, null, null, false, 'BRL')$q$, tok), 'Falta la cotización de BRL', '6c');
  d := public.chofer_por_link(tok);
  if d -> 'monedas' <> '["CLP"]'::jsonb or d::text ~ '1\.3' then raise exception 'FALLA 6: el chofer ve %', d -> 'monedas'; end if;
  if not exists (select 1 from jsonb_array_elements(d -> 'gastos') g where g ->> 'moneda' = 'CLP' and (g ->> 'monto_moneda_centavos')::bigint = 500000) then
    raise exception 'FALLA 6: lista del chofer %', d -> 'gastos';
  end if;
  raise notice 'OK 6: un peaje de 5.000 CLP con cotización 1,3 se guarda como $ 6.500; sin cotización no se puede; el chofer ve las monedas pero no los valores';
end $$;

-- 7. La oficina corrige la cotización de un gasto (solo en otra moneda)
reset role;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ declare d jsonb; begin
  perform public.corregir_cotizacion_gasto('eeeeeeee-0000-4000-8000-000000000010', 1.1);
  if (select monto_centavos || '|' || cotizacion from public.gastos where id = 'eeeeeeee-0000-4000-8000-000000000010') <> '550000|1.100000' then raise exception 'FALLA 7'; end if;
  perform pg_temp.espera_error($q$select public.corregir_cotizacion_gasto('eeeeeeee-0000-4000-8000-000000000001', 2)$q$, 'No se encontró el gasto en otra moneda', '7a');
  d := public.gastos_lista(null, null, (select v12 from r)) ;
  if not exists (select 1 from jsonb_array_elements(d) g where g ->> 'moneda' = 'CLP' and (g ->> 'cotizacion')::numeric = 1.1) then raise exception 'FALLA 7: lista'; end if;
  raise notice 'OK 7: corregir la cotización recalcula los pesos ($ 5.500); un gasto en pesos no se toca';
end $$;

-- 8. Un chofer con usuario no ve ni toca mantenimiento
reset role;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
do $$ begin
  if public.lecturas_km() <> '[]'::jsonb or (select count(*) from public.mantenimientos) <> 0 or (select count(*) from public.controles_mantenimiento) <> 0 then
    raise exception 'FALLA 8: ve';
  end if;
  perform pg_temp.espera_error(format($q$select public.registrar_mantenimiento(gen_random_uuid(), %L, null, date '2026-11-20', null, 1, null, 'x', null)$q$, (select mosquito1 from r)), 'No tenés permiso', '8a');
  perform pg_temp.espera_error($q$select public.guardar_cotizacion('CLP', 99)$q$, 'No tenés permiso', '8b');
  raise notice 'OK 8: un chofer con usuario no ve ni registra mantenimiento, ni cambia cotizaciones';
end $$;

-- 9. Sin sesión: nada
reset role;
set role anon;
set request.jwt.claim.sub = '';
do $$ begin
  perform pg_temp.espera_error($q$select public.lecturas_km()$q$, 'permission denied', '9a');
  perform pg_temp.espera_error($q$select public.guardar_cotizacion('CLP', 2)$q$, 'permission denied', '9b');
  perform pg_temp.espera_error($q$select count(*) from public.mantenimientos$q$, 'permission denied', '9c');
  raise notice 'OK 9: sin sesión no se lee ni se cambia nada';
end $$;

-- 10. Aislamiento: la otra empresa, con ids reales
reset role;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ begin
  if (select count(*) from public.controles_mantenimiento) <> 0 or (select count(*) from public.mantenimientos) <> 0
     or (select count(*) from public.mantenimientos_fotos) <> 0 or (select count(*) from public.cotizaciones) <> 0 then
    raise exception 'FALLA 10: ve lo nuestro';
  end if;
  perform pg_temp.espera_error(format($q$select public.guardar_control(null, %L, 'Service', 1000, null, null, null)$q$, (select mosquito1 from r)), 'No se encontró la unidad', '10a');
  perform pg_temp.espera_error(format($q$select public.guardar_control(%L, %L, 'Service', 1000, null, null, null)$q$, (select valor from t where cual = 'service'), (select unidad_otra from r)), 'No se encontró el control', '10b');
  perform pg_temp.espera_error(format($q$select public.registrar_mantenimiento(gen_random_uuid(), %L, null, date '2026-11-20', null, 1, null, 'x', null)$q$, (select mosquito1 from r)), 'No se encontró la unidad', '10c');
  -- Con un control nuestro en su unidad
  perform pg_temp.espera_error(format($q$select public.registrar_mantenimiento(gen_random_uuid(), %L, %L, date '2026-11-20', null, 1, null, null, null)$q$, (select unidad_otra from r), (select valor from t where cual = 'service')), 'Ese control no es de esta unidad', '10d');
  -- Reusar el id de nuestro mantenimiento
  perform pg_temp.espera_error(format($q$select public.registrar_mantenimiento('dddddddd-0000-4000-8000-000000000001', %L, null, date '2026-11-20', null, 1, null, 'x', null)$q$, (select unidad_otra from r)), 'No se pudo guardar', '10e');
  perform pg_temp.espera_error($q$select public.anular_mantenimiento('dddddddd-0000-4000-8000-000000000001', 'Ajeno')$q$, 'No se encontró el mantenimiento', '10f');
  perform pg_temp.espera_error(format($q$select public.corregir_km_unidad(%L, 1)$q$, (select mosquito1 from r)), 'No se encontró la unidad', '10g');
  perform pg_temp.espera_error($q$select public.corregir_cotizacion_gasto('eeeeeeee-0000-4000-8000-000000000010', 99)$q$, 'No se encontró el gasto', '10h');
  -- Su cotización de CLP no cambia la nuestra
  perform public.guardar_cotizacion('CLP', 5);
  raise notice 'OK 10: la otra empresa no ve ni toca nuestro mantenimiento, km ni cotizaciones, aun con ids reales';
end $$;
reset role;
do $$ begin
  if (select valor from public.cotizaciones where empresa_id = '00000000-0000-4000-8000-000000000001' and moneda = 'CLP') <> 1.3
     or (select km_actuales from public.unidades where id = (select mosquito1 from r)) <> 412000
     or (select anulado_en from public.mantenimientos where id = 'dddddddd-0000-4000-8000-000000000001') is not null then
    raise exception 'FALLA 10: se tocaron datos ajenos';
  end if;
  -- Auditoría
  if (select count(*) from public.auditoria where tabla = 'mantenimientos') < 3 or (select count(*) from public.auditoria where tabla = 'controles_mantenimiento') < 3 then
    raise exception 'FALLA 11: auditoría';
  end if;
  if exists (select 1 from public.auditoria where tabla = 'mantenimientos' and despues::text like '%base64%') then raise exception 'FALLA 11: foto en auditoría'; end if;
  raise notice 'OK 11: cada empresa con su cotización; todo queda en la auditoría (sin la foto)';
end $$;
