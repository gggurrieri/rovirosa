-- Medición de /ayuda: solo tema, desde y voto; sin empresa ni usuario; nadie toca la tabla
-- directo; voto solo con la clave y en 30 minutos; topes globales; resumen solo de soporte.
-- Base con: stub_supabase.sql → migraciones → seed → reloj fijo.
\set ON_ERROR_STOP 1
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa.com'),
  ('aaaaaaaa-0000-4000-8000-000000000009', 'plataforma@trakroad.com') on conflict do nothing;
insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista') on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol, activo) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000009', '00000000-0000-4000-8000-000000000001', 'Soporte', 'dueno', true) on conflict do nothing;
insert into public.admins_plataforma (user_id) values ('aaaaaaaa-0000-4000-8000-000000000009');
create temp table claves (quien text, id uuid);
grant select, insert on claves to anon, authenticated;

-- 1. Sin sesión: ni tabla ni resumen ni lista de temas
set role anon;
do $$ begin
  begin perform count(*) from public.consultas_ayuda; raise exception 'FALLA 1: anon lee la tabla';
  exception when insufficient_privilege then null; end;
  begin insert into public.consultas_ayuda (tema, desde) values ('entrar', 'directo'); raise exception 'FALLA 1: anon escribe la tabla';
  exception when insufficient_privilege then null; end;
  begin perform public.ayuda_plataforma(30); raise exception 'FALLA 1: anon ve el resumen';
  exception when insufficient_privilege then null; end;
  begin perform public.temas_ayuda(); raise exception 'FALLA 1: anon llama a temas_ayuda';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 1: sin sesión no se toca la tabla ni se ve el resumen';
end $$;

-- 2. Sin sesión registra; rechaza temas fuera de lista, texto libre y desde inventado
do $$ declare v uuid; begin
  v := public.registrar_ayuda('entrar', 'login');
  if v is null then raise exception 'FALLA 2: no registró'; end if;
  insert into claves values ('anon_entrar', v), ('anon_faceid', public.registrar_ayuda('faceid', 'desbloquear'));
  perform public.registrar_ayuda('entrar', 'directo');
  begin perform public.registrar_ayuda('Entrar', 'login'); raise exception 'FALLA 2: mayúsculas'; exception when sqlstate '22023' then null; end;
  begin perform public.registrar_ayuda('precios', 'login'); raise exception 'FALLA 2: tema fuera de lista'; exception when sqlstate '22023' then null; end;
  begin perform public.registrar_ayuda('juan perez 1164552139', 'login'); raise exception 'FALLA 2: texto libre'; exception when sqlstate '22023' then null; end;
  begin perform public.registrar_ayuda('entrar', 'whatsapp'); raise exception 'FALLA 2: desde inventado'; exception when sqlstate '22023' then null; end;
  begin perform public.registrar_ayuda(null, 'login'); raise exception 'FALLA 2: tema nulo'; exception when sqlstate '22023' then null; end;
  raise notice 'OK 2: registra sin sesión y valida tema y desde';
end $$;

-- 3. Con sesión de otra empresa: registra igual, sin empresa ni usuario; no toca la tabla ni ve el resumen
reset role; set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ begin
  insert into claves values ('otra_alta', public.registrar_ayuda('alta', 'registro'));
  begin perform count(*) from public.consultas_ayuda; raise exception 'FALLA 3: lee la tabla';
  exception when insufficient_privilege then null; end;
  begin update public.consultas_ayuda set voto = 'no'; raise exception 'FALLA 3: vota directo en la tabla';
  exception when insufficient_privilege then null; end;
  if public.ayuda_plataforma(30) is not null then raise exception 'FALLA 3: otra empresa ve el resumen'; end if;
  raise notice 'OK 3: con sesión registra pero no toca la tabla ni ve el resumen';
end $$;
reset role; reset request.jwt.claim.sub;
do $$ begin
  if (select array_agg(column_name::text order by column_name) from information_schema.columns
      where table_schema = 'public' and table_name = 'consultas_ayuda') <> array['desde', 'en', 'id', 'tema', 'voto'] then
    raise exception 'FALLA 3b: la tabla tiene columnas de más (empresa, usuario, IP o texto)';
  end if;
  if exists (select 1 from public.consultas_ayuda c where c::text ~ '00000000-0000-4000-8000|aaaaaaaa-0000') then
    raise exception 'FALLA 3b: quedó guardada una empresa o una persona';
  end if;
  update public.consultas_ayuda set en = now() - interval '31 minutes' where id = (select id from claves where quien = 'anon_faceid');
  raise notice 'OK 3b: sin empresa ni usuario';
end $$;

-- 4. Voto: con la clave sí (y se puede cambiar); con una clave inventada o vencida, nada
set role anon;
do $$ begin
  perform public.votar_ayuda((select id from claves where quien = 'anon_entrar'), 'no');
  perform public.votar_ayuda((select id from claves where quien = 'anon_entrar'), 'si');
  perform public.votar_ayuda(gen_random_uuid(), 'no');
  perform public.votar_ayuda((select id from claves where quien = 'anon_faceid'), 'no');
  begin perform public.votar_ayuda((select id from claves where quien = 'anon_entrar'), 'quizas'); raise exception 'FALLA 4: voto inventado';
  exception when sqlstate '22023' then null; end;
end $$;
reset role;
do $$ begin
  if (select voto from public.consultas_ayuda where id = (select id from claves where quien = 'anon_entrar')) is distinct from 'si'
     or (select count(*) from public.consultas_ayuda where voto is not null) <> 1 then
    raise exception 'FALLA 4: votos inesperados';
  end if;
  insert into public.consultas_ayuda (tema, desde, en) values ('mail', 'recuperar', now() - interval '40 days');
  raise notice 'OK 4: solo vota quien tiene la clave, dentro de los 30 minutos';
end $$;

-- 5. Resumen: un dueño que no es soporte, nada; soporte ve totales, temas en cero y ningún id
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  if public.ayuda_plataforma(30) is not null then raise exception 'FALLA 5: un dueño ve el resumen'; end if;
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000009';
do $$ declare r jsonb; begin
  r := public.ayuda_plataforma(30);
  if (r ->> 'total')::int <> 4 or (r ->> 'votos_si')::int <> 1 or (r ->> 'votos_no')::int <> 0 then raise exception 'FALLA 5: totales %', r; end if;
  if not (r -> 'por_tema') @> '[{"tema": "entrar", "n": 2, "si": 1, "no": 0}, {"tema": "instalar", "n": 0}]' then raise exception 'FALLA 5: por tema %', r; end if;
  if (r -> 'por_desde' ->> 'login')::int <> 1 or (r -> 'por_desde' ->> 'registro')::int <> 1 then raise exception 'FALLA 5: por desde %', r; end if;
  if r::text ~ '[0-9a-f]{8}-[0-9a-f]{4}-' then raise exception 'FALLA 5: el resumen trae claves o ids %', r; end if;
  r := public.ayuda_plataforma(100000);
  if (r ->> 'dias')::int <> 365 or (r ->> 'total')::int <> 5 then raise exception 'FALLA 5: ventana %', r; end if;
  raise notice 'OK 5: solo soporte ve el resumen, sin ids y con la ventana de días';
end $$;

-- 6. Topes globales: 120 por hora y 1000 por día
reset role; reset request.jwt.claim.sub;
insert into public.consultas_ayuda (tema, desde, en)
select 'entrar', 'directo', now() - interval '2 minutes'
from generate_series(1, (select 119 - count(*)::int from public.consultas_ayuda where en > now() - interval '1 hour'));
set role anon;
do $$ begin
  if public.registrar_ayuda('mail', 'recuperar') is null then raise exception 'FALLA 6: cortó antes del tope por hora'; end if;
  if public.registrar_ayuda('mail', 'recuperar') is not null then raise exception 'FALLA 6: pasó el tope por hora'; end if;
  raise notice 'OK 6a: tope por hora';
end $$;
reset role;
update public.consultas_ayuda set en = now() - interval '3 hours' where en > now() - interval '1 hour';
set role anon;
do $$ begin
  if public.registrar_ayuda('mail', 'recuperar') is null then raise exception 'FALLA 6: lo de hace 3 horas cuenta para el tope por hora'; end if;
  raise notice 'OK 6b: el tope por hora mira solo la última hora';
end $$;
reset role;
insert into public.consultas_ayuda (tema, desde, en)
select 'entrar', 'directo', now() - interval '5 hours'
from generate_series(1, (select 1000 - count(*)::int from public.consultas_ayuda where en > now() - interval '1 day'));
set role anon;
do $$ begin
  if public.registrar_ayuda('mail', 'recuperar') is not null then raise exception 'FALLA 6: pasó el tope diario'; end if;
  raise notice 'OK 6c: tope diario';
end $$;
reset role;
