-- Pruebas de las funcionalidades por empresa (feature flags): valores por defecto, solo soporte con
-- Face ID las cambia, dependencias, interruptor general, la base no deja guardar datos de una
-- funcionalidad apagada (también desde el link del chofer) y el calendario de Google se corta.
-- Base con: stub_supabase.sql → migraciones → seed → reloj fijo.
\set ON_ERROR_STOP 1
-- Soporte que entró con Face ID recién (para cambiar hace falta que sea de los últimos 15 minutos)
select format('{"sub": "aaaaaaaa-0000-4000-8000-000000000009", "amr": [{"method": "passkey", "timestamp": %s}]}', extract(epoch from now())::bigint) as soporte_llave \gset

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

-- Un link del chofer y un link de calendario de la empresa demo (ids reales del seed)
insert into public.links_entrega (empresa_id, viaje_id, token, vence)
select '00000000-0000-4000-8000-000000000001', v.id, repeat('a', 64), public.hoy_ar() + 5
from public.viajes v where v.empresa_id = '00000000-0000-4000-8000-000000000001' and v.estado not in ('cerrado', 'cancelado')
order by v.fecha_salida limit 1;
insert into public.calendario_tokens (user_id, empresa_id, token)
values ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', repeat('b', 64));

-- 1. Por defecto: todo prendido menos el asistente beta; nadie toca las tablas directo
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ begin
  if public.mis_funciones() <> array['recordatorios', 'gastos', 'combustible', 'ganancia', 'mantenimiento', 'constancia', 'fotos', 'calendario_google', 'notificaciones', 'tour', 'primeros_pasos'] then
    raise exception 'FALLA 1: por defecto %', public.mis_funciones();
  end if;
  begin
    perform count(*) from public.funciones;
    raise exception 'FALLA 1: un usuario lee el catálogo';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.funciones_empresa (empresa_id, funcion, activa, cambiado_por)
    values ('00000000-0000-4000-8000-000000000001', 'asistente_beta', true, 'aaaaaaaa-0000-4000-8000-000000000001');
    raise exception 'FALLA 1: un usuario se prende una funcionalidad';
  exception when insufficient_privilege then null; end;
  begin
    perform public.funcion_activa_en('00000000-0000-4000-8000-000000000002', 'gastos');
    raise exception 'FALLA 1: un usuario consulta otra empresa';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 1: por defecto todo prendido menos el asistente beta, y nadie toca las tablas directo';
end $$;

-- 2. Solo soporte con Face ID cambia y ve el backoffice
do $$ begin
  begin
    perform public.cambiar_funcion('00000000-0000-4000-8000-000000000001', 'gastos', false);
    raise exception 'FALLA 2: el dueño cambia una funcionalidad';
  exception when insufficient_privilege then null; end;
  if public.funciones_plataforma() is not null then raise exception 'FALLA 2: el dueño ve el backoffice'; end if;
end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000009", "amr": [{"method": "password", "timestamp": 1}]}';
do $$ begin
  begin
    perform public.cambiar_funcion('00000000-0000-4000-8000-000000000001', 'gastos', false);
    raise exception 'FALLA 2: soporte con contraseña cambia';
  exception when insufficient_privilege then null; end;
  if public.funciones_plataforma() is not null then raise exception 'FALLA 2: soporte con contraseña ve el backoffice'; end if;
  raise notice 'OK 2: ni el dueño ni soporte con contraseña cambian nada';
end $$;

-- 3. Apagar gastos en una empresa apaga también lo que depende (combustible, ganancia); la otra sigue
set request.jwt.claims = :'soporte_llave';
select public.cambiar_funcion('00000000-0000-4000-8000-000000000001', 'gastos', false);
do $$ declare b jsonb; begin
  b := public.funciones_plataforma();
  if jsonb_array_length(b -> 'catalogo') <> 13 then raise exception 'FALLA 3: catálogo %', b -> 'catalogo'; end if;
  if (select e -> 'activas' from jsonb_array_elements(b -> 'empresas') e where e ->> 'id' = '00000000-0000-4000-8000-000000000001')
     ?| array['gastos', 'combustible', 'ganancia'] then
    raise exception 'FALLA 3: siguen activas en la demo %', b -> 'empresas';
  end if;
  if not (select e -> 'activas' from jsonb_array_elements(b -> 'empresas') e where e ->> 'id' = '00000000-0000-4000-8000-000000000002')
     ?& array['gastos', 'combustible', 'ganancia'] then
    raise exception 'FALLA 3: se apagó en la otra empresa';
  end if;
  if (b -> 'cambios' -> 0 ->> 'funcion') <> 'gastos' or (b -> 'cambios' -> 0 ->> 'activa')::boolean then
    raise exception 'FALLA 3: no figura el cambio %', b -> 'cambios';
  end if;
end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ begin
  if public.mis_funciones() && array['gastos', 'combustible', 'ganancia'] then raise exception 'FALLA 3: el dueño las sigue viendo'; end if;
  raise notice 'OK 3: apagar gastos apaga combustible y ganancia, solo en esa empresa, y queda registrado';
end $$;
reset role;

-- 4. La base no deja guardar datos de una funcionalidad apagada (ni con el link del chofer)
do $$ begin
  if public.funciones_por_link(repeat('a', 64)) && array['gastos'] then raise exception 'FALLA 4: el link ve gastos'; end if;
  if public.funciones_por_link(repeat('c', 64)) is not null then raise exception 'FALLA 4: link inválido devuelve algo'; end if;
  if public.funciones_por_link(repeat('a', 64)) && array['ganancia'] then raise exception 'FALLA 4: el link ve funciones que no usa'; end if;
end $$;
set request.jwt.claims = :'soporte_llave';
set role authenticated;
select public.cambiar_funcion('00000000-0000-4000-8000-000000000001', 'recordatorios', false);
reset role;
do $$ declare v_cliente uuid; begin
  select id into v_cliente from public.clientes where empresa_id = '00000000-0000-4000-8000-000000000001' limit 1;
  begin
    insert into public.recordatorios (empresa_id, cliente_id) values ('00000000-0000-4000-8000-000000000001', v_cliente);
    raise exception 'FALLA 4: guardó un recordatorio apagado';
  exception when insufficient_privilege then null; end;
  -- En la otra empresa sí (los recordatorios siguen prendidos ahí)
  insert into public.clientes (id, empresa_id, nombre) values ('cccccccc-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002', 'Cliente otra');
  insert into public.recordatorios (empresa_id, cliente_id) values ('00000000-0000-4000-8000-000000000002', 'cccccccc-0000-4000-8000-000000000002');
  raise notice 'OK 4: con la funcionalidad apagada la base no guarda (y el link del chofer no la ve)';
end $$;

-- 5. Interruptor general: apaga para todas, aunque una empresa la tenga prendida a mano
set request.jwt.claims = :'soporte_llave';
set role authenticated;
select public.cambiar_funcion('00000000-0000-4000-8000-000000000002', 'mantenimiento', true);
select public.cambiar_funcion(null, 'mantenimiento', false, 'Se rompió el plan de service');
reset role;
do $$ begin
  if public.funcion_activa_en('00000000-0000-4000-8000-000000000001', 'mantenimiento')
     or public.funcion_activa_en('00000000-0000-4000-8000-000000000002', 'mantenimiento') then
    raise exception 'FALLA 5: el interruptor general no apagó';
  end if;
  if not exists (select 1 from public.auditoria where tabla = 'funciones' and empresa_id is null and despues ->> 'funcion' = 'mantenimiento') then
    raise exception 'FALLA 5: no quedó en la auditoría';
  end if;
end $$;
set role authenticated;
select public.cambiar_funcion(null, 'mantenimiento', true, 'Ya está arreglado');
reset role;
do $$ begin
  if not public.funcion_activa_en('00000000-0000-4000-8000-000000000002', 'mantenimiento') then raise exception 'FALLA 5: no volvió'; end if;
  raise notice 'OK 5: el interruptor general apaga para todas y vuelve al prenderlo';
end $$;

-- 6. Calendario de Google: el link deja de andar apagado y vuelve al prenderlo
do $$ begin
  if public.calendario_ics(repeat('b', 64)) is null then raise exception 'FALLA 6: el calendario no anda prendido'; end if;
end $$;
set role authenticated;
select public.cambiar_funcion('00000000-0000-4000-8000-000000000001', 'calendario_google', false);
reset role;
do $$ begin
  if public.calendario_ics(repeat('b', 64)) is not null then raise exception 'FALLA 6: el calendario anda apagado'; end if;
end $$;
set role authenticated;
select public.cambiar_funcion('00000000-0000-4000-8000-000000000001', 'calendario_google', true);
reset role;
do $$ begin
  if public.calendario_ics(repeat('b', 64)) is null then raise exception 'FALLA 6: no volvió'; end if;
  raise notice 'OK 6: el calendario de Google se corta apagado y vuelve al prenderlo';
end $$;

-- 7. Fotos apagadas: la entrega no las exige aunque la empresa las tenga obligatorias
do $$ declare v_item uuid; begin
  update public.empresas set fotos_obligatorias = true where id = '00000000-0000-4000-8000-000000000001';
  select i.id into v_item from public.items_viaje i where i.empresa_id = '00000000-0000-4000-8000-000000000001' limit 1;
  begin
    perform public.exigir_fotos('00000000-0000-4000-8000-000000000001', v_item, 'entrega');
    raise exception 'FALLA 7: prendidas no exige fotos';
  exception when sqlstate '22023' then null; end;
end $$;
set role authenticated;
select public.cambiar_funcion('00000000-0000-4000-8000-000000000001', 'fotos', false);
reset role;
do $$ declare v_item uuid; begin
  select i.id into v_item from public.items_viaje i where i.empresa_id = '00000000-0000-4000-8000-000000000001' limit 1;
  perform public.exigir_fotos('00000000-0000-4000-8000-000000000001', v_item, 'entrega');
  raise notice 'OK 7: con las fotos apagadas la entrega no las exige';
end $$;

-- 8. Validaciones y sin sesión
set role authenticated;
do $$ begin
  begin
    perform public.cambiar_funcion('00000000-0000-4000-8000-000000000001', 'no_existe', true);
    raise exception 'FALLA 8: aceptó una funcionalidad inexistente';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.cambiar_funcion('00000000-0000-4000-8000-0000000000ff', 'gastos', true);
    raise exception 'FALLA 8: aceptó una empresa inexistente';
  exception when sqlstate '22023' then null; end;
end $$;
reset role;
set role anon;
set request.jwt.claims = '{}';
do $$ begin
  begin
    perform public.mis_funciones();
    raise exception 'FALLA 8: sin sesión lee funciones';
  exception when insufficient_privilege then null; end;
  begin
    perform public.cambiar_funcion(null, 'gastos', false);
    raise exception 'FALLA 8: sin sesión cambia';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 8: rechaza funcionalidades y empresas inválidas, y sin sesión no hay nada';
end $$;
