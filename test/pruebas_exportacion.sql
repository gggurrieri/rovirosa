-- Pruebas de "Exportar todos los datos": solo el dueño, sin secretos, sin datos de otra empresa.
-- Base con: stub_supabase.sql → stub_storage.sql → migraciones → seed.sql → reloj fijo.
\set ON_ERROR_STOP 1

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'chofer@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa.com'),
  ('aaaaaaaa-0000-4000-8000-000000000005', 'admin@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000006', 'exdueno@demo.com')
on conflict do nothing;
insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista') on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol, activo) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'Chofer', 'chofer', true),
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', 'Admin', 'administrativo', true),
  ('aaaaaaaa-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000001', 'Ex dueño', 'dueno', false)
on conflict do nothing;

-- Ids reales (buscados sin RLS): las pruebas de aislamiento los usan desde otra empresa.
create temp table r as
select (select id from public.viajes where empresa_id = '00000000-0000-4000-8000-000000000001' and numero = 12) as v12,
       array(select id from public.items_viaje where viaje_id = (select id from public.viajes where empresa_id = '00000000-0000-4000-8000-000000000001' and numero = 12) order by id) as items12,
       'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADwCAYAAADcthp2AAACRUlEQVR42u3BMQEAAADCoPVPbQwfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgay2gAAWZOb6AAAAAASUVORK5CYII='::text as firma;
grant select on r to anon, authenticated;
create temp table t (cual text primary key, valor text);
grant select, insert on t to anon, authenticated;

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
grant execute on all functions in schema pg_temp to anon, authenticated;

-- Entrega 1b: para entregar, cada auto necesita ficha con patente o N.º de chasis (lo que pasa
-- sin identificar se prueba en pruebas_identificacion_obligatoria.sql).
insert into public.vehiculos (id, empresa_id, cliente_id, marca, modelo)
select md5('auto' || i.id::text)::uuid, i.empresa_id, i.cliente_id, 'Auto', 'de prueba'
from public.items_viaje i where i.vehiculo_id is null on conflict do nothing;
update public.items_viaje set vehiculo_id = md5('auto' || id::text)::uuid where vehiculo_id is null;
update public.vehiculos set vin = upper(left(md5(id::text), 12)) where dominio is null and vin is null;
-- Preparación como dueño: un link de chofer, un calendario y una constancia.
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ declare d jsonb; begin
  insert into t values ('link', public.link_entrega((select v12 from r)));
  insert into t values ('ical', public.token_calendario());
  d := public.registrar_constancia((select v12 from r), array[(select items12[1] from r)], 'Ana Gómez', '27888999', 'Sin novedad', (select firma from r));
  insert into t select 'constancia', id::text from public.constancias where numero = (d ->> 'numero')::bigint;
  if (select valor from t where cual = 'constancia') is null then raise exception 'FALLA 0: no se registró la constancia'; end if;
end $$;

-- 1. La auditoría no guarda tokens (link del chofer, calendario, constancia)
reset role;
do $$ begin
  if exists (select 1 from public.auditoria where (antes ? 'token') or (despues ? 'token') or (antes ? 'firma') or (despues ? 'firma')) then
    raise exception 'FALLA 1: la auditoría tiene un token o una firma';
  end if;
  if exists (select 1 from public.auditoria a, t where t.cual in ('link', 'ical') and (a.antes::text like '%' || t.valor || '%' or a.despues::text like '%' || t.valor || '%')) then
    raise exception 'FALLA 1: el token aparece en la auditoría';
  end if;
  if not exists (select 1 from public.auditoria where tabla = 'links_entrega') then
    raise exception 'FALLA 1: el link del chofer dejó de auditarse';
  end if;
  raise notice 'OK 1: la auditoría registra los links y el calendario, pero sin sus tokens';
end $$;

-- 2. Las vistas de exportación no tienen firma ni token
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name in ('v_export_constancias', 'v_export_auditoria')
               and column_name in ('firma', 'token', 'token_vence', 'link_id', 'empresa_id')) then
    raise exception 'FALLA 2: una vista de exportación expone firma, token o empresa';
  end if;
  raise notice 'OK 2: las vistas de exportación no tienen firma ni token';
end $$;

-- 3. El dueño exporta: ve sus constancias y queda registrado
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ declare v_id uuid; begin
  if (select count(*) from public.v_export_constancias) <> 1
     or (select receptor_dni from public.v_export_constancias) <> '27888999'
     or (select cargada_por from public.v_export_constancias) <> 'Dueño demo' then
    raise exception 'FALLA 3: constancias %', (select json_agg(c) from public.v_export_constancias c);
  end if;
  if (select count(*) from public.v_export_auditoria) = 0 then raise exception 'FALLA 3: auditoría vacía'; end if;
  if exists (select 1 from public.v_export_auditoria where antes::text like '%@demo.com%' or despues::text like '%@demo.com%') then
    raise exception 'FALLA 3: el historial exportado tiene emails de usuarios';
  end if;
  v_id := public.registrar_exportacion('{"archivos": 16}');
  if (select count(*) from public.auditoria where tabla = 'exportacion' and registro_id = v_id
        and usuario = 'aaaaaaaa-0000-4000-8000-000000000001' and empresa_id = '00000000-0000-4000-8000-000000000001') <> 1 then
    raise exception 'FALLA 3: la exportación no quedó en la auditoría';
  end if;
  raise notice 'OK 3: el dueño ve sus constancias para exportar y la exportación queda en la auditoría';
end $$;

-- 4. El dueño no puede escribir la auditoría a mano
select pg_temp.espera_error($q$ insert into public.auditoria (empresa_id, tabla, accion) values ('00000000-0000-4000-8000-000000000001', 'exportacion', 'EXPORTAR') $q$, 'new row violates row-level security', '4');
select pg_temp.espera_error($q$ select public.registrar_exportacion('[1, 2]') $q$, 'Resumen de exportación inválido', '4b');
do $$ begin raise notice 'OK 4: la auditoría no se escribe a mano y el resumen se valida'; end $$;

-- 5. El administrativo y el chofer no exportan
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
select pg_temp.espera_error($q$ select public.registrar_exportacion() $q$, 'Solo el dueño puede exportar', '5a');
do $$ begin
  if (select count(*) from public.v_export_constancias) <> 0 or (select count(*) from public.v_export_auditoria) <> 0 then
    raise exception 'FALLA 5: el administrativo ve constancias o auditoría para exportar';
  end if;
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
select pg_temp.espera_error($q$ select public.registrar_exportacion() $q$, 'Solo el dueño puede exportar', '5b');
do $$ begin raise notice 'OK 5: el administrativo y el chofer no pueden exportar'; end $$;

-- 6. Un dueño desactivado no exporta
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000006';
select pg_temp.espera_error($q$ select public.registrar_exportacion() $q$, 'Iniciá sesión para exportar', '6');
do $$ begin raise notice 'OK 6: un dueño desactivado no puede exportar'; end $$;

-- 7. El dueño de otra empresa no ve nada de la primera (ids reales)
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ begin
  if (select count(*) from public.v_export_constancias where id = (select valor from t where cual = 'constancia')::uuid) <> 0
     or (select count(*) from public.v_export_auditoria where registro_id = (select v12 from r)) <> 0
     or (select count(*) from public.v_export_auditoria where tabla = 'exportacion') <> 0
     or (select count(*) from public.viajes where id = (select v12 from r)) <> 0
     or (select count(*) from public.v_items_saldo where viaje_id = (select v12 from r)) <> 0 then
    raise exception 'FALLA 7: la otra empresa ve datos ajenos';
  end if;
  perform public.registrar_exportacion();
  if (select count(*) from public.v_export_auditoria where tabla = 'exportacion') <> 1 then
    raise exception 'FALLA 7: su propia exportación no quedó';
  end if;
  raise notice 'OK 7: otra empresa exporta solo lo suyo';
end $$;

-- 8. Sin sesión no hay nada
reset role;
set role anon;
set request.jwt.claim.sub = '';
select pg_temp.espera_error($q$ select public.registrar_exportacion() $q$, 'permission denied', '8a');
select pg_temp.espera_error($q$ select count(*) from public.v_export_constancias $q$, 'permission denied', '8b');
select pg_temp.espera_error($q$ select count(*) from public.v_export_auditoria $q$, 'permission denied', '8c');
do $$ begin raise notice 'OK 8: sin sesión no se exporta nada'; end $$;

-- 9. Freno: hasta 10 exportaciones por hora por empresa
reset role;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  for i in 1..9 loop perform public.registrar_exportacion(); end loop; -- ya había 1
end $$;
select pg_temp.espera_error($q$ select public.registrar_exportacion() $q$, 'Exportaste muchas veces seguidas', '9');
do $$ begin raise notice 'OK 9: la exportación 11 de la hora se frena'; end $$;

-- 10. Los cambios de configuración de la empresa quedan con su empresa (los ve el dueño)
do $$ begin
  perform public.guardar_bloqueo(10, 5);
  if (select count(*) from public.v_export_auditoria where tabla = 'empresas') = 0 then
    raise exception 'FALLA 10: el cambio de configuración no aparece en la auditoría del dueño';
  end if;
  raise notice 'OK 10: los cambios de configuración quedan en la auditoría de la empresa';
end $$;
