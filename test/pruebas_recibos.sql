-- Pruebas del recibo de pago: numeración por empresa sin huecos, mismo recibo si se pide dos veces,
-- link público con lo justo, pago anulado, permisos por rol y aislamiento entre empresas.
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
select 'dddddddd-0000-4000-8000-000000000001'::uuid as viaje,
       'dddddddd-0000-4000-8000-0000000000c1'::uuid as cliente,
       'dddddddd-0000-4000-8000-0000000000a1'::uuid as auto1,
       'dddddddd-0000-4000-8000-0000000000a2'::uuid as auto2,
       'dddddddd-0000-4000-8000-0000000000b1'::uuid as pago,      -- $ 1.500.000: 1.000.000 + 400.000 aplicados, 100.000 a favor
       'dddddddd-0000-4000-8000-0000000000b2'::uuid as pago2,     -- $ 200.000 sin aplicar
       'dddddddd-0000-4000-8000-0000000000b3'::uuid as anulado,
       'dddddddd-0000-4000-8000-0000000000c9'::uuid as cliente_otra,
       'dddddddd-0000-4000-8000-0000000000b9'::uuid as pago_otra;
grant select on r to anon, authenticated;

insert into public.clientes (id, empresa_id, nombre) select cliente, '00000000-0000-4000-8000-000000000001', 'Cliente recibo' from r;
insert into public.viajes (id, empresa_id, fecha_salida, origen, destino, estado)
select viaje, '00000000-0000-4000-8000-000000000001', '2026-11-20', 'José C. Paz', 'Córdoba', 'entregado' from r;
insert into public.items_viaje (id, empresa_id, viaje_id, cliente_id, precio_centavos)
select x.id, '00000000-0000-4000-8000-000000000001', r.viaje, r.cliente, x.precio
from r, lateral (values (r.auto1, 100000000::bigint), (r.auto2, 60000000)) as x(id, precio);
insert into public.pagos (id, empresa_id, cliente_id, monto_centavos, medio, fecha, notas, titular)
select x.id, '00000000-0000-4000-8000-000000000001', r.cliente, x.monto, 'efectivo', '2026-11-24', 'Nota interna', 'Titular secreto'
from r, lateral (values (r.pago, 150000000::bigint), (r.pago2, 20000000), (r.anulado, 5000000)) as x(id, monto);
insert into public.aplicaciones_pago (empresa_id, pago_id, item_id, monto_centavos)
select '00000000-0000-4000-8000-000000000001', pago, x.item, x.monto from r, lateral (values (r.auto1, 100000000::bigint), (r.auto2, 40000000)) as x(item, monto);
update public.pagos set anulado_en = now(), anulado_motivo = 'Error de carga' where id = (select anulado from r);

-- La otra empresa: un pago propio
insert into public.clientes (id, empresa_id, nombre) select cliente_otra, '00000000-0000-4000-8000-000000000002', 'Cliente ajeno' from r;
insert into public.pagos (id, empresa_id, cliente_id, monto_centavos) select pago_otra, '00000000-0000-4000-8000-000000000002', cliente_otra, 777700 from r;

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
create temp table tokens (caso text, token text);
grant all on tokens to anon, authenticated;

-- 1. El dueño emite: N° 1; pedirlo de nuevo devuelve el mismo; el siguiente pago es el N° 2
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ declare a jsonb; b jsonb; c jsonb; begin
  a := public.emitir_recibo((select pago from r));
  b := public.emitir_recibo((select pago from r));
  if (a ->> 'numero')::int <> 1 or a <> b or a ->> 'token' !~ '^[0-9a-f]{64}$' then raise exception 'FALLA 1: % / %', a, b; end if;
  insert into tokens values ('pago', a ->> 'token');
  raise notice 'OK 1: el primer recibo es el N° 1 y pedirlo otra vez devuelve el mismo (mismo link)';
end $$;
reset role;

-- 2. Administración emite el siguiente: N° 2
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ declare a jsonb; begin
  a := public.emitir_recibo((select pago2 from r));
  if (a ->> 'numero')::int <> 2 then raise exception 'FALLA 2: %', a; end if;
  insert into tokens values ('pago2', a ->> 'token');
  if (select count(*) from public.recibos) <> 2 then raise exception 'FALLA 2: administración no ve los recibos'; end if;
  raise notice 'OK 2: administración emite el N° 2 y ve los recibos de su empresa';
end $$;

-- 3. Pago anulado: no se le hace recibo nuevo; pago inexistente o de otra empresa: no existe
do $$ begin
  perform pg_temp.espera_error($q$ select public.emitir_recibo((select anulado from r)) $q$, 'El pago está anulado', '3a');
  perform pg_temp.espera_error($q$ select public.emitir_recibo((select pago_otra from r)) $q$, 'No existe ese pago', '3b');
  perform pg_temp.espera_error($q$ select public.emitir_recibo(gen_random_uuid()) $q$, 'No existe ese pago', '3c');
  raise notice 'OK 3: sin recibo para un pago anulado, inexistente o de otra empresa (con su id real)';
end $$;

-- 4. Nadie escribe la tabla a mano
do $$ begin
  perform pg_temp.espera_error($q$ insert into public.recibos (pago_id, numero, token) values ((select anulado from r), 99, repeat('a', 64)) $q$, 'permission denied', '4a');
  perform pg_temp.espera_error($q$ update public.recibos set numero = 7 $q$, 'permission denied', '4b');
  perform pg_temp.espera_error($q$ delete from public.recibos $q$, 'permission denied', '4c');
  raise notice 'OK 4: los recibos no se insertan, cambian ni borran a mano';
end $$;
reset role;

-- 5. Sin sesión, con el link: lo justo para el PDF (sin notas, titular ni ids)
set role anon;
set request.jwt.claim.sub = '';
do $$ declare d jsonb; begin
  d := public.recibo_publico((select token from tokens where caso = 'pago'));
  if (d ->> 'numero')::int <> 1 or d ->> 'cliente' <> 'Cliente recibo' or (d ->> 'monto_centavos')::bigint <> 150000000
     or d ->> 'medio' <> 'efectivo' or (d ->> 'anulado')::boolean or d ->> 'fecha' <> '2026-11-24'
     or jsonb_array_length(d -> 'aplicaciones') <> 2 or (d ->> 'a_favor_centavos')::bigint <> 10000000 then
    raise exception 'FALLA 5: %', d;
  end if;
  if d -> 'aplicaciones' -> 0 ->> 'origen' <> 'José C. Paz' then raise exception 'FALLA 5: viaje entregado sin recorrido %', d; end if;
  if d::text ~ 'Nota interna|Titular secreto|pago_id|cliente_id' then raise exception 'FALLA 5: muestra de más %', d; end if;
  if public.recibo_publico(repeat('0', 64)) is not null or public.recibo_publico('x') is not null then raise exception 'FALLA 5: token inventado'; end if;
  perform pg_temp.espera_error($q$ select public.emitir_recibo((select pago from r)) $q$, 'permission denied', '5b');
  perform pg_temp.espera_error($q$ select * from public.recibos $q$, 'permission denied', '5c');
  raise notice 'OK 5: el link muestra empresa, cliente, monto, medio, a qué viajes se aplicó y lo que quedó a favor; nada interno';
end $$;
reset role;

-- 6. Si el pago se anula después, el link sigue y dice anulado (sin saldo a favor)
update public.pagos set anulado_en = now(), anulado_motivo = 'Cheque rechazado' where id = (select pago2 from r);
set role anon;
do $$ declare d jsonb; begin
  d := public.recibo_publico((select token from tokens where caso = 'pago2'));
  if not (d ->> 'anulado')::boolean or (d ->> 'a_favor_centavos')::bigint <> 0 then raise exception 'FALLA 6: %', d; end if;
  raise notice 'OK 6: anulado el pago, el recibo sigue y sale ANULADO';
end $$;
reset role;

-- 7. El chofer no emite ni ve recibos
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
do $$ begin
  perform pg_temp.espera_error($q$ select public.emitir_recibo((select pago from r)) $q$, 'Solo el dueño o administración', '7a');
  if (select count(*) from public.recibos) <> 0 then raise exception 'FALLA 7: el chofer ve recibos'; end if;
  raise notice 'OK 7: el chofer no emite ni ve recibos';
end $$;
reset role;

-- 8. La otra empresa empieza su propia numeración en 1 y no ve los nuestros
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ declare a jsonb; begin
  if (select count(*) from public.recibos) <> 0 then raise exception 'FALLA 8: ve recibos ajenos'; end if;
  a := public.emitir_recibo((select pago_otra from r));
  if (a ->> 'numero')::int <> 1 then raise exception 'FALLA 8: %', a; end if;
  raise notice 'OK 8: la otra empresa numera desde 1 y no ve nuestros recibos';
end $$;
reset role;

-- 9. Auditoría sin el token, y el blindaje vale también fuera de la app
do $$ begin
  if (select count(*) from public.auditoria where tabla = 'recibos') <> 3 then raise exception 'FALLA 9: auditoría'; end if;
  if exists (select 1 from public.auditoria where tabla = 'recibos' and despues ? 'token') then raise exception 'FALLA 9: token en auditoría'; end if;
  perform pg_temp.espera_error($q$ update public.recibos set numero = 5 where numero = 1 and empresa_id = '00000000-0000-4000-8000-000000000001' $q$, 'Un recibo emitido no se cambia', '9b');
  perform pg_temp.espera_error($q$ insert into public.recibos (empresa_id, pago_id, numero, token, detalle) values ('00000000-0000-4000-8000-000000000002', (select anulado from r), 2, repeat('b', 64), '{}') $q$, 'El pago no es de esta empresa', '9c');
  perform pg_temp.espera_error($q$ delete from public.recibos where numero = 1 $q$, 'Un recibo emitido no se borra', '9d');
  raise notice 'OK 9: la auditoría registra cada recibo sin su link, y nadie lo cambia, borra ni cruza de empresa';
end $$;

-- 10. El recibo es una foto fija: aplicar después lo que quedaba a favor no cambia el documento
insert into public.aplicaciones_pago (empresa_id, pago_id, item_id, monto_centavos)
select '00000000-0000-4000-8000-000000000001', pago, auto2, 10000000 from r;
set role anon;
do $$ declare d jsonb; begin
  d := public.recibo_publico((select token from tokens where caso = 'pago'));
  if jsonb_array_length(d -> 'aplicaciones') <> 2 or (d ->> 'a_favor_centavos')::bigint <> 10000000 then raise exception 'FALLA 10: %', d; end if;
  raise notice 'OK 10: el recibo emitido no cambia aunque después se apliquen montos';
end $$;
reset role;

-- 11. Seña de un viaje que todavía no se entregó: el link no muestra origen ni destino
insert into public.viajes (id, empresa_id, fecha_salida, origen, destino, estado)
values ('dddddddd-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', '2026-12-20', 'Pilar', 'Mendoza', 'programado');
insert into public.items_viaje (id, empresa_id, viaje_id, cliente_id, precio_centavos)
select 'dddddddd-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000002', cliente, 50000000 from r;
insert into public.pagos (id, empresa_id, cliente_id, monto_centavos, medio, fecha)
select 'dddddddd-0000-4000-8000-0000000000b4', '00000000-0000-4000-8000-000000000001', cliente, 10000000, 'transferencia', '2026-11-25' from r;
insert into public.aplicaciones_pago (empresa_id, pago_id, item_id, monto_centavos)
values ('00000000-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-0000000000b4', 'dddddddd-0000-4000-8000-0000000000a3', 10000000);
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ declare a jsonb; d jsonb; begin
  a := public.emitir_recibo('dddddddd-0000-4000-8000-0000000000b4');
  d := public.recibo_publico(a ->> 'token');
  if d -> 'aplicaciones' -> 0 ->> 'origen' is not null or d -> 'aplicaciones' -> 0 ->> 'destino' is not null
     or d::text ~ 'Pilar|Mendoza' or (d -> 'aplicaciones' -> 0 ->> 'viaje') is null then
    raise exception 'FALLA 11: %', d;
  end if;
  raise notice 'OK 11: de un viaje sin entregar, el recibo no muestra el recorrido';
end $$;
reset role;

-- 12. La base no deja aplicar un pago a un auto de otro cliente (el recibo lo listaría)
insert into public.clientes (id, empresa_id, nombre) values ('dddddddd-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-000000000001', 'Otro cliente');
insert into public.pagos (id, empresa_id, cliente_id, monto_centavos)
values ('dddddddd-0000-4000-8000-0000000000b5', '00000000-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-0000000000c2', 1000000);
do $$ begin
  perform pg_temp.espera_error($q$ insert into public.aplicaciones_pago (empresa_id, pago_id, item_id, monto_centavos)
    values ('00000000-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-0000000000b5', (select auto2 from r), 100000) $q$,
    'El pago es de otro cliente', '12');
  raise notice 'OK 12: un pago no se aplica a autos de otro cliente';
end $$;
