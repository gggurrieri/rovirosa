-- Pruebas del asistente beta: solo el dueño de una empresa con la beta prendida guarda preguntas,
-- nadie lee ni escribe las tablas directo, solo soporte con Face ID prende la beta y lee el texto,
-- cada empresa ve lo suyo y a los 90 días el texto se vence.
-- Base con: stub_supabase.sql → migraciones → seed → reloj fijo.
\set ON_ERROR_STOP 1

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'admin@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa.com'),
  ('aaaaaaaa-0000-4000-8000-000000000009', 'plataforma@trakroad.com')
on conflict do nothing;
insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista') on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol, activo) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'Admin demo', 'administrativo', true),
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000009', '00000000-0000-4000-8000-000000000001', 'Soporte', 'dueno', true)
on conflict do nothing;
insert into public.admins_plataforma (user_id) values ('aaaaaaaa-0000-4000-8000-000000000009');

-- 1. Sin la beta prendida no se ve ni se guarda nada; nadie toca las tablas directo
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ begin
  if public.asistente_beta_activo() then raise exception 'FALLA 1: activo sin prender'; end if;
  if public.guardar_pregunta_asistente('¿cuánto me debe Pérez?', 'deuda', 'escrito', '/') then
    raise exception 'FALLA 1: guardó sin la beta';
  end if;
  begin
    perform count(*) from public.preguntas_asistente;
    raise exception 'FALLA 1: un usuario lee las preguntas';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.funciones_empresa (empresa_id, funcion, activa, cambiado_por)
    values ('00000000-0000-4000-8000-000000000001', 'asistente_beta', true, 'aaaaaaaa-0000-4000-8000-000000000001');
    raise exception 'FALLA 1: el dueño prende la beta solo';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 1: sin beta no se guarda nada y nadie toca las tablas directo';
end $$;

-- 2. Prender la beta: ni el dueño, ni soporte con contraseña; sí soporte con Face ID
do $$ begin
  begin
    perform public.cambiar_funcion('00000000-0000-4000-8000-000000000001', 'asistente_beta', true);
    raise exception 'FALLA 2: el dueño prende la beta';
  exception when insufficient_privilege then null; end;
end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000009", "amr": [{"method": "password", "timestamp": 1}]}';
do $$ begin
  begin
    perform public.cambiar_funcion('00000000-0000-4000-8000-000000000001', 'asistente_beta', true);
    raise exception 'FALLA 2: soporte con contraseña prende la beta';
  exception when insufficient_privilege then null; end;
  if public.preguntas_plataforma('00000000-0000-4000-8000-000000000001') is not null then
    raise exception 'FALLA 2: soporte con contraseña lee las preguntas';
  end if;
end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000009", "amr": [{"method": "passkey", "timestamp": 1}]}';
select public.cambiar_funcion('00000000-0000-4000-8000-000000000001', 'asistente_beta', true);
reset role;
do $$ begin
  if not exists (select 1 from public.auditoria where tabla = 'funciones_empresa' and despues ->> 'funcion' = 'asistente_beta' and despues ->> 'activa' = 'true') then
    raise exception 'FALLA 2: no quedó en la auditoría';
  end if;
  raise notice 'OK 2: solo soporte con Face ID prende la beta, y queda en la auditoría';
end $$;

-- 3. Solo el dueño la ve y guarda; el administrativo y otra empresa no
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ begin
  if not public.asistente_beta_activo() then raise exception 'FALLA 3: el dueño no la ve'; end if;
  if not public.guardar_pregunta_asistente('  ¿cuánto me debe Pérez?  ', 'deuda', 'escrito', '/cobros') then
    raise exception 'FALLA 3: el dueño no guardó';
  end if;
  perform public.guardar_pregunta_asistente('¿cuándo vence el seguro del camión?', 'mantenimiento', 'dictado', '/');
end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000002"}';
do $$ begin
  if public.asistente_beta_activo() then raise exception 'FALLA 3: el administrativo la ve'; end if;
  if public.guardar_pregunta_asistente('hola', 'noSe', 'escrito', '/') then raise exception 'FALLA 3: el administrativo guardó'; end if;
end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000003"}';
do $$ begin
  if public.asistente_beta_activo() then raise exception 'FALLA 3: otra empresa la ve'; end if;
  if public.guardar_pregunta_asistente('hola', 'noSe', 'escrito', '/') then raise exception 'FALLA 3: otra empresa guardó'; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.preguntas_asistente) <> 2 then raise exception 'FALLA 3: hay % preguntas', (select count(*) from public.preguntas_asistente); end if;
  if not exists (select 1 from public.preguntas_asistente where texto = '¿cuánto me debe Pérez?'
                 and empresa_id = '00000000-0000-4000-8000-000000000001' and quien = 'aaaaaaaa-0000-4000-8000-000000000001') then
    raise exception 'FALLA 3: no quedó con la empresa y la persona de la sesión (o sin recortar)';
  end if;
  raise notice 'OK 3: solo el dueño de la empresa con beta guarda, con su empresa';
end $$;

-- 4. Valida lo que llega
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$
declare
  malos text[][] := array[
    array['   ', 'deuda', 'escrito', '/'],
    array[repeat('a', 301), 'deuda', 'escrito', '/'],
    array['hola', 'no es clave', 'escrito', '/'],
    array['hola', 'deuda', 'sugerencia', '/'],
    array['hola', 'deuda', 'escrito', '/viajes/ABC123']
  ];
  i int;
begin
  for i in 1 .. array_length(malos, 1) loop
    begin
      perform public.guardar_pregunta_asistente(malos[i][1], malos[i][2], malos[i][3], malos[i][4]);
      raise exception 'FALLA 4: aceptó el caso %', i;
    exception when sqlstate '22023' then null; end;
  end loop;
  raise notice 'OK 4: rechaza texto vacío o largo, claves, vías y pantallas inválidas';
end $$;

-- 5. Soporte con Face ID lee las preguntas de una empresa; la otra empresa no tiene nada
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000009", "amr": [{"method": "passkey", "timestamp": 1}]}';
do $$ declare r jsonb; o jsonb; begin
  r := public.preguntas_plataforma('00000000-0000-4000-8000-000000000001');
  if (r ->> 'activo')::boolean is not true or (r ->> 'total')::int <> 2 or jsonb_array_length(r -> 'ultimas') <> 2 then
    raise exception 'FALLA 5: resumen inesperado %', r;
  end if;
  if not (r -> 'ultimas') @> '[{"texto": "¿cuánto me debe Pérez?", "clave": "deuda", "via": "escrito", "ruta": "/cobros"}]' then
    raise exception 'FALLA 5: falta la pregunta %', r;
  end if;
  o := public.preguntas_plataforma('00000000-0000-4000-8000-000000000002');
  if (o ->> 'activo')::boolean or (o ->> 'total')::int <> 0 then raise exception 'FALLA 5: la otra empresa tiene datos %', o; end if;
  raise notice 'OK 5: soporte con Face ID lee las preguntas por empresa';
end $$;

-- 6. Apagar: deja de verse y de guardar (lo guardado queda)
select public.cambiar_funcion('00000000-0000-4000-8000-000000000001', 'asistente_beta', false);
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ begin
  if public.asistente_beta_activo() then raise exception 'FALLA 6: sigue activa'; end if;
  if public.guardar_pregunta_asistente('hola', 'noSe', 'escrito', '/') then raise exception 'FALLA 6: guardó apagada'; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.preguntas_asistente) <> 2 then raise exception 'FALLA 6: se perdieron preguntas'; end if;
  raise notice 'OK 6: apagada no se ve ni guarda, y lo guardado queda';
end $$;

-- 7. A los 90 días el texto se vence; queda el resto. Nadie de la app puede vencerlas
insert into public.preguntas_asistente (empresa_id, quien, texto, clave, via, ruta, en)
values ('00000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'vieja con datos', 'noSe', 'escrito', '/', now() - interval '91 days');
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000009", "amr": [{"method": "passkey", "timestamp": 1}]}';
do $$ declare n int; begin
  -- Si la tarea no corrió, /plataforma lo avisa
  if (public.preguntas_plataforma('00000000-0000-4000-8000-000000000001') ->> 'sin_vencer')::int <> 1 then
    raise exception 'FALLA 7: no avisa el texto sin vencer';
  end if;
  n := public.vencer_preguntas_asistente();
  if (public.preguntas_plataforma('00000000-0000-4000-8000-000000000001') ->> 'sin_vencer')::int <> 0 then
    raise exception 'FALLA 7: sigue avisando después de vencer';
  end if;
  if n <> 1 then raise exception 'FALLA 7: venció % preguntas', n; end if;
  if exists (select 1 from public.preguntas_asistente where texto = 'vieja con datos') then raise exception 'FALLA 7: quedó el texto'; end if;
  if not exists (select 1 from public.preguntas_asistente where texto is null and vencida_en is not null and clave = 'noSe') then
    raise exception 'FALLA 7: no quedó la fila sin texto';
  end if;
  if (select count(*) from public.preguntas_asistente where texto is not null) <> 2 then raise exception 'FALLA 7: venció preguntas nuevas'; end if;
end $$;
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000009", "amr": [{"method": "passkey", "timestamp": 1}]}';
do $$ begin
  begin
    perform public.vencer_preguntas_asistente();
    raise exception 'FALLA 7: se puede llamar desde la app';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 7: a los 90 días se vence el texto y queda el tema';
end $$;

-- 8. Sin sesión: nada
reset role;
set role anon;
set request.jwt.claims = '{}';
do $$ begin
  begin
    perform public.guardar_pregunta_asistente('hola', 'noSe', 'escrito', '/');
    raise exception 'FALLA 8: sin sesión guarda';
  exception when insufficient_privilege then null; end;
  begin
    perform public.preguntas_plataforma('00000000-0000-4000-8000-000000000001');
    raise exception 'FALLA 8: sin sesión lee';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 8: sin sesión no se guarda ni se lee nada';
end $$;
