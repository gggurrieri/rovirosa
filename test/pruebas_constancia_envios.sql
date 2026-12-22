-- Pruebas de la constancia al cliente por WhatsApp y mail (entrega 2, migración 20270120000000):
-- anotar envíos, constancias sin mandar (aviso de Inicio), guardar el contacto del cliente y
-- aislamiento entre empresas con ids reales.
-- Base con: stub_supabase.sql → stub_storage.sql → migraciones → seed.sql → reloj fijo (hoy = 25/11/2026).
-- La concurrencia (dos toques a la vez en sesiones reales) está en test/sql/concurrencia_envio_constancia.sh.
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
update public.empresas set fotos_obligatorias = false where id = '00000000-0000-4000-8000-000000000001';

-- Un viaje con 5 autos de Concesionaria Norte (una constancia por auto) y el viaje #12 del seed
-- (2 autos de 2 clientes). Todos con chasis (sin eso no se entregan).
insert into public.viajes (id, empresa_id, fecha_salida, fecha_llegada_estimada, origen, destino)
values ('dddddddd-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', '2026-11-24', '2026-11-26', 'Buenos Aires', 'Córdoba');
insert into public.vehiculos (id, empresa_id, cliente_id, marca, modelo, vin)
select ('dddddddd-0000-4000-8000-00000000002' || n)::uuid, '00000000-0000-4000-8000-000000000001',
       '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'Toyota', 'Hilux ' || n, 'CHASISENVIO' || n
from generate_series(1, 5) n;
insert into public.items_viaje (id, empresa_id, viaje_id, cliente_id, vehiculo_id, precio_centavos)
select ('dddddddd-0000-4000-8000-00000000001' || n)::uuid, '00000000-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000001',
       '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', ('dddddddd-0000-4000-8000-00000000002' || n)::uuid, 50000000
from generate_series(1, 5) n;
update public.vehiculos set vin = upper(left(md5(id::text), 12))
where id in (select i.vehiculo_id from public.items_viaje i join public.viajes v on v.id = i.viaje_id where v.numero = 12 and v.empresa_id = '00000000-0000-4000-8000-000000000001')
  and dominio is null and vin is null;
-- Contacto de Norte con valores únicos (para buscarlos en lo que ve el chofer)
update public.clientes set whatsapp = '5491177001122', email = 'compras@norte-ficticia.com' where id = '3341aa03-7be5-5a2d-81c7-cf14cd71e52a';

create temp table r as
select (select id from public.viajes where numero = 12 and empresa_id = '00000000-0000-4000-8000-000000000001') as v12,
       'dddddddd-0000-4000-8000-000000000001'::uuid as vn,
       'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADwCAYAAADcthp2AAACRUlEQVR42u3BMQEAAADCoPVPbQwfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgay2gAAWZOb6AAAAAASUVORK5CYII='::text as firma;
grant select on r to anon, authenticated;
-- Constancias por nombre: n1..n5 (Norte), ruiz y rally (viaje #12)
create temp table k (cual text primary key, id uuid, token text);
grant select, insert, update on k to anon, authenticated;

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
-- Lo mismo, pero por código de error (42501, P0002, 22023…)
create function pg_temp.espera_codigo(p_sql text, p_codigo text, p_caso text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'FALLA %: no dio error (esperaba %)', p_caso, p_codigo;
exception when others then
  if sqlerrm like 'FALLA%' then raise; end if;
  if sqlstate <> p_codigo then
    raise exception 'FALLA %: dio % "%" (esperaba %)', p_caso, sqlstate, sqlerrm, p_codigo;
  end if;
end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- El dueño entrega (desde la app) los 5 autos de Norte de a uno y los 2 del viaje #12
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ declare d jsonb; n int; i uuid; begin
  for n in 1..5 loop
    d := public.registrar_constancia((select vn from r), array[('dddddddd-0000-4000-8000-00000000001' || n)::uuid], 'Juan Pérez', '30123456', '', (select firma from r));
    insert into k values ('n' || n, (select id from public.constancias where token = d ->> 'token'), d ->> 'token');
  end loop;
  for i in select it.id from public.items_viaje it where it.viaje_id = (select v12 from r) loop
    d := public.registrar_constancia((select v12 from r), array[i], 'Ana Gómez', '27888999', '', (select firma from r));
    insert into k values (case when (select cliente_id from public.items_viaje where id = i) = '054b3dd0-0181-583c-b14b-9f4bd8f506b4' then 'ruiz' else 'rally' end,
                          (select id from public.constancias where token = d ->> 'token'), d ->> 'token');
  end loop;
  if (select count(*) from k) <> 7 then raise exception 'FALLA 0: constancias %', (select count(*) from k); end if;
end $$;

-- 0. La fecha de corte de las «sin mandar» es la del momento en que se aplicó la migración
reset role;
do $$ begin
  if public.constancias_envio_desde() > now() or public.constancias_envio_desde() < now() - interval '1 hour' then
    raise exception 'FALLA 0: fecha de corte %', public.constancias_envio_desde();
  end if;
  raise notice 'OK 0: la fecha de corte es la de la migración (las constancias de antes no cuentan como «sin mandar»)';
end $$;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';

-- 1. El dueño manda por WhatsApp y el administrativo por mail: 2 filas, a nombre de cada uno
do $$ declare d jsonb; begin
  d := public.registrar_envio_constancia((select id from k where cual = 'n1'), 'whatsapp', true, (select token from k where cual = 'n1'));
  if d ->> 'token' <> (select token from k where cual = 'n1') or (d ->> 'anotado')::boolean is not true or (d ->> 'numero') is null then
    raise exception 'FALLA 1: %', d;
  end if;
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
select public.registrar_envio_constancia((select id from k where cual = 'n1'), 'mail', true, (select token from k where cual = 'n1'));
do $$ begin
  if (select string_agg(canal || ':' || enviado_por || ':' || empresa_id || ':' || con_destinatario, ',' order by canal)
      from public.constancia_envios where constancia_id = (select id from k where cual = 'n1'))
     <> 'mail:aaaaaaaa-0000-4000-8000-000000000005:00000000-0000-4000-8000-000000000001:true,whatsapp:aaaaaaaa-0000-4000-8000-000000000001:00000000-0000-4000-8000-000000000001:true' then
    raise exception 'FALLA 1: %', (select jsonb_agg(e) from public.constancia_envios e);
  end if;
  raise notice 'OK 1: dueño (WhatsApp) y administrativo (mail) anotan sus envíos, a su nombre y en su empresa';
end $$;

-- 2 y 3. Otra empresa, con el id REAL de una constancia de Rovirosa: no anota, no ve, no cuenta
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ begin
  perform pg_temp.espera_codigo(format('select public.registrar_envio_constancia(%L, %L, true, %L)', (select id from k where cual = 'n2'), 'whatsapp', (select token from k where cual = 'n2')), 'P0002', '2a');
  if (select count(*) from public.constancia_envios where constancia_id = (select id from k where cual = 'n1')) <> 0 then
    raise exception 'FALLA 3: otra empresa ve los envíos de Rovirosa';
  end if;
  if (public.constancias_sin_mandar() ->> 'total')::int <> 0 then raise exception 'FALLA 3: otra empresa cuenta constancias ajenas'; end if;
  raise notice 'OK 2-3: otra empresa no puede anotar envíos de Rovirosa (ni con el id real), no los ve y no cuenta sus constancias';
end $$;
reset role;
do $$ begin
  if (select count(*) from public.constancia_envios where constancia_id = (select id from k where cual = 'n2')) <> 0 then raise exception 'FALLA 2: se anotó un envío ajeno'; end if;
end $$;

-- 4. El chofer (con usuario) no llama ninguna de las tres funciones ni ve clientes o envíos
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
do $$ begin
  perform pg_temp.espera_codigo(format('select public.registrar_envio_constancia(%L, %L, true, %L)', (select id from k where cual = 'n2'), 'whatsapp', (select token from k where cual = 'n2')), '42501', '4a');
  perform pg_temp.espera_codigo('select public.constancias_sin_mandar()', '42501', '4b');
  perform pg_temp.espera_codigo($q$ select public.guardar_contacto_cliente('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', '1155551234', null) $q$, '42501', '4c');
  if (select count(*) from public.clientes) + (select count(*) from public.constancia_envios) <> 0 then raise exception 'FALLA 4: el chofer ve clientes o envíos'; end if;
  raise notice 'OK 4: el chofer no anota envíos, no ve las sin mandar, no cambia contactos y no lee clientes ni envíos';
end $$;

-- 5. Sin sesión (anon): las tres funciones dan permiso denegado; lo que ve el link del chofer no
-- tiene el WhatsApp ni el mail del cliente
reset role;
-- Un link del chofer para el viaje de Norte con un auto más por entregar
insert into public.vehiculos (id, empresa_id, cliente_id, marca, modelo, vin)
values ('dddddddd-0000-4000-8000-000000000026', '00000000-0000-4000-8000-000000000001', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'Ford', 'Ranger', 'CHASISENVIO6');
insert into public.items_viaje (id, empresa_id, viaje_id, cliente_id, vehiculo_id, precio_centavos)
values ('dddddddd-0000-4000-8000-000000000016', '00000000-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000001',
        '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'dddddddd-0000-4000-8000-000000000026', 1);
update public.viajes set estado = 'en_viaje' where id = 'dddddddd-0000-4000-8000-000000000001';
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
insert into k select 'link_chofer', null, public.link_entrega('dddddddd-0000-4000-8000-000000000001');
reset role;
set role anon;
set request.jwt.claim.sub = '';
do $$ declare d jsonb; e jsonb; begin
  perform pg_temp.espera_error(format('select public.registrar_envio_constancia(%L, %L, true, %L)', (select id from k where cual = 'n2'), 'whatsapp', (select token from k where cual = 'n2')), 'permission denied', '5a');
  perform pg_temp.espera_error('select public.constancias_sin_mandar()', 'permission denied', '5b');
  perform pg_temp.espera_error($q$ select public.guardar_contacto_cliente('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', '1155551234', null) $q$, 'permission denied', '5c');
  perform pg_temp.espera_error('select count(*) from public.constancia_envios', 'permission denied', '5d');
  d := public.entrega_por_link((select token from k where cual = 'link_chofer'));
  if d is null then raise exception 'FALLA 5: el link del chofer no abre'; end if;
  e := public.registrar_constancia_link((select token from k where cual = 'link_chofer'), array['dddddddd-0000-4000-8000-000000000016'::uuid], 'Pedro Gómez', '20111222', '', (select firma from r));
  if d::text ~ '(77001122|norte-ficticia)' or e::text ~ '(77001122|norte-ficticia)' then
    raise exception 'FALLA 5: el chofer ve el contacto del cliente: % / %', d, e;
  end if;
  raise notice 'OK 5: sin sesión no se anota, no se cuenta ni se cambia nada; el link del chofer no trae el WhatsApp ni el mail del cliente';
end $$;
reset role;
do $$ begin
  if exists (select 1 from public.constancia_envios e join public.constancias c on c.id = e.constancia_id where c.link_id is not null) then
    raise exception 'FALLA 5: la entrega del chofer anotó un envío';
  end if;
end $$;

-- 6. El dueño no escribe directo en la tabla de envíos (insert, update y delete) y las filas siguen
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform pg_temp.espera_error(format($q$ insert into public.constancia_envios (constancia_id, canal, con_destinatario) values (%L, 'whatsapp', true) $q$, (select id from k where cual = 'n2')), 'permission denied', '6a');
  perform pg_temp.espera_error($q$ update public.constancia_envios set canal = 'mail' $q$, 'permission denied', '6b');
  perform pg_temp.espera_error($q$ delete from public.constancia_envios $q$, 'permission denied', '6c');
  if (select count(*) from public.constancia_envios) <> 2 then raise exception 'FALLA 6: %', (select count(*) from public.constancia_envios); end if;
  raise notice 'OK 6: nadie escribe directo en constancia_envios (solo con la función) y nada se borra';
end $$;

-- 7. Constancia anulada o canal inválido: 22023 y sin fila
reset role;
update public.constancias set anulada_en = now(), anulada_motivo = 'Prueba de anulada', anulada_por = 'aaaaaaaa-0000-4000-8000-000000000001' where id = (select id from k where cual = 'n5');
update public.constancia_items set anulado = true where constancia_id = (select id from k where cual = 'n5');
set role authenticated;
do $$ begin
  perform pg_temp.espera_error(format('select public.registrar_envio_constancia(%L, %L, true, %L)', (select id from k where cual = 'n5'), 'whatsapp', (select token from k where cual = 'n5')), 'La constancia está anulada', '7a');
  perform pg_temp.espera_error(format('select public.registrar_envio_constancia(%L, %L, true, %L)', (select id from k where cual = 'n2'), 'sms', (select token from k where cual = 'n2')), 'Elegí cómo mandarla', '7b');
  perform pg_temp.espera_codigo(format('select public.registrar_envio_constancia(%L, null, true, %L)', (select id from k where cual = 'n2'), (select token from k where cual = 'n2')), '22023', '7c');
  perform pg_temp.espera_codigo(format('select public.registrar_envio_constancia(%L, %L, true, %L)', gen_random_uuid(), 'mail', repeat('0', 64)), 'P0002', '7d');
  if exists (select 1 from public.constancia_envios where constancia_id in (select id from k where cual in ('n5', 'n2'))) then raise exception 'FALLA 7: se anotó'; end if;
  raise notice 'OK 7: una constancia anulada, un canal que no existe o una constancia inventada no se anotan';
end $$;

-- 8. Link vencido o anulado: NO se renueva (eso es «Link nuevo»), da 22023 y no anota
reset role;
update public.constancias set token_vence = date '2026-11-24' where id = (select id from k where cual = 'n3');
update public.constancias set token_anulado_en = now() where id = (select id from k where cual = 'n4');
set role authenticated;
do $$ begin
  perform pg_temp.espera_error(format('select public.registrar_envio_constancia(%L, %L, true, %L)', (select id from k where cual = 'n3'), 'whatsapp', (select token from k where cual = 'n3')), 'El link venció: generá uno nuevo', '8a');
  perform pg_temp.espera_error(format('select public.registrar_envio_constancia(%L, %L, true, %L)', (select id from k where cual = 'n4'), 'mail', (select token from k where cual = 'n4')), 'El link venció: generá uno nuevo', '8b');
  if exists (select 1 from public.constancia_envios where constancia_id in (select id from k where cual in ('n3', 'n4'))) then raise exception 'FALLA 8: se anotó'; end if;
  if (select token from public.constancias where id = (select id from k where cual = 'n3')) <> (select token from k where cual = 'n3')
     or (select token_vence from public.constancias where id = (select id from k where cual = 'n3')) <> date '2026-11-24'
     or (select token_anulado_en is null from public.constancias where id = (select id from k where cual = 'n4')) then
    raise exception 'FALLA 8: se tocó el link';
  end if;
  raise notice 'OK 8: con el link vencido o anulado no se anota ni se cambia el link (hay que generar uno nuevo)';
end $$;
-- Con «Link nuevo» (renovar_link_constancia) vuelve a andar
do $$ declare nuevo text; d jsonb; begin
  nuevo := public.renovar_link_constancia((select id from k where cual = 'n3'));
  d := public.registrar_envio_constancia((select id from k where cual = 'n3'), 'whatsapp', false, nuevo);
  if d ->> 'token' <> nuevo or public.constancia_publica(nuevo) is null or public.constancia_publica((select token from k where cual = 'n3')) is not null then
    raise exception 'FALLA 8c: %', d;
  end if;
  update k set token = nuevo where cual = 'n3';
  if (select con_destinatario from public.constancia_envios where constancia_id = (select id from k where cual = 'n3')) then raise exception 'FALLA 8c: con_destinatario'; end if;
  raise notice 'OK 8c: después de «Link nuevo» se manda con el link nuevo (el viejo ya no abre); sin número queda con_destinatario = false';
end $$;

-- 9. Link vigente que vence pronto: el MISMO token, y vence en hoy + 90 días
reset role;
update public.constancias set token_vence = public.hoy_ar() + 5 where id = (select id from k where cual = 'ruiz');
set role authenticated;
do $$ declare d jsonb; begin
  d := public.registrar_envio_constancia((select id from k where cual = 'ruiz'), 'mail', true, (select token from k where cual = 'ruiz'));
  if d ->> 'token' <> (select token from k where cual = 'ruiz') or (d ->> 'token_vence')::date <> public.hoy_ar() + 90
     or (select token from public.constancias where id = (select id from k where cual = 'ruiz')) <> (select token from k where cual = 'ruiz')
     or (select token_vence from public.constancias where id = (select id from k where cual = 'ruiz')) <> public.hoy_ar() + 90 then
    raise exception 'FALLA 9: %', d;
  end if;
  raise notice 'OK 9: con el link vigente se deja el mismo token (no rompe lo ya mandado) y se estira a 90 días desde hoy';
end $$;
-- La auditoría de constancias no copia el token
reset role;
do $$ begin
  if exists (select 1 from public.auditoria where tabla = 'constancias' and (coalesce(antes, '{}') ? 'token' or coalesce(despues, '{}') ? 'token')) then
    raise exception 'FALLA 9b: la auditoría guardó el token';
  end if;
  raise notice 'OK 9b: estirar el vencimiento queda en la auditoría sin copiar el token';
end $$;

-- 10. Doble toque (60 s, mismo usuario y canal): 1 fila; otro canal: otra fila; tope diario: 22023
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select public.registrar_envio_constancia((select id from k where cual = 'rally'), 'whatsapp', true, (select token from k where cual = 'rally'));
select public.registrar_envio_constancia((select id from k where cual = 'rally'), 'whatsapp', true, (select token from k where cual = 'rally')) ->> 'anotado' as segundo_toque_anotado;
select public.registrar_envio_constancia((select id from k where cual = 'rally'), 'mail', true, (select token from k where cual = 'rally'));
do $$ begin
  if (select string_agg(canal, ',' order by canal) from public.constancia_envios where constancia_id = (select id from k where cual = 'rally')) <> 'mail,whatsapp' then
    raise exception 'FALLA 10: %', (select string_agg(canal, ',') from public.constancia_envios where constancia_id = (select id from k where cual = 'rally'));
  end if;
end $$;
reset role;
-- Llega a 30 en el día (filas viejas de otros usuarios, cargadas como dueño de la base)
insert into public.constancia_envios (empresa_id, constancia_id, canal, con_destinatario, enviado_por, enviado_en)
select '00000000-0000-4000-8000-000000000001', (select id from k where cual = 'rally'), 'whatsapp', true, 'aaaaaaaa-0000-4000-8000-000000000005', now() - make_interval(mins => n)
from generate_series(2, 29) n;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ begin
  perform pg_temp.espera_error(format('select public.registrar_envio_constancia(%L, %L, true, %L)', (select id from k where cual = 'rally'), 'mail', (select token from k where cual = 'rally')), 'Esta constancia ya se mandó muchas veces hoy', '10b');
  raise notice 'OK 10: doble toque en 60 s = 1 fila, otro canal = otra fila, y más de 30 envíos en el día se frenan';
end $$;

-- 11. constancias_sin_mandar: sin las anuladas, las mandadas ni las de fuera de la ventana o de
-- antes de la publicación; total completo aunque la lista sea corta; límites acotados
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ declare d jsonb; begin
  -- Sin mandar: n2 y n4 (n1, n3, ruiz y rally mandadas; n5 anulada) y la del chofer
  d := public.constancias_sin_mandar();
  if (d ->> 'total')::int <> 3 or jsonb_array_length(d -> 'viajes') <> 1 or (d -> 'viajes' -> 0 ->> 'constancias')::int <> 3
     or (d -> 'viajes' -> 0 ->> 'viaje_id')::uuid <> 'dddddddd-0000-4000-8000-000000000001' then
    raise exception 'FALLA 11a: %', d;
  end if;
  if exists (select 1 from jsonb_array_elements(d -> 'constancias') c where (c ->> 'id')::uuid in (select id from k where cual in ('n1', 'n3', 'n5', 'ruiz', 'rally'))) then
    raise exception 'FALLA 11a: cuenta mandadas o anuladas: %', d;
  end if;
  if (d -> 'constancias' -> 0 ->> 'tiene_whatsapp')::boolean is not true or (d -> 'constancias' -> 0 ->> 'tiene_email')::boolean is not true
     or d -> 'constancias' -> 0 ->> 'cliente' <> 'Concesionaria Norte (ficticia)' then
    raise exception 'FALLA 11a: datos %', d -> 'constancias' -> 0;
  end if;
  d := public.constancias_sin_mandar(1);
  if (d ->> 'total')::int <> 3 or jsonb_array_length(d -> 'constancias') <> 1 then raise exception 'FALLA 11b: %', d; end if;
  if jsonb_array_length(public.constancias_sin_mandar(0) -> 'constancias') <> 1 or jsonb_array_length(public.constancias_sin_mandar(1000) -> 'constancias') <> 3 then
    raise exception 'FALLA 11c: límites';
  end if;
  raise notice 'OK 11: sin mandar = no anuladas, con autos vigentes y sin envíos; total completo con lista corta; límites acotados';
end $$;
-- Ventana de días y fecha de publicación
reset role;
update public.constancias set entregado_en = now() - interval '20 days' where id = (select id from k where cual = 'n2');
update public.constancias set entregado_en = now() - interval '10 days' where id = (select id from k where cual = 'n4');
create or replace function public.constancias_envio_desde() returns timestamptz language sql immutable set search_path = ''
as $b$ select now() - interval '30 days' $b$;
set role authenticated;
do $$ begin
  if (public.constancias_sin_mandar() ->> 'total')::int <> 2 then raise exception 'FALLA 11d: 15 días %', public.constancias_sin_mandar(); end if;
  if (public.constancias_sin_mandar(5, 30) ->> 'total')::int <> 3 then raise exception 'FALLA 11d: 30 días'; end if;
  if (public.constancias_sin_mandar(5, 5) ->> 'total')::int <> 1 then raise exception 'FALLA 11d: 5 días'; end if;
  if (public.constancias_sin_mandar(5, 0) ->> 'total')::int <> 1 or (public.constancias_sin_mandar(5, 1000) ->> 'total')::int <> 3 then raise exception 'FALLA 11d: días acotados'; end if;
end $$;
reset role;
create or replace function public.constancias_envio_desde() returns timestamptz language sql immutable set search_path = ''
as $b$ select now() - interval '7 days' $b$;
set role authenticated;
do $$ begin
  if (public.constancias_sin_mandar(5, 60) ->> 'total')::int <> 1 then raise exception 'FALLA 11e: antes de la publicación %', public.constancias_sin_mandar(5, 60); end if;
  raise notice 'OK 11d: cuentan solo las entregadas en los últimos p_dias días (1 a 60) y desde que se publicó la entrega 2';
end $$;

-- 12. guardar_contacto_cliente: otra empresa con id real, mail con ?bcc=, no pisa el otro dato, auditoría
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ begin
  perform pg_temp.espera_codigo($q$ select public.guardar_contacto_cliente('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', '1155551234', null) $q$, 'P0002', '12a');
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ begin
  perform pg_temp.espera_error($q$ select public.guardar_contacto_cliente('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', null, 'x@y.com?bcc=otro@z.com') $q$, 'Revisá el mail', '12b');
  perform pg_temp.espera_error($q$ select public.guardar_contacto_cliente('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', '11-5555', null) $q$, 'Revisá el WhatsApp', '12c');
  perform pg_temp.espera_error($q$ select public.guardar_contacto_cliente('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', null, null) $q$, 'Cargá un WhatsApp o un mail', '12d');
  perform pg_temp.espera_codigo($q$ select public.guardar_contacto_cliente(gen_random_uuid(), '1155551234', null) $q$, 'P0002', '12e');
  perform public.guardar_contacto_cliente('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', '5491155551234', null);
  if (select whatsapp || '/' || email from public.clientes where id = '3341aa03-7be5-5a2d-81c7-cf14cd71e52a') <> '5491155551234/compras@norte-ficticia.com' then
    raise exception 'FALLA 12f: %', (select whatsapp || '/' || email from public.clientes where id = '3341aa03-7be5-5a2d-81c7-cf14cd71e52a');
  end if;
  perform public.guardar_contacto_cliente('054b3dd0-0181-583c-b14b-9f4bd8f506b4', null, '  Ventas@Ruiz-Ficticia.com.ar ');
  if (select whatsapp || '/' || email from public.clientes where id = '054b3dd0-0181-583c-b14b-9f4bd8f506b4') <> '5491100000000/ventas@ruiz-ficticia.com.ar' then
    raise exception 'FALLA 12g: %', (select whatsapp || '/' || email from public.clientes where id = '054b3dd0-0181-583c-b14b-9f4bd8f506b4');
  end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.auditoria where tabla = 'clientes' and registro_id in ('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', '054b3dd0-0181-583c-b14b-9f4bd8f506b4')
      and despues ->> 'whatsapp' is not null and accion = 'UPDATE' and en > now() - interval '1 hour') < 2 then
    raise exception 'FALLA 12h: auditoría';
  end if;
  if (select whatsapp from public.clientes where id = '3341aa03-7be5-5a2d-81c7-cf14cd71e52a') = '1155551234' then raise exception 'FALLA 12a: otra empresa cambió el contacto'; end if;
  raise notice 'OK 12: guardar_contacto_cliente toca solo el dato que viene, valida formato, queda auditado y no llega a clientes de otra empresa';
end $$;

-- 12b. Un mail viejo mal cargado (de antes del CHECK) frena guardar solo el WhatsApp; vaciarlo ('') lo arregla
alter table public.clientes drop constraint clientes_email_formato;
update public.clientes set email = 'viejo mal@cargado' where id = 'f48a9120-6439-5000-b13b-a967451ae8d3';
alter table public.clientes add constraint clientes_email_formato
  check (email is null or (length(email) <= 254
         and email ~ '^[A-Za-z0-9_+''-]+(\.[A-Za-z0-9_+''-]+)*@([A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$')) not valid;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ begin
  perform pg_temp.espera_codigo($q$ select public.guardar_contacto_cliente('f48a9120-6439-5000-b13b-a967451ae8d3', '5491155559999', null) $q$, '23514', '12i');
  perform public.guardar_contacto_cliente('f48a9120-6439-5000-b13b-a967451ae8d3', '5491155559999', '');
  if (select whatsapp || '/' || coalesce(email, '-') from public.clientes where id = 'f48a9120-6439-5000-b13b-a967451ae8d3') <> '5491155559999/-' then
    raise exception 'FALLA 12j: %', (select whatsapp || '/' || coalesce(email, '-') from public.clientes where id = 'f48a9120-6439-5000-b13b-a967451ae8d3');
  end if;
  -- null no toca; '' vacía el WhatsApp sin tocar el mail
  perform public.guardar_contacto_cliente('f48a9120-6439-5000-b13b-a967451ae8d3', null, 'juan@ficticio.com.ar');
  perform public.guardar_contacto_cliente('f48a9120-6439-5000-b13b-a967451ae8d3', '', null);
  if (select coalesce(whatsapp, '-') || '/' || email from public.clientes where id = 'f48a9120-6439-5000-b13b-a967451ae8d3') <> '-/juan@ficticio.com.ar' then
    raise exception 'FALLA 12k: %', (select coalesce(whatsapp, '-') || '/' || email from public.clientes where id = 'f48a9120-6439-5000-b13b-a967451ae8d3');
  end if;
  raise notice 'OK 12b: un mail viejo inválido frena el CHECK (23514); con '''' se borra y se guarda el WhatsApp; null no toca el otro dato';
end $$;
reset role;

-- 16. El link que se abrió tiene que ser el vigente: con otro token, 22023 y no anota
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ declare antes int := (select count(*) from public.constancia_envios); begin
  perform pg_temp.espera_error(format('select public.registrar_envio_constancia(%L, %L, true, %L)', (select id from k where cual = 'n1'), 'whatsapp', repeat('f', 64)), 'Ese link ya no sirve: recargá la página', '16a');
  perform pg_temp.espera_error(format('select public.registrar_envio_constancia(%L, %L, true, null)', (select id from k where cual = 'n1'), 'whatsapp'), 'Ese link ya no sirve', '16b');
  if (select count(*) from public.constancia_envios) <> antes then raise exception 'FALLA 16: se anotó'; end if;
  raise notice 'OK 16: si el link que se abrió no es el vigente (se generó otro), no se anota y pide recargar';
end $$;

-- 17. Tope: el link no se estira más allá de la fecha de la constancia + 180 días, y nunca se acorta
reset role;
update public.constancias set fecha = public.hoy_ar() - 150, token_vence = public.hoy_ar() + 5 where id = (select id from k where cual = 'n1');
set role authenticated;
do $$ declare d jsonb; begin
  d := public.registrar_envio_constancia((select id from k where cual = 'n1'), 'whatsapp', true, (select token from k where cual = 'n1'));
  if (d ->> 'token_vence')::date <> public.hoy_ar() + 30 or (select token_vence from public.constancias where id = (select id from k where cual = 'n1')) <> public.hoy_ar() + 30 then
    raise exception 'FALLA 17a: %', d;
  end if;
end $$;
reset role;
update public.constancias set token_vence = public.hoy_ar() + 200 where id = (select id from k where cual = 'n1');
set role authenticated;
do $$ declare d jsonb; begin
  d := public.registrar_envio_constancia((select id from k where cual = 'n1'), 'mail', true, (select token from k where cual = 'n1'));
  if (d ->> 'token_vence')::date <> public.hoy_ar() + 200 then raise exception 'FALLA 17b: lo acortó %', d; end if;
  raise notice 'OK 17: mandar estira el link hasta la fecha de la constancia + 180 días como mucho, y no acorta uno más largo';
end $$;
reset role;

-- 13. Mail inválido directo en clientes: el CHECK lo frena (not valid: los viejos no rompen)
do $$ begin
  perform pg_temp.espera_error($q$ insert into public.clientes (empresa_id, nombre, email) values ('00000000-0000-4000-8000-000000000001', 'Mail malo', 'x@y.com?bcc=otro@z.com') $q$, 'new row for relation "clientes" violates check constraint "clientes_email_formato"', '13a');
  perform pg_temp.espera_error($q$ insert into public.clientes (empresa_id, nombre, email) values ('00000000-0000-4000-8000-000000000001', 'Mail malo', 'sin-arroba') $q$, 'new row for relation "clientes" violates check constraint', '13b');
  insert into public.clientes (empresa_id, nombre, email) values ('00000000-0000-4000-8000-000000000001', 'Mail bueno', 'o''neil+trakroad@empresa.com.ar');
  if (select convalidated from pg_constraint where conname = 'clientes_email_formato') then raise exception 'FALLA 13c: el CHECK tiene que ser not valid'; end if;
  raise notice 'OK 13: un mail con ?bcc= o sin @ no entra en clientes; uno común (con + y apóstrofo) sí';
end $$;

-- 14. Cada envío queda en la auditoría (sin token ni datos personales)
do $$ begin
  if (select count(*) from public.auditoria where tabla = 'constancia_envios' and accion = 'INSERT')
     <> (select count(*) from public.constancia_envios) then
    raise exception 'FALLA 14: % envíos y % filas de auditoría', (select count(*) from public.constancia_envios),
      (select count(*) from public.auditoria where tabla = 'constancia_envios');
  end if;
  if exists (select 1 from public.auditoria where tabla = 'constancia_envios' and despues::text ~ '(token|77001122|norte-ficticia)') then
    raise exception 'FALLA 14: la auditoría copia datos que no debe';
  end if;
  raise notice 'OK 14: cada envío queda en la auditoría, sin token ni contacto del cliente';
end $$;

-- 15. Una constancia de otra empresa no se puede colgar de un envío de Rovirosa (trigger de misma empresa)
do $$ declare otra uuid; begin
  perform pg_temp.espera_error(format($q$ insert into public.constancia_envios (empresa_id, constancia_id, canal, con_destinatario, enviado_por)
    values ('00000000-0000-4000-8000-000000000002', %L, 'mail', true, 'aaaaaaaa-0000-4000-8000-000000000003') $q$, (select id from k where cual = 'n2')),
    'La constancia no existe', '15a');
  raise notice 'OK 15: un envío no puede apuntar a una constancia de otra empresa';
end $$;

-- 18. Mail con la regla unificada (la misma de la app): puntos sueltos antes de la @, etiquetas sin guion en los bordes
do $$ declare m text; begin
  foreach m in array array['.a@b.com', 'a.@b.com', 'a..b@c.com', 'a@-b.com', 'a@b-.com', 'a@b..com', 'a@b.c'] loop
    perform pg_temp.espera_error(format($q$ insert into public.clientes (empresa_id, nombre, email) values ('00000000-0000-4000-8000-000000000001', 'Regla', %L) $q$, m), 'new row for relation "clientes" violates check constraint', '18 ' || m);
  end loop;
  insert into public.clientes (empresa_id, nombre, email) values ('00000000-0000-4000-8000-000000000001', 'Regla', 'a.b-c@sub-dominio.empresa.com.ar');
  raise notice 'OK 18: el CHECK del mail sigue la regla unificada con la app';
end $$;

-- 19. Aviso ✅ Auto entregado: «mandadas» solo si todas sus constancias ya se mandaron
do $$ begin
  if (public.datos_notificacion('auto_entregado', '00000000-0000-4000-8000-000000000001', array[(select id from k where cual = 'n1')], null, false) ->> 'mandadas')::boolean is not true
     or (public.datos_notificacion('auto_entregado', '00000000-0000-4000-8000-000000000001', array[(select id from k where cual = 'n1'), (select id from k where cual = 'n2')], null, false) ->> 'mandadas')::boolean is not false then
    raise exception 'FALLA 19';
  end if;
  raise notice 'OK 19: el aviso de entrega sabe si ya se mandaron todas sus constancias';
end $$;
