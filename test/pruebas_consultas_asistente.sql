-- Pruebas de la medición del asistente: solo tipo de respuesta, cómo y dónde (nunca el texto),
-- nadie lee ni escribe la tabla directo, el voto es solo de quien preguntó y el resumen es de soporte.
-- Base con: stub_supabase.sql → migraciones → seed → reloj fijo.
\set ON_ERROR_STOP 1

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

create temp table ids (quien text, id bigint);
grant select, insert on ids to authenticated;

-- 1. Desde la app nadie lee ni escribe la tabla directo
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  begin
    perform count(*) from public.consultas_asistente;
    raise exception 'FALLA 1: un usuario lee la tabla';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.consultas_asistente (empresa_id, quien, clave, via, ruta)
    values ('00000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'deuda', 'escrito', '/');
    raise exception 'FALLA 1: un usuario escribe la tabla';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 1: nadie lee ni escribe la tabla directo';
end $$;

-- 2. Registrar: queda con la empresa y la persona de la sesión; valida lo que llega
do $$ declare v bigint; begin
  v := public.registrar_consulta_asistente('deuda', 'escrito', '/clientes');
  insert into ids values ('dueno', v);
  perform public.registrar_consulta_asistente('noSe', 'dictado', '/viajes/[id]');
  perform public.registrar_consulta_asistente('clienteNuevo', 'sugerencia', '/');
  begin
    perform public.registrar_consulta_asistente('quien me debe? Juan Pérez 1164552139', 'escrito', '/');
    raise exception 'FALLA 2: aceptó un texto libre como clave';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.registrar_consulta_asistente('deuda', 'escrito', '/viajes/1cef86d6-4856-581b-85f9-4d7a3e198f16?x=Juan');
    raise exception 'FALLA 2: aceptó una ruta con datos';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.registrar_consulta_asistente('deuda', 'mail', '/');
    raise exception 'FALLA 2: aceptó una vía inventada';
  exception when sqlstate '22023' then null; end;
  raise notice 'OK 2: registra tipo, vía y pantalla; rechaza textos libres y rutas con datos';
end $$;

-- 3. Otra empresa: registra lo suyo, no vota lo ajeno ni ve el resumen
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ begin
  perform public.registrar_consulta_asistente('viajes', 'escrito', '/');
  perform public.votar_consulta_asistente((select id from ids where quien = 'dueno'), 'no');
  if public.asistente_plataforma() is not null then raise exception 'FALLA 3: otra empresa ve el resumen'; end if;
  raise notice 'OK 3: otra empresa no vota consultas ajenas ni ve el resumen';
end $$;

-- 4. Voto: solo quien preguntó; valida el valor
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform public.votar_consulta_asistente((select id from ids where quien = 'dueno'), 'si');
  begin
    perform public.votar_consulta_asistente((select id from ids where quien = 'dueno'), 'quizas');
    raise exception 'FALLA 4: aceptó un voto inventado';
  exception when sqlstate '22023' then null; end;
  if public.asistente_plataforma() is not null then raise exception 'FALLA 4: un dueño (sin ser soporte) ve el resumen'; end if;
  raise notice 'OK 4: vota quien preguntó; un dueño que no es soporte no ve el resumen';
end $$;

-- 5. Sin sesión: nada
reset role;
set role anon;
do $$ begin
  begin
    perform public.registrar_consulta_asistente('deuda', 'escrito', '/');
    raise exception 'FALLA 5: sin sesión registra';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 5: sin sesión no se registra nada';
end $$;

-- 6. Soporte ve el resumen: totales, «no sé», votos, por tipo, vía y pantalla
reset role;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000009';
do $$ declare r jsonb; begin
  r := public.asistente_plataforma(30);
  if (r ->> 'total')::int <> 4 or (r ->> 'personas')::int <> 2 or (r ->> 'no_se')::int <> 1 then raise exception 'FALLA 6: totales %', r; end if;
  if (r ->> 'votos_si')::int <> 1 or (r ->> 'votos_no')::int <> 0 then raise exception 'FALLA 6: votos %', r; end if;
  if (r -> 'por_via' ->> 'escrito')::int <> 2 or (r -> 'por_via' ->> 'dictado')::int <> 1 then raise exception 'FALLA 6: vías %', r; end if;
  if not (r -> 'por_clave') @> '[{"clave": "deuda", "n": 1, "si": 1, "no": 0}]' then raise exception 'FALLA 6: por tipo %', r; end if;
  if (r -> 'por_ruta' -> 0 ->> 'ruta') <> '/' then raise exception 'FALLA 6: por pantalla %', r; end if;
  if r::text ~ '00000000-0000-4000-8000|aaaaaaaa-0000' then raise exception 'FALLA 6: el resumen trae empresas o personas %', r; end if;
  raise notice 'OK 6: soporte ve el resumen sin empresas ni personas';
end $$;
reset role;
