-- Pruebas de costos fijos: alta, cambio de monto con historia (los meses pasados no cambian),
-- corrección del mismo mes, baja, anulación, validaciones, permisos por rol y aislamiento.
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
select 'b76b4d15-f492-5f03-a9f7-1cd35af0fb9a'::uuid as mosquito1,
       'eeeeeeee-0000-4000-8000-000000000009'::uuid as unidad_otra;
grant select on r to anon, authenticated;
insert into public.unidades (id, empresa_id, nombre, tipo, capacidad_autos)
select unidad_otra, '00000000-0000-4000-8000-000000000002', 'Camión ajeno', 'mosquito', 3 from r;

create temp table ids (caso text primary key, id uuid);
grant all on ids to anon, authenticated;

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

-- 1. El dueño carga el seguro de una unidad (mensual) y el contador de toda la empresa (anual, en dólares)
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ declare s uuid; c uuid; begin
  s := public.guardar_costo_fijo('  Seguro   Mosquito ', (select mosquito1 from r), 45000000, 'ARS', 'mensual', '2026-09-15');
  c := public.guardar_costo_fijo('Contador', null, 120000, 'USD', 'anual', '2026-11-01');
  insert into ids values ('seguro', s), ('contador', c);
  if (select nombre || '|' || desde || '|' || coalesce(hasta::text, '-') from public.costos_fijos where id = s) <> 'Seguro Mosquito|2026-09-01|-' then
    raise exception 'FALLA 1: %', (select to_jsonb(x) from public.costos_fijos x where id = s);
  end if;
  if (select unidad_id is null and moneda = 'USD' and frecuencia = 'anual' from public.costos_fijos where id = c) is not true then
    raise exception 'FALLA 1: contador';
  end if;
  raise notice 'OK 1: alta de un costo por unidad y otro de la empresa (en dólares, anual); el mes se lleva al día 1';
end $$;

-- 2. Validaciones
do $$ begin
  perform pg_temp.espera_error($q$ select public.guardar_costo_fijo('x', null, 100, 'ARS', 'mensual', '2026-11-01') $q$, 'Escribí qué es', '2a');
  perform pg_temp.espera_error($q$ select public.guardar_costo_fijo('GPS', null, 0, 'ARS', 'mensual', '2026-11-01') $q$, 'Revisá el monto', '2b');
  perform pg_temp.espera_error($q$ select public.guardar_costo_fijo('GPS', null, 100, 'EUR', 'mensual', '2026-11-01') $q$, 'La moneda tiene que ser', '2c');
  perform pg_temp.espera_error($q$ select public.guardar_costo_fijo('GPS', null, 100, 'ARS', 'semanal', '2026-11-01') $q$, 'Elegí si se paga', '2d');
  perform pg_temp.espera_error($q$ select public.guardar_costo_fijo('GPS', null, 100, 'ARS', 'mensual', null) $q$, 'Elegí el mes', '2e');
  perform pg_temp.espera_error($q$ select public.guardar_costo_fijo('GPS', null, 100, 'ARS', 'mensual', '1999-01-01') $q$, 'Revisá el mes', '2f');
  perform pg_temp.espera_error($q$ select public.guardar_costo_fijo('GPS', (select unidad_otra from r), 100, 'ARS', 'mensual', '2026-11-01') $q$, 'No se encontró la unidad', '2g');
  raise notice 'OK 2: nombre, monto, moneda, frecuencia, mes y unidad ajena se rechazan';
end $$;

-- 3. Cambiar el monto desde diciembre: septiembre a noviembre quedan con el monto viejo
do $$ declare n uuid; begin
  n := public.cambiar_monto_costo_fijo((select id from ids where caso = 'seguro'), 52000000, '2026-12-01');
  insert into ids values ('seguro_dic', n);
  if (select hasta from public.costos_fijos where id = (select id from ids where caso = 'seguro')) <> '2026-11-01'
     or (select monto_centavos || '|' || desde || '|' || anterior_id from public.costos_fijos where id = n)
        <> '52000000|2026-12-01|' || (select id from ids where caso = 'seguro') then
    raise exception 'FALLA 3: %', (select jsonb_agg(to_jsonb(x)) from public.costos_fijos x where nombre = 'Seguro Mosquito');
  end if;
  perform pg_temp.espera_error(format($q$ select public.cambiar_monto_costo_fijo(%L, 1, '2027-01-01') $q$, (select id from ids where caso = 'seguro')),
    'Ese costo ya tiene un último mes', '3b');
  perform pg_temp.espera_error(format($q$ select public.cambiar_monto_costo_fijo(%L, 1, '2026-10-01') $q$, n),
    'El nuevo monto no puede empezar antes', '3c');
  raise notice 'OK 3: cambiar el monto cierra el tramo anterior en noviembre y abre otro desde diciembre';
end $$;

-- 4. Mismo mes de inicio = corrección (no abre tramo nuevo)
do $$ declare n uuid; begin
  n := public.cambiar_monto_costo_fijo((select id from ids where caso = 'contador'), 130000, '2026-11-20');
  if n <> (select id from ids where caso = 'contador') or (select monto_centavos from public.costos_fijos where id = n) <> 130000
     or (select count(*) from public.costos_fijos where nombre = 'Contador') <> 1 then
    raise exception 'FALLA 4';
  end if;
  raise notice 'OK 4: cambiar el monto en el mismo mes en que arrancó lo corrige';
end $$;
reset role;

-- 5. Administración da de baja; validaciones de la baja
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ begin
  perform pg_temp.espera_error(format($q$ select public.dar_de_baja_costo_fijo(%L, '2026-10-01') $q$, (select id from ids where caso = 'contador')),
    'El último mes no puede ser anterior', '5a');
  perform public.dar_de_baja_costo_fijo((select id from ids where caso = 'contador'), '2027-02-10');
  if (select hasta from public.costos_fijos where id = (select id from ids where caso = 'contador')) <> '2027-02-01' then raise exception 'FALLA 5'; end if;
  perform pg_temp.espera_error(format($q$ select public.dar_de_baja_costo_fijo(%L, '2027-03-01') $q$, (select id from ids where caso = 'contador')),
    'Ese costo ya estaba dado de baja', '5b');
  raise notice 'OK 5: administración da de baja (cuenta hasta ese mes); no antes del inicio ni dos veces';
end $$;

-- 6. Anular el tramo nuevo devuelve el anterior a vigente; el viejo no se anula si tiene uno más nuevo
do $$ begin
  perform pg_temp.espera_error(format($q$ select public.anular_costo_fijo(%L, 'x') $q$, (select id from ids where caso = 'seguro_dic')), 'Escribí el motivo', '6a');
  perform pg_temp.espera_error(format($q$ select public.anular_costo_fijo(%L, 'Error de carga') $q$, (select id from ids where caso = 'seguro')),
    'Ese monto ya tiene uno más nuevo', '6b');
  perform public.anular_costo_fijo((select id from ids where caso = 'seguro_dic'), 'El aumento era de otra póliza');
  if (select hasta from public.costos_fijos where id = (select id from ids where caso = 'seguro')) is not null then raise exception 'FALLA 6: no volvió a vigente'; end if;
  perform pg_temp.espera_error(format($q$ select public.anular_costo_fijo(%L, 'Otra vez') $q$, (select id from ids where caso = 'seguro_dic')),
    'No se encontró el costo', '6c');
  raise notice 'OK 6: anular el aumento deja vigente el monto anterior; con motivo y una sola vez';
end $$;

-- 7. Nadie escribe la tabla a mano
do $$ begin
  perform pg_temp.espera_error($q$ insert into public.costos_fijos (nombre, monto_centavos, desde) values ('GPS', 100, '2026-11-01') $q$, 'permission denied', '7a');
  perform pg_temp.espera_error($q$ update public.costos_fijos set monto_centavos = 1 $q$, 'permission denied', '7b');
  perform pg_temp.espera_error($q$ delete from public.costos_fijos $q$, 'permission denied', '7c');
  raise notice 'OK 7: los costos no se insertan, cambian ni borran a mano';
end $$;
reset role;

-- 8. El chofer no carga ni ve costos
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
do $$ begin
  perform pg_temp.espera_error($q$ select public.guardar_costo_fijo('GPS', null, 100, 'ARS', 'mensual', '2026-11-01') $q$, 'Solo el dueño o administración', '8a');
  perform pg_temp.espera_error(format($q$ select public.dar_de_baja_costo_fijo(%L, '2026-12-01') $q$, (select id from ids where caso = 'seguro')), 'Solo el dueño o administración', '8b');
  perform pg_temp.espera_error(format($q$ select public.cambiar_monto_costo_fijo(%L, 1, '2027-01-01') $q$, (select id from ids where caso = 'seguro')), 'Solo el dueño o administración', '8c');
  perform pg_temp.espera_error(format($q$ select public.anular_costo_fijo(%L, 'Chofer') $q$, (select id from ids where caso = 'seguro')), 'Solo el dueño o administración', '8d');
  if (select count(*) from public.costos_fijos) <> 0 then raise exception 'FALLA 8: el chofer ve costos'; end if;
  raise notice 'OK 8: el chofer no carga, cambia, da de baja, anula ni ve costos fijos';
end $$;
reset role;

-- 9. Otra empresa: no ve, no cambia ni anula los nuestros (con ids reales)
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ begin
  if (select count(*) from public.costos_fijos) <> 0 then raise exception 'FALLA 9: ve costos ajenos'; end if;
  perform pg_temp.espera_error(format($q$ select public.cambiar_monto_costo_fijo(%L, 1, '2027-01-01') $q$, (select id from ids where caso = 'seguro')), 'No se encontró el costo', '9a');
  perform pg_temp.espera_error(format($q$ select public.dar_de_baja_costo_fijo(%L, '2027-01-01') $q$, (select id from ids where caso = 'seguro')), 'No se encontró el costo', '9b');
  perform pg_temp.espera_error(format($q$ select public.anular_costo_fijo(%L, 'Ajeno') $q$, (select id from ids where caso = 'seguro')), 'No se encontró el costo', '9c');
  perform pg_temp.espera_error($q$ select public.guardar_costo_fijo('Seguro', (select mosquito1 from r), 100, 'ARS', 'mensual', '2026-11-01') $q$, 'No se encontró la unidad', '9d');
  perform public.guardar_costo_fijo('Seguro propio', (select unidad_otra from r), 100, 'ARS', 'mensual', '2026-11-01');
  if (select count(*) from public.costos_fijos) <> 1 then raise exception 'FALLA 9: no ve el suyo'; end if;
  raise notice 'OK 9: otra empresa no ve ni toca nuestros costos ni usa nuestras unidades; los suyos sí';
end $$;
reset role;

-- 10. Auditoría y blindaje fuera de la app
do $$ begin
  if (select count(*) from public.auditoria where tabla = 'costos_fijos') < 6 then raise exception 'FALLA 10: auditoría'; end if;
  perform pg_temp.espera_error($q$ delete from public.costos_fijos where nombre = 'Contador' $q$, 'Un costo fijo no se borra', '10a');
  perform pg_temp.espera_error($q$ update public.costos_fijos set unidad_id = (select unidad_otra from r) where nombre = 'Contador' $q$, 'La unidad no es de esta empresa', '10b');
  perform pg_temp.espera_error($q$ update public.costos_fijos set desde = '2026-01-01' where nombre = 'Contador' $q$, 'Empresa, moneda, frecuencia y mes de inicio', '10c');
  perform pg_temp.espera_error($q$ insert into public.costos_fijos (empresa_id, nombre, monto_centavos, desde) values ('00000000-0000-4000-8000-000000000001', 'GPS', 100, '2026-11-05') $q$, 'new row for relation', '10d');
  raise notice 'OK 10: todo queda en la auditoría; no se borra, no cruza de empresa y el mes es siempre el día 1';
end $$;

-- 11. Sin sesión no se llama a ninguna función
set role anon;
do $$ begin
  perform pg_temp.espera_error($q$ select public.guardar_costo_fijo('GPS', null, 100, 'ARS', 'mensual', '2026-11-01') $q$, 'permission denied', '11a');
  perform pg_temp.espera_error(format($q$ select public.cambiar_monto_costo_fijo(%L, 1, '2027-01-01') $q$, (select id from ids where caso = 'seguro')), 'permission denied', '11b');
  perform pg_temp.espera_error(format($q$ select public.dar_de_baja_costo_fijo(%L, '2027-01-01') $q$, (select id from ids where caso = 'seguro')), 'permission denied', '11c');
  perform pg_temp.espera_error(format($q$ select public.anular_costo_fijo(%L, 'Anónimo') $q$, (select id from ids where caso = 'seguro')), 'permission denied', '11d');
  perform pg_temp.espera_error($q$ select * from public.costos_fijos $q$, 'permission denied', '11e');
  raise notice 'OK 11: sin sesión no se ve ni se toca nada';
end $$;
reset role;

-- 12. Anular un aumento que ya estaba dado de baja: el anterior cubre esos meses y queda dado de baja igual
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ declare a uuid; b uuid; begin
  a := public.guardar_costo_fijo('GPS', null, 1000000, 'ARS', 'mensual', '2026-09-01');
  b := public.cambiar_monto_costo_fijo(a, 1200000, '2026-12-01');
  perform public.dar_de_baja_costo_fijo(b, '2027-01-01');
  perform public.anular_costo_fijo(b, 'El aumento no era');
  if (select hasta from public.costos_fijos where id = a) is distinct from '2027-01-01'::date then
    raise exception 'FALLA 12: el anterior quedó %', (select hasta from public.costos_fijos where id = a);
  end if;
  raise notice 'OK 12: anular un aumento dado de baja no revive el costo para siempre';
end $$;
reset role;

-- 13. Un costo anulado no se cambia ni fuera de la app
do $$ begin
  perform pg_temp.espera_error($q$ update public.costos_fijos set anulado_en = null, anulado_motivo = null where anulado_en is not null $q$, 'Un costo anulado no se cambia', '13');
  raise notice 'OK 13: un costo anulado queda como está';
end $$;
