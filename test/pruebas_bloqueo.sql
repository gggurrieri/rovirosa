-- Pruebas del bloqueo por inactividad: minutos por empresa y por rol.
-- Base con: stub_supabase.sql → stub_storage.sql → migraciones → seed.sql → reloj fijo.
\set ON_ERROR_STOP 1

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'chofer@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa.com'),
  ('aaaaaaaa-0000-4000-8000-000000000005', 'admin@demo.com')
on conflict do nothing;
insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista') on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno'),
  ('aaaaaaaa-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'Chofer', 'chofer'),
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno'),
  ('aaaaaaaa-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', 'Admin', 'administrativo')
on conflict do nothing;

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
grant execute on all functions in schema pg_temp to authenticated;

set role authenticated;

set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  if (select case public.mi_rol() when 'dueno' then bloqueo_minutos_dueno else bloqueo_minutos_administrativo end from public.empresas) <> 5 then raise exception 'FALLA 1: dueño %', (select case public.mi_rol() when 'dueno' then bloqueo_minutos_dueno else bloqueo_minutos_administrativo end from public.empresas); end if;
  raise notice 'OK 1: por defecto el dueño se bloquea a los 5 minutos';
end $$;

set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ begin
  if (select case public.mi_rol() when 'dueno' then bloqueo_minutos_dueno else bloqueo_minutos_administrativo end from public.empresas) <> 30 then raise exception 'FALLA 2: admin %', (select case public.mi_rol() when 'dueno' then bloqueo_minutos_dueno else bloqueo_minutos_administrativo end from public.empresas); end if;
  perform pg_temp.espera_error($q$ select public.guardar_bloqueo(10, 60) $q$, 'Solo el dueño', '2a');
  raise notice 'OK 2: el administrativo, a los 30 minutos, y no puede cambiarlo';
end $$;

set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform public.guardar_bloqueo(10, 0);
  if (select case public.mi_rol() when 'dueno' then bloqueo_minutos_dueno else bloqueo_minutos_administrativo end from public.empresas) <> 10 then raise exception 'FALLA 3: dueño'; end if;
  perform pg_temp.espera_error($q$ select public.guardar_bloqueo(-1, 30) $q$, 'Los minutos de bloqueo van de 0', '3a');
  perform pg_temp.espera_error($q$ select public.guardar_bloqueo(5, 241) $q$, 'Los minutos de bloqueo van de 0', '3b');
  -- Ni por la política de update de empresas se puede guardar un valor inválido
  perform pg_temp.espera_error($q$ update public.empresas set bloqueo_minutos_dueno = 999 $q$, 'new row for relation "empresas" violates check constraint', '3c');
  raise notice 'OK 3: el dueño cambia los minutos (0 = nunca) y los valores fuera de rango se rechazan';
end $$;

set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ begin
  if (select case public.mi_rol() when 'dueno' then bloqueo_minutos_dueno else bloqueo_minutos_administrativo end from public.empresas) <> 0 then raise exception 'FALLA 4: admin debería quedar en 0'; end if;
  raise notice 'OK 4: el cambio del dueño aplica al administrativo de su empresa';
end $$;

set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ begin
  if (select case public.mi_rol() when 'dueno' then bloqueo_minutos_dueno else bloqueo_minutos_administrativo end from public.empresas) <> 5 then raise exception 'FALLA 5: otra empresa %', (select case public.mi_rol() when 'dueno' then bloqueo_minutos_dueno else bloqueo_minutos_administrativo end from public.empresas); end if;
  perform public.guardar_bloqueo(1, 1);
  raise notice 'OK 5: otra empresa conserva sus propios minutos';
end $$;

reset role;
do $$ begin
  if (select bloqueo_minutos_dueno from public.empresas where id = '00000000-0000-4000-8000-000000000001') <> 10 then
    raise exception 'FALLA 6: otra empresa cambió los minutos de Rovirosa';
  end if;
  raise notice 'OK 6: cada empresa cambia solo lo suyo';
end $$;

-- Casos agregados por la revisión de seguridad
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
do $$ begin
  perform pg_temp.espera_error($q$ select public.guardar_bloqueo(0, 0) $q$, 'Solo el dueño', '7a');
  raise notice 'OK 7: el chofer no cambia el bloqueo';
end $$;

set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ begin
  update public.empresas set bloqueo_minutos_administrativo = 240;
  raise notice 'OK 8a: (el update directo del administrativo no da error: la política lo filtra)';
end $$;

set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ begin
  update public.empresas set bloqueo_minutos_dueno = 0 where id = '00000000-0000-4000-8000-000000000001';
  raise notice 'OK 8b: (el update de otra empresa con el id real no da error: la política lo filtra)';
end $$;

reset role;
do $$ begin
  if (select bloqueo_minutos_administrativo from public.empresas where id = '00000000-0000-4000-8000-000000000001') <> 0
     or (select bloqueo_minutos_dueno from public.empresas where id = '00000000-0000-4000-8000-000000000001') <> 10 then
    raise exception 'FALLA 8: un update directo cambió los minutos de Rovirosa';
  end if;
  raise notice 'OK 8: ni el administrativo ni otra empresa cambian los minutos con un update directo';
end $$;
