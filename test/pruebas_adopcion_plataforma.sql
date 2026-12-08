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
  ('00000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000003', date '2026-11-24'),
  ('00000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000005', date '2026-08-01');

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

-- 3. La admin entró con contraseña: tiene que entrar con su llave (es la cuenta que ve todas las empresas)
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000009';
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000009", "amr": [{"method": "password", "timestamp": 1}]}';
do $$ begin
  if public.adopcion_plataforma() <> '{"requiere_llave": true}'::jsonb then raise exception 'FALLA 3: con contraseña ve el tablero'; end if;
  raise notice 'OK 3a: con contraseña la admin no ve el tablero: le pide entrar con Face ID';
end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000009", "amr": [{"method": "passkey", "timestamp": 1}]}';

-- La admin carga un viaje "de soporte" en Rovirosa: no cuenta como carga de la empresa
reset role;
insert into public.viajes (empresa_id, fecha_salida, origen, destino, creado_por, creado_en)
values ('00000000-0000-4000-8000-000000000002', date '2026-11-25', 'A', 'B', 'aaaaaaaa-0000-4000-8000-000000000009', now());
set role authenticated;

-- 3. La admin ve las dos empresas, con sus números (ids reales, no buscados con RLS)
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
  if (otra->'primer'->>'viaje') is not null or otra->'vencido' <> '{}'::jsonb then raise exception 'FALLA 3: la otra empresa tiene datos de Rovirosa (o cuenta el viaje de soporte): %', otra; end if;
  raise notice 'OK 3: la admin ve cada empresa con sus propios números, sin mezclar y sin lo que cargó soporte';
end $$;

-- 3c. Un auto del viaje que cargó soporte, entregado y cobrado (prueba de soporte), no cuenta
--     como entrega: así no salta "Hay entregas pero nunca se registró un cobro" al lado de
--     "100 % cobrado". Entregado y SIN cobrar sí cuenta (plata por cobrar).
reset role;
insert into public.clientes (id, empresa_id, nombre) values ('cccccccc-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002', 'Cliente de soporte');
insert into public.items_viaje (id, empresa_id, viaje_id, cliente_id, precio_centavos, moneda, fecha_entrega)
select 'dddddddd-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', id, 'cccccccc-0000-4000-8000-000000000002', 100000, 'ARS', date '2026-11-24'
from public.viajes where empresa_id = '00000000-0000-4000-8000-000000000002';
set role authenticated;
do $$
declare otra jsonb; rov jsonb;
begin
  select x into otra from jsonb_array_elements(public.adopcion_plataforma()->'empresas') x where x->>'id' = '00000000-0000-4000-8000-000000000002';
  select x into rov from jsonb_array_elements(public.adopcion_plataforma()->'empresas') x where x->>'id' = '00000000-0000-4000-8000-000000000001';
  if (otra->'ultimo'->>'entrega') <> '2026-11-24' then raise exception 'FALLA 3c: el auto de soporte sin cobrar no cuenta: %', otra->'ultimo'; end if;
  if (rov->'ultimo'->>'entrega') is null then raise exception 'FALLA 3c: se perdieron las entregas de la empresa: %', rov->'ultimo'; end if;
end $$;
reset role;
insert into public.pagos (id, empresa_id, cliente_id, fecha, monto_centavos, moneda, titular, creado_por)
values ('eeeeeeee-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', 'cccccccc-0000-4000-8000-000000000002', date '2026-11-24', 100000, 'ARS', 'Prueba', 'aaaaaaaa-0000-4000-8000-000000000009');
insert into public.aplicaciones_pago (empresa_id, pago_id, item_id, monto_centavos)
values ('00000000-0000-4000-8000-000000000002', 'eeeeeeee-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000001', 100000);
set role authenticated;
do $$
declare otra jsonb;
begin
  select x into otra from jsonb_array_elements(public.adopcion_plataforma()->'empresas') x where x->>'id' = '00000000-0000-4000-8000-000000000002';
  if (otra->'ultimo'->>'entrega') is not null then raise exception 'FALLA 3c: cuenta la entrega cobrada del viaje de soporte: %', otra->'ultimo'; end if;
  if (otra->>'entregados_90')::int <> 1 or (otra->>'cobrados_90')::int <> 1 then raise exception 'FALLA 3c: los números de plata sí cuentan todo: %', otra; end if;
end $$;
-- Un viaje sin "creado_por" (cargado antes de que existiera el dato) entregado y cobrado sí cuenta
reset role;
update public.viajes set creado_por = null where empresa_id = '00000000-0000-4000-8000-000000000002';
set role authenticated;
do $$
declare otra jsonb;
begin
  select x into otra from jsonb_array_elements(public.adopcion_plataforma()->'empresas') x where x->>'id' = '00000000-0000-4000-8000-000000000002';
  if (otra->'ultimo'->>'entrega') is distinct from '2026-11-24' then raise exception 'FALLA 3c: se pierde la entrega cobrada de un viaje sin creado_por: %', otra->'ultimo'; end if;
  raise notice 'OK 3c: un auto de soporte entregado y cobrado no cuenta como entrega; sin cobrar, sí (la plata cuenta todo)';
end $$;

-- 4. Personas: días de uso de los últimos 60 días, llave, admin marcada; sin choferes ni emails
do $$
declare
  rov jsonb;
  dueno jsonb;
  soporte jsonb;
begin
  select x into rov from jsonb_array_elements(public.adopcion_plataforma()->'empresas') x where x->>'id' = '00000000-0000-4000-8000-000000000001';
  select p into dueno from jsonb_array_elements(rov->'personas') p where p->>'rol' = 'dueno' and (p->>'orden')::int = 1;
  select p into soporte from jsonb_array_elements(rov->'personas') p where (p->>'es_admin')::boolean;
  if dueno->'dias' <> '["2026-11-20", "2026-11-25"]'::jsonb then raise exception 'FALLA 4: días del dueño: %', dueno->'dias'; end if;
  if dueno->>'ultimo' <> '2026-11-25' then raise exception 'FALLA 4: último ingreso del dueño: %', dueno->>'ultimo'; end if;
  if not (dueno->>'llave')::boolean then raise exception 'FALLA 4: no detecta la llave del dueño'; end if;
  if not (soporte->>'es_admin')::boolean or (dueno->>'es_admin')::boolean then raise exception 'FALLA 4: admin mal marcada'; end if;
  if exists (select 1 from jsonb_array_elements(rov->'personas') p where p->>'rol' = 'chofer') then raise exception 'FALLA 4: aparecen choferes'; end if;
  if rov::text ~ '@' then raise exception 'FALLA 4: aparece un email'; end if;
  if rov::text ~ 'Dueño demo|Soporte|Admin' then raise exception 'FALLA 4: aparecen nombres de personas'; end if;
  if rov::text ~ 'cliente' then raise exception 'FALLA 4: aparecen datos de clientes'; end if;
  if (select p->>'ultimo' from jsonb_array_elements(rov->'personas') p where p->>'rol' = 'administrativo') <> '2026-08-01'
     or (select p->'dias' from jsonb_array_elements(rov->'personas') p where p->>'rol' = 'administrativo') <> '[]'::jsonb then
    raise exception 'FALLA 4: quien no entra hace más de 60 días pierde su último ingreso';
  end if;
  raise notice 'OK 4: personas por rol con días de uso, llave y admin marcada; sin nombres, choferes, emails ni clientes';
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

-- 6. Agregar o sacar un admin queda en la auditoría
do $$ begin
  if not exists (select 1 from public.auditoria where tabla = 'admins_plataforma' and accion = 'INSERT') then
    raise exception 'FALLA 6: el alta de un admin no quedó en la auditoría';
  end if;
  raise notice 'OK 6: el alta de un admin queda en la auditoría';
end $$;
