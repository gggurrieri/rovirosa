-- Pruebas del código de viaje por empresa (20270119, V-0001): renumeración sin huecos y en orden,
-- número propio de cada empresa (max + 1, independientes), sin saltos tras un rollback, mismo
-- pedido dos veces sin gastar número, lo que mande el cliente se ignora, el número no se cambia,
-- cargar en otra empresa no traba ni mueve su numeración, aislamiento con ids reales (id, número y
-- número viejo), codigo_viaje(), buscar_viajes con V-12 / v12 / #12, recibos viejos intactos y
-- nuevos con viaje_codigo, el mensaje de guardar_unidad con el código, buscar_viajes por el número
-- de antes, crear_viaje con el id de un viaje ajeno (error genérico), el chofer no carga viajes y
-- el trigger que protege el número corre en todo UPDATE.
-- La concurrencia real (dos sesiones a la vez) y la renumeración con varias empresas están en
-- test/sql/concurrencia_numero.sh y test/sql/renumerar_viajes.sh (las corre test/sql/correr.sh).
-- Base con: stub_supabase.sql → stub_storage.sql → migraciones → seed.sql → reloj fijo.
\set ON_ERROR_STOP 1

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'chofer@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa.com'),
  ('aaaaaaaa-0000-4000-8000-000000000005', 'admin@demo.com')
on conflict do nothing;
insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista') on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol, activo) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'Chofer', 'chofer', true),
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', 'Admin', 'administrativo', true)
on conflict do nothing;

-- Ids reales (como superusuario: RLS no los oculta)
create temp table r as
select '00000000-0000-4000-8000-000000000001'::uuid as empresa_a,
       '00000000-0000-4000-8000-000000000002'::uuid as empresa_b,
       '99999999-7777-4000-8000-0000000000a9'::uuid as unidad_b,
       '99999999-7777-4000-8000-0000000000c9'::uuid as cliente_b,
       '99999999-7777-4000-8000-000000000b12'::uuid as viaje_b12,
       (select id from public.unidades where nombre = 'Mosquito 1') as unidad_a,
       (select id from public.clientes where nombre = 'Colección Ruiz (ficticia)') as ruiz,
       (select v.id from public.vehiculos v join public.clientes c on c.id = v.cliente_id
         where c.nombre <> 'Colección Ruiz (ficticia)' limit 1) as vehiculo_ajeno_a_ruiz,
       (select id from public.viajes where empresa_id = '00000000-0000-4000-8000-000000000001' and numero = 12) as viaje_a12;
grant select on r to anon, authenticated;

insert into public.unidades (id, empresa_id, nombre, tipo, capacidad_autos)
select unidad_b, empresa_b, 'Mosquito ajeno', 'mosquito', 8 from r;
insert into public.clientes (id, empresa_id, nombre) select cliente_b, empresa_b, 'Cliente ajeno' from r;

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
-- Un viaje de un auto nuevo (con chasis) en la unidad dada; devuelve lo que contesta crear_viaje
create function pg_temp.viaje(p_id uuid, p_unidad uuid, p_cliente uuid) returns jsonb language sql as $$
  select public.crear_viaje(p_id, '2026-12-20', null, 'Buenos Aires', 'Rosario', null, 'ARS', p_unidad, null, null,
    jsonb_build_array(jsonb_build_object('cliente_id', p_cliente,
      'vehiculo', jsonb_build_object('marca', 'Audi', 'modelo', 'A4', 'chasis', 'PRUEBA' || substr(replace(p_id::text, '-', ''), 1, 10)),
      'precio_centavos', 100000)))
$$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- 1. Renumeración: cada empresa 1..N sin huecos, en el orden del número viejo, sin repetidos
do $$ begin
  if exists (select 1 from (select numero, row_number() over (partition by empresa_id order by numero) as n from public.viajes) x where numero <> n) then
    raise exception 'FALLA 1a: hay huecos en la numeración de alguna empresa';
  end if;
  if exists (select 1 from (select row_number() over (partition by empresa_id order by numero) as a,
                                   row_number() over (partition by empresa_id order by numero_anterior) as b
                            from public.viajes where numero_anterior is not null) x where a <> b) then
    raise exception 'FALLA 1b: la renumeración no respeta el orden de carga';
  end if;
  if (select count(*) from public.viajes) <> (select count(distinct (empresa_id, numero)) from public.viajes) then
    raise exception 'FALLA 1c: número repetido en una empresa';
  end if;
  if exists (select 1 from public.viajes where numero_anterior is null) then
    raise exception 'FALLA 1d: un viaje existente quedó sin número anterior';
  end if;
  if (select count(*) from public.auditoria where tabla = 'viajes' and motivo = 'Numeración por empresa (V-0001)')
     <> (select count(*) from public.viajes) then
    raise exception 'FALLA 1e: la renumeración no quedó en la auditoría con su motivo';
  end if;
  raise notice 'OK 1: los viajes existentes quedaron 1..N por empresa, en orden, sin repetidos, con el número viejo y en la auditoría';
end $$;

-- 2. Viajes nuevos: max + 1 de cada empresa (independientes: las dos tienen su viaje 1, 2...)
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$
declare v jsonb;
begin
  v := pg_temp.viaje('99999999-7777-4000-8000-000000000001', (select unidad_a from r), (select ruiz from r));
  if (v ->> 'numero')::bigint <> 13 or (v ->> 'duplicado')::boolean then raise exception 'FALLA 2a: %', v; end if;
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$
declare v jsonb; w jsonb;
begin
  v := pg_temp.viaje('99999999-7777-4000-8000-000000000101', (select unidad_b from r), (select cliente_b from r));
  w := pg_temp.viaje('99999999-7777-4000-8000-000000000102', (select unidad_b from r), (select cliente_b from r));
  if (v ->> 'numero')::bigint <> 1 or (w ->> 'numero')::bigint <> 2 then raise exception 'FALLA 2b: % %', v, w; end if;
  raise notice 'OK 2: cada empresa numera aparte (A sigue en 13; B arranca en 1 y sigue en 2)';
end $$;

-- 3. Rollback: un crear_viaje que falla después del INSERT no deja salto
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$
declare v jsonb;
begin
  perform pg_temp.espera_error($q$ select public.crear_viaje('99999999-7777-4000-8000-000000000002', '2026-12-20', null, 'Buenos Aires', 'Rosario',
    null, 'ARS', (select unidad_a from r), null, null,
    jsonb_build_array(jsonb_build_object('cliente_id', (select ruiz from r), 'vehiculo_id', (select vehiculo_ajeno_a_ruiz from r), 'precio_centavos', 1))) $q$,
    'El vehículo no es de ese cliente', '3a');
  if exists (select 1 from public.viajes where id = '99999999-7777-4000-8000-000000000002') then raise exception 'FALLA 3b: quedó el viaje fallido'; end if;
  v := pg_temp.viaje('99999999-7777-4000-8000-000000000003', (select unidad_a from r), (select ruiz from r));
  if (v ->> 'numero')::bigint <> 14 then raise exception 'FALLA 3c: después del rollback tocó el %', v ->> 'numero'; end if;
  raise notice 'OK 3: un viaje que falla después del INSERT no gasta número (el siguiente es el 14)';
end $$;

-- 4. El mismo pedido dos veces: mismo número, duplicado, y no gasta un número
do $$
declare v jsonb; w jsonb;
begin
  v := pg_temp.viaje('99999999-7777-4000-8000-000000000003', (select unidad_a from r), (select ruiz from r));
  if (v ->> 'numero')::bigint <> 14 or not (v ->> 'duplicado')::boolean then raise exception 'FALLA 4a: %', v; end if;
  w := pg_temp.viaje('99999999-7777-4000-8000-000000000004', (select unidad_a from r), (select ruiz from r));
  if (w ->> 'numero')::bigint <> 15 then raise exception 'FALLA 4b: %', w; end if;
  raise notice 'OK 4: el mismo pedido dos veces devuelve el 14 con duplicado y el siguiente es el 15';
end $$;

-- 5. INSERT directo con numero y numero_anterior inventados: la base los ignora
do $$
declare n bigint; a bigint;
begin
  insert into public.viajes (id, fecha_salida, origen, destino, unidad_id, numero, numero_anterior)
  values ('99999999-7777-4000-8000-000000000005', '2026-12-21', 'Córdoba', 'Salta', (select unidad_a from r), 999, 5)
  returning numero, numero_anterior into n, a;
  if n <> 16 or a is not null then raise exception 'FALLA 5: quedó numero % y numero_anterior %', n, a; end if;
  raise notice 'OK 5: un INSERT con numero 999 y numero_anterior 5 queda con el 16 y sin número anterior';
end $$;

-- 6. El número no se cambia; un viaje de otra empresa (id real) no se toca
do $$
declare n int;
begin
  perform pg_temp.espera_error($q$ update public.viajes set numero = 500 where id = '99999999-7777-4000-8000-000000000005' $q$, 'El número de viaje no se cambia', '6a');
  perform pg_temp.espera_error($q$ update public.viajes set numero_anterior = 187 where id = '99999999-7777-4000-8000-000000000005' $q$, 'El número de viaje no se cambia', '6b');
  perform pg_temp.espera_error($q$ update public.viajes set numero_anterior = null where id = (select viaje_a12 from r) $q$, 'El número de viaje no se cambia', '6c');
  update public.viajes set numero = 1, notas = 'intruso' where id = '99999999-7777-4000-8000-000000000101';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALLA 6d: tocó % viajes de otra empresa', n; end if;
  update public.viajes set notas = 'Cambio permitido' where id = '99999999-7777-4000-8000-000000000005';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FALLA 6e: no se pudo cambiar otro dato del viaje'; end if;
  raise notice 'OK 6: numero y numero_anterior no se cambian (las notas sí); el viaje de otra empresa no se toca con su id real';
end $$;

-- 7. Un usuario de A carga con el empresa_id de B: 42501, y la numeración de B no se mueve
do $$ begin
  perform pg_temp.espera_codigo($q$ insert into public.viajes (empresa_id, fecha_salida, origen, destino)
    values ((select empresa_b from r), '2026-12-21', 'X', 'Y') $q$, '42501', '7a');
  perform pg_temp.espera_error($q$ insert into public.viajes (empresa_id, fecha_salida, origen, destino)
    values ((select empresa_b from r), '2026-12-21', 'X', 'Y') $q$, 'No podés cargar viajes de otra empresa', '7b');
end $$;
reset role;
do $$ begin
  if (select max(numero) from public.viajes where empresa_id = '00000000-0000-4000-8000-000000000002') <> 2 then
    raise exception 'FALLA 7c: la numeración de B cambió';
  end if;
  raise notice 'OK 7: cargar un viaje en otra empresa da 42501 y su próximo número sigue igual';
end $$;

-- 8. Aislamiento con ids reales: B tiene un viaje 12 con número viejo 12 (como si viniera de antes)
set session_replication_role = replica;
insert into public.viajes (id, empresa_id, numero, numero_anterior, fecha_salida, origen, destino, unidad_id)
select viaje_b12, empresa_b, 12, 12, '2026-12-22', 'Ajeno', 'Ajeno', unidad_b from r;
set session_replication_role = origin;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$
declare v jsonb;
begin
  if exists (select 1 from public.viajes where id = (select viaje_b12 from r)) then raise exception 'FALLA 8a: A ve el viaje de B por id'; end if;
  if (select array_agg(id) from public.viajes where numero = 12) is distinct from array[(select viaje_a12 from r)] then raise exception 'FALLA 8b: por número'; end if;
  if (select array_agg(id) from public.viajes where numero_anterior = 12) is distinct from array[(select viaje_a12 from r)] then raise exception 'FALLA 8c: por número viejo'; end if;
  -- Lo que hace Buscar: numero o numero_anterior, sin filtrar por empresa (lo hace RLS)
  if (select array_agg(distinct id) from public.viajes where numero = 12 or numero_anterior = 12) is distinct from array[(select viaje_a12 from r)] then
    raise exception 'FALLA 8d: Buscar trae viajes de otra empresa';
  end if;
  v := public.buscar_viajes('{"texto": "V-0012"}');
  if (v ->> 'total')::int <> 1 or (v -> 'filas' -> 0 ->> 'id')::uuid <> (select viaje_a12 from r) then raise exception 'FALLA 8e: %', v; end if;
  raise notice 'OK 8: A no ve el viaje 12 de B ni por id, ni por número, ni por número viejo; buscar_viajes(V-0012) trae solo el suyo';
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
do $$ begin
  if exists (select 1 from public.viajes) then raise exception 'FALLA 8f: el chofer ve viajes'; end if;
end $$;
reset role;

-- 9. codigo_viaje(): 4 cifras con ceros; con más, sin cortar
do $$ begin
  if public.codigo_viaje(1) <> 'V-0001' or public.codigo_viaje(12) <> 'V-0012' or public.codigo_viaje(9999) <> 'V-9999'
     or public.codigo_viaje(10000) <> 'V-10000' or public.codigo_viaje(123456) <> 'V-123456' or public.codigo_viaje(null) is not null then
    raise exception 'FALLA 9: % % % % %', public.codigo_viaje(1), public.codigo_viaje(12), public.codigo_viaje(9999), public.codigo_viaje(10000), public.codigo_viaje(123456);
  end if;
  raise notice 'OK 9: codigo_viaje 1 → V-0001, 12 → V-0012, 9999 → V-9999, 10000 → V-10000, 123456 → V-123456';
end $$;

-- 9b. buscar_viajes: V-12, v12, V-0012, #12, 12 y «Viaje #12» encuentran el 12; V-, abc, 1.2 y diez cifras no
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$
declare t text; v jsonb;
begin
  foreach t in array array['V-12', 'v12', 'V-0012', '#12', '12', 'Viaje #12', ' v - 12 '] loop
    v := public.buscar_viajes(jsonb_build_object('texto', t));
    if (v ->> 'total')::int <> 1 or (v -> 'filas' -> 0 ->> 'numero')::int <> 12 then raise exception 'FALLA 9b: «%» → %', t, v -> 'total'; end if;
  end loop;
  foreach t in array array['V-', 'abc', '1.2', '1234567890'] loop
    v := public.buscar_viajes(jsonb_build_object('texto', t));
    if (v ->> 'total')::int <> 0 then raise exception 'FALLA 9c: «%» trajo %', t, v -> 'total'; end if;
  end loop;
  v := public.buscar_viajes(jsonb_build_object('texto', 'Rosario'));
  if (v ->> 'total')::int = 0 then raise exception 'FALLA 9e: el texto libre dejó de buscar por ciudad'; end if;
  raise notice 'OK 9b: buscar_viajes reconoce V-12, v12, V-0012, #12, 12 y «Viaje #12» (exacto); V-, abc, 1.2 y diez cifras no traen nada';
end $$;
reset role;

-- 10. Recibos: uno emitido antes queda intacto («viaje»: 187); uno nuevo trae viaje_codigo
create temp table pagos_con_aplicacion as
select p.id, row_number() over (order by p.id) as n
from public.pagos p
where p.empresa_id = '00000000-0000-4000-8000-000000000001' and p.anulado_en is null
  and exists (select 1 from public.aplicaciones_pago a where a.pago_id = p.id and a.desaplicado_en is null)
  and not exists (select 1 from public.recibos x where x.pago_id = p.id);
grant select on pagos_con_aplicacion to authenticated;
insert into public.recibos (empresa_id, pago_id, numero, token, detalle)
select '00000000-0000-4000-8000-000000000001', id, 900, repeat('a', 64),
       jsonb_build_object('fecha', '2026-11-20', 'cliente', 'Viejo', 'monto_centavos', 100, 'moneda', 'ARS', 'medio', 'transferencia',
         'aplicaciones', jsonb_build_array(jsonb_build_object('viaje', 187, 'monto_centavos', 100)), 'a_favor_centavos', 0)
from pagos_con_aplicacion where n = 1;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$
declare d jsonb; e jsonb; esperado text;
begin
  d := public.recibo_publico(repeat('a', 64));
  if d -> 'aplicaciones' -> 0 ->> 'viaje' <> '187' or (d -> 'aplicaciones' -> 0) ? 'viaje_codigo' then raise exception 'FALLA 10a: el recibo viejo cambió: %', d; end if;
  e := public.emitir_recibo((select id from pagos_con_aplicacion where n = 2));
  d := public.recibo_publico(e ->> 'token');
  select public.codigo_viaje(v.numero) into esperado
  from public.aplicaciones_pago a join public.items_viaje i on i.id = a.item_id join public.viajes v on v.id = i.viaje_id
  where a.pago_id = (select id from pagos_con_aplicacion where n = 2) and a.desaplicado_en is null
  order by v.numero, a.creado_en limit 1;
  if d -> 'aplicaciones' -> 0 ->> 'viaje_codigo' is distinct from esperado or esperado not like 'V-00__' then
    raise exception 'FALLA 10b: el recibo nuevo trae % (esperaba %)', d -> 'aplicaciones' -> 0, esperado;
  end if;
  raise notice 'OK 10: un recibo emitido antes conserva «viaje: 187» sin código; uno nuevo trae viaje_codigo %', esperado;
end $$;

-- 11. guardar_unidad: el aviso de capacidad nombra el viaje con su código
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$
declare u record; v jsonb;
begin
  -- Un viaje programado de 2 autos en Mosquito 1, y después se intenta achicar la unidad a 1
  v := public.crear_viaje('99999999-7777-4000-8000-000000000011', '2026-12-28', null, 'Buenos Aires', 'Mendoza', null, 'ARS',
    (select unidad_a from r), null, null, jsonb_build_array(
      jsonb_build_object('cliente_id', (select ruiz from r), 'vehiculo', jsonb_build_object('marca', 'BMW', 'modelo', 'M3', 'chasis', 'PRUEBACAPACIDAD01'), 'precio_centavos', 1),
      jsonb_build_object('cliente_id', (select ruiz from r), 'vehiculo', jsonb_build_object('marca', 'BMW', 'modelo', 'M4', 'chasis', 'PRUEBACAPACIDAD02'), 'precio_centavos', 1)));
  select * into u from public.unidades where id = (select unidad_a from r);
  begin
    perform public.guardar_unidad(u.id, u.nombre, u.patente, u.tipo, 1, u.chofer_habitual_id, true);
    raise exception 'FALLA 11: dejó achicar la unidad';
  exception when others then
    if sqlerrm like 'FALLA%' then raise; end if;
    if sqlerrm !~ '^El viaje V-\d{4} lleva \d+ autos: la capacidad no puede ser menor$' then raise exception 'FALLA 11: «%»', sqlerrm; end if;
    raise notice 'OK 11: guardar_unidad avisa con el código: «%» (el nuevo es el %)', sqlerrm, public.codigo_viaje((v ->> 'numero')::bigint);
  end;
end $$;
reset role;

-- 12. buscar_viajes por el número de antes: #187 y 187 sí; V-187 no (V es solo el número actual)
set session_replication_role = replica;
update public.viajes set numero_anterior = 187 where id = (select viaje_a12 from r);
set session_replication_role = origin;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$
declare t text; v jsonb;
begin
  foreach t in array array['#187', '187', 'Viaje #187'] loop
    v := public.buscar_viajes(jsonb_build_object('texto', t));
    if (v ->> 'total')::int <> 1 or (v -> 'filas' -> 0 ->> 'id')::uuid <> (select viaje_a12 from r) then raise exception 'FALLA 12: «%» → %', t, v -> 'total'; end if;
  end loop;
  foreach t in array array['V-187', 'v187', 'V-0187'] loop
    v := public.buscar_viajes(jsonb_build_object('texto', t));
    if (v ->> 'total')::int <> 0 then raise exception 'FALLA 12b: «%» trajo %', t, v -> 'total'; end if;
  end loop;
  raise notice 'OK 12: buscar_viajes encuentra el V-0012 por #187, 187 y «Viaje #187»; V-187 no (solo el número actual)';
end $$;

-- 13. crear_viaje con el id real de un viaje de otra empresa: error genérico, sin nombrar la clave
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  begin
    perform pg_temp.viaje('99999999-7777-4000-8000-000000000101', (select unidad_a from r), (select ruiz from r));
    raise exception 'FALLA 13: no dio error';
  exception when others then
    if sqlerrm like 'FALLA%' then raise; end if;
    if sqlerrm <> 'No pudimos guardar el viaje. Probá de nuevo' then raise exception 'FALLA 13: «%»', sqlerrm; end if;
  end;
  raise notice 'OK 13: crear_viaje con el id de un viaje ajeno dice «No pudimos guardar el viaje. Probá de nuevo» (no nombra la clave)';
end $$;

-- 14. El chofer (sin permiso de edición) no carga viajes, ni en su empresa: lo frena la numeración
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
do $$ begin
  perform pg_temp.espera_error($q$ insert into public.viajes (fecha_salida, origen, destino) values ('2026-12-21', 'X', 'Y') $q$,
    'No tenés permiso para cargar viajes', '14');
  raise notice 'OK 14: el chofer no carga viajes (42501 antes de tomar el bloqueo)';
end $$;
reset role;

-- 15. El número se protege en todo UPDATE (trigger sin lista de columnas)
do $$ begin
  if (select pg_get_triggerdef(oid) from pg_trigger where tgname = 'trg_proteger_numero_viaje') !~ 'BEFORE UPDATE ON public\.viajes' then
    raise exception 'FALLA 15: %', (select pg_get_triggerdef(oid) from pg_trigger where tgname = 'trg_proteger_numero_viaje');
  end if;
  raise notice 'OK 15: trg_proteger_numero_viaje corre en todo UPDATE';
end $$;
