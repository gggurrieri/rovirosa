-- Pruebas de las propuestas del asistente con IA (paso 1 de acciones): solo funciones, nadie toca la
-- tabla directo; registrar exige IA prendida, una consulta propia y reciente, un viaje de la empresa y
-- un cambio permitido; confirmar y deshacer cambian el viaje y cierran la propuesta en una transacción;
-- llamar a cerrar directo no infla las métricas; cada empresa ve solo lo suyo.
-- Base con: stub_supabase.sql → migraciones → seed → reloj fijo.
\set ON_ERROR_STOP 1
select format('{"sub": "aaaaaaaa-0000-4000-8000-000000000009", "amr": [{"method": "passkey", "timestamp": %s}]}', extract(epoch from now())::bigint) as soporte_llave \gset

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

-- Viajes de prueba (como superusuario: ids reales, no buscados con RLS)
insert into public.viajes (id, empresa_id, fecha_salida, origen, destino, estado) values
  ('cccccccc-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', '2026-11-25', 'Pilar', 'Mendoza', 'programado'),
  ('cccccccc-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', '2026-11-25', 'Pilar', 'Salta', 'reprogramado'),
  ('cccccccc-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '2026-11-20', 'Pilar', 'Rosario', 'cerrado'),
  ('cccccccc-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000001', '2026-11-24', 'Pilar', 'Tucumán', 'en_retiro'),
  ('cccccccc-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', '2026-11-25', 'Pilar', 'Neuquén', 'programado'),
  ('cccccccc-0000-4000-8000-000000000009', '00000000-0000-4000-8000-000000000002', '2026-11-25', 'Lanús', 'Córdoba', 'programado');

-- IA prendida en las dos empresas (soporte con Face ID reciente, como en producción)
set role authenticated;
set request.jwt.claims = :'soporte_llave';
do $$ begin
  perform public.cambiar_funcion('00000000-0000-4000-8000-000000000001', 'asistente_beta', true);
  perform public.cambiar_funcion('00000000-0000-4000-8000-000000000002', 'asistente_beta', true);
  perform public.cambiar_asistente_empresa('00000000-0000-4000-8000-000000000001', 'ia', 50);
  perform public.cambiar_asistente_empresa('00000000-0000-4000-8000-000000000002', 'ia', 50);
  perform public.cambiar_tope_ia_global(1000, 'pruebas de propuestas');
end $$;

-- Consultas reservadas por cada persona (sus ids, para las pruebas)
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
select (public.reservar_consulta_ia() ->> 'id')::bigint as c_dueno \gset
select (public.reservar_consulta_ia() ->> 'id')::bigint as c_dueno2 \gset
select (public.reservar_consulta_ia() ->> 'id')::bigint as c_dueno3 \gset
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000002"}';
select (public.reservar_consulta_ia() ->> 'id')::bigint as c_admin \gset
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000003"}';
select (public.reservar_consulta_ia() ->> 'id')::bigint as c_otra \gset
reset role;
select set_config('prueba.c_dueno', :'c_dueno', false), set_config('prueba.c_dueno2', :'c_dueno2', false),
       set_config('prueba.c_admin', :'c_admin', false), set_config('prueba.c_otra', :'c_otra', false);
-- Una consulta vieja (hace 20 minutos) del dueño
insert into public.consultas_ia (empresa_id, quien, rol, dia, reservada_en)
values ('00000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'dueno', '2026-11-25', now() - interval '20 minutes');
select set_config('prueba.c_vieja', (select max(id)::text from public.consultas_ia where reservada_en < now() - interval '19 minutes'), false);

-- 1. Nadie toca la tabla directo; el chofer no registra
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ begin
  begin perform count(*) from public.propuestas_ia; raise exception 'FALLA 1: lee propuestas_ia';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.propuestas_ia (empresa_id, quien, consulta_id, viaje_id, dia, desde, hacia)
    values ('00000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', current_setting('prueba.c_dueno')::bigint,
            'cccccccc-0000-4000-8000-000000000001', '2026-11-25', 'programado', 'en_viaje');
    raise exception 'FALLA 1: inserta directo';
  exception when insufficient_privilege then null; end;
end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000004"}';
do $$ begin
  begin perform public.registrar_propuesta_ia(1, 'cccccccc-0000-4000-8000-000000000001', 'en_viaje'); raise exception 'FALLA 1: el chofer registra';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 1: nadie toca la tabla y el chofer no registra';
end $$;

-- 2. Registrar: consulta propia, reciente; viaje de la empresa; cambio permitido; tope de 3 por consulta
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$
declare
  v_mensaje_ajena text;
  v_mensaje_inexistente text;
begin
  -- consulta de otra persona de la misma empresa
  begin perform public.registrar_propuesta_ia(current_setting('prueba.c_admin')::bigint, 'cccccccc-0000-4000-8000-000000000001', 'en_viaje');
    raise exception 'FALLA 2: usó la consulta del administrativo';
  exception when sqlstate '22023' then null; end;
  -- consulta real de la otra empresa: el mismo mensaje que una que no existe (no sirve de oráculo)
  begin perform public.registrar_propuesta_ia(current_setting('prueba.c_otra')::bigint, 'cccccccc-0000-4000-8000-000000000001', 'en_viaje');
    raise exception 'FALLA 2: usó una consulta de otra empresa';
  exception when sqlstate '22023' then get stacked diagnostics v_mensaje_ajena = message_text; end;
  begin perform public.registrar_propuesta_ia(999999999, 'cccccccc-0000-4000-8000-000000000001', 'en_viaje');
    raise exception 'FALLA 2: usó una consulta inexistente';
  exception when sqlstate '22023' then get stacked diagnostics v_mensaje_inexistente = message_text; end;
  if v_mensaje_ajena <> v_mensaje_inexistente then raise exception 'FALLA 2: el mensaje distingue consultas ajenas de inexistentes'; end if;
  -- consulta vieja
  begin perform public.registrar_propuesta_ia(current_setting('prueba.c_vieja')::bigint, 'cccccccc-0000-4000-8000-000000000001', 'en_viaje');
    raise exception 'FALLA 2: usó una consulta de hace 20 minutos';
  exception when sqlstate '22023' then null; end;
  -- viaje real de la otra empresa
  begin perform public.registrar_propuesta_ia(current_setting('prueba.c_dueno')::bigint, 'cccccccc-0000-4000-8000-000000000009', 'en_viaje');
    raise exception 'FALLA 2: propuso un viaje de otra empresa';
  exception when sqlstate '22023' then null; end;
  -- cambios que no se proponen: cerrado → en viaje, en retiro → en retiro, programado → entregado
  begin perform public.registrar_propuesta_ia(current_setting('prueba.c_dueno')::bigint, 'cccccccc-0000-4000-8000-000000000003', 'en_viaje');
    raise exception 'FALLA 2: propuso mover un viaje cerrado';
  exception when sqlstate '22023' then null; end;
  begin perform public.registrar_propuesta_ia(current_setting('prueba.c_dueno')::bigint, 'cccccccc-0000-4000-8000-000000000004', 'en_retiro');
    raise exception 'FALLA 2: propuso en retiro → en retiro';
  exception when sqlstate '22023' then null; end;
  begin perform public.registrar_propuesta_ia(current_setting('prueba.c_dueno')::bigint, 'cccccccc-0000-4000-8000-000000000001', 'entregado');
    raise exception 'FALLA 2: propuso entregar desde el chat';
  exception when sqlstate '22023' then null; end;
  -- tres sobre la misma consulta, la cuarta no
  perform public.registrar_propuesta_ia(current_setting('prueba.c_dueno2')::bigint, 'cccccccc-0000-4000-8000-000000000001', 'en_viaje');
  perform public.registrar_propuesta_ia(current_setting('prueba.c_dueno2')::bigint, 'cccccccc-0000-4000-8000-000000000001', 'en_retiro');
  perform public.registrar_propuesta_ia(current_setting('prueba.c_dueno2')::bigint, 'cccccccc-0000-4000-8000-000000000004', 'en_viaje');
  begin perform public.registrar_propuesta_ia(current_setting('prueba.c_dueno2')::bigint, 'cccccccc-0000-4000-8000-000000000005', 'en_viaje');
    raise exception 'FALLA 2: pasó el tope de 3 por consulta';
  exception when sqlstate '22023' then null; end;
  raise notice 'OK 2: registrar solo con consulta propia y reciente, viaje propio, cambio permitido y hasta 3 por consulta';
end $$;

-- 3. Confirmar: cambia el viaje y cierra en una sola transacción; doble toque; otra persona no
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
select public.registrar_propuesta_ia(:c_dueno, 'cccccccc-0000-4000-8000-000000000001', 'en_viaje') as p1 \gset
select set_config('prueba.p1', :'p1', false);
do $$
declare v text;
begin
  -- llamar a cerrar directo con «confirmada» no confirma (el viaje no cambió)
  if public.cerrar_propuesta_ia(current_setting('prueba.p1')::bigint, 'confirmada') then
    raise exception 'FALLA 3: cerrar directo marcó confirmada sin cambiar el viaje';
  end if;
end $$;
-- otra persona de la misma empresa y la otra empresa no la confirman ni la cierran
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000002"}';
do $$ begin
  begin perform public.confirmar_propuesta_ia(current_setting('prueba.p1')::bigint); raise exception 'FALLA 3: el administrativo confirmó la propuesta del dueño';
  exception when sqlstate 'P0002' then null; end;
  if public.cerrar_propuesta_ia(current_setting('prueba.p1')::bigint, 'descartada') then raise exception 'FALLA 3: el administrativo la descartó'; end if;
end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000003"}';
do $$ begin
  begin perform public.confirmar_propuesta_ia(current_setting('prueba.p1')::bigint); raise exception 'FALLA 3: otra empresa confirmó';
  exception when sqlstate 'P0002' then null; end;
  if public.cerrar_propuesta_ia(current_setting('prueba.p1')::bigint, 'error') then raise exception 'FALLA 3: otra empresa la cerró'; end if;
end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ begin
  if public.confirmar_propuesta_ia(current_setting('prueba.p1')::bigint) <> 'hecho' then raise exception 'FALLA 3: no confirmó'; end if;
  if (select estado from public.viajes where id = 'cccccccc-0000-4000-8000-000000000001') <> 'en_viaje' then raise exception 'FALLA 3: el viaje no cambió'; end if;
  if public.confirmar_propuesta_ia(current_setting('prueba.p1')::bigint) <> 'ya' then raise exception 'FALLA 3: el doble toque no devolvió «ya»'; end if;
  if public.cerrar_propuesta_ia(current_setting('prueba.p1')::bigint, 'descartada') then raise exception 'FALLA 3: confirmada → descartada'; end if;
end $$;
reset role;
do $$ begin
  if (select resultado from public.propuestas_ia where id = current_setting('prueba.p1')::bigint) <> 'confirmada' then raise exception 'FALLA 3: no quedó confirmada'; end if;
  if not exists (select 1 from public.auditoria where tabla = 'viajes' and registro_id = 'cccccccc-0000-4000-8000-000000000001'
                 and antes ->> 'estado' = 'programado' and despues ->> 'estado' = 'en_viaje') then
    raise exception 'FALLA 3: el cambio no quedó en la auditoría';
  end if;
  raise notice 'OK 3: confirmar cambia el viaje (con auditoría) y cierra; doble toque «ya»; nadie más la toca';
end $$;

-- 4. El viaje cambió mientras tanto: confirmar no cambia nada; después se marca «error»
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
select public.registrar_propuesta_ia(:c_dueno, 'cccccccc-0000-4000-8000-000000000005', 'en_viaje') as p2 \gset
select set_config('prueba.p2', :'p2', false);
reset role;
update public.viajes set estado = 'en_retiro' where id = 'cccccccc-0000-4000-8000-000000000005';
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ begin
  begin perform public.confirmar_propuesta_ia(current_setting('prueba.p2')::bigint); raise exception 'FALLA 4: confirmó con el viaje cambiado';
  exception when others then null; end;
  if (select r.resultado from public.tomar_propuesta_ia(current_setting('prueba.p2')::bigint) r) <> 'propuesta' then
    raise exception 'FALLA 4: la propuesta cambió aunque el viaje no';
  end if;
  if not public.cerrar_propuesta_ia(current_setting('prueba.p2')::bigint, 'error') then raise exception 'FALLA 4: no se pudo marcar error'; end if;
  if not public.cerrar_propuesta_ia(current_setting('prueba.p2')::bigint, 'error') then raise exception 'FALLA 4: repetir el mismo cierre no es idempotente'; end if;
  begin perform public.confirmar_propuesta_ia(current_setting('prueba.p2')::bigint); raise exception 'FALLA 4: confirmó una propuesta con error';
  exception when sqlstate '22023' then null; end;
end $$;
reset role;
do $$ begin
  if (select estado from public.viajes where id = 'cccccccc-0000-4000-8000-000000000005') <> 'en_retiro' then raise exception 'FALLA 4: el viaje cambió'; end if;
  raise notice 'OK 4: con el viaje cambiado no se toca nada y queda como error';
end $$;

-- 5. Deshacer: vuelve al estado anterior; reprogramado → en retiro no tiene vuelta; pasados 15 minutos no
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ begin
  if public.deshacer_propuesta_ia(current_setting('prueba.p1')::bigint) <> 'hecho' then raise exception 'FALLA 5: no deshizo'; end if;
  if (select estado from public.viajes where id = 'cccccccc-0000-4000-8000-000000000001') <> 'programado' then raise exception 'FALLA 5: no volvió a programado'; end if;
  if public.deshacer_propuesta_ia(current_setting('prueba.p1')::bigint) <> 'ya' then raise exception 'FALLA 5: deshacer dos veces'; end if;
end $$;
select public.registrar_propuesta_ia(:c_dueno, 'cccccccc-0000-4000-8000-000000000002', 'en_retiro') as p3 \gset
select set_config('prueba.p3', :'p3', false);
do $$ begin
  perform public.confirmar_propuesta_ia(current_setting('prueba.p3')::bigint);
  begin perform public.deshacer_propuesta_ia(current_setting('prueba.p3')::bigint); raise exception 'FALLA 5: deshizo reprogramado → en retiro';
  exception when sqlstate '22023' then null; end;
  if (select estado from public.viajes where id = 'cccccccc-0000-4000-8000-000000000002') <> 'en_retiro' then raise exception 'FALLA 5: el viaje cambió al fallar'; end if;
  if (select r.resultado from public.tomar_propuesta_ia(current_setting('prueba.p3')::bigint) r) <> 'confirmada' then raise exception 'FALLA 5: dejó de estar confirmada'; end if;
  -- cerrar directo con «deshecha» tampoco (el viaje sigue en retiro)
  if public.cerrar_propuesta_ia(current_setting('prueba.p3')::bigint, 'deshecha') then raise exception 'FALLA 5: cerrar directo marcó deshecha'; end if;
end $$;
-- en retiro → en viaje, confirmado hace 20 minutos: ya no se deshace desde el chat
select public.registrar_propuesta_ia(:c_dueno3, 'cccccccc-0000-4000-8000-000000000004', 'en_viaje') as p4 \gset
select set_config('prueba.p4', :'p4', false);
do $$ begin perform public.confirmar_propuesta_ia(current_setting('prueba.p4')::bigint); end $$;
reset role;
alter table public.propuestas_ia disable trigger trg_blindar_propuesta_ia;
update public.propuestas_ia set cerrada_en = now() - interval '20 minutes' where id = current_setting('prueba.p4')::bigint;
alter table public.propuestas_ia enable trigger trg_blindar_propuesta_ia;
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ begin
  begin perform public.deshacer_propuesta_ia(current_setting('prueba.p4')::bigint); raise exception 'FALLA 5: deshizo después de 15 minutos';
  exception when sqlstate '22023' then null; end;
  raise notice 'OK 5: deshacer vuelve atrás; sin vuelta para reprogramado → en retiro ni después de 15 minutos';
end $$;

-- 6. La base no deja borrar ni cambiar campos fijos (ni el dueño de la base)
reset role;
do $$ begin
  begin delete from public.propuestas_ia where id = current_setting('prueba.p1')::bigint; raise exception 'FALLA 6: se borró';
  exception when insufficient_privilege then null; end;
  begin update public.propuestas_ia set viaje_id = 'cccccccc-0000-4000-8000-000000000009' where id = current_setting('prueba.p2')::bigint; raise exception 'FALLA 6: cambió el viaje';
  exception when insufficient_privilege then null; end;
  begin update public.propuestas_ia set resultado = 'confirmada', cerrada_en = now() where id = current_setting('prueba.p2')::bigint; raise exception 'FALLA 6: error → confirmada';
  exception when insufficient_privilege then null; end;
  raise notice 'OK 6: nada se borra, los campos fijos no cambian y no se reabre una propuesta';
end $$;

-- 7. Backoffice: el dueño no ve nada; soporte con Face ID ve los conteos por empresa, sin los suyos
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000009"}';
select (public.reservar_consulta_ia() ->> 'id')::bigint as c_soporte \gset
select public.registrar_propuesta_ia(:c_soporte, 'cccccccc-0000-4000-8000-000000000005', 'en_viaje') as p_soporte \gset
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000003"}';
select public.registrar_propuesta_ia(:c_otra, 'cccccccc-0000-4000-8000-000000000009', 'en_retiro') as p_otra \gset
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ begin
  if public.asistente_ia_plataforma() is not null then raise exception 'FALLA 7: el dueño ve el backoffice'; end if;
end $$;
set request.jwt.claims = :'soporte_llave';
do $$
declare
  r jsonb := public.asistente_ia_plataforma();
  e1 jsonb := (select x from jsonb_array_elements(r -> 'empresas') x where x ->> 'id' = '00000000-0000-4000-8000-000000000001');
  e2 jsonb := (select x from jsonb_array_elements(r -> 'empresas') x where x ->> 'id' = '00000000-0000-4000-8000-000000000002');
begin
  -- Empresa 1 (sin soporte): 3 de la consulta 2 + p1 deshecha + p2 error + p3 y p4 confirmadas = 7
  if (e1 ->> 'mes_propuestas')::int <> 7 then raise exception 'FALLA 7: propuestas de la empresa 1 = %', e1 ->> 'mes_propuestas'; end if;
  if (e1 ->> 'mes_confirmadas')::int <> 3 then raise exception 'FALLA 7: confirmadas (incluye deshechas) = %', e1 ->> 'mes_confirmadas'; end if;
  if (e1 ->> 'mes_deshechas')::int <> 1 then raise exception 'FALLA 7: deshechas = %', e1 ->> 'mes_deshechas'; end if;
  if (e2 ->> 'mes_propuestas')::int <> 1 then raise exception 'FALLA 7: propuestas de la empresa 2 = %', e2 ->> 'mes_propuestas'; end if;
  if (r -> 'propuestas_por_resultado' ->> 'propuesta')::int <> 4 then raise exception 'FALLA 7: abiertas = %', r -> 'propuestas_por_resultado'; end if;
  if (r -> 'propuestas_por_resultado' ->> 'error')::int <> 1 or (r -> 'propuestas_por_resultado' ->> 'deshecha')::int <> 1 then
    raise exception 'FALLA 7: por resultado = %', r -> 'propuestas_por_resultado';
  end if;
  raise notice 'OK 7: el backoffice cuenta las propuestas por empresa y resultado, sin las de soporte';
end $$;
reset role;

-- 8. Ataques de QA y Seguridad: cerrar directo después de cambiar el viaje a mano no cuenta como
--    confirmada ni deshecha; una propuesta vieja o con la IA apagada no se confirma
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
select (public.reservar_consulta_ia() ->> 'id')::bigint as c_ataque \gset
select public.registrar_propuesta_ia(:c_ataque, 'cccccccc-0000-4000-8000-000000000001', 'en_viaje') as p8 \gset
select set_config('prueba.p8', :'p8', false);
select public.cambiar_estado_viaje('cccccccc-0000-4000-8000-000000000001', 'programado', 'en_viaje', null);
do $$ begin
  if public.cerrar_propuesta_ia(current_setting('prueba.p8')::bigint, 'confirmada') then
    raise exception 'FALLA 8: un cambio hecho a mano contó como confirmado';
  end if;
end $$;
select public.cambiar_estado_viaje('cccccccc-0000-4000-8000-000000000001', 'en_viaje', 'programado', null);
-- vieja: hace 20 minutos
select public.registrar_propuesta_ia(:c_ataque, 'cccccccc-0000-4000-8000-000000000001', 'en_retiro') as p9 \gset
select set_config('prueba.p9', :'p9', false);
reset role;
alter table public.propuestas_ia disable trigger trg_blindar_propuesta_ia;
update public.propuestas_ia set creada_en = now() - interval '20 minutes' where id = current_setting('prueba.p9')::bigint;
alter table public.propuestas_ia enable trigger trg_blindar_propuesta_ia;
set role authenticated;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ begin
  begin perform public.confirmar_propuesta_ia(current_setting('prueba.p9')::bigint); raise exception 'FALLA 8: confirmó una propuesta de hace 20 minutos';
  exception when sqlstate '22023' then null; end;
end $$;
-- con la IA apagada después de proponer
select public.registrar_propuesta_ia(:c_ataque, 'cccccccc-0000-4000-8000-000000000001', 'en_viaje') as p10 \gset
select set_config('prueba.p10', :'p10', false);
set request.jwt.claims = :'soporte_llave';
do $$ begin perform public.cambiar_asistente_empresa('00000000-0000-4000-8000-000000000001', 'beta', 50); end $$;
set request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}';
do $$ begin
  begin perform public.confirmar_propuesta_ia(current_setting('prueba.p10')::bigint); raise exception 'FALLA 8: confirmó con la IA apagada';
  exception when sqlstate '22023' then null; end;
end $$;
reset role;
do $$ begin
  if (select estado from public.viajes where id = 'cccccccc-0000-4000-8000-000000000001') <> 'programado' then raise exception 'FALLA 8: el viaje cambió'; end if;
  if exists (select 1 from public.propuestas_ia where id in (current_setting('prueba.p8')::bigint, current_setting('prueba.p9')::bigint, current_setting('prueba.p10')::bigint)
             and resultado <> 'propuesta') then
    raise exception 'FALLA 8: alguna quedó cerrada';
  end if;
  raise notice 'OK 8: cerrar directo tras un cambio a mano no cuenta; vieja o con la IA apagada no se confirma';
end $$;
