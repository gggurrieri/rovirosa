-- Pruebas del interruptor «El administrativo ve la ganancia» (20270114): apagado por defecto, solo el
-- dueño lo cambia (también por la API directo), queda en la auditoría, el dueño ve siempre, el chofer
-- nunca, y prender el interruptor en una empresa no abre la ganancia de otra (ids reales).
-- Base con: stub_supabase.sql → stub_storage.sql → migraciones → seed.sql → reloj fijo (hoy = 25/11/2026).
\set ON_ERROR_STOP 1

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'chofer@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa.com'),
  ('aaaaaaaa-0000-4000-8000-000000000004', 'admin.otra@empresa.com'),
  ('aaaaaaaa-0000-4000-8000-000000000005', 'admin@demo.com')
on conflict do nothing;
insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista') on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno'),
  ('aaaaaaaa-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'Chofer', 'chofer'),
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno'),
  ('aaaaaaaa-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000002', 'Admin otra', 'administrativo'),
  ('aaaaaaaa-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', 'Admin', 'administrativo')
on conflict do nothing;

-- Ids reales (como superusuario: RLS no los oculta)
create temp table r as
select 'cccccccc-0000-4000-8000-000000000001'::uuid as viaje,
       'cccccccc-0000-4000-8000-0000000000c1'::uuid as cliente,
       'cccccccc-0000-4000-8000-000000000009'::uuid as viaje_otra,
       'cccccccc-0000-4000-8000-0000000000c9'::uuid as cliente_otra;
grant select on r to anon, authenticated;

insert into public.clientes (id, empresa_id, nombre) select cliente, '00000000-0000-4000-8000-000000000001', 'Cliente propio' from r;
insert into public.viajes (id, empresa_id, fecha_salida, origen, destino, estado)
select viaje, '00000000-0000-4000-8000-000000000001', '2026-11-20', 'José C. Paz', 'Córdoba', 'entregado' from r;
insert into public.items_viaje (empresa_id, viaje_id, cliente_id, precio_centavos)
select '00000000-0000-4000-8000-000000000001', viaje, cliente, 100000000 from r;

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

-- 1. Por defecto: apagado en todas las empresas (también las que ya existían)
do $$ begin
  if exists (select 1 from public.empresas where admin_ve_ganancia) then raise exception 'FALLA 1: alguna empresa arrancó prendida'; end if;
  raise notice 'OK 1: el interruptor arranca apagado en todas las empresas';
end $$;

-- 2. Apagado: el administrativo no ve la ganancia (ni pidiendo el id real), el dueño sí
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ begin
  if public.veo_ganancia() then raise exception 'FALLA 2: veo_ganancia del administrativo'; end if;
  if public.ganancia_viajes() <> '[]'::jsonb or public.ganancia_viajes(null, null, (select viaje from r)) <> '[]'::jsonb then
    raise exception 'FALLA 2: el administrativo ve la ganancia';
  end if;
  raise notice 'OK 2: con el interruptor apagado el administrativo no ve la ganancia';
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  if not public.veo_ganancia() or jsonb_array_length(public.ganancia_viajes(null, null, (select viaje from r))) <> 1 then
    raise exception 'FALLA 2b: el dueño no ve la ganancia';
  end if;
  raise notice 'OK 2b: el dueño la ve con el interruptor apagado';
end $$;
reset role;

-- 3. El administrativo no puede prenderlo: ni con la función ni actualizando la tabla por la API
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ begin
  perform pg_temp.espera_error($q$ select public.guardar_admin_ve_ganancia(true) $q$, 'Solo el dueño', '3');
  update public.empresas set admin_ve_ganancia = true;
end $$;
reset role;
do $$ begin
  if (select admin_ve_ganancia from public.empresas where id = '00000000-0000-4000-8000-000000000001') then
    raise exception 'FALLA 3: el administrativo se habilitó solo';
  end if;
  raise notice 'OK 3: el administrativo no puede habilitarse, ni por la API directo';
end $$;

-- 4. El chofer con usuario tampoco: ni lo cambia ni ve nada
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
do $$ begin
  perform pg_temp.espera_error($q$ select public.guardar_admin_ve_ganancia(true) $q$, 'Solo el dueño', '4');
  if public.veo_ganancia() or public.ganancia_viajes() <> '[]'::jsonb then raise exception 'FALLA 4: el chofer ve la ganancia'; end if;
  raise notice 'OK 4: el chofer no cambia el interruptor ni ve la ganancia';
end $$;
reset role;

-- 5. El dueño lo prende: el administrativo ve solo los viajes de su empresa; queda en la auditoría
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform pg_temp.espera_error($q$ select public.guardar_admin_ve_ganancia(null) $q$, 'Elegí si', '5a');
  perform public.guardar_admin_ve_ganancia(true);
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ declare d jsonb; begin
  if not public.veo_ganancia() then raise exception 'FALLA 5: veo_ganancia sigue en false'; end if;
  d := public.ganancia_viajes();
  -- Ve el viaje nuestro (y los del seed, que también son de la empresa 1), ninguno de la otra
  if not exists (select 1 from jsonb_array_elements(d) x where (x ->> 'viaje_id')::uuid = (select viaje from r)) then raise exception 'FALLA 5: no ve su viaje'; end if;
  if exists (select 1 from jsonb_array_elements(d) x join public.viajes v on v.id = (x ->> 'viaje_id')::uuid
              where v.empresa_id <> '00000000-0000-4000-8000-000000000001') then raise exception 'FALLA 5: ve viajes de otra empresa'; end if;
  if public.ganancia_viajes(null, null, (select viaje_otra from r)) <> '[]'::jsonb then raise exception 'FALLA 5: ve el viaje de otra empresa'; end if;
  raise notice 'OK 5: prendido, el administrativo ve la ganancia de su empresa y nada de la otra';
end $$;
reset role;
do $$ begin
  if not exists (select 1 from public.auditoria where tabla = 'empresas'
                  and (antes ->> 'admin_ve_ganancia')::boolean = false and (despues ->> 'admin_ve_ganancia')::boolean = true) then
    raise exception 'FALLA 5b: el cambio no quedó en la auditoría';
  end if;
  raise notice 'OK 5b: el cambio quedó en la auditoría';
end $$;

-- 6. Prenderlo en una empresa no abre la otra
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000004';
do $$ begin
  if public.veo_ganancia() or public.ganancia_viajes() <> '[]'::jsonb then raise exception 'FALLA 6: el administrativo de la otra empresa ve la ganancia'; end if;
  if public.ganancia_viajes(null, null, (select viaje from r)) <> '[]'::jsonb then raise exception 'FALLA 6: ve nuestro viaje con el id real'; end if;
  raise notice 'OK 6: el interruptor de una empresa no habilita al administrativo de otra';
end $$;
-- El dueño de la otra empresa prende el suyo: su administrativo ve solo lo suyo
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
select public.guardar_admin_ve_ganancia(true);
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000004';
do $$ declare d jsonb; begin
  d := public.ganancia_viajes();
  if jsonb_array_length(d) <> 1 or (d -> 0 ->> 'viaje_id')::uuid <> (select viaje_otra from r) then raise exception 'FALLA 6b: %', d; end if;
  raise notice 'OK 6b: cada empresa con su interruptor y sus viajes';
end $$;
reset role;

-- 7. El dueño lo apaga: el administrativo deja de ver al instante
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select public.guardar_admin_ve_ganancia(false);
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ begin
  if public.veo_ganancia() or public.ganancia_viajes() <> '[]'::jsonb then raise exception 'FALLA 7: sigue viendo'; end if;
  raise notice 'OK 7: apagado de nuevo, el administrativo deja de ver la ganancia';
end $$;
reset role;

-- 8. Un administrativo dado de baja no ve aunque esté prendido
update public.empresas set admin_ve_ganancia = true where id = '00000000-0000-4000-8000-000000000001';
update public.perfiles set activo = false where user_id = 'aaaaaaaa-0000-4000-8000-000000000005';
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ begin
  if public.veo_ganancia() or public.ganancia_viajes() <> '[]'::jsonb then raise exception 'FALLA 8: un usuario dado de baja ve la ganancia'; end if;
  raise notice 'OK 8: un administrativo dado de baja no ve la ganancia';
end $$;
reset role;

-- 8b. Un dueño pasado a administrativo pierde la vista al instante (interruptor apagado); con filtros de fecha tampoco
update public.perfiles set activo = true where user_id = 'aaaaaaaa-0000-4000-8000-000000000005';
update public.empresas set admin_ve_ganancia = false where id = '00000000-0000-4000-8000-000000000001';
insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-000000000006', 'socio@demo.com') on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol) values
  ('aaaaaaaa-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000001', 'Socio', 'dueno') on conflict do nothing;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000006';
do $$ begin
  if not public.veo_ganancia() then raise exception 'FALLA 8b: el socio dueño no ve'; end if;
end $$;
reset role;
update public.perfiles set rol = 'administrativo' where user_id = 'aaaaaaaa-0000-4000-8000-000000000006';
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000006';
do $$ begin
  if public.veo_ganancia() or public.ganancia_viajes() <> '[]'::jsonb
     or public.ganancia_viajes('2026-11-01', '2026-11-30') <> '[]'::jsonb then
    raise exception 'FALLA 8b: el dueño pasado a administrativo sigue viendo';
  end if;
  raise notice 'OK 8b: un dueño pasado a administrativo deja de ver la ganancia (también con filtro de fechas)';
end $$;
reset role;

-- 9. Sin sesión
set role anon;
set request.jwt.claim.sub = '';
do $$ begin
  perform pg_temp.espera_error($q$ select public.veo_ganancia() $q$, 'permission denied', '9a');
  perform pg_temp.espera_error($q$ select public.guardar_admin_ve_ganancia(true) $q$, 'permission denied', '9b');
  raise notice 'OK 9: sin sesión no se consulta ni se cambia';
end $$;
reset role;
