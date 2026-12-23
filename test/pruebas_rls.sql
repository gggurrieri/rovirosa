-- Pruebas de seguridad y reglas de cobro. Correr después de la migración y el seed.
\set ON_ERROR_STOP 0
insert into auth.users values ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo'),
                              ('aaaaaaaa-0000-4000-8000-000000000002', 'chofer@demo'),
                              ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa');
insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista');
insert into public.perfiles values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno', now()),
  ('aaaaaaaa-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'Chofer demo', 'chofer', now()),
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno', now());

set role authenticated;

\echo '--- 1. El dueño ve sus 22 ítems'
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select count(*) as items_dueno from v_items_saldo;

\echo '--- 2. Otra empresa no ve nada de Rovirosa'
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
select count(*) as items_otra_empresa from v_items_saldo;
select count(*) as clientes_otra_empresa from clientes;

\echo '--- 3. El chofer no ve precios ni cobros en la fase 1'
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
select count(*) as items_chofer from items_viaje;
select count(*) as pagos_chofer from pagos;

\echo '--- 4. Nadie puede borrar (debe borrar 0 filas)'
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
delete from pagos;
select count(*) as pagos_despues_de_delete from pagos;

\echo '--- 5. Alta de cliente sin indicar empresa: toma la del usuario'
insert into clientes (nombre, tipo) values ('Cliente de prueba', 'particular') returning (empresa_id = '00000000-0000-4000-8000-000000000001') as empresa_ok;

\echo '--- 6. Otra empresa no puede insertar en Rovirosa (debe fallar)'
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
insert into clientes (empresa_id, nombre) values ('00000000-0000-4000-8000-000000000001', 'Intruso');

\echo '--- 7. Pago parcial y cobrar de más'
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
create temp table t_item as select id, cliente_id, saldo_centavos from v_items_saldo where estado_cobro = 'pendiente' order by saldo_centavos desc limit 1;
insert into pagos (id, cliente_id, monto_centavos, titular)
  select 'bbbbbbbb-0000-4000-8000-000000000001', cliente_id, saldo_centavos, 'Prueba' from t_item;
insert into aplicaciones_pago (pago_id, item_id, monto_centavos)
  select 'bbbbbbbb-0000-4000-8000-000000000001', id, saldo_centavos / 2 from t_item;
select estado_cobro as tras_pago_parcial from v_items_saldo where id = (select id from t_item);
\echo '    (lo siguiente debe fallar: más que el precio del ítem)'
insert into pagos (id, cliente_id, monto_centavos) select 'bbbbbbbb-0000-4000-8000-000000000002', cliente_id, saldo_centavos * 2 from t_item;
insert into aplicaciones_pago (pago_id, item_id, monto_centavos)
  select 'bbbbbbbb-0000-4000-8000-000000000002', id, saldo_centavos from t_item;
\echo '    (lo siguiente debe fallar: más que el monto del pago)'
insert into aplicaciones_pago (pago_id, item_id, monto_centavos)
  select 'bbbbbbbb-0000-4000-8000-000000000001', (select id from v_items_saldo where estado_cobro = 'pendiente' and id <> t_item.id limit 1), saldo_centavos from t_item;

\echo '--- 8. Editar el monto de un pago (debe fallar) y anularlo con motivo'
update pagos set monto_centavos = 1 where id = 'bbbbbbbb-0000-4000-8000-000000000001';
update pagos set anulado_en = now(), anulado_motivo = 'Cargado por error' where id = 'bbbbbbbb-0000-4000-8000-000000000001';
select estado_cobro as tras_anular from v_items_saldo where id = (select id from t_item);

\echo '--- 9. La auditoría registró los cambios'
select tabla, accion, count(*) from auditoria where tabla = 'pagos' group by 1, 2 order by 1, 2;

\echo '--- 10. Código de viaje por empresa (20270119): cada empresa numera desde 1 y no ve la cuenta de las otras'
reset role;
insert into unidades (id, empresa_id, nombre, tipo, capacidad_autos) values ('cccccccc-0000-4000-8000-0000000000a9', '00000000-0000-4000-8000-000000000002', 'Mosquito ajeno', 'mosquito', 8);
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
insert into viajes (id, fecha_salida, origen, destino, unidad_id, numero) values ('cccccccc-0000-4000-8000-000000000001', '2026-12-20', 'Rosario', 'Salta', 'cccccccc-0000-4000-8000-0000000000a9', 999) returning numero as primer_viaje_otra_empresa_debe_ser_1;
select count(*) as viajes_de_rovirosa_que_ve_la_otra from viajes where empresa_id = '00000000-0000-4000-8000-000000000001';
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select count(*) as ve_el_viaje_ajeno_por_id_debe_ser_0 from viajes where id = 'cccccccc-0000-4000-8000-000000000001';
select count(*) as viajes_numero_1_debe_ser_1 from viajes where numero = 1;
\echo '    (lo siguiente debe fallar: el número no se cambia)'
update viajes set numero = 100 where numero = 1;
\echo '    (lo siguiente debe fallar con 42501: cargar en otra empresa)'
insert into viajes (empresa_id, fecha_salida, origen, destino) values ('00000000-0000-4000-8000-000000000002', '2026-12-20', 'X', 'Y');
reset role;

\echo '--- 11. Constancia al cliente (20270120): otra empresa no ve, no anota ni cambia contactos con ids reales'
-- Una constancia de Rovirosa cargada como dueño de la base (id fijo, no buscado con RLS)
insert into constancias (id, empresa_id, viaje_id, cliente_id, receptor_nombre, receptor_dni, firma, fecha, registrado_por, token, token_vence)
select 'cccccccc-0000-4000-8000-0000000000e1', v.empresa_id, v.id, i.cliente_id, 'Ana Gómez', '27888999', 'data:image/png;base64,' || repeat('A', 300),
       hoy_ar(), 'aaaaaaaa-0000-4000-8000-000000000001', token_nuevo(), hoy_ar() + 90
from viajes v join items_viaje i on i.viaje_id = v.id where v.numero = 12 and v.empresa_id = '00000000-0000-4000-8000-000000000001' order by i.id limit 1;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select registrar_envio_constancia('cccccccc-0000-4000-8000-0000000000e1', 'whatsapp', true, (select token from constancias where id = 'cccccccc-0000-4000-8000-0000000000e1')) ->> 'anotado' as dueno_anota_debe_ser_true;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
select count(*) as envios_que_ve_la_otra_debe_ser_0 from constancia_envios where constancia_id = 'cccccccc-0000-4000-8000-0000000000e1';
select constancias_sin_mandar() ->> 'total' as sin_mandar_de_la_otra_debe_ser_0;
\echo '    (lo siguiente debe fallar con «No se encontró la constancia»)'
select registrar_envio_constancia('cccccccc-0000-4000-8000-0000000000e1', 'mail', true, repeat('a', 64));
\echo '    (lo siguiente debe fallar con «No se encontró el cliente»: cliente real de Rovirosa)'
select guardar_contacto_cliente('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', '1155551234', null);
\echo '    (lo siguiente debe fallar: nadie escribe directo en constancia_envios)'
insert into constancia_envios (constancia_id, canal, con_destinatario) values ('cccccccc-0000-4000-8000-0000000000e1', 'mail', true);
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
\echo '    (lo siguiente debe fallar con 42501: el chofer no anota envíos)'
select registrar_envio_constancia('cccccccc-0000-4000-8000-0000000000e1', 'mail', true, repeat('a', 64));
reset role;
select count(*) as envios_de_la_constancia_debe_ser_1 from constancia_envios where constancia_id = 'cccccccc-0000-4000-8000-0000000000e1';

\echo '--- 12. Link de seguimiento (20270121): otra empresa no crea, no anula ni ve links de Rovirosa con ids reales'
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select length(link_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a') ->> 'token') as dueno_crea_link_debe_ser_64;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
select estado_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a') is null as estado_ajeno_debe_ser_true;
\echo '    (lo siguiente debe fallar con «No se encontró el cliente»: cliente real de Rovirosa)'
select link_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', true);
\echo '    (lo siguiente debe fallar con «No se encontró el cliente»)'
select anular_link_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a');
\echo '    (lo siguiente debe fallar: nadie lee la tabla directo, ni el token)'
select token from seguimiento_links;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
\echo '    (lo siguiente debe fallar con 42501: el chofer no manda seguimiento)'
select link_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a');
reset role;
select count(*) filter (where anulado_en is null) as links_vigentes_debe_ser_1, count(*) as links_debe_ser_1 from seguimiento_links;
select token as token_seguimiento from seguimiento_links where anulado_en is null \gset
set role anon;
select seguimiento_publico(:'token_seguimiento') ->> 'empresa' as anon_abre_la_pagina_debe_ser_rovirosa_demo;
select seguimiento_publico(repeat('a', 64)) is null as token_inexistente_debe_ser_true;
reset role;

\echo '--- 13. Próximas salidas (20270122): otra empresa no ve ni resuelve pedidos de lugar de Rovirosa con ids reales'
insert into funciones_empresa (empresa_id, funcion, activa, cambiado_por)
values ('00000000-0000-4000-8000-000000000001', 'proximas_salidas', true, 'aaaaaaaa-0000-4000-8000-000000000001') on conflict do nothing;
insert into viajes (id, empresa_id, fecha_salida, origen, destino, estado, unidad_id)
values ('cccccccc-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-000000000001', hoy_ar() + 3, 'Pilar', 'Córdoba', 'programado', 'b76b4d15-f492-5f03-a9f7-1cd35af0fb9a');
set role anon;
select jsonb_array_length(salidas_publicas(:'token_seguimiento') -> 'salidas') as salidas_publicadas_debe_ser_1;
select pedir_lugar(:'token_seguimiento', salidas_publicas(:'token_seguimiento') -> 'salidas' -> 0 ->> 'clave', 2, 'Pilar', null, null) ->> 'ok' as anon_pide_lugar_debe_ser_true;
\echo '    (lo siguiente debe fallar: sin sesión no se lee la tabla)'
select count(*) from pedidos_lugar;
reset role;
select id as pedido_lugar from pedidos_lugar limit 1 \gset
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
select count(*) as pedidos_ajenos_debe_ser_0 from pedidos_lugar;
select jsonb_array_length(pedidos_lugar_oficina('todos')) as bandeja_ajena_debe_ser_0;
select lugares_viaje('cccccccc-0000-4000-8000-0000000000f1') is null as lugares_ajenos_debe_ser_true;
\echo '    (lo siguiente debe fallar con «No se encontró el pedido»: pedido real de Rovirosa)'
select aprobar_pedido_lugar(:'pedido_lugar');
\echo '    (lo siguiente debe fallar con «No se encontró el viaje»: viaje real de Rovirosa)'
select publicar_salida('cccccccc-0000-4000-8000-0000000000f1', false);
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
\echo '    (lo siguiente debe fallar con 42501: el chofer no aprueba pedidos)'
select aprobar_pedido_lugar(:'pedido_lugar');
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select aprobar_pedido_lugar(:'pedido_lugar') ->> 'ok' as dueno_aprueba_debe_ser_true;
reset role;
select estado as pedido_debe_ser_aprobado from pedidos_lugar where id = :'pedido_lugar';
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
\echo '    (lo siguiente debe fallar con «No se encontró el pedido»: «Deshacer» sobre un pedido real de Rovirosa)'
select deshacer_aprobacion(:'pedido_lugar');
reset role;
select estado as pedido_sigue_aprobado from pedidos_lugar where id = :'pedido_lugar';
