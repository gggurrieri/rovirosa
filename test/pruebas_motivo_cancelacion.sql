-- Pruebas del motivo de cancelación con botones (20270103): tipo obligatorio, «Otro» con texto,
-- datos guardados en el viaje (con la plata que representaba), protegidos, por mes y sin cruzar empresas.
-- Base con: stub_supabase.sql → stub_storage.sql → migraciones → seed.sql → reloj fijo.
\set ON_ERROR_STOP 1

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa.com')
on conflict do nothing;
insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista')
on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno'),
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno')
on conflict do nothing;

create temp table r as
select (select id from public.unidades where nombre = 'Mosquito 1')     as mosquito1,
       (select id from public.clientes where nombre like 'Juan Pérez%') as juan,
       extract(year  from now() at time zone 'America/Argentina/Buenos_Aires')::int as anio,
       extract(month from now() at time zone 'America/Argentina/Buenos_Aires')::int as mes;
grant select on r to authenticated;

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
create function pg_temp.viaje(p_id uuid, p_autos int) returns void language sql as $$
  select public.crear_viaje(p_id, public.hoy_ar() + 3, null, 'Buenos Aires', 'Rosario', null, 'ARS', (select mosquito1 from r), null, null,
    (select jsonb_agg(jsonb_build_object('cliente_id', (select juan from r),
       'vehiculo', jsonb_build_object('marca', 'C' || n, 'modelo', left(p_id::text, 8), 'chasis', left(md5(p_id::text || n), 17)), 'precio_centavos', 100000000))
     from generate_series(1, p_autos) n)) $$;
create function pg_temp.auto(p_viaje uuid, p_n int) returns uuid language sql as $$
  select i.id from public.items_viaje i join public.vehiculos v on v.id = i.vehiculo_id
  where i.viaje_id = p_viaje and v.marca = 'C' || p_n $$;
create function pg_temp.mes() returns jsonb language sql as $$
  select public.cancelaciones_mes((select anio from r), (select mes from r)) $$;
grant execute on all functions in schema pg_temp to authenticated;

set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';

select pg_temp.viaje('88888888-0000-4000-8000-000000000001', 3);
select pg_temp.viaje('88888888-0000-4000-8000-000000000002', 2);
select pg_temp.viaje('88888888-0000-4000-8000-000000000003', 1);
select pg_temp.viaje('88888888-0000-4000-8000-000000000004', 1);
select pg_temp.viaje('88888888-0000-4000-8000-000000000005', 1); -- queda programado: lo intenta cancelar otra empresa
select public.registrar_pago('99999999-0000-4000-8000-000000000002', (select juan from r), public.hoy_ar(), 50000000, 'ARS',
  p_aplicaciones => jsonb_build_array(jsonb_build_object('item_id', pg_temp.auto('88888888-0000-4000-8000-000000000002', 1), 'monto_centavos', 30000000)));

do $$ declare v uuid := '88888888-0000-4000-8000-000000000001'; begin
  perform pg_temp.espera_error(format($q$select public.cancelar_viaje(%L, 'programado', null, null, null)$q$, v), 'Elegí el motivo de la cancelación', '1');
  perform pg_temp.espera_error(format($q$select public.cancelar_viaje(%L, 'programado', null, null, 'capricho')$q$, v), 'Elegí el motivo de la cancelación', '1b');
  perform pg_temp.espera_error(format($q$select public.cancelar_viaje(%L, 'programado', null, '   ', 'otro')$q$, v), 'Contá el motivo en «Otro»', '1c');
  perform pg_temp.espera_error(format($q$select public.cancelar_viaje(%L, 'programado', null, %L, 'precio')$q$, v, repeat('x', 301)), 'El detalle es muy largo', '1d');
  if (select estado from public.viajes where id = v) <> 'programado' then raise exception 'FALLA 1: quedó a medias'; end if;
  raise notice 'OK 1: sin motivo, con un motivo inventado o «Otro» sin texto, la base no cancela';
end $$;

do $$ declare v uuid := '88888888-0000-4000-8000-000000000001'; x public.viajes%rowtype; begin
  perform public.cancelar_viaje(v, 'programado', null, null, 'precio');
  select * into x from public.viajes where id = v;
  if x.estado <> 'cancelado' or x.cancelado_tipo <> 'precio' or x.cancelado_motivo is not null or x.cancelado_en is null
     or x.cancelado_montos <> '{"ARS": 300000000}'::jsonb then
    raise exception 'FALLA 2: %', row_to_json(x);
  end if;
  if not exists (select 1 from public.auditoria where tabla = 'viajes' and registro_id = v and motivo = 'No aceptó el precio') then
    raise exception 'FALLA 2: auditoría';
  end if;
  raise notice 'OK 2: sin pagos, el motivo queda en el viaje con la plata que representaba ($ 3.000.000) y en la auditoría';
end $$;

do $$ declare v uuid := '88888888-0000-4000-8000-000000000002'; x public.viajes%rowtype; begin
  perform pg_temp.espera_error(format($q$select public.cancelar_viaje(%L, 'programado', null, null, 'cliente_desistio')$q$, v), 'El auto tiene pagos: elegí', '3a');
  perform public.cancelar_viaje(v, 'programado', 'sena', null, 'cliente_desistio');
  select * into x from public.viajes where id = v;
  if x.cancelado_tipo <> 'cliente_desistio' or x.cancelado_montos <> '{"ARS": 200000000}'::jsonb then
    raise exception 'FALLA 3: %', row_to_json(x);
  end if;
  if (select precio_centavos from public.items_viaje where id = pg_temp.auto(v, 1)) <> 30000000 then raise exception 'FALLA 3: seña'; end if;
  raise notice 'OK 3: con pagos alcanza con el motivo (sin texto); guarda el precio original ($ 2.000.000) aunque la seña lo cambie';
end $$;

do $$ begin
  perform public.cancelar_viaje('88888888-0000-4000-8000-000000000003', 'programado', null, '  Se rompió el carro  ', 'otro');
  if (select cancelado_motivo from public.viajes where id = '88888888-0000-4000-8000-000000000003') <> 'Se rompió el carro' then
    raise exception 'FALLA 4: texto';
  end if;
  if not exists (select 1 from public.auditoria where registro_id = '88888888-0000-4000-8000-000000000003' and motivo = 'Otro: Se rompió el carro') then
    raise exception 'FALLA 4: auditoría';
  end if;
  raise notice 'OK 4: «Otro» con texto guarda el texto limpio';
end $$;

do $$ begin
  perform pg_temp.espera_error($q$update public.viajes set cancelado_tipo = 'clima_ruta' where id = '88888888-0000-4000-8000-000000000001'$q$,
    'El motivo de la cancelación no se edita', '5');
  perform pg_temp.espera_error($q$update public.viajes set cancelado_montos = '{"ARS": 1}' where id = '88888888-0000-4000-8000-000000000002'$q$,
    'El motivo de la cancelación no se edita', '5b');
  perform pg_temp.espera_error($q$insert into public.viajes (fecha_salida, origen, destino, estado, cancelado_tipo, cancelado_en, cancelado_montos)
    values (public.hoy_ar(), 'A', 'B', 'cancelado', 'precio', now(), '{"ARS": 999999999900}')$q$, 'El motivo de la cancelación no se edita', '5c');
  perform pg_temp.espera_error($q$insert into public.viajes (fecha_salida, origen, destino, estado, cancelado_montos)
    values (public.hoy_ar(), 'A', 'B', 'cancelado', '{"ARS": "abc"}')$q$, 'El motivo de la cancelación no se edita', '5d');
  if public.montos_validos('{"ARS": "abc"}') or public.montos_validos('{"ARS": 1.5}') or public.montos_validos('{"EUR": 1}')
     or public.montos_validos('{"ARS": -1}') or not public.montos_validos('{"ARS": 100, "USD": 0}') then
    raise exception 'FALLA 5e: montos_validos';
  end if;
  raise notice 'OK 5: el motivo y la plata de una cancelación no se editan a mano (ni con update ni con insert) y solo se aceptan montos válidos';
end $$;

-- 20270104: la función vieja (sin motivo) ya no la puede usar nadie; la nueva anda sin ella.
do $$ begin
  perform pg_temp.espera_error($q$select public.cancelar_viaje('88888888-0000-4000-8000-000000000004', 'programado', null, 'Desde la pantalla vieja')$q$,
    'permission denied for function cancelar_viaje', '6');
  if (select estado from public.viajes where id = '88888888-0000-4000-8000-000000000004') <> 'programado' then raise exception 'FALLA 6: canceló igual'; end if;
  perform public.cancelar_viaje('88888888-0000-4000-8000-000000000004', 'programado', null, null, 'sin_unidad');
  perform pg_temp.espera_error($q$select public.cambiar_estado_viaje('88888888-0000-4000-8000-000000000005', 'programado', 'cancelado')$q$,
    'Para cancelar un viaje usá «Cancelar viaje»', '6b');
  perform pg_temp.espera_error($q$update public.viajes set estado = 'cancelado' where id = '88888888-0000-4000-8000-000000000005'$q$,
    'Para cancelar un viaje usá «Cancelar viaje»', '6c');
  if (select estado from public.viajes where id = '88888888-0000-4000-8000-000000000005') <> 'programado' then raise exception 'FALLA 6d'; end if;
  raise notice 'OK 6: sin motivo no se cancela: ni con la función vieja, ni cambiando el estado, ni con un update directo';
end $$;

do $$ declare m jsonb := pg_temp.mes(); begin
  if jsonb_array_length(m) <> 4
     or not m @> '[{"tipo": "sin_unidad", "viajes": 1, "montos": {"ARS": 100000000}}]'
     or not m @> '[{"tipo": "precio", "viajes": 1, "montos": {"ARS": 300000000}}]'
     or not m @> '[{"tipo": "cliente_desistio", "viajes": 1, "montos": {"ARS": 200000000}}]'
     or not m @> '[{"tipo": "otro", "viajes": 1, "montos": {"ARS": 100000000}}]' then
    raise exception 'FALLA 7: %', m;
  end if;
  if public.cancelaciones_mes((select anio from r) - 1, (select mes from r)) <> '[]'::jsonb then raise exception 'FALLA 7: otro año'; end if;
  raise notice 'OK 7: Métricas cuenta las cancelaciones del mes por motivo, con la plata de cada una';
end $$;

-- Otra empresa: ids reales de Rovirosa (leídos sin RLS) y no ve ni toca nada.
reset role;
select set_config('prueba.viaje', (select id::text from public.viajes where estado = 'programado' limit 1), false);
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ begin
  if current_setting('prueba.viaje') = '' then raise exception 'FALLA 8: sin viaje programado para probar'; end if;
  perform pg_temp.espera_error(format($q$select public.cancelar_viaje(%L, 'programado', null, null, 'precio')$q$, current_setting('prueba.viaje')),
    'No se encontró el viaje', '8');
  if pg_temp.mes() <> '[]'::jsonb then raise exception 'FALLA 8: ve cancelaciones ajenas %', pg_temp.mes(); end if;
  raise notice 'OK 8: otra empresa no cancela viajes de Rovirosa ni ve sus cancelaciones';
end $$;

reset role;
do $$ begin
  if has_function_privilege('anon', 'public.nombre_motivo_cancelacion(text)', 'execute')
     or has_function_privilege('anon', 'public.cancelaciones_mes(int, int)', 'execute')
     or has_function_privilege('anon', 'public.cancelar_viaje(uuid, text, text, text, text)', 'execute')
     or has_function_privilege('anon', 'public.montos_validos(jsonb)', 'execute') then
    raise exception 'FALLA 10: anon puede ejecutar funciones nuevas';
  end if;
  if has_function_privilege('authenticated', 'public.cancelar_viaje(uuid, text, text, text)', 'execute')
     or has_function_privilege('anon', 'public.cancelar_viaje(uuid, text, text, text)', 'execute') then
    raise exception 'FALLA 10b: la función vieja sigue con permiso';
  end if;
  raise notice 'OK 10: anon no ejecuta ninguna función nueva y la vieja no la ejecuta nadie';
end $$;
do $$ begin
  if (select estado from public.viajes where id = current_setting('prueba.viaje')::uuid) <> 'programado' then raise exception 'FALLA 8b'; end if;
  raise notice 'OK 9: el viaje de Rovirosa sigue programado';
end $$;
