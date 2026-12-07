-- Pruebas del tablero de adopción de la plataforma: solo los admins lo ven, cruza empresas
-- con ids reales, devuelve números (no datos de clientes) y nadie escribe la lista de admins.
-- Base con: stub_supabase.sql → stub_storage.sql → migraciones → seed.sql → reloj fijo (hoy = 25/11/2026).
\set ON_ERROR_STOP 1

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa.com'),
  ('aaaaaaaa-0000-4000-8000-000000000005', 'admin@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000009', 'plataforma@trakroad.com')
on conflict do nothing;
insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista') on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol, activo) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', 'Admin', 'administrativo', true),
  -- La admin de plataforma también tiene perfil en Rovirosa (entra a dar soporte)
  ('aaaaaaaa-0000-4000-8000-000000000009', '00000000-0000-4000-8000-000000000001', 'Soporte', 'dueno', true)
on conflict do nothing;
insert into public.admins_plataforma (user_id) values ('aaaaaaaa-0000-4000-8000-000000000009');
insert into auth.webauthn_credentials (user_id) values ('aaaaaaaa-0000-4000-8000-000000000001');
insert into public.accesos (empresa_id, user_id, dia) values
  ('00000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', date '2026-11-25'),
  ('00000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', date '2026-11-20'),
  ('00000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', date '2026-08-01'),
  ('00000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000003', date '2026-11-24');

set role authenticated;

-- 1. Nadie que no sea admin de plataforma ve el tablero (ni el dueño de una empresa)
do $$ begin
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000001', true);
  if public.adopcion_plataforma() is not null then raise exception 'FALLA 1: el dueño de una empresa ve el tablero'; end if;
  if public.soy_admin_plataforma() then raise exception 'FALLA 1: el dueño figura como admin'; end if;
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000003', true);
  if public.adopcion_plataforma() is not null then raise exception 'FALLA 1: otra empresa ve el tablero'; end if;
  raise notice 'OK 1: solo los admins de plataforma ven el tablero';
end $$;

-- 2. Nadie lee ni se agrega a la lista de admins desde la app
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  begin
    insert into public.admins_plataforma (user_id) values ('aaaaaaaa-0000-4000-8000-000000000001');
    raise exception 'FALLA 2: un usuario se hizo admin';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from public.admins_plataforma;
    raise exception 'FALLA 2: un usuario lee la lista de admins';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK 2: la lista de admins no se lee ni se escribe desde la app';
end $$;

-- 3. La admin ve las dos empresas, con sus números (ids reales, no buscados con RLS)
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000009';
do $$
declare
  r jsonb := public.adopcion_plataforma();
  rov jsonb;
  otra jsonb;
begin
  if not public.soy_admin_plataforma() then raise exception 'FALLA 3: la admin no figura como admin'; end if;
  select x into rov from jsonb_array_elements(r->'empresas') x where x->>'id' = '00000000-0000-4000-8000-000000000001';
  select x into otra from jsonb_array_elements(r->'empresas') x where x->>'id' = '00000000-0000-4000-8000-000000000002';
  if rov is null or otra is null then raise exception 'FALLA 3: no ve las dos empresas: %', r->'empresas'; end if;
  if jsonb_array_length(r->'semanas') <> 8 or r->'semanas'->>7 <> '2026-11-23' then raise exception 'FALLA 3: semanas mal armadas: %', r->'semanas'; end if;
  if jsonb_array_length(rov->'semanas') <> 8 then raise exception 'FALLA 3: la empresa no trae 8 semanas'; end if;
  if (rov->'primer'->>'viaje') is null or (rov->'primer'->>'cobro') is null then raise exception 'FALLA 3: sin primer viaje o cobro: %', rov->'primer'; end if;
  if coalesce((rov->'vencido'->>'ARS')::bigint, 0) <= 0 then raise exception 'FALLA 3: Rovirosa (demo) debería tener vencido: %', rov->'vencido'; end if;
  if jsonb_array_length(rov->'vencidos') <> 3 then raise exception 'FALLA 3: vencidos sin las 3 fechas'; end if;
  if (otra->'primer'->>'viaje') is not null or otra->'vencido' <> '{}'::jsonb then raise exception 'FALLA 3: la otra empresa tiene datos de Rovirosa: %', otra; end if;
  raise notice 'OK 3: la admin ve cada empresa con sus propios números, sin mezclar';
end $$;

-- 4. Personas: días de uso de los últimos 60 días, llave, admin marcada; sin choferes ni emails
do $$
declare
  rov jsonb;
  dueno jsonb;
  soporte jsonb;
begin
  select x into rov from jsonb_array_elements(public.adopcion_plataforma()->'empresas') x where x->>'id' = '00000000-0000-4000-8000-000000000001';
  select p into dueno from jsonb_array_elements(rov->'personas') p where p->>'nombre' = 'Dueño demo';
  select p into soporte from jsonb_array_elements(rov->'personas') p where p->>'nombre' = 'Soporte';
  if dueno->'dias' <> '["2026-11-20", "2026-11-25"]'::jsonb then raise exception 'FALLA 4: días del dueño: %', dueno->'dias'; end if;
  if not (dueno->>'llave')::boolean then raise exception 'FALLA 4: no detecta la llave del dueño'; end if;
  if not (soporte->>'es_admin')::boolean or (dueno->>'es_admin')::boolean then raise exception 'FALLA 4: admin mal marcada'; end if;
  if exists (select 1 from jsonb_array_elements(rov->'personas') p where p->>'rol' = 'chofer') then raise exception 'FALLA 4: aparecen choferes'; end if;
  if rov::text ~ '@' then raise exception 'FALLA 4: aparece un email'; end if;
  if rov::text ~ 'cliente' then raise exception 'FALLA 4: aparecen datos de clientes'; end if;
  raise notice 'OK 4: personas con días de uso, llave y admin marcada; sin choferes, emails ni clientes';
end $$;

-- 5. Sin sesión no se puede llamar
reset role;
set role anon;
do $$ begin
  begin
    perform public.adopcion_plataforma();
    raise exception 'FALLA 5: sin sesión pudo llamar';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK 5: sin sesión no se puede llamar al tablero';
end $$;
reset role;
