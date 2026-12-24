-- Pruebas de «Próximas salidas con lugares libres» (entrega 4, migración 20270122000000): qué
-- salidas ve el cliente con su link (y qué nunca), pedir lugar (límites, textos, doble envío),
-- lugares libres y reservas, aprobar/rechazar/liberar/«Ya lo cargué», controles de capacidad,
-- viaje cancelado o reprogramado, blindaje de la tabla, auditoría, notificación al dueño, función
-- apagada, roles y aislamiento entre empresas con ids REALES (cargados como dueño de la base).
-- Base con: stub_supabase.sql → stub_storage.sql → migraciones → seed.sql → reloj fijo (hoy = 25/11/2026).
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
-- La función se prende por empresa (viene apagada)
insert into public.funciones_empresa (empresa_id, funcion, activa, cambiado_por) values
  ('00000000-0000-4000-8000-000000000001', 'proximas_salidas', true, 'aaaaaaaa-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000002', 'proximas_salidas', true, 'aaaaaaaa-0000-4000-8000-000000000003');

-- Ids fijos: V('a1') = 'ffffffff-0000-4000-8000-0000000000a1'
create function pg_temp.v(p text) returns uuid language sql immutable as $$ select ('ffffffff-0000-4000-8000-' || lpad(p, 12, '0'))::uuid $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- Una unidad grande (9 autos); Mosquito 1 (3 autos, seed) para la salida llena; Mosquito 2 en service
insert into public.unidades (id, empresa_id, nombre, tipo, capacidad_autos) values
  (pg_temp.v('f9'), '00000000-0000-4000-8000-000000000001', 'Mosquito Grande', 'mosquito', 9),
  (pg_temp.v('f8'), '00000000-0000-4000-8000-000000000002', 'Mosquito Ajeno', 'mosquito', 8);
insert into public.bloqueos_disponibilidad (empresa_id, unidad_id, desde, hasta, motivo)
values ('00000000-0000-4000-8000-000000000001', '7c8e8d2a-034a-5d35-bb78-ed9a23a7c2ce', '2026-11-28', '2026-11-30', 'service');
insert into public.choferes (id, empresa_id, nombre) values (pg_temp.v('cf'), '00000000-0000-4000-8000-000000000001', 'Chofer Inconfundible');

-- Salidas (hoy 25/11, horizonte 14 días → hasta el 09/12)
insert into public.viajes (id, empresa_id, fecha_salida, origen, destino, estado, unidad_id, chofer_id, publicar_salida) values
  (pg_temp.v('a1'),  '00000000-0000-4000-8000-000000000001', '2026-11-28', 'José C. Paz', 'Av. Colón 1234, Córdoba', 'programado', pg_temp.v('f9'), pg_temp.v('cf'), true),
  (pg_temp.v('a2'),  '00000000-0000-4000-8000-000000000001', '2026-11-30', 'Pilar', 'Rosario', 'programado', pg_temp.v('f9'), null, true),
  (pg_temp.v('a3'),  '00000000-0000-4000-8000-000000000001', '2026-11-25', 'Tigre', 'Salta', 'programado', pg_temp.v('f9'), null, true),
  (pg_temp.v('a4'),  '00000000-0000-4000-8000-000000000001', '2026-12-20', 'Tigre', 'Jujuy', 'programado', pg_temp.v('f9'), null, true),
  (pg_temp.v('a5'),  '00000000-0000-4000-8000-000000000001', '2026-11-29', 'Tigre', 'Neuquén', 'programado', null, null, true),
  (pg_temp.v('a6'),  '00000000-0000-4000-8000-000000000001', '2026-11-29', 'Tigre', 'Bariloche', 'programado', 'b76b4d15-f492-5f03-a9f7-1cd35af0fb9a', null, true),
  (pg_temp.v('a7'),  '00000000-0000-4000-8000-000000000001', '2026-11-29', 'Tigre', 'Posadas', 'cancelado', pg_temp.v('f9'), null, true),
  (pg_temp.v('a8'),  '00000000-0000-4000-8000-000000000001', '2026-11-27', 'Tigre', 'Corrientes', 'en_viaje', pg_temp.v('f9'), null, true),
  (pg_temp.v('a9'),  '00000000-0000-4000-8000-000000000001', '2026-11-29', 'Tigre', 'Ruta 8 km 50', 'programado', pg_temp.v('f9'), null, true),
  (pg_temp.v('a10'), '00000000-0000-4000-8000-000000000001', '2026-11-29', 'Tigre', 'Paraná', 'programado', pg_temp.v('f9'), null, false),
  (pg_temp.v('a11'), '00000000-0000-4000-8000-000000000001', '2026-11-29', 'Tigre', 'Santa Fe', 'programado', '7c8e8d2a-034a-5d35-bb78-ed9a23a7c2ce', null, true),
  (pg_temp.v('a12'), '00000000-0000-4000-8000-000000000001', '2026-12-02', 'Calle 5 123', 'Mendoza', 'programado', pg_temp.v('f9'), null, true),
  (pg_temp.v('a13'), '00000000-0000-4000-8000-000000000001', '2026-12-05', 'Tigre', 'Salta', 'programado', pg_temp.v('f9'), null, true),
  (pg_temp.v('c1'),  '00000000-0000-4000-8000-000000000002', '2026-11-28', 'Rosario', 'Tucumán', 'programado', pg_temp.v('f8'), null, true);
-- a1: 7 autos de Colección Ruiz y uno cancelado (capacidad 9 → 2 libres); a6: lleno (3 de 3)
insert into public.items_viaje (empresa_id, viaje_id, cliente_id, precio_centavos, cancelado)
select '00000000-0000-4000-8000-000000000001', pg_temp.v('a1'), '054b3dd0-0181-583c-b14b-9f4bd8f506b4', 98765400, n = 8 from generate_series(1, 8) n;
insert into public.items_viaje (empresa_id, viaje_id, cliente_id, precio_centavos)
select '00000000-0000-4000-8000-000000000001', pg_temp.v('a6'), '054b3dd0-0181-583c-b14b-9f4bd8f506b4', 1000 from generate_series(1, 3) n;

-- Clientes y sus links (tokens fijos; vigente salvo los que se indican)
insert into public.clientes (id, empresa_id, nombre, activo) values
  (pg_temp.v('c11'), '00000000-0000-4000-8000-000000000001', 'Cliente Uno', true),
  (pg_temp.v('c12'), '00000000-0000-4000-8000-000000000001', 'Cliente Dos', true),
  (pg_temp.v('c13'), '00000000-0000-4000-8000-000000000001', 'Cliente Tres', true),
  (pg_temp.v('c19'), '00000000-0000-4000-8000-000000000001', 'Cliente Desactivado', false),
  (pg_temp.v('c2'),  '00000000-0000-4000-8000-000000000002', 'Cliente ajeno', true);
insert into public.seguimiento_links (id, empresa_id, cliente_id, token, vence, anulado_en) values
  (pg_temp.v('e1'),  '00000000-0000-4000-8000-000000000001', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', repeat('aa', 32), '2027-01-01', null), -- Norte
  (pg_temp.v('e2'),  '00000000-0000-4000-8000-000000000001', 'f48a9120-6439-5000-b13b-a967451ae8d3', repeat('bb', 32), '2027-01-01', null), -- Pérez
  (pg_temp.v('e3'),  '00000000-0000-4000-8000-000000000001', '5771025e-21a2-5ae0-b3aa-e8fc57540370', repeat('cc', 32), '2027-01-01', null), -- Gómez
  (pg_temp.v('e4'),  '00000000-0000-4000-8000-000000000001', '2dbfb32b-4d9a-5a6e-838e-0e834559ba8c', repeat('dd', 32), '2026-11-24', null), -- vencido
  (pg_temp.v('e5'),  '00000000-0000-4000-8000-000000000001', '054b3dd0-0181-583c-b14b-9f4bd8f506b4', repeat('ee', 32), '2027-01-01', now()), -- anulado
  (pg_temp.v('e6'),  '00000000-0000-4000-8000-000000000001', pg_temp.v('c19'), repeat('99', 32), '2027-01-01', null),                  -- cliente desactivado
  (pg_temp.v('e11'), '00000000-0000-4000-8000-000000000001', pg_temp.v('c11'), repeat('21', 32), '2027-01-01', null),
  (pg_temp.v('e12'), '00000000-0000-4000-8000-000000000001', pg_temp.v('c12'), repeat('22', 32), '2027-01-01', null),
  (pg_temp.v('e13'), '00000000-0000-4000-8000-000000000001', pg_temp.v('c13'), repeat('23', 32), '2027-01-01', null),
  (pg_temp.v('e9'),  '00000000-0000-4000-8000-000000000002', pg_temp.v('c2'), repeat('11', 32), '2027-01-01', null);

-- Claves de cada salida para cada token (las calcula el dueño de la base: la función no es pública)
create temp table k as
select t.token, v.id as viaje, public.clave_salida(t.token, v.id) as clave
from (values (repeat('aa', 32)), (repeat('bb', 32)), (repeat('cc', 32)), (repeat('21', 32)), (repeat('22', 32)), (repeat('23', 32)), (repeat('11', 32))) t(token)
cross join public.viajes v where v.id::text like 'ffffffff-%';
grant select on k to anon, authenticated;
create temp table s (cual text primary key, valor text);
grant select, insert, update on s to anon, authenticated;

create function pg_temp.pedir(p_token text, p_viaje text, p_lugares int, p_retiro text default 'Pilar', p_detalle text default null, p_envio uuid default null) returns jsonb language sql as $$
  select public.pedir_lugar(p_token, (select k.clave from k where k.token = p_token and k.viaje = pg_temp.v(p_viaje)), p_lugares, p_retiro, null, p_detalle, p_envio)
$$;
create function pg_temp.motivo(p_ped jsonb) returns text language sql as $$ select coalesce(p_ped ->> 'motivo', 'ok') $$;
create function pg_temp.pedido(p_cliente uuid, p_viaje text) returns uuid language sql as $$
  select id from public.pedidos_lugar where cliente_id = p_cliente and viaje_id = pg_temp.v(p_viaje) order by creado_en desc limit 1
$$;
create function pg_temp.libres(p_viaje text) returns int language sql as $$ select public.lugares_libres('00000000-0000-4000-8000-000000000001', pg_temp.v(p_viaje)) $$;
-- El límite de 1 por minuto por link: las pruebas «adelantan el reloj» de lo ya pedido
create function pg_temp.atrasar() returns void language plpgsql as $$
begin
  alter table public.pedidos_lugar disable trigger trg_blindar_pedido_lugar;
  update public.pedidos_lugar set creado_en = creado_en - interval '2 minutes' where creado_en > now() - interval '2 minutes';
  alter table public.pedidos_lugar enable trigger trg_blindar_pedido_lugar;
end $$;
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

-- -----------------------------------------------------------------------------
-- 1. Qué salidas ve el cliente y qué nunca
-- -----------------------------------------------------------------------------
set role anon;
do $$ declare d jsonb; v text; begin
  d := public.salidas_publicas(repeat('aa', 32));
  if (select string_agg(x, ',' order by x) from jsonb_object_keys(d) x) <> 'activa,horizonte,pedidos,salidas' then
    raise exception 'FALLA 1a: claves de arriba %', d;
  end if;
  if exists (select 1 from jsonb_array_elements(d -> 'salidas') e
             where (select string_agg(x, ',' order by x) from jsonb_object_keys(e) x) <> 'clave,destino,lugares,origen,salida,ya_pediste') then
    raise exception 'FALLA 1a: claves de cada salida %', d -> 'salidas' -> 0;
  end if;
  if not (d ->> 'activa')::boolean or (d ->> 'horizonte')::int <> 14 or jsonb_array_length(d -> 'pedidos') <> 0 then raise exception 'FALLA 1a: %', d - 'salidas'; end if;
  raise notice 'OK 1a: arriba solo activa, horizonte, salidas y pedidos; cada salida solo clave, día, origen, destino, lugares y ya_pediste';

  select string_agg(concat_ws(':', e ->> 'salida', coalesce(e ->> 'origen', 'null'), e ->> 'destino', e ->> 'lugares'), ' | ' order by n) into v
  from jsonb_array_elements(d -> 'salidas') with ordinality t(e, n);
  if v <> '2026-11-28:José C. Paz:Córdoba:2 | 2026-11-30:Pilar:Rosario:3 | 2026-12-02:null:Mendoza:3 | 2026-12-05:Tigre:Salta:3' then
    raise exception 'FALLA 1b: %', v;
  end if;
  raise notice 'OK 1b: salen 4 salidas por día; 2 libres → 2; 9 libres → 3 («3 o más»); de una dirección, solo la ciudad; origen con número → null (la página dice «Hacia Mendoza»)';

  if d::text ~* '(ffffffff|Mosquito|Colón|1234|capacidad|ocupad|unidad|chofer|Inconfundible|numero|precio|98765400|3341aa03|Concesionaria|Ruiz|Calle 5|empresa_id|viaje)' then
    raise exception 'FALLA 1c: se filtra algo que no va: %', d;
  end if;
  raise notice 'OK 1c: sin ids, unidad, chofer, número de viaje, capacidad, ocupación, precios, direcciones ni nombres';
end $$;
reset role;
do $$ declare v text; begin
  if exists (select 1 from jsonb_array_elements(public.salidas_publicas(repeat('aa', 32)) -> 'salidas') e
             where e ->> 'clave' not in (select k.clave from k where k.token = repeat('aa', 32))
                or e ->> 'clave' in (select k.clave from k where k.token <> repeat('aa', 32))) then
    raise exception 'FALLA 1d: la clave no es la de este token';
  end if;
  select string_agg(coalesce(public.motivo_no_publicada('00000000-0000-4000-8000-000000000001', pg_temp.v(x)), 'se publica'), ',' order by n) into v
  from unnest(array['a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9', 'a10', 'a11', 'a1']) with ordinality t(x, n);
  if v <> 'hoy,lejos,sin_unidad,sin_lugar,estado,estado,destino,no_publicar,service,se publica' then raise exception 'FALLA 1e: %', v; end if;
  raise notice 'OK 1d: la clave es opaca y cambia con el token';
  raise notice 'OK 1e: no se publican: la de hoy, fuera del horizonte, sin unidad, llena, cancelada, en viaje, sin ciudad de destino, apagada en el viaje ni con la unidad en service';
end $$;

-- -----------------------------------------------------------------------------
-- 2. El mismo null para todo token que no anda (salidas y pedir)
-- -----------------------------------------------------------------------------
set role anon;
do $$ declare t text; begin
  foreach t in array array['x', upper(repeat('aa', 32)), repeat('ab', 32), repeat('ee', 32), repeat('dd', 32), repeat('99', 32), repeat('aa', 32) || ' ', ''] loop
    if public.salidas_publicas(t) is not null then raise exception 'FALLA 2: salidas con «%»', left(t, 8); end if;
    if public.pedir_lugar(t, repeat('a', 16), 1, 'Pilar', null, null) is not null then raise exception 'FALLA 2: pedir con «%»', left(t, 8); end if;
  end loop;
  if public.salidas_publicas(null) is not null or public.pedir_lugar(null, null, null, null, null, null) is not null then raise exception 'FALLA 2: null'; end if;
  raise notice 'OK 2: mal formato, inexistente, anulado, vencido y cliente desactivado → el mismo null en salidas y en pedir, sin error';
end $$;

-- -----------------------------------------------------------------------------
-- 3. Un pedido válido (sin sesión): queda pendiente y no ocupa lugar; el doble envío no duplica
-- -----------------------------------------------------------------------------
do $$ declare d jsonb; begin
  d := pg_temp.pedir(repeat('aa', 32), 'a2', 2, E'  Pi\u202Elar\n\t centro ', repeat('x', 320), 'dddddddd-0000-4000-8000-000000000001');
  if d is distinct from '{"ok": true, "lugares": 2, "salida": "2026-11-30", "destino": "Rosario"}'::jsonb then raise exception 'FALLA 3a: %', d; end if;
  d := pg_temp.pedir(repeat('aa', 32), 'a2', 2, 'Otra ciudad', null, 'dddddddd-0000-4000-8000-000000000001');
  if d is distinct from '{"ok": true, "lugares": 2, "salida": "2026-11-30", "destino": "Rosario"}'::jsonb then raise exception 'FALLA 3b: %', d; end if;
  d := public.salidas_publicas(repeat('aa', 32));
  if not (select (e ->> 'ya_pediste')::boolean from jsonb_array_elements(d -> 'salidas') e where e ->> 'destino' = 'Rosario') then raise exception 'FALLA 3c: ya_pediste'; end if;
  if (select string_agg(x, ',' order by x) from jsonb_object_keys(d -> 'pedidos' -> 0) x) <> 'destino,estado,lugares,origen,pedido_el,salida,salida_pedida'
     or d -> 'pedidos' -> 0 ->> 'estado' <> 'pendiente' or (d -> 'pedidos' -> 0 ->> 'lugares')::int <> 2 then
    raise exception 'FALLA 3c: %', d -> 'pedidos';
  end if;
end $$;
reset role;
do $$ declare p record; begin
  select * into p from public.pedidos_lugar;
  if (select count(*) from public.pedidos_lugar) <> 1 then raise exception 'FALLA 3b: el doble envío duplicó'; end if;
  if p.ciudad_retiro <> 'Pilar centro' or char_length(p.detalle) <> 300 or p.ciudad_entrega <> 'Rosario' or p.estado <> 'pendiente'
     or p.empresa_id <> '00000000-0000-4000-8000-000000000001' or p.seguimiento_link_id <> pg_temp.v('e1') or p.salida_pedida <> '2026-11-30' then
    raise exception 'FALLA 3a: %', to_jsonb(p);
  end if;
  if pg_temp.libres('a2') <> 9 then raise exception 'FALLA 3d: un pendiente ocupó lugar (%)', pg_temp.libres('a2'); end if;
  if (select count(*) from public.auditoria where tabla = 'pedidos_lugar' and accion = 'INSERT' and usuario is null and empresa_id = '00000000-0000-4000-8000-000000000001') <> 1 then
    raise exception 'FALLA 3e: auditoría del alta sin sesión';
  end if;
  raise notice 'OK 3a: pedido válido sin sesión: pendiente, en la empresa del link; retiro sin caracteres de control ni invisibles; detalle recortado a 300; entrega = destino de la salida';
  raise notice 'OK 3b: el mismo envío dos veces da la misma respuesta y una sola fila';
  raise notice 'OK 3c: el cliente lo ve como pendiente y la salida dice ya_pediste (claves exactas)';
  raise notice 'OK 3d: un pedido pendiente NO cambia los lugares libres';
  raise notice 'OK 3e: el alta queda en la auditoría sin usuario y con la empresa correcta';
end $$;

-- -----------------------------------------------------------------------------
-- 4. Límites y datos
-- -----------------------------------------------------------------------------
set role anon;
do $$ begin
  if pg_temp.motivo(pg_temp.pedir(repeat('aa', 32), 'a2', 1)) <> 'ya_pediste' then raise exception 'FALLA 4a'; end if;
  if pg_temp.motivo(pg_temp.pedir(repeat('aa', 32), 'a1', 1)) <> 'espera' then raise exception 'FALLA 4b: 1 por minuto por link'; end if;
  raise notice 'OK 4a: un segundo pedido a la misma salida → ya_pediste';
  raise notice 'OK 4b: otro pedido del mismo link dentro del minuto → espera';
end $$;
reset role;
select pg_temp.atrasar();
set role anon;
do $$ begin
  if pg_temp.motivo(pg_temp.pedir(repeat('aa', 32), 'a1', 0)) <> 'datos' or pg_temp.motivo(pg_temp.pedir(repeat('aa', 32), 'a1', 5)) <> 'datos'
     or pg_temp.motivo(pg_temp.pedir(repeat('aa', 32), 'a1', 10)) <> 'datos' or pg_temp.motivo(pg_temp.pedir(repeat('aa', 32), 'a1', null)) <> 'datos'
     or pg_temp.motivo(pg_temp.pedir(repeat('aa', 32), 'a1', 1, E' \n\t ')) <> 'datos' then
    raise exception 'FALLA 4c';
  end if;
  if pg_temp.motivo(pg_temp.pedir(repeat('aa', 32), 'a1', 3)) <> 'no_entran' then raise exception 'FALLA 4d: más que los libres'; end if;
  if pg_temp.motivo(public.pedir_lugar(repeat('aa', 32), 'zz', 1, 'Pilar', null, null)) <> 'no_disponible'
     or pg_temp.motivo(pg_temp.pedir(repeat('aa', 32), 'a6', 1)) <> 'no_disponible'
     or pg_temp.motivo(pg_temp.pedir(repeat('aa', 32), 'a3', 1)) <> 'no_disponible'
     or pg_temp.motivo(pg_temp.pedir(repeat('aa', 32), 'a10', 1)) <> 'no_disponible'
     or pg_temp.motivo(public.pedir_lugar(repeat('aa', 32), (select clave from k where token = repeat('bb', 32) and viaje = pg_temp.v('a1')), 1, 'Pilar', null, null)) <> 'no_disponible' then
    raise exception 'FALLA 4e';
  end if;
  raise notice 'OK 4c: 0, 5, 10 o sin cantidad, o sin ciudad de retiro → datos (de 1 a 4 autos)';
  raise notice 'OK 4d: más autos que los libres → no_entran';
  raise notice 'OK 4e: clave mala, salida llena, de hoy, apagada o la clave de otro token → no_disponible';
  if pg_temp.motivo(pg_temp.pedir(repeat('aa', 32), 'a1', 1)) <> 'ok' then raise exception 'FALLA 4f'; end if;
end $$;
reset role;
select pg_temp.atrasar();
set role anon;
select pg_temp.motivo(pg_temp.pedir(repeat('aa', 32), 'a12', 1)) as tercer_pedido \gset
reset role;
select pg_temp.atrasar();
set role anon;
do $$ begin
  if pg_temp.motivo(pg_temp.pedir(repeat('aa', 32), 'a13', 1)) <> 'pendientes' then raise exception 'FALLA 4f: cuarto pendiente'; end if;
  raise notice 'OK 4f: con 3 pedidos esperando confirmación, el cuarto → pendientes';
end $$;
reset role;
-- 5 por cliente por día (aunque estén resueltos) y 100 por empresa por día
alter table public.pedidos_lugar disable trigger trg_blindar_pedido_lugar;
insert into public.pedidos_lugar (empresa_id, cliente_id, viaje_id, seguimiento_link_id, lugares, ciudad_retiro, salida_pedida, estado, creado_en)
select '00000000-0000-4000-8000-000000000001', '5771025e-21a2-5ae0-b3aa-e8fc57540370', pg_temp.v('a2'), pg_temp.v('e3'), 1, 'Pilar', '2026-11-30', 'rechazado', now() - interval '1 hour'
from generate_series(1, 5);
alter table public.pedidos_lugar enable trigger trg_blindar_pedido_lugar;
set role anon;
do $$ begin
  if pg_temp.motivo(pg_temp.pedir(repeat('cc', 32), 'a13', 1)) <> 'limite' then raise exception 'FALLA 4g: sexto del día'; end if;
  raise notice 'OK 4g: el sexto pedido del día de un cliente → limite';
end $$;
reset role;
alter table public.pedidos_lugar disable trigger trg_blindar_pedido_lugar;
insert into public.pedidos_lugar (empresa_id, cliente_id, viaje_id, seguimiento_link_id, lugares, ciudad_retiro, salida_pedida, estado, creado_en)
select '00000000-0000-4000-8000-000000000001', '5771025e-21a2-5ae0-b3aa-e8fc57540370', pg_temp.v('a2'), pg_temp.v('e3'), 1, 'Pilar', '2026-11-30', 'rechazado', now() - interval '1 hour'
from generate_series(1, 92);
alter table public.pedidos_lugar enable trigger trg_blindar_pedido_lugar;
set role anon;
do $$ begin
  -- 100 en el día en la empresa: el próximo, de cualquier cliente, → limite
  if pg_temp.motivo(pg_temp.pedir(repeat('bb', 32), 'a13', 1)) <> 'limite' then raise exception 'FALLA 4h: el 101 de la empresa'; end if;
  raise notice 'OK 4h: con 100 pedidos en el día en la empresa → limite';
end $$;
reset role;
-- Los de relleno pasan a «ayer» (antes de hoy en Buenos Aires) para seguir
alter table public.pedidos_lugar disable trigger trg_blindar_pedido_lugar;
update public.pedidos_lugar set creado_en = timestamptz '2026-11-24 12:00-03' where cliente_id = '5771025e-21a2-5ae0-b3aa-e8fc57540370';
alter table public.pedidos_lugar enable trigger trg_blindar_pedido_lugar;

-- -----------------------------------------------------------------------------
-- 5. Aprobar: reserva lugares (sin ítems ni saldos); quién aprueba; reservas que se consumen
-- -----------------------------------------------------------------------------
create temp table antes as select (select count(*) from public.items_viaje) as items, (select coalesce(sum(saldo_centavos), 0) from public.v_items_saldo) as saldo;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ declare d jsonb; begin
  d := public.aprobar_pedido_lugar(pg_temp.pedido('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'a1'));
  if d is distinct from '{"ok": true, "libres": 1, "cargado": false}'::jsonb then raise exception 'FALLA 5a: %', d; end if;
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ declare d jsonb; begin
  d := public.aprobar_pedido_lugar(pg_temp.pedido('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'a2'));
  if d is distinct from '{"ok": true, "libres": 7, "cargado": false}'::jsonb then raise exception 'FALLA 5b: %', d; end if;
  if jsonb_array_length(public.pedidos_lugar_oficina('cargar')) <> 2 or jsonb_array_length(public.pedidos_lugar_oficina('pendientes')) <> 1 then
    raise exception 'FALLA 5b: bandeja %', public.pedidos_lugar_oficina('todos');
  end if;
  d := public.pedidos_lugar_oficina('cargar') -> 0;
  if (d ->> 'faltan')::int <> 1 or d ->> 'estado' <> 'aprobado' or d ->> 'cliente' <> 'Concesionaria Norte (ficticia)' or (d ->> 'libres')::int <> 1
     or (d ->> 'capacidad')::int <> 9 or (d ->> 'ocupados')::int <> 7 or (d ->> 'reservados')::int <> 1 or d ->> 'retiro' <> 'Pilar' then
    raise exception 'FALLA 5b: %', d;
  end if;
end $$;
reset role;
do $$ begin
  if pg_temp.libres('a1') <> 1 or pg_temp.libres('a2') <> 7 then raise exception 'FALLA 5c: % y %', pg_temp.libres('a1'), pg_temp.libres('a2'); end if;
  if (select items from antes) <> (select count(*) from public.items_viaje) or (select saldo from antes) <> (select coalesce(sum(saldo_centavos), 0) from public.v_items_saldo) then
    raise exception 'FALLA 5d: aprobar tocó ítems o saldos';
  end if;
  if (select count(*) from public.auditoria where tabla = 'pedidos_lugar' and accion = 'UPDATE' and despues ->> 'estado' = 'aprobado'
        and usuario in ('aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000005')) <> 2 then
    raise exception 'FALLA 5e: auditoría de la aprobación';
  end if;
  raise notice 'OK 5a: el dueño aprueba 1 lugar en a1 (capacidad 9, 7 autos, uno cancelado) → queda 1';
  raise notice 'OK 5b: el administrativo también aprueba; la bandeja da faltan, ocupados, reservados y libres';
  raise notice 'OK 5c: lo aprobado resta lugares para todos';
  raise notice 'OK 5d: aprobar no crea ítems ni cambia v_items_saldo';
  raise notice 'OK 5e: las aprobaciones quedan en la auditoría con quién aprobó';
end $$;
-- El auto de ese cliente cargado en el viaje consume su reserva (no ocupa dos veces)
insert into public.items_viaje (empresa_id, viaje_id, cliente_id, precio_centavos) values ('00000000-0000-4000-8000-000000000001', pg_temp.v('a1'), '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 1000);
set role anon;
do $$ declare d jsonb; begin
  d := public.salidas_publicas(repeat('aa', 32));
  if exists (select 1 from jsonb_array_elements(d -> 'pedidos') e where e ->> 'salida' = '2026-11-28') then raise exception 'FALLA 5f: el cargado se sigue viendo %', d -> 'pedidos'; end if;
  if (select e ->> 'estado' from jsonb_array_elements(d -> 'pedidos') e where e ->> 'salida' = '2026-11-30') <> 'aprobado' then raise exception 'FALLA 5f: %', d -> 'pedidos'; end if;
end $$;
reset role;
do $$ begin
  if pg_temp.libres('a1') <> 1 then raise exception 'FALLA 5f: libres %', pg_temp.libres('a1'); end if;
  raise notice 'OK 5f: el auto del mismo cliente cargado después consume la reserva (libres igual); el cliente ya no ve ese pedido (está en «En camino») y ve «aprobado» el otro';
end $$;

-- -----------------------------------------------------------------------------
-- 6. Controles de capacidad con reservas (editar_viaje, guardar_unidad, insert por la API)
-- -----------------------------------------------------------------------------
-- a2: capacidad 9, reserva de 2 de Norte. 7 autos de otro cliente entran justo; el 8.º no.
insert into public.items_viaje (empresa_id, viaje_id, cliente_id, precio_centavos)
select '00000000-0000-4000-8000-000000000001', pg_temp.v('a2'), '054b3dd0-0181-583c-b14b-9f4bd8f506b4', 1000 from generate_series(1, 7);
do $$ begin
  perform pg_temp.espera_error($q$ insert into public.items_viaje (empresa_id, viaje_id, cliente_id, precio_centavos) values ('00000000-0000-4000-8000-000000000001', pg_temp.v('a2'), '054b3dd0-0181-583c-b14b-9f4bd8f506b4', 1000) $q$,
    'Mosquito Grande lleva hasta 9 autos y hay 2 lugares reservados en V-', '6a');
  raise notice 'OK 6a: un auto de otro cliente que pisa una reserva no entra (aunque se cargue directo por la API)';
end $$;
insert into public.items_viaje (empresa_id, viaje_id, cliente_id, precio_centavos) values ('00000000-0000-4000-8000-000000000001', pg_temp.v('a2'), '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 1000);
do $$ begin
  if pg_temp.libres('a2') <> 0 or (select sum(faltan) from public.reservas_viaje('00000000-0000-4000-8000-000000000001', pg_temp.v('a2'))) <> 1 then raise exception 'FALLA 6b'; end if;
  raise notice 'OK 6b: el auto del cliente de la reserva sí entra (la consume)';
end $$;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform pg_temp.espera_error($q$ select public.guardar_unidad(pg_temp.v('f9'), 'Mosquito Grande', null, 'mosquito', 8, null, true) $q$,
    'Mosquito Grande lleva hasta 8 autos y hay 1 lugar reservado', '6c');
  raise notice 'OK 6c: achicar la unidad por debajo de lo ocupado más lo reservado no se guarda';
end $$;
reset role;
-- Datos que se pasan de la capacidad (cargados por la API antes de esto): 0, nunca negativo
insert into public.items_viaje (empresa_id, viaje_id, cliente_id, precio_centavos) values ('00000000-0000-4000-8000-000000000001', pg_temp.v('a6'), '054b3dd0-0181-583c-b14b-9f4bd8f506b4', 1000);
do $$ begin
  if pg_temp.libres('a6') <> 0 then raise exception 'FALLA 6f: %', pg_temp.libres('a6'); end if;
  raise notice 'OK 6f: con más autos que la capacidad, libres da 0 (nunca negativo)';
end $$;
-- Cambiar de unidad (editar_viaje): a13 con 2 autos y una reserva aprobada de 2 → Mosquito 1 (3) no alcanza
insert into public.items_viaje (empresa_id, viaje_id, cliente_id, precio_centavos)
select '00000000-0000-4000-8000-000000000001', pg_temp.v('a13'), '054b3dd0-0181-583c-b14b-9f4bd8f506b4', 1000 from generate_series(1, 2);
set role anon;
select pg_temp.motivo(pg_temp.pedir(repeat('bb', 32), 'a13', 2)) as perez_pide \gset
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select public.aprobar_pedido_lugar(pg_temp.pedido('f48a9120-6439-5000-b13b-a967451ae8d3', 'a13')) ->> 'ok' as aprobado_perez \gset
do $$ begin
  set constraints all immediate;
  perform pg_temp.espera_error(format($q$ select public.editar_viaje(%L, %L, '{"viaje": {"unidad_id": "b76b4d15-f492-5f03-a9f7-1cd35af0fb9a"}}'::jsonb, null) $q$,
    pg_temp.v('a13'), public.version_viaje(pg_temp.v('a13'))), 'Mosquito 1 lleva hasta 3 autos y hay 2 lugares reservados', '6d');
  raise notice 'OK 6d: cambiar a una unidad donde no entran los autos más la reserva no se guarda';
end $$;
-- Liberar la reserva (deshacer): vuelve el lugar; queda cancelada con motivo, no se borra
select public.cancelar_pedido_lugar(pg_temp.pedido('f48a9120-6439-5000-b13b-a967451ae8d3', 'a13'), null);
reset role;
do $$ declare p record; begin
  select * into p from public.pedidos_lugar where id = pg_temp.pedido('f48a9120-6439-5000-b13b-a967451ae8d3', 'a13');
  if p.estado <> 'cancelado' or p.motivo <> 'Se liberó la reserva' or pg_temp.libres('a13') <> 7 then raise exception 'FALLA 6e: % %', to_jsonb(p), pg_temp.libres('a13'); end if;
  raise notice 'OK 6e: liberar una reserva la deja cancelada con motivo y devuelve los lugares';
end $$;

-- -----------------------------------------------------------------------------
-- 7. Rechazar, «Ya lo cargué», doble resolución
-- -----------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
select public.rechazar_pedido_lugar(pg_temp.pedido('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'a12'), E'Sin lugar\n');
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform pg_temp.espera_error(format('select public.aprobar_pedido_lugar(%L)', pg_temp.pedido('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'a12')), 'Ya lo rechazó Admin a las ', '7a');
  perform public.marcar_pedido_cargado(pg_temp.pedido('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'a2'));
  perform public.marcar_pedido_cargado(pg_temp.pedido('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'a2'));
  perform pg_temp.espera_error(format('select public.cancelar_pedido_lugar(%L, null)', pg_temp.pedido('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'a2')), 'Los autos ya están cargados', '7b');
  perform pg_temp.espera_error(format('select public.marcar_pedido_cargado(%L)', pg_temp.pedido('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'a12')), 'Solo se marca como cargado un pedido aprobado', '7c');
end $$;
reset role;
do $$ declare p record; begin
  select * into p from public.pedidos_lugar where id = pg_temp.pedido('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'a12');
  if p.estado <> 'rechazado' or p.motivo <> 'Sin lugar' or p.resuelto_por <> 'aaaaaaaa-0000-4000-8000-000000000005' then raise exception 'FALLA 7a: %', to_jsonb(p); end if;
  if (select cargado_por from public.pedidos_lugar where id = pg_temp.pedido('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'a2')) <> 'aaaaaaaa-0000-4000-8000-000000000001' then raise exception 'FALLA 7b'; end if;
  -- a2: 9 de capacidad, 8 autos y la reserva de Norte (le faltaba 1): con «Ya lo cargué» deja de restar
  if pg_temp.libres('a2') <> 1 then raise exception 'FALLA 7b: libres %', pg_temp.libres('a2'); end if;
  if (select e ->> 'estado' from jsonb_array_elements(public.salidas_publicas(repeat('aa', 32)) -> 'pedidos') e where e ->> 'salida' = '2026-12-02') <> 'rechazado' then raise exception 'FALLA 7d'; end if;
  raise notice 'OK 7a: el administrativo rechaza con motivo (limpio); si el dueño lo quiere aprobar después: «Ya lo rechazó Admin a las HH:MM.»';
  raise notice 'OK 7b: «Ya lo cargué» se anota una vez, la reserva deja de restar y ya no se libera (se quitan los autos)';
  raise notice 'OK 7c: solo se marca cargado un pedido aprobado';
  raise notice 'OK 7d: el cliente ve el rechazado (sin el motivo interno)';
end $$;

-- -----------------------------------------------------------------------------
-- 8. Salida llena: no se muestra, no se pide y no se aprueba más de lo que queda
-- -----------------------------------------------------------------------------
set role anon;
do $$ begin
  if pg_temp.motivo(pg_temp.pedir(repeat('21', 32), 'a1', 2)) <> 'no_entran' then raise exception 'FALLA 8a'; end if;
  if pg_temp.motivo(pg_temp.pedir(repeat('21', 32), 'a1', 1)) <> 'ok' or pg_temp.motivo(pg_temp.pedir(repeat('22', 32), 'a1', 1)) <> 'ok' then raise exception 'FALLA 8a: pedidos'; end if;
end $$;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select public.aprobar_pedido_lugar(pg_temp.pedido(pg_temp.v('c11'), 'a1')) ->> 'libres' as quedan_en_a1 \gset
do $$ begin
  perform pg_temp.espera_error(format('select public.aprobar_pedido_lugar(%L)', pg_temp.pedido(pg_temp.v('c12'), 'a1')), 'Quedan 0 lugares en esta salida: no entran 1 auto', '8b');
end $$;
set role anon;
do $$ begin
  if exists (select 1 from jsonb_array_elements(public.salidas_publicas(repeat('23', 32)) -> 'salidas') e where e ->> 'salida' = '2026-11-28') then raise exception 'FALLA 8c: la llena se ve'; end if;
  if pg_temp.motivo(pg_temp.pedir(repeat('23', 32), 'a1', 1)) <> 'no_disponible' then raise exception 'FALLA 8c: se pide en la llena'; end if;
  raise notice 'OK 8a: dos pedidos pendientes de 1 en una salida con 1 libre se reciben (no ocupan)';
  raise notice 'OK 8b: aprobado uno, el otro no entra: «Quedan 0 lugares en esta salida: no entran 1 auto»';
  raise notice 'OK 8c: la salida llena ya no se muestra y pedir ahí da no_disponible';
end $$;
reset role;

-- -----------------------------------------------------------------------------
-- 9. Viaje cancelado: pendientes y reservas sin cargar → cancelado con motivo; lo cargado no cambia
-- -----------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select public.marcar_pedido_cargado(pg_temp.pedido('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'a1'));
select public.cancelar_viaje(pg_temp.v('a1'), 'programado', null, null, 'cliente_desistio');
reset role;
do $$ begin
  if (select estado || ':' || motivo from public.pedidos_lugar where id = pg_temp.pedido(pg_temp.v('c11'), 'a1')) <> 'cancelado:Se canceló el viaje'
     or (select estado || ':' || motivo from public.pedidos_lugar where id = pg_temp.pedido(pg_temp.v('c12'), 'a1')) <> 'cancelado:Se canceló el viaje' then
    raise exception 'FALLA 9a: %', (select jsonb_agg(jsonb_build_object('c', cliente_id, 'e', estado, 'm', motivo)) from public.pedidos_lugar where viaje_id = pg_temp.v('a1'));
  end if;
  if (select estado from public.pedidos_lugar where id = pg_temp.pedido('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'a1')) <> 'aprobado' then raise exception 'FALLA 9b: el cargado cambió'; end if;
  if (select count(*) from public.auditoria where tabla = 'pedidos_lugar' and despues ->> 'motivo' = 'Se canceló el viaje' and usuario = 'aaaaaaaa-0000-4000-8000-000000000001') <> 2 then
    raise exception 'FALLA 9c: auditoría';
  end if;
  if (public.salidas_publicas(repeat('21', 32)) -> 'pedidos' -> 0 ->> 'estado') <> 'salida_cancelada' then raise exception 'FALLA 9d: %', public.salidas_publicas(repeat('21', 32)) -> 'pedidos'; end if;
  raise notice 'OK 9a: al cancelar el viaje, el pendiente y la reserva sin cargar pasan a cancelado con «Se canceló el viaje»';
  raise notice 'OK 9b: el pedido ya cargado no cambia';
  raise notice 'OK 9c: queda en la auditoría con quién canceló';
  raise notice 'OK 9d: el cliente ve «salida_cancelada»';
end $$;

-- -----------------------------------------------------------------------------
-- 10. Viaje reprogramado y viaje que ya salió
-- -----------------------------------------------------------------------------
select pg_temp.atrasar();
set role anon;
select pg_temp.motivo(pg_temp.pedir(repeat('23', 32), 'a12', 1)) as tres_pide_a12 \gset
reset role;
update public.viajes set fecha_salida = '2026-12-03', estado = 'reprogramado' where id = pg_temp.v('a12');
set role anon;
do $$ declare d jsonb; begin
  d := public.salidas_publicas(repeat('23', 32)) -> 'pedidos' -> 0;
  if d ->> 'estado' <> 'pendiente' or d ->> 'salida' <> '2026-12-03' or d ->> 'salida_pedida' <> '2026-12-02' then raise exception 'FALLA 10a: %', d; end if;
end $$;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ declare d jsonb; begin
  d := public.aprobar_pedido_lugar(pg_temp.pedido(pg_temp.v('c13'), 'a12'));
  if d is distinct from '{"ok": false, "cambio_fecha": "2026-12-03"}'::jsonb then raise exception 'FALLA 10b: %', d; end if;
  if (select estado from public.pedidos_lugar where id = pg_temp.pedido(pg_temp.v('c13'), 'a12')) <> 'pendiente' then raise exception 'FALLA 10b: se aprobó sin confirmar'; end if;
  d := public.aprobar_pedido_lugar(pg_temp.pedido(pg_temp.v('c13'), 'a12'), true);
  if not (d ->> 'ok')::boolean then raise exception 'FALLA 10c: %', d; end if;
  raise notice 'OK 10a: reprogramado: el pendiente sigue pendiente y el cliente ve la fecha nueva y la pedida';
  raise notice 'OK 10b: aprobar sin confirmar el cambio de fecha devuelve cambio_fecha y no aprueba';
  raise notice 'OK 10c: con la confirmación, se aprueba';
end $$;
-- Aviso del cambio de fecha: sin avisar, salida_avisada es el día que pidió; marcar_aviso_salida lo
-- lleva a la salida actual (sin tocar salida_pedida) y queda en la auditoría.
do $$ declare v_id uuid := pg_temp.pedido(pg_temp.v('c13'), 'a12'); d jsonb; begin
  d := (select e from jsonb_array_elements(public.pedidos_lugar_oficina('todos', pg_temp.v('a12'))) e where e ->> 'id' = v_id::text);
  if d ->> 'salida_avisada' <> '2026-12-02' or d ->> 'salida' <> '2026-12-03' then raise exception 'FALLA 10e: antes %', d; end if;
  perform public.marcar_aviso_salida(v_id);
  d := (select e from jsonb_array_elements(public.pedidos_lugar_oficina('todos', pg_temp.v('a12'))) e where e ->> 'id' = v_id::text);
  if d ->> 'salida_avisada' <> '2026-12-03' or d ->> 'salida_pedida' <> '2026-12-02' then raise exception 'FALLA 10e: después %', d; end if;
  if not exists (select 1 from public.auditoria where tabla = 'pedidos_lugar' and registro_id = v_id and despues ->> 'salida_avisada' = '2026-12-03') then
    raise exception 'FALLA 10e: auditoría';
  end if;
  raise notice 'OK 10e: marcar_aviso_salida deja la fecha avisada en la salida actual (salida_pedida intacta, auditado)';
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
do $$ begin
  perform pg_temp.espera_codigo(format('select public.marcar_aviso_salida(%L)', pg_temp.pedido(pg_temp.v('c13'), 'a12')), '42501', '10f chofer');
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ begin
  perform pg_temp.espera_codigo(format('select public.marcar_aviso_salida(%L)', pg_temp.pedido(pg_temp.v('c13'), 'a12')), 'P0002', '10f otra empresa');
  raise notice 'OK 10f: el chofer no puede marcar avisos y otra empresa no encuentra el pedido';
end $$;
reset role;
select pg_temp.pedido(pg_temp.v('c13'), 'a12') as pedido_c13 \gset
set role anon;
select pg_temp.espera_codigo(format('select public.marcar_aviso_salida(%L)', :'pedido_c13'), '42501', '10g anon');
do $$ begin raise notice 'OK 10g: sin login no se puede marcar un aviso'; end $$;
reset role;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select pg_temp.espera_codigo(format('update public.pedidos_lugar set salida_avisada = %L where id = %L', '2026-12-09', :'pedido_c13'), '42501', '10h update directo');
do $$ begin raise notice 'OK 10h: ni el dueño puede escribir salida_avisada sin la función'; end $$;
reset role;
select pg_temp.atrasar();
set role anon;
select pg_temp.motivo(pg_temp.pedir(repeat('22', 32), 'a13', 1)) as dos_pide_a13 \gset
reset role;
update public.viajes set estado = 'en_viaje' where id = pg_temp.v('a13');
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform pg_temp.espera_error(format('select public.aprobar_pedido_lugar(%L)', pg_temp.pedido(pg_temp.v('c12'), 'a13')), 'La salida ya pasó o el viaje ya salió', '10d');
  if (select x ->> 'estado' from jsonb_array_elements(public.pedidos_lugar_oficina('resueltos')) x where (x ->> 'id')::uuid = pg_temp.pedido(pg_temp.v('c12'), 'a13')) <> 'vencido' then
    raise exception 'FALLA 10d: no figura vencido';
  end if;
  if exists (select 1 from jsonb_array_elements(public.pedidos_lugar_oficina('pendientes')) x where (x ->> 'id')::uuid = pg_temp.pedido(pg_temp.v('c12'), 'a13')) then
    raise exception 'FALLA 10d: sigue en pendientes';
  end if;
  raise notice 'OK 10d: un viaje que ya salió deja sus pendientes como vencidos (calculado) y aprobar falla';
end $$;
reset role;

-- -----------------------------------------------------------------------------
-- 11. Blindaje de la tabla (ni el dueño de la base)
-- -----------------------------------------------------------------------------
do $$ declare r uuid := pg_temp.pedido('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'a12'); c uuid := pg_temp.pedido(pg_temp.v('c11'), 'a1');
               a uuid := pg_temp.pedido('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'a2'); begin
  perform pg_temp.espera_error(format($q$ update public.pedidos_lugar set estado = 'aprobado' where id = %L $q$, r), 'Un pedido rechazado no puede pasar a aprobado', '11a');
  perform pg_temp.espera_error(format($q$ update public.pedidos_lugar set estado = 'pendiente' where id = %L $q$, c), 'Un pedido cancelado no puede pasar a pendiente', '11b');
  perform pg_temp.espera_error(format($q$ update public.pedidos_lugar set lugares = 4 where id = %L $q$, r), 'Lo que pidió el cliente no se cambia', '11c');
  perform pg_temp.espera_error(format($q$ update public.pedidos_lugar set cliente_id = '054b3dd0-0181-583c-b14b-9f4bd8f506b4' where id = %L $q$, r), 'Lo que pidió el cliente no se cambia', '11d');
  perform pg_temp.espera_error(format($q$ update public.pedidos_lugar set cargado_en = now() where id = %L $q$, a), 'El pedido ya está cargado', '11e');
  perform pg_temp.espera_error(format($q$ update public.pedidos_lugar set cargado_en = now() where id = %L $q$, r), 'Solo se carga un pedido aprobado', '11f');
  perform pg_temp.espera_error('delete from public.pedidos_lugar', 'Un pedido de lugar no se borra', '11g');
  perform pg_temp.espera_error($q$ insert into public.pedidos_lugar (empresa_id, cliente_id, viaje_id, seguimiento_link_id, lugares, ciudad_retiro, salida_pedida, estado)
    values ('00000000-0000-4000-8000-000000000001', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', pg_temp.v('a2'), pg_temp.v('e1'), 1, 'Pilar', '2026-11-30', 'aprobado') $q$,
    'Un pedido de lugar nuevo queda pendiente', '11h');
  perform pg_temp.espera_error($q$ insert into public.pedidos_lugar (empresa_id, cliente_id, viaje_id, seguimiento_link_id, lugares, ciudad_retiro, salida_pedida)
    values ('00000000-0000-4000-8000-000000000001', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', pg_temp.v('c1'), pg_temp.v('e1'), 1, 'Pilar', '2026-11-28') $q$,
    'El viaje no existe', '11i');
  raise notice 'OK 11: rechazado → aprobado, cancelado → pendiente, cambiar lugares o cliente, cargar dos veces o sin aprobar, borrar, nacer aprobado o colgarse de un viaje de otra empresa: todo falla';
end $$;

-- -----------------------------------------------------------------------------
-- 12. Otra empresa con ids REALES de Rovirosa; el chofer; sin sesión
-- -----------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ declare p uuid := pg_temp.pedido(pg_temp.v('c13'), 'a12'); begin
  perform pg_temp.espera_codigo(format('select public.aprobar_pedido_lugar(%L)', p), 'P0002', '12a');
  perform pg_temp.espera_codigo(format('select public.rechazar_pedido_lugar(%L, null)', p), 'P0002', '12b');
  perform pg_temp.espera_codigo(format('select public.cancelar_pedido_lugar(%L, null)', p), 'P0002', '12c');
  perform pg_temp.espera_codigo(format('select public.marcar_pedido_cargado(%L)', p), 'P0002', '12d');
  perform pg_temp.espera_codigo(format('select public.publicar_salida(%L, false)', pg_temp.v('a2')), 'P0002', '12e');
  if public.lugares_viaje(pg_temp.v('a2')) is not null then raise exception 'FALLA 12f: ve los lugares ajenos'; end if;
  if jsonb_array_length(public.pedidos_lugar_oficina('todos')) <> 0 or jsonb_array_length(public.pedidos_lugar_oficina('todos', pg_temp.v('a2'), p)) <> 0 then raise exception 'FALLA 12g: ve pedidos ajenos'; end if;
  if (select count(*) from public.pedidos_lugar) <> 0 then raise exception 'FALLA 12h: select directo'; end if;
  raise notice 'OK 12a: la otra empresa con ids reales: P0002 al aprobar, rechazar, liberar, cargar o publicar; nada en lugares, bandeja ni select directo';
end $$;
reset role;
set role anon;
do $$ declare d jsonb; begin
  -- Token de un cliente de la otra empresa: solo sus salidas
  d := public.salidas_publicas(repeat('11', 32));
  if jsonb_array_length(d -> 'salidas') <> 1 or d -> 'salidas' -> 0 ->> 'destino' <> 'Tucumán' then raise exception 'FALLA 12i: %', d; end if;
  -- Token de Rovirosa con la clave real de la salida de la otra empresa (la calculó el dueño de la base)
  if pg_temp.motivo(public.pedir_lugar(repeat('aa', 32), (select clave from k where token = repeat('aa', 32) and viaje = pg_temp.v('c1')), 1, 'Pilar', null, null)) <> 'no_disponible' then
    raise exception 'FALLA 12j';
  end if;
  if exists (select 1 from jsonb_array_elements(public.salidas_publicas(repeat('aa', 32)) -> 'salidas') e where e ->> 'destino' = 'Tucumán') then raise exception 'FALLA 12k'; end if;
  raise notice 'OK 12b: el token de un cliente de la otra empresa ve solo sus salidas; el de Rovirosa nunca ve la ajena ni pide ahí con su clave real';
end $$;
reset role;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
do $$ declare p uuid := pg_temp.pedido(pg_temp.v('c13'), 'a12'); begin
  if (select count(*) from public.pedidos_lugar) <> 0 then raise exception 'FALLA 12l: el chofer lee pedidos'; end if;
  perform pg_temp.espera_codigo(format('select public.aprobar_pedido_lugar(%L)', p), '42501', '12l');
  perform pg_temp.espera_codigo(format('select public.rechazar_pedido_lugar(%L, null)', p), '42501', '12l');
  perform pg_temp.espera_codigo(format('select public.cancelar_pedido_lugar(%L, null)', p), '42501', '12l');
  perform pg_temp.espera_codigo(format('select public.marcar_pedido_cargado(%L)', p), '42501', '12l');
  perform pg_temp.espera_codigo(format('select public.publicar_salida(%L, false)', pg_temp.v('a2')), '42501', '12l');
  perform pg_temp.espera_codigo(format('select public.lugares_viaje(%L)', pg_temp.v('a2')), '42501', '12l');
  perform pg_temp.espera_codigo($q$ select public.pedidos_lugar_oficina('todos') $q$, '42501', '12l');
  raise notice 'OK 12c: el chofer no lee pedidos y todas las funciones de oficina le dan 42501';
end $$;
reset role;
insert into s values ('p12', pg_temp.pedido(pg_temp.v('c13'), 'a12')::text);
set role anon;
set request.jwt.claim.sub = '';
do $$ declare p uuid := (select valor from s where cual = 'p12')::uuid; begin
  perform pg_temp.espera_codigo(format('select public.aprobar_pedido_lugar(%L)', p), '42501', '12m');
  perform pg_temp.espera_codigo(format('select public.marcar_pedido_cargado(%L)', p), '42501', '12m');
  perform pg_temp.espera_codigo(format('select public.publicar_salida(%L, false)', pg_temp.v('a2')), '42501', '12m');
  perform pg_temp.espera_codigo($q$ select public.pedidos_lugar_oficina('todos') $q$, '42501', '12m');
  perform pg_temp.espera_codigo(format('select public.lugares_libres(%L, %L)', '00000000-0000-4000-8000-000000000001', pg_temp.v('a2')), '42501', '12m');
  perform pg_temp.espera_codigo(format('select * from public.reservas_viaje(%L, %L)', '00000000-0000-4000-8000-000000000001', pg_temp.v('a2')), '42501', '12m');
  perform pg_temp.espera_codigo(format('select public.motivo_no_publicada(%L, %L)', '00000000-0000-4000-8000-000000000001', pg_temp.v('a2')), '42501', '12m');
  perform pg_temp.espera_codigo(format('select public.clave_salida(%L, %L)', repeat('aa', 32), pg_temp.v('a2')), '42501', '12m');
  perform pg_temp.espera_codigo($q$ select * from public.link_seguimiento_valido(repeat('aa', 32)) $q$, '42501', '12m');
  perform pg_temp.espera_codigo($q$ select public.texto_publico('x', 3) $q$, '42501', '12m');
  perform pg_temp.espera_codigo('select count(*) from public.pedidos_lugar', '42501', '12n');
  perform pg_temp.espera_codigo($q$ insert into public.pedidos_lugar (cliente_id, viaje_id, seguimiento_link_id, lugares, ciudad_retiro, salida_pedida) values ('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', pg_temp.v('a2'), pg_temp.v('e1'), 1, 'X', '2026-11-30') $q$, '42501', '12n');
  perform pg_temp.espera_codigo('update public.pedidos_lugar set lugares = 1', '42501', '12n');
  perform pg_temp.espera_codigo('delete from public.pedidos_lugar', '42501', '12n');
  raise notice 'OK 12d: sin sesión no se ejecutan las funciones de oficina ni las internas, ni se lee o escribe la tabla';
end $$;
reset role;
do $$ begin
  if not has_function_privilege('anon', 'public.salidas_publicas(text)', 'execute') or not has_function_privilege('anon', 'public.pedir_lugar(text, text, int, text, text, text, uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.lugares_libres(uuid, uuid)', 'execute') or has_function_privilege('authenticated', 'public.tomar_pedido_lugar(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.blindar_pedido_lugar()', 'execute') or has_function_privilege('authenticated', 'public.cancelar_pedidos_de_viaje()', 'execute')
     or has_function_privilege('authenticated', 'public.controlar_reservas(uuid, uuid)', 'execute') or has_function_privilege('anon', 'public.guardar_empresa(text, text, int, text, int)', 'execute') then
    raise exception 'FALLA 12e: permisos de funciones';
  end if;
  raise notice 'OK 12e: anon solo ejecuta salidas_publicas y pedir_lugar; las internas no las ejecuta nadie';
end $$;

-- -----------------------------------------------------------------------------
-- 13. Notificación al dueño (nada se manda: se mira lo que preparar_notificaciones devuelve)
-- -----------------------------------------------------------------------------
create function pg_temp.ep(p text) returns text language sql as $$ select 'https://fcm.googleapis.com/fcm/send/' || p $$;
create function pg_temp.clave(p text) returns text language sql as $$ select rpad(p, 87, 'A') $$;
grant execute on all functions in schema pg_temp to authenticated;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform public.suscribir_push(pg_temp.ep('dueno'), pg_temp.clave('p1'), pg_temp.clave('a1'), null);
  if (public.mis_preferencias_notificacion() ->> 'pedidos')::boolean is not true then raise exception 'FALLA 13a: el dueño arranca con los pedidos'; end if;
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ begin
  perform public.suscribir_push(pg_temp.ep('admin'), pg_temp.clave('p2'), pg_temp.clave('a2'), null);
  if (public.mis_preferencias_notificacion() ->> 'pedidos')::boolean then raise exception 'FALLA 13a: el administrativo arranca sin los pedidos'; end if;
  perform pg_temp.espera_error($q$select public.guardar_preferencias_notificacion(true, true, false, true, true, true, null, 22, 8)$q$, 'Revisá los datos', '13a');
  raise notice 'OK 13a: «Pedidos de lugar» viene prendido para el dueño y apagado para el administrativo';
end $$;
reset role;
update public.suscripciones_push set creado_en = timestamptz '2026-11-18 10:00-03';
-- Dos pedidos con hora fija (los de arriba son de «ahora» y quedan fuera de estas corridas)
insert into public.pedidos_lugar (id, empresa_id, cliente_id, viaje_id, seguimiento_link_id, lugares, ciudad_retiro, ciudad_entrega, salida_pedida, creado_en) values
  (pg_temp.v('d1'), '00000000-0000-4000-8000-000000000001', pg_temp.v('c11'), pg_temp.v('a10'), pg_temp.v('e11'), 2, 'Pilar', 'Paraná', '2026-11-29', timestamptz '2026-11-25 10:00-03');
do $$ declare s jsonb; d jsonb; begin
  s := public.preparar_notificaciones(timestamptz '2026-11-25 23:30-03');
  if exists (select 1 from public.notificaciones where tipo = 'pedido_lugar') then raise exception 'FALLA 13b: se armó en el silencio'; end if;
  s := public.preparar_notificaciones(timestamptz '2026-11-25 10:15-03');
  if (select count(*) from public.notificaciones where tipo = 'pedido_lugar' and user_id = 'aaaaaaaa-0000-4000-8000-000000000001') <> 1
     or exists (select 1 from public.notificaciones where tipo = 'pedido_lugar' and user_id = 'aaaaaaaa-0000-4000-8000-000000000005') then
    raise exception 'FALLA 13c: %', (select jsonb_agg(to_jsonb(n)) from public.notificaciones n where tipo = 'pedido_lugar');
  end if;
  select x into d from jsonb_array_elements(s -> 'notificaciones') x where x ->> 'tipo' = 'pedido_lugar';
  if d -> 'datos' is distinct from '{"pedidos": [{"cliente": "Cliente Uno", "lugares": 2, "destino": "Paraná", "salida": "2026-11-29"}]}'::jsonb
     or d ->> 'url' <> '/pedidos/' || pg_temp.v('d1') then
    raise exception 'FALLA 13c: %', d;
  end if;
  if not exists (select 1 from public.notificaciones_eventos where tipo = 'pedido' and user_id = 'aaaaaaaa-0000-4000-8000-000000000005' and ref_id = pg_temp.v('d1') and notificacion_id is null) then
    raise exception 'FALLA 13d: al administrativo no se le dio por visto';
  end if;
  raise notice 'OK 13b: en el horario de silencio no se arma';
  raise notice 'OK 13c: un pedido nuevo: un aviso al dueño (cliente, lugares, ciudad de destino y día; sin montos) que lleva a /pedidos/<id>; al administrativo no';
  raise notice 'OK 13d: con la preferencia apagada, el pedido se da por visto';
  if public.datos_notificacion('pedido_lugar', '00000000-0000-4000-8000-000000000002', array[pg_temp.v('d1')], null, false) is distinct from '{"pedidos": []}'::jsonb then
    raise exception 'FALLA 13e';
  end if;
  raise notice 'OK 13e: datos_notificacion de otra empresa con los mismos refs no devuelve nada';
end $$;
-- Resuelto antes de salir: el aviso se descarta (no se borra)
insert into public.pedidos_lugar (id, empresa_id, cliente_id, viaje_id, seguimiento_link_id, lugares, ciudad_retiro, salida_pedida, creado_en) values
  (pg_temp.v('d2'), '00000000-0000-4000-8000-000000000001', pg_temp.v('c12'), pg_temp.v('a10'), pg_temp.v('e12'), 1, 'Escobar', '2026-11-29', timestamptz '2026-11-25 11:00-03');
select public.preparar_notificaciones(timestamptz '2026-11-25 11:10-03') is not null as corrida;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select public.rechazar_pedido_lugar(pg_temp.v('d2'), 'Sin lugar');
reset role;
do $$ begin
  perform public.preparar_notificaciones(timestamptz '2026-11-25 11:20-03');
  if (select descartada_motivo from public.notificaciones where tipo = 'pedido_lugar' and refs = array[pg_temp.v('d2')]) is distinct from 'pedidos resueltos' then
    raise exception 'FALLA 13f: %', (select jsonb_agg(to_jsonb(n)) from public.notificaciones n where tipo = 'pedido_lugar');
  end if;
  raise notice 'OK 13f: si el pedido se resolvió antes de mandarse, el aviso queda descartado («pedidos resueltos»)';
end $$;
-- Tope de 8 avisos por día
insert into public.notificaciones (empresa_id, user_id, tipo, clave, url, vence_en, creado_en)
select '00000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'pago_recibido', 'tope-' || n, '/cobros',
       timestamptz '2026-11-26 00:00-03', timestamptz '2026-11-25 12:00-03' from generate_series(1, 8) n;
insert into public.pedidos_lugar (id, empresa_id, cliente_id, viaje_id, seguimiento_link_id, lugares, ciudad_retiro, salida_pedida, creado_en) values
  (pg_temp.v('d3'), '00000000-0000-4000-8000-000000000001', pg_temp.v('c13'), pg_temp.v('a10'), pg_temp.v('e13'), 1, 'Tigre', '2026-11-29', timestamptz '2026-11-25 12:05-03');
do $$ begin
  perform public.preparar_notificaciones(timestamptz '2026-11-25 12:10-03');
  if exists (select 1 from public.notificaciones where tipo = 'pedido_lugar' and pg_temp.v('d3') = any (refs)) then raise exception 'FALLA 13g: pasó el tope'; end if;
  raise notice 'OK 13g: con el tope de 8 avisos del día lleno, no se arma';
end $$;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ begin
  perform public.guardar_preferencias_notificacion(false, true, false, false, true, true, true, 22, 8);
  if (public.mis_preferencias_notificacion() ->> 'pedidos')::boolean is not true then raise exception 'FALLA 13h'; end if;
  perform public.guardar_preferencias_notificacion(false, true, false, false, true, true, 22, 8);
  if (public.mis_preferencias_notificacion() ->> 'pedidos')::boolean is not true then raise exception 'FALLA 13h: la versión de 8 pisó los pedidos'; end if;
  raise notice 'OK 13h: el administrativo los prende con la versión nueva; la de 8 parámetros no los toca';
end $$;
reset role;

-- -----------------------------------------------------------------------------
-- 14. Interruptor por viaje, horizonte de la empresa, lugares del viaje
-- -----------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ declare d jsonb; begin
  perform public.publicar_salida(pg_temp.v('a2'), false);
  d := public.lugares_viaje(pg_temp.v('a2'));
  if (select string_agg(x, ',' order by x) from jsonb_object_keys(d) x) <> 'activa,capacidad,desde,libres,motivo,ocupados,publicar,publico,reservados,sobrevendido'
     or d ->> 'motivo' <> 'no_publicar' or (d ->> 'publicar')::boolean or (d ->> 'capacidad')::int <> 9 or (d ->> 'ocupados')::int <> 8 or (d ->> 'reservados')::int <> 0
     or (d ->> 'libres')::int <> 1 or (d ->> 'sobrevendido')::boolean or d ->> 'desde' <> '2026-11-16' or d -> 'publico' <> 'null'::jsonb then
    raise exception 'FALLA 14a: %', d;
  end if;
  perform public.publicar_salida(pg_temp.v('a2'), true);
  d := public.lugares_viaje(pg_temp.v('a2'));
  if d ->> 'motivo' is not null
     or (select string_agg(x, ',' order by x) from jsonb_object_keys(d -> 'publico') x) <> 'destino,origen,salida' or d #>> '{publico,destino}' is null then
    raise exception 'FALLA 14a: no volvió %', d;
  end if;
  perform pg_temp.espera_error(format('select public.publicar_salida(%L, true)', pg_temp.v('a8')), 'Solo se muestran los viajes que todavía no salieron', '14b');
  raise notice 'OK 14a: el administrativo apaga y prende «Mostrar en próximas salidas»; lugares_viaje da ocupados, reservados, libres y por qué no se muestra';
  raise notice 'OK 14b: un viaje que ya salió no se publica';
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform public.guardar_empresa('Rovirosa (demo)', null, 7, null, 30);
  perform public.guardar_empresa('Rovirosa (demo)', null, 7);
  if (select salidas_horizonte_dias from public.empresas where id = '00000000-0000-4000-8000-000000000001') <> 30 then raise exception 'FALLA 14c: null pisó el horizonte'; end if;
  perform pg_temp.espera_codigo($q$ select public.guardar_empresa('Rovirosa (demo)', null, 7, null, 61) $q$, '22023', '14c');
  perform pg_temp.espera_codigo($q$ select public.guardar_empresa('Rovirosa (demo)', null, 7, null, 6) $q$, '22023', '14c');
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ begin
  perform pg_temp.espera_codigo($q$ select public.guardar_empresa('Rovirosa (demo)', null, 7, null, 20) $q$, '42501', '14d');
end $$;
reset role;
do $$ begin
  perform pg_temp.espera_codigo($q$ update public.empresas set salidas_horizonte_dias = 61 where id = '00000000-0000-4000-8000-000000000001' $q$, '23514', '14e');
  if (public.salidas_publicas(repeat('21', 32)) ->> 'horizonte')::int <> 30 then raise exception 'FALLA 14e: horizonte'; end if;
  raise notice 'OK 14c: el dueño cambia el horizonte (7 a 60; null no lo toca); el administrativo no; la base lo frena con CHECK';
end $$;

-- -----------------------------------------------------------------------------
-- 15. Función apagada para la empresa
-- -----------------------------------------------------------------------------
update public.funciones_empresa set activa = false where empresa_id = '00000000-0000-4000-8000-000000000001' and funcion = 'proximas_salidas';
set role anon;
do $$ declare d jsonb; begin
  d := public.salidas_publicas(repeat('21', 32));
  if d is distinct from '{"activa": false, "horizonte": 0, "salidas": [], "pedidos": []}'::jsonb then raise exception 'FALLA 15a: %', d; end if;
  if pg_temp.motivo(pg_temp.pedir(repeat('21', 32), 'a2', 1)) <> 'no_disponible' then raise exception 'FALLA 15b'; end if;
  raise notice 'OK 15: con la función apagada, sin salidas ni pedidos y pedir da no_disponible';
end $$;
reset role;
do $$ begin
  if public.motivo_no_publicada('00000000-0000-4000-8000-000000000001', pg_temp.v('a2')) <> 'apagada' then raise exception 'FALLA 15c'; end if;
end $$;

-- -----------------------------------------------------------------------------
-- 16. Revisión de QA y Seguridad
-- -----------------------------------------------------------------------------
update public.funciones_empresa set activa = true where empresa_id = '00000000-0000-4000-8000-000000000001' and funcion = 'proximas_salidas';
insert into public.clientes (id, empresa_id, nombre, activo) values
  (pg_temp.v('c14'), '00000000-0000-4000-8000-000000000001', 'Cliente Cuatro', true),
  (pg_temp.v('c15'), '00000000-0000-4000-8000-000000000001', 'Cliente Cinco', true),
  (pg_temp.v('c16'), '00000000-0000-4000-8000-000000000001', 'Cliente Seis', true);
insert into public.seguimiento_links (id, empresa_id, cliente_id, token, vence) values
  (pg_temp.v('e14'), '00000000-0000-4000-8000-000000000001', pg_temp.v('c14'), repeat('24', 32), '2027-01-01'),
  (pg_temp.v('e15'), '00000000-0000-4000-8000-000000000001', pg_temp.v('c15'), repeat('25', 32), '2027-01-01'),
  (pg_temp.v('e16'), '00000000-0000-4000-8000-000000000001', pg_temp.v('c16'), repeat('26', 32), '2027-01-01');
-- b1: Mosquito 1 (3) con 2 autos; b2: Mosquito Grande (9) con 7; b3: Mosquito Grande con 7
insert into public.viajes (id, empresa_id, fecha_salida, origen, destino, estado, unidad_id) values
  (pg_temp.v('b1'), '00000000-0000-4000-8000-000000000001', '2026-12-01', 'Tigre', 'Posadas', 'programado', 'b76b4d15-f492-5f03-a9f7-1cd35af0fb9a'),
  (pg_temp.v('b2'), '00000000-0000-4000-8000-000000000001', '2026-12-03', 'Tigre', 'Formosa', 'programado', pg_temp.v('f9')),
  (pg_temp.v('b3'), '00000000-0000-4000-8000-000000000001', '2026-12-04', 'Tigre', 'Resistencia', 'programado', pg_temp.v('f9'));
insert into public.items_viaje (empresa_id, viaje_id, cliente_id, precio_centavos)
select '00000000-0000-4000-8000-000000000001'::uuid, v, '054b3dd0-0181-583c-b14b-9f4bd8f506b4', 1000
from (select pg_temp.v('b1') v, generate_series(1, 2) union all select pg_temp.v('b2'), generate_series(1, 7) union all select pg_temp.v('b3'), generate_series(1, 7)) x;
insert into k select t.token, v.id, public.clave_salida(t.token, v.id)
from (values (repeat('24', 32)), (repeat('25', 32)), (repeat('26', 32))) t(token) cross join public.viajes v where v.id in (pg_temp.v('b1'), pg_temp.v('b2'), pg_temp.v('b3'));

-- M2: la ciudad solo con letras, espacios, punto, coma, guion y apóstrofo; sin links ni alias
set role anon;
do $$ begin
  if pg_temp.motivo(pg_temp.pedir(repeat('24', 32), 'b1', 1, 'Pilar. Mandá la seña al alias pago.rovirosa.mp')) <> 'datos'
     or pg_temp.motivo(pg_temp.pedir(repeat('24', 32), 'b1', 1, 'www.estafa.com')) <> 'datos'
     or pg_temp.motivo(pg_temp.pedir(repeat('24', 32), 'b1', 1, 'Pilar 1234')) <> 'datos'
     or pg_temp.motivo(pg_temp.pedir(repeat('24', 32), 'b1', 1, 'yo@mail.com')) <> 'datos'
     or pg_temp.motivo(public.pedir_lugar(repeat('24', 32), (select clave from k where token = repeat('24', 32) and viaje = pg_temp.v('b1')), 1, 'Pilar', 'https://x.y/z', null)) <> 'datos' then
    raise exception 'FALLA 16a';
  end if;
  if pg_temp.motivo(pg_temp.pedir(repeat('24', 32), 'b1', 1, E'Gral. Rodríguez')) <> 'ok' then raise exception 'FALLA 16a: una ciudad válida'; end if;
  raise notice 'OK 16a: ciudades con dígitos, @, / o forma de link o alias («pago.rovirosa.mp») → datos; «Gral. Rodríguez» pasa';
end $$;
reset role;
do $$ begin
  perform pg_temp.espera_codigo($q$ insert into public.pedidos_lugar (empresa_id, cliente_id, viaje_id, seguimiento_link_id, lugares, ciudad_retiro, salida_pedida)
    values ('00000000-0000-4000-8000-000000000001', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', pg_temp.v('b1'), pg_temp.v('e1'), 1, 'alias pago.mp', '2026-12-01') $q$, '23514', '16b');
  if public.texto_publico(E'Pi\u00ADl\u034Fa\u061Cr\u180E\u3164\u2061 x\u206F', 80) <> 'Pilar x' then
    raise exception 'FALLA 16b: %', public.texto_publico(E'Pi\u00ADl\u034Fa\u061Cr\u180E\u3164\u2061 x\u206F', 80);
  end if;
  if exists (select 1 from public.auditoria where tabla = 'pedidos_lugar' and (antes ? 'detalle' or despues ? 'detalle')) then raise exception 'FALLA 16b: detalle en la auditoría'; end if;
  raise notice 'OK 16b: la tabla frena la ciudad inválida (CHECK); texto_publico saca U+00AD, U+034F, U+061C, U+180E, U+3164 y U+2060-206F; la auditoría no guarda el detalle';
end $$;

-- M1: con la reserva aprobada (b1 queda sin lugar), mover un auto de otro viaje o volver a activar uno no entra
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
insert into s values ('libres_b1', public.aprobar_pedido_lugar(pg_temp.pedido(pg_temp.v('c14'), 'b1')) ->> 'libres');
reset role;
insert into public.items_viaje (empresa_id, viaje_id, cliente_id, precio_centavos, cancelado) values ('00000000-0000-4000-8000-000000000001', pg_temp.v('b1'), '054b3dd0-0181-583c-b14b-9f4bd8f506b4', 1000, true);
do $$ begin
  if (select valor from s where cual = 'libres_b1') <> '0' then raise exception 'FALLA 16c: libres'; end if;
end $$;
do $$ begin
  perform pg_temp.espera_error(format($q$ update public.items_viaje set viaje_id = %L where id = (select id from public.items_viaje where viaje_id = %L and not cancelado limit 1) $q$, pg_temp.v('b1'), pg_temp.v('b3')),
    'Mosquito 1 lleva hasta 3 autos y hay 1 lugar reservado en V-', '16c');
  perform pg_temp.espera_error(format($q$ update public.items_viaje set cancelado = false where viaje_id = %L and cancelado $q$, pg_temp.v('b1')),
    'Un auto cancelado no se reactiva', '16c');
  raise notice 'OK 16c: pasar un auto a un viaje con la reserva justa no se guarda (dice el código del viaje); un cancelado no se reactiva';
end $$;

-- QA1: los autos del cliente cargados antes de aprobar cuentan (b2: 7 de 9; pide 2, se cargan sus 2 → 9/9)
set role anon;
insert into s values ('cinco_pide', pg_temp.motivo(pg_temp.pedir(repeat('25', 32), 'b2', 2))), ('seis_pide', pg_temp.motivo(pg_temp.pedir(repeat('26', 32), 'b3', 2)));
reset role;
insert into public.items_viaje (empresa_id, viaje_id, cliente_id, precio_centavos)
select '00000000-0000-4000-8000-000000000001'::uuid, pg_temp.v('b2'), pg_temp.v('c15'), 1000 from generate_series(1, 2)
union all select '00000000-0000-4000-8000-000000000001'::uuid, pg_temp.v('b3'), pg_temp.v('c16'), 1000;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ declare d jsonb; begin
  if exists (select 1 from s where cual in ('cinco_pide', 'seis_pide') and valor <> 'ok') then raise exception 'FALLA 16d: pedidos'; end if;
  d := public.aprobar_pedido_lugar(pg_temp.pedido(pg_temp.v('c15'), 'b2'));
  if d is distinct from '{"ok": true, "libres": 0, "cargado": true}'::jsonb then raise exception 'FALLA 16d: %', d; end if;
  d := public.aprobar_pedido_lugar(pg_temp.pedido(pg_temp.v('c16'), 'b3'));
  if d is distinct from '{"ok": true, "libres": 0, "cargado": false}'::jsonb then raise exception 'FALLA 16d: parcial %', d; end if;
end $$;
reset role;
do $$ begin
  if (select cargado_en is null from public.pedidos_lugar where id = pg_temp.pedido(pg_temp.v('c15'), 'b2')) or pg_temp.libres('b2') <> 0
     or (select faltan from public.reservas_viaje('00000000-0000-4000-8000-000000000001', pg_temp.v('b3')) where pedido_id = pg_temp.pedido(pg_temp.v('c16'), 'b3')) <> 1 then
    raise exception 'FALLA 16d: base';
  end if;
  raise notice 'OK 16d: 9/9 con los 2 autos del cliente ya cargados: se aprueba sin pedir lugar y queda cargado; con 1 de 2 cargado, solo falta 1';
end $$;

-- QA2: aprobado sin cargar con la salida pasada (o el viaje ya salido): «salio_sin_cargar», no ocupa lugar
update public.viajes set fecha_salida = '2026-11-20' where id = pg_temp.v('b3');
insert into public.items_viaje (empresa_id, viaje_id, cliente_id, precio_centavos) values ('00000000-0000-4000-8000-000000000001', pg_temp.v('b3'), '054b3dd0-0181-583c-b14b-9f4bd8f506b4', 1000);
set role anon;
do $$ begin
  if (select e ->> 'estado' from jsonb_array_elements(public.salidas_publicas(repeat('26', 32)) -> 'pedidos') e) <> 'salio_sin_cargar' then
    raise exception 'FALLA 16e: público %', public.salidas_publicas(repeat('26', 32)) -> 'pedidos';
  end if;
end $$;
reset role;
update public.viajes set fecha_salida = '2026-12-04' where id = pg_temp.v('b3');
update public.viajes set estado = 'en_viaje' where id = pg_temp.v('b3');
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  if (public.lugares_viaje(pg_temp.v('b3')) ->> 'reservados')::int <> 0
     or (select x ->> 'estado' from jsonb_array_elements(public.pedidos_lugar_oficina('todos', pg_temp.v('b3'))) x) <> 'salio_sin_cargar'
     or jsonb_array_length(public.pedidos_lugar_oficina('cargar', pg_temp.v('b3'))) <> 0 then
    raise exception 'FALLA 16e: %', public.pedidos_lugar_oficina('todos', pg_temp.v('b3'));
  end if;
  raise notice 'OK 16e: salida pasada o viaje en viaje sin cargar: «salio_sin_cargar» para el cliente y la oficina, sin reservar lugar ni frenar autos nuevos';
end $$;
reset role;

-- QA4: «Deshacer» vuelve a pendiente (solo con la función y sin autos cargados)
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform public.deshacer_aprobacion(pg_temp.pedido(pg_temp.v('c14'), 'b1'));
  perform pg_temp.espera_error(format('select public.deshacer_aprobacion(%L)', pg_temp.pedido(pg_temp.v('c15'), 'b2')), 'Los autos ya están cargados', '16f');
  perform pg_temp.espera_error(format('select public.deshacer_aprobacion(%L)', pg_temp.pedido(pg_temp.v('c14'), 'b1')), 'Solo se deshace un pedido aprobado', '16f');
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
do $$ begin
  perform pg_temp.espera_codigo(format('select public.deshacer_aprobacion(%L)', pg_temp.pedido(pg_temp.v('c14'), 'b1')), '42501', '16f');
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ begin
  perform pg_temp.espera_codigo(format('select public.deshacer_aprobacion(%L)', pg_temp.pedido(pg_temp.v('c14'), 'b1')), 'P0002', '16f');
end $$;
reset role;
do $$ declare p record; begin
  select * into p from public.pedidos_lugar where id = pg_temp.pedido(pg_temp.v('c14'), 'b1');
  if p.estado <> 'pendiente' or p.resuelto_en is not null or pg_temp.libres('b1') <> 1 then raise exception 'FALLA 16f: %', to_jsonb(p); end if;
  if not exists (select 1 from public.auditoria where tabla = 'pedidos_lugar' and registro_id = p.id and antes ->> 'estado' = 'aprobado' and despues ->> 'estado' = 'pendiente'
                 and usuario = 'aaaaaaaa-0000-4000-8000-000000000001') then
    raise exception 'FALLA 16f: auditoría';
  end if;
  update public.pedidos_lugar set estado = 'aprobado' where id = p.id;
  perform pg_temp.espera_error(format($q$ update public.pedidos_lugar set estado = 'pendiente' where id = %L $q$, p.id), 'Una aprobación se deshace con «Deshacer»', '16f');
  raise notice 'OK 16f: «Deshacer» deja el pedido pendiente y devuelve el lugar (queda en la auditoría con quién); un cargado no se deshace; el chofer y otra empresa no pueden; un update directo tampoco';
end $$;

-- -----------------------------------------------------------------------------
-- 17. A1 «A con control»: la ciudad que se publica, lo que ve el cliente y la tarjeta del dueño
-- -----------------------------------------------------------------------------
do $$ begin
  if exists (select 1 from unnest(array['Autódromo Oscar Gálvez', 'Haras del Pilar, casa de Juan Pérez', 'Club de Campo Los Pingüinos',
                                        'Galpón de los Ruiz en Nordelta lote ciento', 'Ruta 8 km 50', 'Predio La Rural', 'Parque Industrial Pilar',
                                        'Av Santa Fe', 'Uno dos tres cuatro cinco seis siete', 'Barrio Cerrado Los Robles']) x
             where public.localidad_salida(x) is not null) then
    raise exception 'FALLA 17a: publicó un lugar privado';
  end if;
  if (select string_agg(public.localidad_salida(x), '|') from unnest(array['Córdoba', 'Pilar', 'San Fernando del Valle de Catamarca', 'Mar del Plata', 'José C. Paz', 'Av. Colón 1234, Córdoba']) x)
     <> 'Córdoba|Pilar|San Fernando del Valle de Catamarca|Mar del Plata|José C. Paz|Córdoba' then
    raise exception 'FALLA 17a: ciudades';
  end if;
  -- el seguimiento sigue con la regla de antes
  if public.localidad_publica('Autódromo Oscar Gálvez') is distinct from 'Autódromo Oscar Gálvez' then raise exception 'FALLA 17a: cambió el seguimiento'; end if;
  raise notice 'OK 17a: localidad_salida descarta autódromos, haras, casas, clubes, galpones, rutas, predios y textos largos; deja pasar ciudades (y el seguimiento queda igual)';
end $$;

-- Ciudades con fecha en el nombre: se publican; cualquier otro número sigue afuera
do $$ begin
  if (select string_agg(coalesce(public.localidad_salida(x), '∅'), '|') from unnest(array['25 de Mayo', '9 de Julio', '30 de agosto', 'Villa 25 de Mayo', 'Av. Colón 1234, 9 de Julio']) x)
     <> '25 de Mayo|9 de Julio|30 de agosto|Villa 25 de Mayo|9 de Julio' then
    raise exception 'FALLA 17a2: ciudades con fecha';
  end if;
  if exists (select 1 from unnest(array['25 de Mayo 1234', 'Calle 25 de Mayo', 'Ruta 9 de Julio', '9 de Julio km 4', '125 de Mayo', '25 de Mayonesa', 'Lote 9 de Julio',
                                          '25 de Mayo y Rivadavia', 'Mitre y 9 de Julio', 'Esquina 25 de Mayo', '0 de Mayo', '99 de Julio']) x
             where public.localidad_salida(x) is not null) then
    raise exception 'FALLA 17a2: publicó una dirección con fecha';
  end if;
  if public.localidad_publica('25 de Mayo') is distinct from '25 de Mayo' or public.localidad_publica('25 de Mayo 1234') is not null
     or exists (select 1 from unnest(array['Calle 25 de Mayo', 'Av. 9 de Julio', 'Mitre y 9 de Julio', 'Barrio 25 de Mayo', '0 de Mayo']) x where public.localidad_publica(x) is not null) then
    raise exception 'FALLA 17a2: seguimiento';
  end if;
  raise notice 'OK 17a2: «25 de Mayo» y «9 de Julio» se publican (salidas y seguimiento); «25 de Mayo 1234», calles, esquinas, rutas y fechas imposibles, no';
end $$;

-- b4 a un autódromo y b5 con origen privado: b4 no se publica (motivo destino), b5 se ve «Hacia Rosario»
insert into public.viajes (id, empresa_id, fecha_salida, origen, destino, estado, unidad_id) values
  (pg_temp.v('b4'), '00000000-0000-4000-8000-000000000001', '2026-12-02', 'Pilar', 'Autódromo Oscar Gálvez', 'programado', pg_temp.v('f9')),
  (pg_temp.v('b5'), '00000000-0000-4000-8000-000000000001', '2026-12-05', 'Haras del Pilar, casa de Juan Pérez', 'Rosario', 'programado', pg_temp.v('f9'));
set role anon;
do $$ declare j jsonb := public.salidas_publicas(repeat('24', 32)); begin
  if exists (select 1 from jsonb_array_elements(j -> 'salidas') e where e ->> 'destino' ilike '%autódromo%' or e ->> 'origen' ilike '%haras%' or e::text ilike '%juan%')
     or not exists (select 1 from jsonb_array_elements(j -> 'salidas') e where e ->> 'destino' = 'Rosario' and e -> 'origen' = 'null'::jsonb) then
    raise exception 'FALLA 17b: %', j -> 'salidas';
  end if;
  raise notice 'OK 17b: el cliente no ve la salida al autódromo y la del haras sale «Hacia Rosario» (sin origen)';
end $$;
reset role;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ declare d jsonb; l jsonb; begin
  l := public.lugares_viaje(pg_temp.v('b4'));
  if l ->> 'motivo' <> 'destino' or l -> 'publico' <> 'null'::jsonb then raise exception 'FALLA 17c: b4 %', l; end if;
  l := public.lugares_viaje(pg_temp.v('b5'));
  if l -> 'publico' <> jsonb_build_object('salida', '2026-12-05', 'origen', null, 'destino', 'Rosario') then raise exception 'FALLA 17c: b5 %', l; end if;
  d := public.salidas_vista_cliente();
  if (select e ->> 'destino_cargado' from jsonb_array_elements(d) e where e ->> 'viaje_id' = pg_temp.v('b4')::text) <> 'Autódromo Oscar Gálvez'
     or (select e ->> 'motivo' from jsonb_array_elements(d) e where e ->> 'viaje_id' = pg_temp.v('b4')::text) <> 'destino'
     or (select e ->> 'destino' from jsonb_array_elements(d) e where e ->> 'viaje_id' = pg_temp.v('b5')::text) <> 'Rosario'
     or (select e -> 'destino_cargado' from jsonb_array_elements(d) e where e ->> 'viaje_id' = pg_temp.v('b5')::text) <> 'null'::jsonb
     or exists (select 1 from jsonb_array_elements(d) e where e ->> 'motivo' not in ('destino')) then
    raise exception 'FALLA 17c: %', d;
  end if;
  raise notice 'OK 17c: lugares_viaje dice lo que ve el cliente (o el motivo «destino»); salidas_vista_cliente lista las publicadas y las que quedaron afuera por destino, con el texto cargado';
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
do $$ begin
  perform pg_temp.espera_codigo('select public.salidas_vista_cliente()', '42501', '17d');
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ begin
  if exists (select 1 from jsonb_array_elements(coalesce(public.salidas_vista_cliente(), '[]')) e
             where e ->> 'viaje_id' in (pg_temp.v('b4')::text, pg_temp.v('b5')::text)) then
    raise exception 'FALLA 17d: otra empresa ve las salidas';
  end if;
  raise notice 'OK 17d: el chofer no ve la tarjeta y otra empresa no ve las salidas de Rovirosa';
end $$;
reset role;

-- Ciudades con «número de nombre» en el pedido (la función es interna: la usa pedir_lugar)
do $$ begin
  if not (public.ciudad_valida('25 de Mayo') and public.ciudad_valida('9 de Julio') and public.ciudad_valida('3 de Febrero')) then
    raise exception 'FALLA 17e: número de nombre';
  end if;
  if public.ciudad_valida('123 de Mayo') or public.ciudad_valida('25 de Mayo 1234') or public.ciudad_valida('Pilar 25')
     or public.ciudad_valida('25 de alias pago.rovirosa.mp') or public.ciudad_valida('Pilar. Mandá la seña al alias pago.rovirosa.mp') then
    raise exception 'FALLA 17e: dejó pasar dígitos o un alias';
  end if;
  if not (public.ciudad_valida('Villa 25 de Mayo') and public.ciudad_valida('25 DE MAYO')) then
    raise exception 'FALLA 17e: Villa 25 de Mayo / 25 DE MAYO';
  end if;
  raise notice 'OK 17e: «25 de Mayo», «9 de Julio» y «3 de Febrero» pasan; otros dígitos y el alias siguen afuera';
end $$;
select pg_temp.atrasar();
insert into k values (repeat('25', 32), pg_temp.v('b5'), public.clave_salida(repeat('25', 32), pg_temp.v('b5')));
set role anon;
do $$ begin
  if pg_temp.motivo(public.pedir_lugar(repeat('25', 32), (select clave from k where token = repeat('25', 32) and viaje = pg_temp.v('b5')), 1, '25 de Mayo', '9 de Julio', null)) <> 'ok' then
    raise exception 'FALLA 17f: pedir con «25 de Mayo»';
  end if;
  raise notice 'OK 17f: pedir lugar con retiro «25 de Mayo» y entrega «9 de Julio» entra';
end $$;
reset role;
