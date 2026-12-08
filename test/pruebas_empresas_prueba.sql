-- Pruebas de las empresas de prueba (demos y ensayos): solo soporte las marca, el tablero
-- las devuelve marcadas y el resumen diario de Telegram no las incluye.
-- Base con: stub_supabase.sql → stub_storage.sql → migraciones → seed.sql → reloj fijo (hoy = 25/11/2026).
\set ON_ERROR_STOP 1

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa.com'),
  ('aaaaaaaa-0000-4000-8000-000000000009', 'plataforma@trakroad.com')
on conflict do nothing;
insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista') on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol, activo) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno', true)
on conflict do nothing;
insert into public.admins_plataforma (user_id) values ('aaaaaaaa-0000-4000-8000-000000000009');

-- 1. Una empresa nueva no es de prueba
do $$ begin
  if exists (select 1 from public.empresas where es_prueba) then raise exception 'FALLA 1: hay empresas de prueba sin marcarlas'; end if;
  raise notice 'OK 1: por defecto ninguna empresa es de prueba';
end $$;

-- 2. El dueño no puede marcar su empresa como de prueba (se escondería del tablero de soporte),
--    pero sigue pudiendo cambiar su configuración
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  begin
    update public.empresas set es_prueba = true where id = '00000000-0000-4000-8000-000000000001';
    raise exception 'FALLA 2: el dueño marcó su empresa como de prueba';
  exception when insufficient_privilege then null;
  end;
  update public.empresas set bloqueo_minutos_dueno = 30 where id = '00000000-0000-4000-8000-000000000001';
  if not found then raise exception 'FALLA 2: el dueño ya no puede cambiar su configuración'; end if;
  raise notice 'OK 2: el dueño no se marca como de prueba, pero configura su empresa';
end $$;

-- 3. Soporte la marca a mano (SQL Editor: sin usuario de la app); también la desmarca
reset role;
reset request.jwt.claim.sub;
reset request.jwt.claims;
update public.empresas set es_prueba = true where id = '00000000-0000-4000-8000-000000000002';
do $$ begin
  if not (select es_prueba from public.empresas where id = '00000000-0000-4000-8000-000000000002') then
    raise exception 'FALLA 3: soporte no pudo marcarla';
  end if;
  raise notice 'OK 3: soporte marca una empresa como de prueba desde la base';
end $$;

-- 3b. Una vez marcada, el dueño tampoco la desmarca
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ begin
  begin
    update public.empresas set es_prueba = false where id = '00000000-0000-4000-8000-000000000002';
    raise exception 'FALLA 3b: el dueño desmarcó su empresa de prueba';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK 3b: el dueño no la desmarca';
end $$;

-- 3c. Solo con el pase completo (como lo manda la API, sin claim.sub suelto), tampoco
reset request.jwt.claim.sub;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000003", "role": "authenticated"}';
do $$ begin
  begin
    update public.empresas set es_prueba = false where id = '00000000-0000-4000-8000-000000000002';
    raise exception 'FALLA 3c: con el pase de la API el dueño desmarcó su empresa';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK 3c: con el pase de la API tampoco';
end $$;

-- 3d. Sin sesión, ni siquiera a través de una función de la base (links del chofer)
reset role;
set request.jwt.claims = '{"role": "anon"}';
do $$ begin
  begin
    update public.empresas set es_prueba = false where id = '00000000-0000-4000-8000-000000000002';
    raise exception 'FALLA 3d: sin sesión se desmarcó una empresa';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK 3d: sin sesión, tampoco desde una función de la base';
end $$;
reset request.jwt.claims;
set role authenticated;

-- 4. El tablero la devuelve marcada (ids reales, no buscados con RLS)
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000009';
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000009", "amr": [{"method": "passkey", "timestamp": 1}]}';
do $$
declare
  r jsonb := public.adopcion_plataforma();
  prueba jsonb;
  real jsonb;
begin
  select x into prueba from jsonb_array_elements(r->'empresas') x where x->>'id' = '00000000-0000-4000-8000-000000000002';
  select x into real from jsonb_array_elements(r->'empresas') x where x->>'id' = '00000000-0000-4000-8000-000000000001';
  if prueba is null or real is null then raise exception 'FALLA 4: faltan empresas en el tablero: %', r; end if;
  if (prueba->>'es_prueba')::boolean is not true then raise exception 'FALLA 4: la de prueba no viene marcada'; end if;
  if (real->>'es_prueba')::boolean is not false then raise exception 'FALLA 4: la real viene marcada'; end if;
  raise notice 'OK 4: el tablero devuelve la marca de cada empresa';
end $$;

-- 5. El resumen diario no incluye la empresa de prueba (ni sus avisos)
reset role;
reset request.jwt.claim.sub;
reset request.jwt.claims;
do $$
declare v text := public.salud_resumen_texto();
begin
  if v like '%Otra transportista%' then raise exception 'FALLA 5: la empresa de prueba aparece en el resumen: %', v; end if;
  if v not like '%Rovirosa (demo):%' then raise exception 'FALLA 5: falta la empresa real: %', v; end if;
  if v not like '%(1 empresa de prueba no se cuenta.)%' then raise exception 'FALLA 5: no dice cuántas quedaron afuera: %', v; end if;
  raise notice 'OK 5: el resumen diario no incluye las empresas de prueba';
end $$;

-- 5b. Si todas son de prueba, lo dice (no parece un resumen cortado)
update public.empresas set es_prueba = true;
do $$
declare v text := public.salud_resumen_texto();
begin
  if v not like '%Todavía no hay empresas reales (2 de prueba, no se cuentan).%' then raise exception 'FALLA 5b: %', v; end if;
  raise notice 'OK 5b: si todas son de prueba, el resumen lo aclara';
end $$;
update public.empresas set es_prueba = false where id = '00000000-0000-4000-8000-000000000001';

-- 6. Desmarcada por soporte, vuelve al resumen
update public.empresas set es_prueba = false where id = '00000000-0000-4000-8000-000000000002';
do $$
declare v text := public.salud_resumen_texto();
begin
  if v not like '%Otra transportista:%' then raise exception 'FALLA 6: desmarcada no vuelve al resumen: %', v; end if;
  raise notice 'OK 6: desmarcada, vuelve a contar';
end $$;
