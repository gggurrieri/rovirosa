-- Novedades (marca ✨ «Nuevo» en el menú): qué función es nueva para cada empresa y usuario,
-- que se va al entrar, que vence a los 14 días, y que nada se mezcla entre empresas.
-- Base con: stub_supabase.sql → migraciones → seed → reloj fijo.
\set ON_ERROR_STOP 1
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa.com'),
  ('aaaaaaaa-0000-4000-8000-000000000005', 'romina@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000006', 'nueva@empresa.com')
on conflict do nothing;
insert into public.empresas (id, nombre, creado_en) values
  ('00000000-0000-4000-8000-000000000002', 'Otra transportista', now() - interval '60 days')
on conflict do nothing;
update public.empresas set creado_en = now() - interval '90 days' where id = '00000000-0000-4000-8000-000000000001';
insert into public.perfiles (user_id, empresa_id, nombre, rol) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno'),
  ('aaaaaaaa-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', 'Romina', 'administrativo'),
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno')
on conflict do nothing;
insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-000000000002', 'chofer@demo.com') on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol) values
  ('aaaaaaaa-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'Chofer demo', 'chofer')
on conflict do nothing;
-- Todos están desde hace rato (si no, nada es nuevo para ellos)
update public.perfiles set creado_en = now() - interval '30 days';

-- 1. Sin nada prendido ni lanzado hace poco, no hay novedades
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ begin
  if public.mis_novedades() <> '{}' then raise exception 'FALLA 1: %', public.mis_novedades(); end if;
  raise notice 'OK 1: sin cambios recientes no hay nada nuevo';
end $$;

-- 2. El backoffice prende el asistente para Rovirosa: es nuevo para su gente, no para la otra empresa
reset role;
insert into public.funciones_empresa (empresa_id, funcion, activa, cambiado_por) values
  ('00000000-0000-4000-8000-000000000001', 'asistente_beta', true, 'aaaaaaaa-0000-4000-8000-000000000001');
set role authenticated;
do $$ begin
  if public.mis_novedades() <> array['asistente_beta'] then raise exception 'FALLA 2a: %', public.mis_novedades(); end if;
end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000003"}';
do $$ begin
  if public.mis_novedades() <> '{}' then raise exception 'FALLA 2b: la otra empresa ve %', public.mis_novedades(); end if;
  raise notice 'OK 2: prender una función la marca solo en esa empresa';
end $$;

-- 3. Una función lanzada para todos es nueva para las empresas que ya existían, no para una creada después
reset role;
update public.funciones set lanzada_en = now() - interval '2 days' where clave = 'mantenimiento';
insert into public.empresas (id, nombre, creado_en) values ('00000000-0000-4000-8000-000000000003', 'Recién llegada', now() - interval '1 day');
insert into public.perfiles (user_id, empresa_id, nombre, rol) values
  ('aaaaaaaa-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000003', 'Nueva', 'dueno');
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000003"}';
do $$ begin
  if public.mis_novedades() <> array['mantenimiento'] then raise exception 'FALLA 3a: %', public.mis_novedades(); end if;
end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000006"}';
do $$ begin
  if public.mis_novedades() <> '{}' then raise exception 'FALLA 3b: la empresa nueva ve %', public.mis_novedades(); end if;
  raise notice 'OK 3: lo lanzado es nuevo para las que ya estaban, no para la que llegó después';
end $$;

-- 4. Entrar a la sección la saca para ese usuario (una sola fila) y no para los demás
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ begin
  if public.mis_novedades() <> array['mantenimiento', 'asistente_beta'] then raise exception 'FALLA 4a: %', public.mis_novedades(); end if;
  perform public.marcar_novedad_vista('mantenimiento');
  perform public.marcar_novedad_vista('mantenimiento');
  perform public.marcar_novedad_vista('gastos');        -- no era nueva: no deja nada
  perform public.marcar_novedad_vista('no_existe');     -- desconocida: nada
  if public.mis_novedades() <> array['asistente_beta'] then raise exception 'FALLA 4b: %', public.mis_novedades(); end if;
  if (select count(*) from public.novedades_vistas) <> 1 then raise exception 'FALLA 4c: % filas', (select count(*) from public.novedades_vistas); end if;
end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000005"}';
do $$ begin
  if public.mis_novedades() <> array['mantenimiento', 'asistente_beta'] then raise exception 'FALLA 4d: Romina ve %', public.mis_novedades(); end if;
  if (select count(*) from public.novedades_vistas) <> 0 then raise exception 'FALLA 4e: Romina ve lo que vio el dueño'; end if;
  raise notice 'OK 4: entrar la saca solo para quien entró, una vez';
end $$;

-- 5. A los 14 días deja de ser nueva aunque nadie haya entrado
reset role;
update public.funciones set lanzada_en = now() - interval '15 days' where clave = 'mantenimiento';
set role authenticated;
do $$ begin
  if public.mis_novedades() <> array['asistente_beta'] then raise exception 'FALLA 5: %', public.mis_novedades(); end if;
  raise notice 'OK 5: a los 14 días la marca vence';
end $$;

-- 6. Apagada no se marca; si la vuelven a prender, es nueva otra vez aunque se haya visto antes
reset role;
update public.funciones set lanzada_en = now() - interval '2 days' where clave = 'mantenimiento';
insert into public.funciones_empresa (empresa_id, funcion, activa, cambiado_por) values
  ('00000000-0000-4000-8000-000000000001', 'mantenimiento', false, 'aaaaaaaa-0000-4000-8000-000000000001');
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ begin
  if public.mis_novedades() <> array['asistente_beta'] then raise exception 'FALLA 6a: %', public.mis_novedades(); end if;
end $$;
reset role;
update public.funciones_empresa set activa = true, cambiado_en = now() + interval '1 second'
where empresa_id = '00000000-0000-4000-8000-000000000001' and funcion = 'mantenimiento';
set role authenticated;
do $$ begin
  if public.mis_novedades() <> array['mantenimiento', 'asistente_beta'] then raise exception 'FALLA 6b: %', public.mis_novedades(); end if;
  raise notice 'OK 6: apagada no se marca y prenderla de nuevo la vuelve a marcar';
end $$;

-- 6b. Volver a guardar algo que ya estaba prendido no lo hace nuevo (ni fijar como elegida
--     una que venía prendida por defecto)
reset role;
update public.funciones_empresa set activa = true, cambiado_en = now()
where empresa_id = '00000000-0000-4000-8000-000000000001' and funcion = 'asistente_beta';
insert into public.funciones_empresa (empresa_id, funcion, activa, cambiado_por) values
  ('00000000-0000-4000-8000-000000000001', 'gastos', true, 'aaaaaaaa-0000-4000-8000-000000000001');
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ begin
  perform public.marcar_novedad_vista('asistente_beta');
end $$;
reset role;
update public.funciones_empresa set activa = true, cambiado_en = now()
where empresa_id = '00000000-0000-4000-8000-000000000001' and funcion = 'asistente_beta';
set role authenticated;
do $$ begin
  if public.mis_novedades() <> array['mantenimiento'] then raise exception 'FALLA 6c: %', public.mis_novedades(); end if;
  raise notice 'OK 6b: volver a guardar lo prendido no la marca de nuevo';
end $$;

-- 6c. El chofer no tiene novedades, y quien entró a la empresa después de la novedad tampoco
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000002"}';
do $$ begin
  if public.mis_novedades() <> '{}' then raise exception 'FALLA 6d: el chofer ve %', public.mis_novedades(); end if;
  begin
    perform public.marcar_novedad_vista('mantenimiento');
    raise exception 'FALLA 6e: el chofer marca';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.perfiles set creado_en = now() where user_id = 'aaaaaaaa-0000-4000-8000-000000000005';
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000005"}';
do $$ begin
  if public.mis_novedades() <> '{}' then raise exception 'FALLA 6f: la recién llegada ve %', public.mis_novedades(); end if;
  raise notice 'OK 6c: ni el chofer ni quien llegó después ven novedades';
end $$;
reset role;
update public.perfiles set creado_en = now() - interval '30 days' where user_id = 'aaaaaaaa-0000-4000-8000-000000000005';
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';

-- 7. Nadie escribe la tabla directo ni usa la función interna; un usuario desactivado no hace nada
do $$ begin
  begin
    insert into public.novedades_vistas (user_id, empresa_id, funcion) values
      ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'gastos');
    raise exception 'FALLA 7a: se escribe la tabla directo';
  exception when insufficient_privilege then null; end;
  begin
    delete from public.novedades_vistas;
    raise exception 'FALLA 7b: se borra';
  exception when insufficient_privilege then null; end;
  begin
    perform public.novedad_desde('00000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'gastos');
    raise exception 'FALLA 7c: la función interna se llama desde la API';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.perfiles set activo = false where user_id = 'aaaaaaaa-0000-4000-8000-000000000005';
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000005"}';
do $$ begin
  if public.mis_novedades() <> '{}' then raise exception 'FALLA 7d: un desactivado ve novedades'; end if;
  begin
    perform public.marcar_novedad_vista('asistente_beta');
    raise exception 'FALLA 7e: un desactivado marca';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 7: solo con las funciones y con perfil activo';
end $$;

-- 8. Aislamiento (ids reales): la otra empresa no ve lo que vio el dueño de Rovirosa
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000003"}';
do $$ begin
  if exists (select 1 from public.novedades_vistas where user_id = 'aaaaaaaa-0000-4000-8000-000000000001') then
    raise exception 'FALLA 8: ve lo que vio otra persona de otra empresa';
  end if;
  raise notice 'OK 8: cada uno ve solo lo suyo';
end $$;

-- 9. Sin sesión no se puede
reset role;
set role anon;
do $$ begin
  begin
    perform public.mis_novedades();
    raise exception 'FALLA 9a: anónimo lee';
  exception when insufficient_privilege then null; end;
  begin
    perform public.marcar_novedad_vista('gastos');
    raise exception 'FALLA 9b: anónimo marca';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 9: sin sesión no se puede';
end $$;
