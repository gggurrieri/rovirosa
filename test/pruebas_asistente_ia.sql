-- Pruebas del asistente con IA (etapa 1): modo y tope por empresa, tope global, reservas que cuentan
-- aunque nadie las cierre, cierre solo por quien reservó, nadie toca las tablas directo, solo soporte
-- con Face ID reciente cambia modo y topes, y cada empresa ve solo lo suyo.
-- Base con: stub_supabase.sql → migraciones → seed → reloj fijo.
\set ON_ERROR_STOP 1
select format('{"sub": "aaaaaaaa-0000-4000-8000-000000000009", "amr": [{"method": "passkey", "timestamp": %s}]}', extract(epoch from now())::bigint) as soporte_llave \gset
select '{"sub": "aaaaaaaa-0000-4000-8000-000000000009", "amr": [{"method": "passkey", "timestamp": 1}]}' as soporte_viejo \gset

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'admin@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa.com'),
  ('aaaaaaaa-0000-4000-8000-000000000004', 'chofer@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000009', 'plataforma@trakroad.com')
on conflict do nothing;
insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista') on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol, activo) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'Admin demo', 'administrativo', true),
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000001', 'Chofer demo', 'chofer', true),
  ('aaaaaaaa-0000-4000-8000-000000000009', '00000000-0000-4000-8000-000000000001', 'Soporte', 'dueno', true)
on conflict do nothing;
insert into public.admins_plataforma (user_id) values ('aaaaaaaa-0000-4000-8000-000000000009');

-- 1. Nadie toca las tablas directo; sin la funcionalidad, «apagado»; el chofer, «sin_permiso»
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ begin
  begin perform count(*) from public.consultas_ia; raise exception 'FALLA 1: lee consultas_ia';
  exception when insufficient_privilege then null; end;
  begin perform count(*) from public.asistente_empresa; raise exception 'FALLA 1: lee asistente_empresa';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.asistente_empresa (empresa_id, modo, tope_diario, cambiado_por)
    values ('00000000-0000-4000-8000-000000000001', 'ia', 1000, 'aaaaaaaa-0000-4000-8000-000000000001');
    raise exception 'FALLA 1: el dueño se pone la IA solo';
  exception when insufficient_privilege then null; end;
  begin update public.plataforma_config set tope_ia_diario = 100000; raise exception 'FALLA 1: el dueño cambia el tope global';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.consultas_ia (empresa_id, quien, rol, dia) values ('00000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'dueno', current_date);
    raise exception 'FALLA 1: inserta consultas directo';
  exception when insufficient_privilege then null; end;
  if public.reservar_consulta_ia() ->> 'motivo' <> 'apagado' then raise exception 'FALLA 1: reservó sin la funcionalidad'; end if;
  if public.mi_asistente() ->> 'modo' <> 'no' then raise exception 'FALLA 1: mi_asistente sin la funcionalidad'; end if;
end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000004"}';
do $$ begin
  if public.reservar_consulta_ia() ->> 'motivo' <> 'sin_permiso' then raise exception 'FALLA 1: el chofer reserva'; end if;
  if public.asistente_beta_activo() then raise exception 'FALLA 1: el chofer ve el asistente'; end if;
  raise notice 'OK 1: nadie toca las tablas, sin funcionalidad «apagado» y el chofer nunca';
end $$;

-- 2. Cambiar modo y topes: ni el dueño, ni soporte con contraseña, ni con Face ID viejo; sí con Face ID reciente
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ begin
  begin perform public.cambiar_asistente_empresa('00000000-0000-4000-8000-000000000001', 'ia', 1000); raise exception 'FALLA 2: el dueño cambia el modo';
  exception when insufficient_privilege then null; end;
  begin perform public.cambiar_tope_ia_global(100000, 'quiero más'); raise exception 'FALLA 2: el dueño cambia el tope global';
  exception when insufficient_privilege then null; end;
  if public.asistente_ia_plataforma() is not null then raise exception 'FALLA 2: el dueño lee el resumen'; end if;
end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000009", "amr": [{"method": "password", "timestamp": 1}]}';
do $$ begin
  begin perform public.cambiar_asistente_empresa('00000000-0000-4000-8000-000000000001', 'ia', 5); raise exception 'FALLA 2: soporte con contraseña cambia';
  exception when insufficient_privilege then null; end;
  if public.asistente_ia_plataforma() is not null then raise exception 'FALLA 2: soporte con contraseña lee el resumen'; end if;
end $$;
set request.jwt.claims = :'soporte_viejo';
do $$ begin
  begin perform public.cambiar_asistente_empresa('00000000-0000-4000-8000-000000000001', 'ia', 5); raise exception 'FALLA 2: soporte con Face ID viejo cambia';
  exception when sqlstate '28000' then null; end;
  begin perform public.cambiar_tope_ia_global(10, 'prueba vieja'); raise exception 'FALLA 2: soporte con Face ID viejo cambia el global';
  exception when sqlstate '28000' then null; end;
end $$;
set request.jwt.claims = :'soporte_llave';
do $$ begin
  begin perform public.cambiar_asistente_empresa('00000000-0000-4000-8000-000000000001', 'otro', 5); raise exception 'FALLA 2: aceptó un modo raro';
  exception when sqlstate '22023' then null; end;
  begin perform public.cambiar_asistente_empresa('00000000-0000-4000-8000-000000000001', 'ia', 1001); raise exception 'FALLA 2: aceptó un tope enorme';
  exception when sqlstate '22023' then null; end;
  begin perform public.cambiar_asistente_empresa('00000000-0000-4000-8000-0000000000ff', 'ia', 5); raise exception 'FALLA 2: aceptó una empresa que no existe';
  exception when sqlstate '22023' then null; end;
  begin perform public.cambiar_tope_ia_global(10, ''); raise exception 'FALLA 2: tope global sin motivo';
  exception when sqlstate '22023' then null; end;
  begin perform public.cambiar_asistente_empresa('00000000-0000-4000-8000-000000000001', 'ia', 2); raise exception 'FALLA 2: prendió la IA con el beta apagado';
  exception when sqlstate '22023' then null; end;
  perform public.cambiar_asistente_empresa('00000000-0000-4000-8000-000000000001', 'beta', 7); -- en beta se puede tocar el tope igual
  perform public.cambiar_funcion('00000000-0000-4000-8000-000000000001', 'asistente_beta', true);
  perform public.cambiar_funcion('00000000-0000-4000-8000-000000000002', 'asistente_beta', true);
  perform public.cambiar_asistente_empresa('00000000-0000-4000-8000-000000000001', 'ia', 2);
  perform public.cambiar_asistente_empresa('00000000-0000-4000-8000-000000000002', 'ia', 5);
  perform public.cambiar_tope_ia_global(100, 'arranque del piloto');
end $$;
reset role;
do $$ begin
  if not exists (select 1 from public.auditoria where tabla = 'asistente_empresa' and registro_id = '00000000-0000-4000-8000-000000000001'
                 and antes ->> 'modo' = 'beta' and despues ->> 'modo' = 'ia' and (despues ->> 'tope_diario')::int = 2) then
    raise exception 'FALLA 2: el cambio de modo no quedó en la auditoría con antes y después';
  end if;
  if not exists (select 1 from public.auditoria where tabla = 'plataforma_config' and despues ->> 'motivo' = 'arranque del piloto') then
    raise exception 'FALLA 2: el tope global no quedó en la auditoría';
  end if;
  raise notice 'OK 2: solo soporte con Face ID reciente cambia modo y topes, validado y auditado';
end $$;

-- 3. Las reservas sin cerrar cuentan; el rechazo por tope no cuenta; el día es el argentino
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$
declare r jsonb;
begin
  if public.mi_asistente() ->> 'modo' <> 'ia' then raise exception 'FALLA 3: mi_asistente no dice ia'; end if;
  r := public.reservar_consulta_ia();
  if not (r ->> 'ok')::boolean or (r ->> 'quedan')::int <> 1 then raise exception 'FALLA 3: primera reserva %', r; end if;
  r := public.reservar_consulta_ia();
  if not (r ->> 'ok')::boolean or (r ->> 'quedan')::int <> 0 then raise exception 'FALLA 3: segunda reserva %', r; end if;
  r := public.reservar_consulta_ia();
  if r ->> 'motivo' <> 'tope_empresa' then raise exception 'FALLA 3: pasó el tope sin cerrar ninguna %', r; end if;
  if (public.mi_asistente() ->> 'quedan')::int <> 0 or (public.mi_asistente() ->> 'usadas')::int <> 2 then
    raise exception 'FALLA 3: mi_asistente %', public.mi_asistente();
  end if;
end $$;
-- El administrativo también puede, y comparte el tope de la empresa
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000002"}';
do $$ begin
  if public.reservar_consulta_ia() ->> 'motivo' <> 'tope_empresa' then raise exception 'FALLA 3: el administrativo no comparte el tope'; end if;
end $$;
reset role;
-- Reservas de ayer no cuentan para hoy
insert into public.consultas_ia (empresa_id, quien, rol, dia, resultado, cerrada_en)
values ('00000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'administrativo', public.hoy_ar() - 1, 'respondida', now());
set role authenticated;
set request.jwt.claims = :'soporte_llave';
select public.cambiar_asistente_empresa('00000000-0000-4000-8000-000000000001', 'ia', 3);
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000002"}';
do $$
declare r jsonb;
begin
  r := public.reservar_consulta_ia();
  if not (r ->> 'ok')::boolean then raise exception 'FALLA 3: con tope 3 los rechazos o lo de ayer contaron %', r; end if;
  raise notice 'OK 3: las reservas sin cerrar cuentan, los rechazos y lo de ayer no, y la oficina comparte el tope';
end $$;

-- 4. Cerrar: solo quien reservó, una vez, dentro de los 15 minutos, con datos válidos
reset role;
select id as id_dueno from public.consultas_ia where quien = 'aaaaaaaa-0000-4000-8000-000000000001' and resultado = 'reservada' order by id limit 1 \gset
select id as id_admin from public.consultas_ia where quien = 'aaaaaaaa-0000-4000-8000-000000000002' and resultado = 'reservada' order by id limit 1 \gset
insert into public.consultas_ia (empresa_id, quien, rol, dia, reservada_en)
values ('00000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'dueno', public.hoy_ar() - 1, now() - interval '20 minutes')
returning id as id_vieja \gset
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000003"}';
select public.cerrar_consulta_ia(:id_dueno, 'respondida', '{deudas_clientes}', 100, 10, 15, 900) as cerro_otra \gset
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000002"}';
select public.cerrar_consulta_ia(:id_dueno, 'respondida', '{deudas_clientes}', 100, 10, 15, 900) as cerro_admin \gset
set request.jwt.claims = :'soporte_llave';
select public.cerrar_consulta_ia(:id_dueno, 'respondida', '{deudas_clientes}', 100, 10, 15, 900) as cerro_soporte \gset
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
select public.cerrar_consulta_ia(:id_vieja, 'respondida', '{}', 0, 0, 0, 0) as cerro_vieja \gset
do $$
declare
  malos text[] := array['reservada', 'tope_empresa', 'cualquiera'];
  m text;
begin
  foreach m in array malos loop
    begin perform public.cerrar_consulta_ia(1, m, '{}', 0, 0, 0, 0); raise exception 'FALLA 4: aceptó resultado %', m;
    exception when sqlstate '22023' then null; end;
  end loop;
  begin perform public.cerrar_consulta_ia(1, 'respondida', '{}', -1, 0, 0, 0); raise exception 'FALLA 4: aceptó tokens negativos';
  exception when sqlstate '22023' then null; end;
  begin perform public.cerrar_consulta_ia(1, 'respondida', array['DROP TABLE'], 0, 0, 0, 0); raise exception 'FALLA 4: aceptó una herramienta rara';
  exception when sqlstate '22023' then null; end;
  begin perform public.cerrar_consulta_ia(1, 'respondida', '{}', 0, 0, 0, 0, 'Modelo Raro!'); raise exception 'FALLA 4: aceptó un modelo raro';
  exception when sqlstate '22023' then null; end;
end $$;
select public.cerrar_consulta_ia(:id_dueno, 'respondida', '{deudas_clientes,cobros_vencidos}', 1200, 80, 160, 2100, 'claude-haiku-5-5') as cerro_dueno \gset
select public.cerrar_consulta_ia(:id_dueno, 'fallback_api', '{}', 0, 0, 0, 0) as cerro_dos_veces \gset
reset role;
-- Las variables de psql no entran en los bloques do: se pasan por una tabla temporal.
create temp table r4 as select :'cerro_otra'::boolean as otra, :'cerro_admin'::boolean as admin, :'cerro_soporte'::boolean as soporte,
  :'cerro_vieja'::boolean as vieja, :'cerro_dueno'::boolean as dueno, :'cerro_dos_veces'::boolean as dos_veces,
  :id_dueno::bigint as id_dueno, :id_admin::bigint as id_admin;
do $$
declare r record;
begin
  select * into r from r4;
  if r.otra then raise exception 'FALLA 4: otra empresa cerró'; end if;
  if r.admin then raise exception 'FALLA 4: el administrativo cerró la del dueño'; end if;
  if r.soporte then raise exception 'FALLA 4: soporte cerró la del dueño'; end if;
  if r.vieja then raise exception 'FALLA 4: cerró una de hace 20 minutos'; end if;
  if not r.dueno then raise exception 'FALLA 4: el dueño no cerró la suya'; end if;
  if r.dos_veces then raise exception 'FALLA 4: cerró dos veces'; end if;
  if not exists (select 1 from public.consultas_ia where id = r.id_dueno and resultado = 'respondida'
                 and herramientas = '{deudas_clientes,cobros_vencidos}' and costo_micro_usd = 160 and modelo = 'claude-haiku-5-5') then
    raise exception 'FALLA 4: no guardó el cierre';
  end if;
  raise notice 'OK 4: solo quien reservó cierra, una vez, a tiempo y con datos válidos';
end $$;

-- 5. Nada se borra y una consulta cerrada no cambia (ni el superusuario)
do $$
declare r record;
begin
  select * into r from r4;
  begin delete from public.consultas_ia where id = r.id_dueno; raise exception 'FALLA 5: se borró';
  exception when insufficient_privilege then null; end;
  begin update public.consultas_ia set costo_micro_usd = 0 where id = r.id_dueno; raise exception 'FALLA 5: cambió una cerrada';
  exception when insufficient_privilege then null; end;
  begin update public.consultas_ia set empresa_id = '00000000-0000-4000-8000-000000000002' where id = r.id_admin; raise exception 'FALLA 5: movió de empresa';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 5: nada se borra y lo cerrado no cambia';
end $$;

-- 6. Tope global: la empresa B queda sin cupo por el uso de A, sin ver los números de A
select count(*) as usadas_hoy from public.consultas_ia where dia = public.hoy_ar() and resultado not in ('tope_empresa', 'tope_global') \gset
set role authenticated;
set request.jwt.claims = :'soporte_llave';
select public.cambiar_tope_ia_global(:usadas_hoy, 'probar el tope global');
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000003"}';
do $$
declare r jsonb; m jsonb;
begin
  m := public.mi_asistente();
  if (m ->> 'cupo_general')::boolean or (m ->> 'usadas')::int <> 0 or m ? 'tope_global' then raise exception 'FALLA 6: mi_asistente de B %', m; end if;
  r := public.reservar_consulta_ia();
  if r ->> 'motivo' <> 'tope_global' then raise exception 'FALLA 6: B pasó el tope global %', r; end if;
  raise notice 'OK 6: el tope global frena a todas y B no ve el uso de A';
end $$;

-- 7. Freno por persona: 10 intentos por minuto (el rechazo del punto 6 cuenta), sin dejar fila
set request.jwt.claims = :'soporte_llave';
select public.cambiar_tope_ia_global(1000, 'probar el freno por persona');
select public.cambiar_asistente_empresa('00000000-0000-4000-8000-000000000002', 'ia', 100);
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000003"}';
do $$
declare i int; r jsonb;
begin
  for i in 1 .. 9 loop
    r := public.reservar_consulta_ia();
    if not (r ->> 'ok')::boolean then raise exception 'FALLA 7: la reserva % no pasó: %', i, r; end if;
  end loop;
  if public.reservar_consulta_ia() ->> 'motivo' <> 'tope_persona' then raise exception 'FALLA 7: el intento 11 en el minuto pasó'; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.consultas_ia where quien = 'aaaaaaaa-0000-4000-8000-000000000003') <> 10 then
    raise exception 'FALLA 7: hay % filas de B (9 reservas + 1 rechazo global)', (select count(*) from public.consultas_ia where quien = 'aaaaaaaa-0000-4000-8000-000000000003');
  end if;
  raise notice 'OK 7: el freno por persona corta a las 10 por minuto sin llenar la tabla';
end $$;

-- 8. El resumen de /plataforma: solo soporte con Face ID, con los números de cada empresa
set role authenticated;
set request.jwt.claims = :'soporte_llave';
do $$
declare p jsonb; a jsonb;
begin
  p := public.asistente_ia_plataforma();
  select e into a from jsonb_array_elements(p -> 'empresas') e where e ->> 'id' = '00000000-0000-4000-8000-000000000001';
  if a is null or a ->> 'modo' <> 'ia' or (a ->> 'tope')::int <> 3 then raise exception 'FALLA 8: empresa A %', a; end if;
  if (a ->> 'abandonadas')::int <> 1 then raise exception 'FALLA 8: abandonadas %', a ->> 'abandonadas'; end if;
  if (a ->> 'mes_costo_micro_usd')::int <> 160 then raise exception 'FALLA 8: costo del mes %', a ->> 'mes_costo_micro_usd'; end if;
  if not exists (select 1 from jsonb_array_elements(p -> 'por_herramienta') h where h ->> 'herramienta' = 'deudas_clientes' and (h ->> 'n')::int = 1) then
    raise exception 'FALLA 8: por herramienta %', p -> 'por_herramienta';
  end if;
  if jsonb_array_length(p -> 'cambios') < 3 then raise exception 'FALLA 8: faltan cambios'; end if;
  raise notice 'OK 8: el resumen de /plataforma cuenta bien por empresa y herramienta';
end $$;
reset role;

-- 9. Con la IA prendida, apagar el beta no la traba: se puede cambiar el tope y apagarla, pero no volver a prenderla
set role authenticated;
set request.jwt.claims = :'soporte_llave';
do $$ begin
  perform public.cambiar_funcion('00000000-0000-4000-8000-000000000001', 'asistente_beta', false);
  perform public.cambiar_asistente_empresa('00000000-0000-4000-8000-000000000001', 'ia', 4);
  perform public.cambiar_asistente_empresa('00000000-0000-4000-8000-000000000001', 'beta', 4);
  begin perform public.cambiar_asistente_empresa('00000000-0000-4000-8000-000000000001', 'ia', 4); raise exception 'FALLA 9: volvió a prender la IA sin beta';
  exception when sqlstate '22023' then null; end;
  perform public.cambiar_funcion('00000000-0000-4000-8000-000000000001', 'asistente_beta', true);
  perform public.cambiar_asistente_empresa('00000000-0000-4000-8000-000000000001', 'ia', 4);
  raise notice 'OK 9: la IA exige el beta para prenderse, no para apagarse ni cambiar el tope';
end $$;
reset role;
