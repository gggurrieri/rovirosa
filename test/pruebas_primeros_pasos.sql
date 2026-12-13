-- Primeros pasos: los pasos de cada rol, que se tildan solos con los datos, los que dependen de
-- una funcionalidad apagada no aparecen, ocultar la tarjeta, y nada se mezcla entre empresas.
-- Base con: stub_supabase.sql → migraciones → seed → reloj fijo.
\set ON_ERROR_STOP 1
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'chofer@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa.com'),
  ('aaaaaaaa-0000-4000-8000-000000000005', 'romina@demo.com')
on conflict do nothing;
insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista') on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno'),
  ('aaaaaaaa-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'Chofer demo', 'chofer'),
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno')
on conflict do nothing;

create function pg_temp.pasos(p jsonb) returns text language sql as $$
  select string_agg((x ->> 'clave') || case when (x ->> 'hecho')::boolean then '+' else '-' end, ' ')
  from jsonb_array_elements(p -> 'pasos') x
$$;
grant execute on function pg_temp.pasos(jsonb) to authenticated;

-- 1. Dueño que carga todo él (sin administrativo): 6 pasos; el seed ya tiene viajes y cobros
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ declare r jsonb := public.mis_primeros_pasos(); begin
  if pg_temp.pasos(r) <> 'llave- avisos- viaje+ link_chofer- cobro+ recordatorio-' or r ->> 'rol' <> 'dueno' or (r ->> 'oculto')::boolean then
    raise exception 'FALLA 1: %', r;
  end if;
  raise notice 'OK 1: el dueño solo ve 6 pasos y lo ya hecho cuenta';
end $$;

-- 2. Con un administrativo activo, cada uno ve los suyos
reset role;
insert into public.perfiles (user_id, empresa_id, nombre, rol) values
  ('aaaaaaaa-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', 'Romina', 'administrativo');
set role authenticated;
do $$ declare r jsonb := public.mis_primeros_pasos(); begin
  if pg_temp.pasos(r) <> 'llave- avisos- mover_viaje- recordatorio-' then raise exception 'FALLA 2a: %', r; end if;
end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000005"}';
do $$ declare r jsonb := public.mis_primeros_pasos(); begin
  if pg_temp.pasos(r) <> 'viaje+ link_chofer- cobro+ recibo- gasto-' or r ->> 'rol' <> 'administrativo' then
    raise exception 'FALLA 2b: %', r;
  end if;
  raise notice 'OK 2: con administrativo, el dueño ve 4 pasos y la oficina 5';
end $$;

-- 2b. Lo que se parece pero no es el paso no tilda nada: cancelar un viaje, «Ya lo llamé»,
--     y el recibo de un pago anulado
reset role;
insert into public.auditoria (empresa_id, tabla, registro_id, accion, antes, despues, usuario)
select v.empresa_id, 'viajes', v.id, 'UPDATE', '{"estado": "programado"}', '{"estado": "cancelado"}', 'aaaaaaaa-0000-4000-8000-000000000001'
from public.viajes v where v.empresa_id = '00000000-0000-4000-8000-000000000001' limit 1;
insert into public.recordatorios (empresa_id, cliente_id, enviado_por, canal, etapa)
select '00000000-0000-4000-8000-000000000001', c.id, 'aaaaaaaa-0000-4000-8000-000000000001', 'llamada', 3
from public.clientes c where c.empresa_id = '00000000-0000-4000-8000-000000000001' limit 1;
create temp table pago_anulado as
select p.id from public.pagos p where p.empresa_id = '00000000-0000-4000-8000-000000000001' and p.anulado_en is null limit 1;
update public.pagos set anulado_en = now(), anulado_motivo = 'prueba' where id = (select id from pago_anulado);
insert into public.recibos (empresa_id, pago_id, numero, token, detalle)
select '00000000-0000-4000-8000-000000000001', id, 900, repeat('d', 64), '{}' from pago_anulado;
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ declare r jsonb := public.mis_primeros_pasos(); begin
  if pg_temp.pasos(r) <> 'llave- avisos- mover_viaje- recordatorio-' then raise exception 'FALLA 2b: dueño %', r; end if;
end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000005"}';
do $$ declare r jsonb := public.mis_primeros_pasos(); begin
  if (r -> 'pasos') @> '[{"clave": "recibo", "hecho": true}]' then raise exception 'FALLA 2b: recibo de pago anulado %', r; end if;
  raise notice 'OK 2b: cancelar, llamar y un recibo anulado no tildan pasos';
end $$;

-- 3. Los pasos se tildan solos con lo que pasa de verdad
reset role;
insert into auth.webauthn_credentials (user_id) values ('aaaaaaaa-0000-4000-8000-000000000001');
insert into public.suscripciones_push (empresa_id, user_id, endpoint, p256dh, auth)
values ('00000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001',
        'https://fcm.googleapis.com/fcm/send/prueba', repeat('a', 60), repeat('b', 20));
-- El dueño deslizó «Empezó el viaje» (lo registra la auditoría con su usuario)
insert into public.auditoria (empresa_id, tabla, registro_id, accion, antes, despues, usuario)
select v.empresa_id, 'viajes', v.id, 'UPDATE', '{"estado": "programado"}', '{"estado": "en_viaje"}', 'aaaaaaaa-0000-4000-8000-000000000001'
from public.viajes v where v.empresa_id = '00000000-0000-4000-8000-000000000001' limit 1;
-- Un cambio del viaje que no es de estado no cuenta
insert into public.auditoria (empresa_id, tabla, registro_id, accion, antes, despues, usuario)
select v.empresa_id, 'viajes', v.id, 'UPDATE', '{"estado": "programado"}', '{"estado": "programado"}', 'aaaaaaaa-0000-4000-8000-000000000005'
from public.viajes v where v.empresa_id = '00000000-0000-4000-8000-000000000001' limit 1;
insert into public.recordatorios (empresa_id, cliente_id, enviado_por)
select '00000000-0000-4000-8000-000000000001', c.id, 'aaaaaaaa-0000-4000-8000-000000000001'
from public.clientes c where c.empresa_id = '00000000-0000-4000-8000-000000000001' limit 1;
insert into public.links_entrega (empresa_id, viaje_id, token, vence)
select '00000000-0000-4000-8000-000000000001', v.id, repeat('c', 64), public.hoy_ar() + 5
from public.viajes v where v.empresa_id = '00000000-0000-4000-8000-000000000001' limit 1;
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ declare r jsonb := public.mis_primeros_pasos(); begin
  if pg_temp.pasos(r) <> 'llave+ avisos+ mover_viaje+ recordatorio+' then raise exception 'FALLA 3a: %', r; end if;
end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000005"}';
do $$ declare r jsonb := public.mis_primeros_pasos(); begin
  -- Romina no deslizó ningún viaje (su cambio no fue de estado) y el link cuenta para la empresa
  if pg_temp.pasos(r) <> 'viaje+ link_chofer+ cobro+ recibo- gasto-' then raise exception 'FALLA 3b: %', r; end if;
  raise notice 'OK 3: Face ID, avisos, viaje movido, recordatorio y link se tildan solos';
end $$;

-- 4. Avisos dados de baja no cuentan
reset role;
update public.suscripciones_push set baja_en = now() where user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ declare r jsonb := public.mis_primeros_pasos(); begin
  if pg_temp.pasos(r) <> 'llave+ avisos- mover_viaje+ recordatorio+' then raise exception 'FALLA 4: %', r; end if;
  raise notice 'OK 4: avisos dados de baja vuelven a estar pendientes';
end $$;

-- 5. Funcionalidades apagadas: sus pasos no aparecen; la tarjeta entera se apaga
reset role;
insert into public.funciones_empresa (empresa_id, funcion, activa, cambiado_por) values
  ('00000000-0000-4000-8000-000000000001', 'notificaciones', false, 'aaaaaaaa-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000001', 'gastos', false, 'aaaaaaaa-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000001', 'constancia', false, 'aaaaaaaa-0000-4000-8000-000000000001');
set role authenticated;
do $$ declare r jsonb := public.mis_primeros_pasos(); begin
  if pg_temp.pasos(r) <> 'llave+ mover_viaje+ recordatorio+' then raise exception 'FALLA 5a: %', r; end if;
end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000005"}';
do $$ declare r jsonb := public.mis_primeros_pasos(); begin
  if pg_temp.pasos(r) <> 'viaje+ cobro+ recibo-' then raise exception 'FALLA 5b: %', r; end if;
end $$;
reset role;
insert into public.funciones_empresa (empresa_id, funcion, activa, cambiado_por) values
  ('00000000-0000-4000-8000-000000000001', 'primeros_pasos', false, 'aaaaaaaa-0000-4000-8000-000000000001');
set role authenticated;
do $$ begin
  if public.mis_primeros_pasos() is not null then raise exception 'FALLA 5c: con la tarjeta apagada devuelve algo'; end if;
  begin
    perform public.ocultar_primeros_pasos();
    raise exception 'FALLA 5d: con la tarjeta apagada se oculta igual';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 5: lo apagado no aparece y la tarjeta se apaga por empresa';
end $$;
reset role;
update public.funciones_empresa set activa = true where empresa_id = '00000000-0000-4000-8000-000000000001';

-- 6. El chofer y quien no tiene perfil activo no tienen tarjeta
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000002"}';
do $$ begin
  if public.mis_primeros_pasos() is not null then raise exception 'FALLA 6a: el chofer tiene tarjeta'; end if;
  begin
    perform public.ocultar_primeros_pasos();
    raise exception 'FALLA 6b: el chofer oculta';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.perfiles set activo = false where user_id = 'aaaaaaaa-0000-4000-8000-000000000005';
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000005"}';
do $$ begin
  if public.mis_primeros_pasos() is not null then raise exception 'FALLA 6c: un usuario desactivado tiene tarjeta'; end if;
  raise notice 'OK 6: chofer y usuarios desactivados no tienen tarjeta';
end $$;

-- 7. Ocultar: una vez, solo con la función, y cada uno ve solo lo suyo
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ begin
  perform public.ocultar_primeros_pasos();
  perform public.ocultar_primeros_pasos();
  if not (public.mis_primeros_pasos() ->> 'oculto')::boolean then raise exception 'FALLA 7a: no quedó oculta'; end if;
  begin
    insert into public.primeros_pasos_ocultos (user_id, empresa_id) values ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002');
    raise exception 'FALLA 7b: se escribe la tabla directo';
  exception when insufficient_privilege then null; end;
  begin
    update public.primeros_pasos_ocultos set oculto_en = now();
    raise exception 'FALLA 7c: se cambia la tabla directo';
  exception when insufficient_privilege then null; end;
  begin
    delete from public.primeros_pasos_ocultos;
    raise exception 'FALLA 7d: se borra';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 7: ocultar es una vez, solo con la función, y no se borra';
end $$;
reset role;
do $$ begin
  if (select count(*) from public.auditoria where tabla = 'primeros_pasos_ocultos' and registro_id = 'aaaaaaaa-0000-4000-8000-000000000001'
      and empresa_id = '00000000-0000-4000-8000-000000000001') <> 1 then
    raise exception 'FALLA 7e: ocultar no quedó en auditoría una sola vez';
  end if;
end $$;
set role authenticated;

-- 8. Aislamiento entre empresas (ids reales): la otra empresa no ve lo de Rovirosa
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000003"}';
do $$ declare r jsonb := public.mis_primeros_pasos(); begin
  if pg_temp.pasos(r) <> 'llave- avisos- viaje- link_chofer- cobro- recordatorio-' or (r ->> 'oculto')::boolean then
    raise exception 'FALLA 8a: %', r;
  end if;
  if (select count(*) from public.primeros_pasos_ocultos) <> 0 then raise exception 'FALLA 8b: ve la fila de otra persona'; end if;
  if exists (select 1 from public.primeros_pasos_ocultos where user_id = 'aaaaaaaa-0000-4000-8000-000000000001') then
    raise exception 'FALLA 8c: ve que el dueño de Rovirosa ocultó la tarjeta';
  end if;
  raise notice 'OK 8: la otra empresa no ve viajes, cobros ni la tarjeta oculta de Rovirosa';
end $$;

-- 9. Nadie sin sesión la usa
reset role;
set role anon;
do $$ begin
  begin
    perform public.mis_primeros_pasos();
    raise exception 'FALLA 9: anónimo';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 9: sin sesión no se puede';
end $$;
