-- Pruebas de avisos a los usuarios y de la seguridad del backoffice: Face ID reciente para
-- cambiar, motivo en el interruptor general, avisos por empresa o para todas, con fechas, que
-- se terminan sin borrarse y que nadie lee directo.
-- Base con: stub_supabase.sql → migraciones → seed → reloj fijo.
\set ON_ERROR_STOP 1
select format('{"sub": "aaaaaaaa-0000-4000-8000-000000000009", "amr": [{"method": "passkey", "timestamp": %s}]}', extract(epoch from now())::bigint) as soporte_llave \gset
select format('{"sub": "aaaaaaaa-0000-4000-8000-000000000009", "amr": [{"method": "passkey", "timestamp": %s}]}', extract(epoch from now())::bigint - 16 * 60) as soporte_viejo \gset

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa.com'),
  ('aaaaaaaa-0000-4000-8000-000000000009', 'plataforma@trakroad.com')
on conflict do nothing;
insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista') on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol, activo) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000009', '00000000-0000-4000-8000-000000000001', 'Soporte', 'dueno', true)
on conflict do nothing;
insert into public.admins_plataforma (user_id) values ('aaaaaaaa-0000-4000-8000-000000000009');

set role authenticated;

-- 1. Face ID de hace más de 15 minutos: mira, pero no cambia nada
set request.jwt.claims = :'soporte_viejo';
do $$ begin
  if public.funciones_plataforma() is null then raise exception 'FALLA 1: con Face ID viejo no ve el backoffice'; end if;
  if public.soporte_con_llave_reciente() then raise exception 'FALLA 1: Face ID viejo cuenta como reciente'; end if;
  begin
    perform public.cambiar_funcion('00000000-0000-4000-8000-000000000002', 'gastos', false);
    raise exception 'FALLA 1: cambia con Face ID viejo';
  exception when sqlstate '28000' then null; end;
  begin
    perform public.crear_aviso(null, 'Hola a todos', 'info', now(), now() + interval '1 day');
    raise exception 'FALLA 1: publica un aviso con Face ID viejo';
  exception when sqlstate '28000' then null; end;
  raise notice 'OK 1: con Face ID de hace más de 15 minutos mira pero no cambia';
end $$;

-- 2. Interruptor general: pide motivo y lo guarda
set request.jwt.claims = :'soporte_llave';
do $$ begin
  begin
    perform public.cambiar_funcion(null, 'gastos', false);
    raise exception 'FALLA 2: apaga para todas sin motivo';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.cambiar_funcion(null, 'gastos', false, '  ok ');
    raise exception 'FALLA 2: acepta un motivo de 2 letras';
  exception when sqlstate '22023' then null; end;
  perform public.cambiar_funcion(null, 'gastos', false, 'Falla en la carga de tickets');
  perform public.cambiar_funcion(null, 'gastos', true, 'Arreglado');
  -- Por empresa, el motivo es opcional
  perform public.cambiar_funcion('00000000-0000-4000-8000-000000000002', 'gastos', true);
  if not exists (select 1 from jsonb_array_elements(public.funciones_plataforma() -> 'cambios') c
                 where c ->> 'motivo' = 'Falla en la carga de tickets' and c ->> 'empresa' is null) then
    raise exception 'FALLA 2: el motivo no queda en los cambios: %', public.funciones_plataforma() -> 'cambios';
  end if;
  if not (public.funciones_plataforma() -> 'empresas' -> 0 ? 'fotos_obligatorias') then
    raise exception 'FALLA 2: el backoffice no sabe si la empresa pide fotos obligatorias';
  end if;
  raise notice 'OK 2: el interruptor general pide motivo y queda en la auditoría';
end $$;

-- 3. Avisos: para todas y para una empresa, con fechas
do $$
declare v uuid;
begin
  perform public.crear_aviso(null, 'El sábado de 22 a 23 h TrakRoad no va a andar', 'advertencia', now() - interval '1 hour', now() + interval '1 day');
  perform public.crear_aviso('00000000-0000-4000-8000-000000000002', 'Solo para Otra transportista', 'urgente', now() - interval '1 hour', now() + interval '1 day');
  perform public.crear_aviso(null, 'Todavía no empezó', 'info', now() + interval '2 days', now() + interval '3 days');
  if jsonb_array_length(public.avisos_plataforma()) <> 3 then raise exception 'FALLA 3: soporte no ve los 3 avisos'; end if;
  -- Validaciones
  begin perform public.crear_aviso(null, 'ab', 'info', now(), now() + interval '1 day'); raise exception 'FALLA 3: texto corto';
  exception when sqlstate '22023' then null; end;
  begin perform public.crear_aviso(null, repeat('x', 201), 'info', now(), now() + interval '1 day'); raise exception 'FALLA 3: texto largo';
  exception when sqlstate '22023' then null; end;
  begin perform public.crear_aviso(null, 'Tono raro', 'rojo', now(), now() + interval '1 day'); raise exception 'FALLA 3: tono';
  exception when sqlstate '22023' then null; end;
  begin perform public.crear_aviso(null, 'Al revés', 'info', now() + interval '1 day', now()); raise exception 'FALLA 3: fin antes del inicio';
  exception when sqlstate '22023' then null; end;
  begin perform public.crear_aviso(null, 'Ya pasó', 'info', now() - interval '2 days', now() - interval '1 day'); raise exception 'FALLA 3: ya terminado';
  exception when sqlstate '22023' then null; end;
  begin perform public.crear_aviso(null, 'Eterno', 'info', now(), now() + interval '61 days'); raise exception 'FALLA 3: más de 60 días';
  exception when sqlstate '22023' then null; end;
  begin perform public.crear_aviso(gen_random_uuid(), 'Empresa que no existe', 'info', now(), now() + interval '1 day'); raise exception 'FALLA 3: empresa inválida';
  exception when sqlstate '22023' then null; end;
  raise notice 'OK 3: soporte publica avisos para todas o para una empresa, con fechas válidas';
end $$;
reset role;
do $$ begin
  if (select count(*) from public.auditoria where tabla = 'avisos') <> 3 then raise exception 'FALLA 3: sin auditoría'; end if;
end $$;
set role authenticated;

-- 4. Cada empresa ve los suyos y los de todas, vigentes, urgentes primero; nadie lee la tabla
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000003"}';
do $$ begin
  if jsonb_array_length(public.mis_avisos()) <> 2 or public.mis_avisos() -> 0 ->> 'texto' <> 'Solo para Otra transportista' then
    raise exception 'FALLA 4: la otra empresa ve %', public.mis_avisos();
  end if;
  if public.avisos_plataforma() is not null then raise exception 'FALLA 4: un dueño ve el backoffice de avisos'; end if;
  begin
    perform count(*) from public.avisos;
    raise exception 'FALLA 4: un usuario lee la tabla';
  exception when insufficient_privilege then null; end;
  begin
    perform public.crear_aviso(null, 'Me lo invento', 'info', now(), now() + interval '1 day');
    raise exception 'FALLA 4: un dueño publica';
  exception when insufficient_privilege then null; end;
end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ begin
  if jsonb_array_length(public.mis_avisos()) <> 1 or public.mis_avisos() -> 0 ->> 'tono' <> 'advertencia' then
    raise exception 'FALLA 4: la demo ve %', public.mis_avisos();
  end if;
  begin
    perform public.terminar_aviso((select (public.mis_avisos() -> 0 ->> 'id')::uuid));
    raise exception 'FALLA 4: un dueño termina un aviso';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 4: cada empresa ve sus avisos y los de todas, vigentes y urgentes primero; nadie lee la tabla';
end $$;

-- 5. Terminar antes de tiempo: deja de verse, no se borra, no se termina dos veces
set request.jwt.claims = :'soporte_llave';
do $$
declare v uuid := (select (x ->> 'id')::uuid from jsonb_array_elements(public.avisos_plataforma()) x where x ->> 'texto' like 'El sábado%');
begin
  perform public.terminar_aviso(v);
  begin perform public.terminar_aviso(v); raise exception 'FALLA 5: termina dos veces';
  exception when sqlstate '22023' then null; end;
  if jsonb_array_length(public.avisos_plataforma()) <> 3 then raise exception 'FALLA 5: se borró'; end if;
end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ begin
  if jsonb_array_length(public.mis_avisos()) <> 0 then raise exception 'FALLA 5: terminado sigue visible %', public.mis_avisos(); end if;
  raise notice 'OK 5: terminar antes de tiempo lo esconde sin borrarlo';
end $$;

-- 6. Sin sesión: nada
reset role;
set role anon;
set request.jwt.claims = '{}';
do $$ begin
  begin perform public.mis_avisos(); raise exception 'FALLA 6: sin sesión lee avisos';
  exception when insufficient_privilege then null; end;
  begin perform public.crear_aviso(null, 'Desde afuera', 'info', now(), now() + interval '1 day'); raise exception 'FALLA 6: sin sesión publica';
  exception when insufficient_privilege then null; end;
  begin perform public.soporte_con_llave_reciente(); raise exception 'FALLA 6: sin sesión consulta';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 6: sin sesión no hay avisos ni cambios';
end $$;
reset role;

-- 7. Tope de 5 avisos sin terminar por destino, y el motivo de un cambio por empresa no queda
--    en la auditoría que lee el dueño de esa empresa
set role authenticated;
set request.jwt.claims = :'soporte_llave';
do $$
declare i int; v_frenado boolean := false;
begin
  -- Ya hay alguno de las pruebas anteriores: se cargan hasta que la base frena
  for i in 1..6 loop
    begin
      perform public.crear_aviso('00000000-0000-4000-8000-000000000002', 'Aviso de tope ' || i, 'info', now(), now() + interval '1 day');
    exception when sqlstate '22023' then v_frenado := true; exit;
    end;
  end loop;
  if not v_frenado then raise exception 'FALLA 7: más de 5 avisos activos para un destino'; end if;
  perform public.cambiar_funcion('00000000-0000-4000-8000-000000000002', 'gastos', false, 'No paga, nota interna');
  perform public.cambiar_funcion('00000000-0000-4000-8000-000000000002', 'gastos', true, null);
end $$;
reset role;
do $$ begin
  if (select count(*) from public.avisos where empresa_id = '00000000-0000-4000-8000-000000000002'
        and terminado_en is null and hasta > now()) <> 5 then
    raise exception 'FALLA 7: el tope no quedó en 5';
  end if;
  if exists (select 1 from public.auditoria where tabla = 'funciones_empresa' and despues ? 'motivo') then
    raise exception 'FALLA 7: el motivo interno quedó en la auditoría de la empresa';
  end if;
  raise notice 'OK 7: tope de avisos por destino y sin notas internas en la auditoría de la empresa';
end $$;

-- 8. Eliminar: sale de la lista y de las pantallas, no se borra y queda en el registro de prendidos y apagados
set role authenticated;
set request.jwt.claims = :'soporte_llave';
do $$
declare
  v_activo uuid;
  v_viejo uuid := (select (x ->> 'id')::uuid from jsonb_array_elements(public.avisos_plataforma()) x where x ->> 'texto' like 'El sábado%');
  n_antes int := jsonb_array_length(public.avisos_plataforma());
begin
  v_activo := public.crear_aviso(null, 'Para eliminar enseguida', 'urgente', now() - interval '1 minute', now() + interval '1 day');
  -- Un aviso que ya terminó también se puede eliminar
  perform public.eliminar_aviso(v_viejo);
  perform public.eliminar_aviso(v_activo);
  begin perform public.eliminar_aviso(v_activo); raise exception 'FALLA 8: elimina dos veces';
  exception when sqlstate '22023' then null; end;
  begin perform public.eliminar_aviso(gen_random_uuid()); raise exception 'FALLA 8: elimina uno que no existe';
  exception when sqlstate '22023' then null; end;
  begin perform public.terminar_aviso(v_activo); raise exception 'FALLA 8: termina uno eliminado';
  exception when sqlstate '22023' then null; end;
  if jsonb_array_length(public.avisos_plataforma()) <> n_antes - 1 then
    raise exception 'FALLA 8: la lista tiene % (esperaba %)', jsonb_array_length(public.avisos_plataforma()), n_antes - 1;
  end if;
  if exists (select 1 from jsonb_array_elements(public.avisos_plataforma()) x where (x ->> 'id')::uuid in (v_activo, v_viejo)) then
    raise exception 'FALLA 8: un eliminado sigue en la lista';
  end if;
  -- El registro: publicado, apagado y eliminado (los dos, el que se mostraba y el que ya había terminado)
  if (select string_agg(e ->> 'evento', ',' order by ord) from jsonb_array_elements(public.registro_avisos()) with ordinality r(e, ord)
        where (e ->> 'aviso_id')::uuid = v_activo) <> 'eliminado,terminado,publicado'
     or not exists (select 1 from jsonb_array_elements(public.registro_avisos()) e
                    where (e ->> 'aviso_id')::uuid = v_activo and e ->> 'evento' = 'eliminado' and e ->> 'texto' = 'Para eliminar enseguida') then
    raise exception 'FALLA 8: el registro del aviso eliminado: %', public.registro_avisos();
  end if;
  if (select string_agg(e ->> 'evento', ',' order by (e ->> 'en')::timestamptz, e ->> 'evento' desc)
        from jsonb_array_elements(public.registro_avisos()) e where (e ->> 'aviso_id')::uuid = v_viejo) <> 'publicado,terminado,eliminado' then
    raise exception 'FALLA 8: el registro del aviso viejo: %', public.registro_avisos();
  end if;
end $$;
-- Un id real (leído sin RLS) para probar que un dueño no puede eliminarlo
reset role;
select set_config('prueba.id_aviso', (select id::text from public.avisos where texto = 'Todavía no empezó'), false);
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ begin
  if exists (select 1 from jsonb_array_elements(public.mis_avisos()) x where x ->> 'texto' = 'Para eliminar enseguida') then
    raise exception 'FALLA 8: el eliminado se sigue mostrando';
  end if;
  if public.registro_avisos() is not null then raise exception 'FALLA 8: un dueño ve el registro'; end if;
  begin perform count(*) from public.avisos_eventos; raise exception 'FALLA 8: un usuario lee el registro directo';
  exception when insufficient_privilege then null; end;
  begin perform public.eliminar_aviso(current_setting('prueba.id_aviso')::uuid); raise exception 'FALLA 8: un dueño elimina';
  exception when insufficient_privilege then null; end;
end $$;
-- Con Face ID viejo no elimina
set request.jwt.claims = :'soporte_viejo';
do $$ begin
  begin perform public.eliminar_aviso(gen_random_uuid()); raise exception 'FALLA 8: elimina con Face ID viejo';
  exception when sqlstate '28000' then null; end;
end $$;
reset role;
do $$
declare v uuid := (select id from public.avisos where texto = 'Para eliminar enseguida');
begin
  if (select eliminado_en is null or terminado_en is null or eliminado_por is null from public.avisos where id = v) then
    raise exception 'FALLA 8: el eliminado no quedó apagado y marcado';
  end if;
  if (select count(*) from public.auditoria where tabla = 'avisos' and registro_id = v and despues ? 'eliminado_en') <> 1 then
    raise exception 'FALLA 8: eliminar no quedó en la auditoría';
  end if;
  -- El registro no se cambia ni se borra
  begin update public.avisos_eventos set texto = 'otro' where aviso_id = v; raise exception 'FALLA 8: se edita el registro';
  exception when insufficient_privilege then null; end;
  begin delete from public.avisos_eventos where aviso_id = v; raise exception 'FALLA 8: se borra el registro';
  exception when insufficient_privilege then null; end;
  -- Ni el dueño de la base lo «des-elimina» sin que salte
  begin update public.avisos set eliminado_en = null where id = v; raise exception 'FALLA 8: se des-elimina';
  exception when sqlstate '22023' then null; end;
  raise notice 'OK 8: eliminar saca el aviso de la lista y de las pantallas, sin borrarlo, y queda en el registro';
end $$;
