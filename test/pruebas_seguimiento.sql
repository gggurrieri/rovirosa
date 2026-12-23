-- Pruebas del link de seguimiento del cliente (entrega 3, migración 20270121000000): un link por
-- cliente, qué ve el cliente sin sesión (y qué nunca), ciclo del token, auditoría sin token,
-- permisos y aislamiento entre empresas con ids reales (cargados como dueño de la base).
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
update public.empresas set fotos_obligatorias = false where id = '00000000-0000-4000-8000-000000000001';

-- Concesionaria Norte (3341aa03) tiene en el seed 3 autos entregados el 06, 08 y 11/11 (dentro de
-- los 30 días). Se le suman, con valores únicos para buscarlos en lo que devuelve la función:
--   VP programado (con un auto de Colección Ruiz en el mismo viaje, dirección y precio únicos)
--   VR en retiro sin llegada estimada (auto sin patente, con chasis)
--   VE en viaje con 2 autos de Norte (uno ya entregado el 24/11) y un auto cancelado
--   VX reprogramado; VC cancelado; VV entregado hace 31 y hace 29 días
insert into public.viajes (id, empresa_id, fecha_salida, fecha_llegada_estimada, origen, destino, estado) values
  ('eeeeeeee-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-000000000001', '2026-11-28', '2026-11-30', 'José C. Paz', 'Av. Colón 1234, Córdoba', 'programado'),
  ('eeeeeeee-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-000000000001', '2026-11-25', null, 'Pilar', 'Rosario', 'en_retiro'),
  ('eeeeeeee-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-000000000001', '2026-11-22', '2026-11-27', 'Buenos Aires', 'Mendoza', 'en_viaje'),
  ('eeeeeeee-0000-4000-8000-0000000000a4', '00000000-0000-4000-8000-000000000001', '2026-12-02', '2026-12-04', 'Tigre', 'Salta', 'reprogramado'),
  ('eeeeeeee-0000-4000-8000-0000000000a5', '00000000-0000-4000-8000-000000000001', '2026-11-26', '2026-11-28', 'Escobar', 'Neuquén', 'cancelado'),
  ('eeeeeeee-0000-4000-8000-0000000000a6', '00000000-0000-4000-8000-000000000001', '2026-10-20', '2026-10-27', 'Campana', 'Tucumán', 'entregado');
insert into public.vehiculos (id, empresa_id, cliente_id, marca, modelo, dominio, vin) values
  ('eeeeeeee-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-000000000001', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'Porsche', '911 GT3', 'AB123CD', 'CHASISCOMPLETOSEGUIM01'),
  ('eeeeeeee-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-000000000001', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'Ferrari', 'F40', null, 'WP0ZZZ99ZTS392124'),
  ('eeeeeeee-0000-4000-8000-0000000000b3', '00000000-0000-4000-8000-000000000001', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'BMW', 'M3', 'AC456EF', null),
  ('eeeeeeee-0000-4000-8000-0000000000b4', '00000000-0000-4000-8000-000000000001', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'Audi', 'RS6', 'AD789GH', null),
  ('eeeeeeee-0000-4000-8000-0000000000b5', '00000000-0000-4000-8000-000000000001', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'Lancia', 'Delta', 'AE111AA', null),
  ('eeeeeeee-0000-4000-8000-0000000000b6', '00000000-0000-4000-8000-000000000001', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'Alfa Romeo', 'Giulia', 'AE222BB', null),
  ('eeeeeeee-0000-4000-8000-0000000000b7', '00000000-0000-4000-8000-000000000001', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'Lotus', 'Elise', 'AE333CC', null),
  ('eeeeeeee-0000-4000-8000-0000000000b8', '00000000-0000-4000-8000-000000000001', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'Viejo', 'Hace31', 'AF444DD', null),
  ('eeeeeeee-0000-4000-8000-0000000000b9', '00000000-0000-4000-8000-000000000001', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'Nuevo', 'Hace29', 'AF555EE', null),
  ('eeeeeeee-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-000000000001', '054b3dd0-0181-583c-b14b-9f4bd8f506b4', 'Mercedes', 'DeRuiz', 'AG666FF', null);
insert into public.items_viaje (id, empresa_id, viaje_id, cliente_id, vehiculo_id, precio_centavos, entrega_direccion, fecha_entrega, cancelado) values
  ('eeeeeeee-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-0000000000a1', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'eeeeeeee-0000-4000-8000-0000000000b1', 98765400, 'Calle Secreta 4321', null, false),
  ('eeeeeeee-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-0000000000a2', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'eeeeeeee-0000-4000-8000-0000000000b2', 1000, null, null, false),
  ('eeeeeeee-0000-4000-8000-0000000000d3', '00000000-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-0000000000a3', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'eeeeeeee-0000-4000-8000-0000000000b3', 1000, null, '2026-11-24', false),
  ('eeeeeeee-0000-4000-8000-0000000000d4', '00000000-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-0000000000a3', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'eeeeeeee-0000-4000-8000-0000000000b4', 1000, null, null, false),
  ('eeeeeeee-0000-4000-8000-0000000000d5', '00000000-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-0000000000a3', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'eeeeeeee-0000-4000-8000-0000000000b5', 1000, null, null, true),
  ('eeeeeeee-0000-4000-8000-0000000000d6', '00000000-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-0000000000a4', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'eeeeeeee-0000-4000-8000-0000000000b6', 1000, null, null, false),
  ('eeeeeeee-0000-4000-8000-0000000000d7', '00000000-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-0000000000a5', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'eeeeeeee-0000-4000-8000-0000000000b7', 1000, null, null, false),
  ('eeeeeeee-0000-4000-8000-0000000000d8', '00000000-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-0000000000a6', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'eeeeeeee-0000-4000-8000-0000000000b8', 1000, null, '2026-10-25', false),
  ('eeeeeeee-0000-4000-8000-0000000000d9', '00000000-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-0000000000a6', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'eeeeeeee-0000-4000-8000-0000000000b9', 1000, null, '2026-10-27', false),
  ('eeeeeeee-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-0000000000a1', '054b3dd0-0181-583c-b14b-9f4bd8f506b4', 'eeeeeeee-0000-4000-8000-0000000000c1', 1000, null, null, false);
-- El chofer y la unidad del viaje en curso, con nombres únicos (no tienen que salir nunca)
insert into public.choferes (id, empresa_id, nombre) values ('eeeeeeee-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-000000000001', 'Chofer Inconfundible');
update public.viajes set chofer_id = 'eeeeeeee-0000-4000-8000-0000000000f1' where id = 'eeeeeeee-0000-4000-8000-0000000000a3';

create temp table s (cual text primary key, valor text);
grant select, insert, update on s to anon, authenticated;
create temp table r as select 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADwCAYAAADcthp2AAACRUlEQVR42u3BMQEAAADCoPVPbQwfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgay2gAAWZOb6AAAAAASUVORK5CYII='::text as firma;
grant select on r to anon, authenticated;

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

-- 1. El dueño pide el link: se crea uno, vence a hoy + 180 y anota el envío
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ declare d jsonb; begin
  d := public.link_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a');
  if d ->> 'token' !~ '^[0-9a-f]{64}$' or (d ->> 'vence')::date <> date '2026-11-25' + 180 or (select count(*) from jsonb_object_keys(d)) <> 2 then
    raise exception 'FALLA 1: %', d;
  end if;
  insert into s values ('t1', d ->> 'token');
end $$;
reset role;
do $$ begin
  if (select count(*) from public.seguimiento_links) <> 1
     or (select ultimo_envio_por from public.seguimiento_links) <> 'aaaaaaaa-0000-4000-8000-000000000001'
     or (select empresa_id from public.seguimiento_links) <> '00000000-0000-4000-8000-000000000001' then
    raise exception 'FALLA 1: %', (select jsonb_agg(x) from public.seguimiento_links x);
  end if;
  raise notice 'OK 1: el dueño crea el link del cliente (vence a hoy + 180 días, en su empresa, con el envío anotado)';
end $$;

-- 2. Contenido: claves exactas, filtros, estados, orden e identificación
do $$ declare d jsonb; a jsonb; v text; begin
  d := public.seguimiento_publico((select valor from s where cual = 't1'));
  if (select string_agg(k, ',' order by k) from jsonb_object_keys(d) k) <> 'autos,dias,empresa,mas,whatsapp' then
    raise exception 'FALLA 2a: claves de arriba %', (select string_agg(k, ',') from jsonb_object_keys(d) k);
  end if;
  if exists (select 1 from jsonb_array_elements(d -> 'autos') x
             where (select string_agg(k, ',' order by k) from jsonb_object_keys(x) k) <> 'chasis,constancia,destino,entregado,estado,llegada,origen,patente,salida,vehiculo') then
    raise exception 'FALLA 2a: claves de cada auto %', d -> 'autos' -> 0;
  end if;
  if d ->> 'empresa' <> 'Rovirosa (demo)' or d -> 'whatsapp' <> 'null'::jsonb or (d ->> 'mas')::boolean or (d ->> 'dias')::int <> 30 then
    raise exception 'FALLA 2a: %', d - 'autos';
  end if;
  raise notice 'OK 2a: arriba solo empresa, whatsapp, dias (de entregados visibles), mas y autos; cada auto solo vehiculo, patente, chasis, estado, fechas, origen, destino y constancia';

  -- Orden: en camino por llegada (27/11 VE, 30/11 VP, 04/12 VX, sin fecha VR al final) y después
  -- los entregados del más nuevo al más viejo (24/11, 11/11, 08/11, 06/11, 27/10). Hace 31 días, no.
  select string_agg(x ->> 'vehiculo' || ':' || (x ->> 'estado'), ' | ' order by n) into v
  from jsonb_array_elements(d -> 'autos') with ordinality as t(x, n);
  if v <> 'Audi RS6:en_viaje | Porsche 911 GT3:programado | Alfa Romeo Giulia:reprogramado | Ferrari F40:retirando | BMW M3:entregado | Fiat 600:entregado | Chevrolet Camaro:entregado | Porsche 911 Carrera:entregado | Nuevo Hace29:entregado' then
    raise exception 'FALLA 2b: %', v;
  end if;
  raise notice 'OK 2b: en camino por llegada estimada (sin fecha al final) y entregados del más nuevo al más viejo; el entregado hace 29 días sí, el de hace 31 no';
  raise notice 'OK 2c: no aparecen el auto de otro cliente del mismo viaje, el auto cancelado ni el viaje cancelado; en retiro = «retirando»; reprogramado tal cual';

  select x into a from jsonb_array_elements(d -> 'autos') x where x ->> 'vehiculo' = 'BMW M3';
  if a ->> 'entregado' <> '2026-11-24' or a ->> 'estado' <> 'entregado' then raise exception 'FALLA 2d: %', a; end if;
  raise notice 'OK 2d: un auto entregado dentro de un viaje que sigue en viaje sale como entregado, con su fecha';

  select x into a from jsonb_array_elements(d -> 'autos') x where x ->> 'vehiculo' = 'Ferrari F40';
  if a ->> 'chasis' <> '…392124' or a -> 'patente' <> 'null'::jsonb or a -> 'llegada' <> 'null'::jsonb then raise exception 'FALLA 2e: %', a; end if;
  select x into a from jsonb_array_elements(d -> 'autos') x where x ->> 'vehiculo' = 'Porsche 911 GT3';
  if a ->> 'patente' <> '…3CD' or a -> 'chasis' <> 'null'::jsonb or a ->> 'salida' <> '2026-11-28' or a ->> 'llegada' <> '2026-11-30'
     or a ->> 'origen' <> 'José C. Paz' or a ->> 'destino' <> 'Córdoba' then
    raise exception 'FALLA 2e: %', a;
  end if;
  raise notice 'OK 2e: con patente, «…» y sus últimos 3 (nunca el chasis); sin patente, «…» y los últimos 6 del chasis; de una dirección, solo la localidad';

  -- Nada de lo que no se muestra: precio, dirección de entrega, chofer, número de viaje, chasis completo, ids, nombre del cliente
  if d::text ~* '(precio|98765400|987654|Calle Secreta|AB123CD|Colón|1234|chofer|Inconfundible|numero|WP0ZZZ99ZTS392124|CHASISCOMPLETO|dni|receptor|Concesionaria|Ruiz|DeRuiz|eeeeeeee|3341aa03|unidad|saldo)' then
    raise exception 'FALLA 2f: se filtra algo que no va: %', d;
  end if;
  raise notice 'OK 2f: no salen precios, la patente completa, la calle del destino, dirección de entrega, chofer, número de viaje, chasis completo, ids, unidad ni el nombre del cliente';
end $$;

-- 2g. Localidad de un origen o destino escrito como dirección (la misma regla que lib/seguimiento.ts)
do $$ declare v text; begin
  select string_agg(coalesce(public.localidad_publica(x), 'null'), ' | ' order by n) into v
  from unnest(array['José C. Paz', 'Av. del Libertador 15.000, San Isidro', 'Juncal 1234, CABA, Buenos Aires', '  Córdoba , ',
                    'Calle 5 123', 'Ruta 8, Km 50', ',,', null, 'Pilar, Buenos Aires, Argentina, ']) with ordinality as t(x, n);
  if v <> 'José C. Paz | San Isidro | CABA | Córdoba | null | null | null | null | Buenos Aires' then raise exception 'FALLA 2g: %', v; end if;
  raise notice 'OK 2g: localidad: 1 parte → esa; 2 → la segunda; 3 o más → la penúltima; con un número o vacía → null';
end $$;

-- 3. Formato del token: basura, mayúsculas, no hex y uno válido que no existe dan null sin error
do $$ begin
  if public.seguimiento_publico('x') is not null or public.seguimiento_publico(repeat('g', 64)) is not null
     or public.seguimiento_publico(upper((select valor from s where cual = 't1'))) is not null
     or public.seguimiento_publico(repeat('a', 64)) is not null or public.seguimiento_publico(null) is not null
     or public.seguimiento_publico((select valor from s where cual = 't1') || ' ') is not null then
    raise exception 'FALLA 3';
  end if;
  raise notice 'OK 3: token con mal formato o inexistente → null, sin error';
end $$;

-- 4. Ciclo: la 2.ª llamada devuelve el mismo token y estira; «Link nuevo» lo cambia y el viejo deja de andar
update public.seguimiento_links set vence = date '2026-12-01', ultimo_envio_en = now() - interval '2 days';
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ declare d jsonb; begin
  d := public.link_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a');
  if d ->> 'token' <> (select valor from s where cual = 't1') or (d ->> 'vence')::date <> date '2026-11-25' + 180 then
    raise exception 'FALLA 4a: %', d;
  end if;
end $$;
reset role;
do $$ begin
  if (select ultimo_envio_por from public.seguimiento_links) <> 'aaaaaaaa-0000-4000-8000-000000000005' then raise exception 'FALLA 4a: no anotó al administrativo'; end if;
  raise notice 'OK 4a: el administrativo manda el mismo link (no rompe lo ya mandado) y se estira a hoy + 180 días';
end $$;
-- Un plazo más corto de la empresa no acorta un link vigente
update public.empresas set seguimiento_vence_dias = 7 where id = '00000000-0000-4000-8000-000000000001';
set role authenticated;
do $$ declare d jsonb; begin
  d := public.link_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a');
  if (d ->> 'vence')::date <> date '2026-11-25' + 180 then raise exception 'FALLA 4b: se acortó a %', d ->> 'vence'; end if;
  raise notice 'OK 4b: nunca se acorta (aunque la empresa baje el plazo)';
end $$;
reset role;
update public.empresas set seguimiento_vence_dias = 180 where id = '00000000-0000-4000-8000-000000000001';
-- Doble toque dentro del minuto: no vuelve a anotar (una sola fila de auditoría por el envío)
update public.seguimiento_links set ultimo_envio_en = now() - interval '2 minutes';
do $$ declare n int; begin
  n := (select count(*) from public.auditoria where tabla = 'seguimiento_links');
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000001', true);
  perform public.link_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a');
  perform public.link_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a');
  reset role;
  if (select count(*) from public.auditoria where tabla = 'seguimiento_links') <> n + 1 then
    raise exception 'FALLA 4c: % filas de auditoría por un doble toque', (select count(*) from public.auditoria where tabla = 'seguimiento_links') - n;
  end if;
  raise notice 'OK 4c: un doble toque dentro del minuto anota un solo envío';
end $$;

set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ declare d jsonb; begin
  d := public.link_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', true);
  if d ->> 'token' = (select valor from s where cual = 't1') or d ->> 'token' !~ '^[0-9a-f]{64}$' then raise exception 'FALLA 4d: %', d; end if;
  insert into s values ('t2', d ->> 'token');
end $$;
reset role;
do $$ begin
  if public.seguimiento_publico((select valor from s where cual = 't1')) is not null then raise exception 'FALLA 4d: el link viejo sigue andando'; end if;
  if public.seguimiento_publico((select valor from s where cual = 't2')) is null then raise exception 'FALLA 4d: el link nuevo no anda'; end if;
  if (select count(*) from public.seguimiento_links where anulado_en is null) <> 1 or (select count(*) from public.seguimiento_links) <> 2 then
    raise exception 'FALLA 4d: % vigentes de %', (select count(*) from public.seguimiento_links where anulado_en is null), (select count(*) from public.seguimiento_links);
  end if;
  if (select ultimo_envio_en from public.seguimiento_links where anulado_en is null) is not null then raise exception 'FALLA 4d: «Link nuevo» contó como envío'; end if;
  raise notice 'OK 4d: «Link nuevo» cambia el token, el viejo da null, queda un solo vigente (el viejo anulado, no borrado) y no cuenta como envío';
end $$;

-- Anular: null; el próximo envío crea uno nuevo
set role authenticated;
do $$ declare d jsonb; begin
  perform public.anular_link_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a');
  if public.seguimiento_publico((select valor from s where cual = 't2')) is not null then raise exception 'FALLA 4e: anulado sigue andando'; end if;
  if (public.estado_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a') ->> 'vigente')::boolean then raise exception 'FALLA 4e: estado'; end if;
  d := public.link_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a');
  insert into s values ('t3', d ->> 'token');
  if d ->> 'token' in ((select valor from s where cual = 't1'), (select valor from s where cual = 't2')) then raise exception 'FALLA 4e: reusó un token'; end if;
  d := public.estado_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a');
  if not (d ->> 'vigente')::boolean or d ? 'token' or d::text ~ '[0-9a-f]{64}' then raise exception 'FALLA 4e: estado %', d; end if;
  raise notice 'OK 4e: anulado da null; el próximo envío crea otro; estado_seguimiento no trae el token';
end $$;
reset role;

-- Vencido: null, y la próxima llamada lo anula y crea otro
update public.seguimiento_links set vence = date '2026-11-24' where anulado_en is null;
do $$ begin
  if public.seguimiento_publico((select valor from s where cual = 't3')) is not null then raise exception 'FALLA 4f: vencido sigue andando'; end if;
end $$;
set role authenticated;
do $$ declare d jsonb; begin
  d := public.link_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a');
  if d ->> 'token' = (select valor from s where cual = 't3') then raise exception 'FALLA 4f: devolvió el vencido'; end if;
  insert into s values ('t4', d ->> 'token');
end $$;
reset role;
do $$ begin
  if (select count(*) from public.seguimiento_links where anulado_en is null) <> 1 or public.seguimiento_publico((select valor from s where cual = 't4')) is null then
    raise exception 'FALLA 4f';
  end if;
  raise notice 'OK 4f: vencido da null; la próxima vez se anula y se crea otro (un solo vigente)';
end $$;

-- 5. Constancia: con su token vigente aparece; anulado el token, anulada la constancia, vencida o de otro cliente, no
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ declare d jsonb; begin
  d := public.registrar_constancia('eeeeeeee-0000-4000-8000-0000000000a3', array['eeeeeeee-0000-4000-8000-0000000000d4'::uuid], 'Receptor Inconfundible', '30999888', '', (select firma from r));
  insert into s values ('co', d ->> 'token');
end $$;
reset role;
create function pg_temp.constancia_de(p_vehiculo text) returns text language sql as $$
  select x ->> 'constancia' from jsonb_array_elements(public.seguimiento_publico((select valor from s where cual = 't4')) -> 'autos') x where x ->> 'vehiculo' = p_vehiculo
$$;
-- Vigente pero nunca mandada al cliente: no sale
do $$ begin
  if pg_temp.constancia_de('Audi RS6') is not null then raise exception 'FALLA 5a: sale una constancia que nunca se le mandó al cliente'; end if;
  raise notice 'OK 5a: una constancia vigente que la oficina todavía no le mandó al cliente no sale';
end $$;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
select public.registrar_envio_constancia((select id from public.constancias where token = (select valor from s where cual = 'co')), 'whatsapp', true, (select valor from s where cual = 'co'));
reset role;
do $$ declare d jsonb; begin
  if pg_temp.constancia_de('Audi RS6') is distinct from (select valor from s where cual = 'co') then raise exception 'FALLA 5a: %', pg_temp.constancia_de('Audi RS6'); end if;
  d := public.seguimiento_publico((select valor from s where cual = 't4'));
  if d::text ~* '(Receptor Inconfundible|30999888|firma|data:image)' then raise exception 'FALLA 5a: se filtra el receptor'; end if;
  raise notice 'OK 5a: ya mandada y con el link vigente, sale su token (y nada del receptor ni de la firma)';
end $$;
update public.constancias set token_anulado_en = now() where token = (select valor from s where cual = 'co');
do $$ begin
  if pg_temp.constancia_de('Audi RS6') is not null then raise exception 'FALLA 5b: token anulado'; end if;
end $$;
update public.constancias set token_anulado_en = null, token_vence = date '2026-11-24' where token = (select valor from s where cual = 'co');
do $$ begin
  if pg_temp.constancia_de('Audi RS6') is not null then raise exception 'FALLA 5b: token vencido'; end if;
end $$;
update public.constancias set token_vence = date '2027-01-01', anulada_en = now(), anulada_motivo = 'Prueba', anulada_por = 'aaaaaaaa-0000-4000-8000-000000000001' where token = (select valor from s where cual = 'co');
do $$ begin
  if pg_temp.constancia_de('Audi RS6') is not null then raise exception 'FALLA 5b: constancia anulada'; end if;
  raise notice 'OK 5b: con el token de la constancia anulado o vencido, o la constancia anulada, no sale';
end $$;
-- Dato forzado: una constancia de Colección Ruiz que apunta al auto de Norte (la de Norte ya anulada del todo)
update public.constancia_items set anulado = true where constancia_id = (select id from public.constancias where token = (select valor from s where cual = 'co'));
insert into public.constancias (id, empresa_id, viaje_id, cliente_id, receptor_nombre, receptor_dni, firma, fecha, registrado_por, token, token_vence)
select 'eeeeeeee-0000-4000-8000-0000000000c9', '00000000-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-0000000000a3', '054b3dd0-0181-583c-b14b-9f4bd8f506b4',
       'Otro receptor', '20111222', r.firma, public.hoy_ar(), 'aaaaaaaa-0000-4000-8000-000000000001', repeat('c', 64), date '2027-01-01' from r;
insert into public.constancia_items (constancia_id, item_id, empresa_id) values ('eeeeeeee-0000-4000-8000-0000000000c9', 'eeeeeeee-0000-4000-8000-0000000000d4', '00000000-0000-4000-8000-000000000001');
insert into public.constancia_envios (empresa_id, constancia_id, canal, con_destinatario, enviado_por)
values ('00000000-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-0000000000c9', 'whatsapp', true, 'aaaaaaaa-0000-4000-8000-000000000001');
do $$ begin
  if pg_temp.constancia_de('Audi RS6') is not null then raise exception 'FALLA 5c: sale la constancia de otro cliente'; end if;
  raise notice 'OK 5c: una constancia de otro cliente sobre el mismo auto (dato forzado) no sale';
end $$;

-- 6. Otra empresa con ids REALES de Rovirosa: no crea, no anula, no ve
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ begin
  perform pg_temp.espera_codigo($q$ select public.link_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a') $q$, 'P0002', '6a');
  perform pg_temp.espera_codigo($q$ select public.link_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', true) $q$, 'P0002', '6b');
  perform pg_temp.espera_codigo($q$ select public.anular_link_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a') $q$, 'P0002', '6c');
  if public.estado_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a') is not null then raise exception 'FALLA 6d: ve el estado ajeno'; end if;
  perform pg_temp.espera_codigo('select count(*) from public.seguimiento_links', '42501', '6e');
  raise notice 'OK 6: otra empresa con el id real del cliente: P0002 al crear o anular, null en el estado y sin lectura de la tabla';
end $$;
reset role;
do $$ begin
  if (select count(*) from public.seguimiento_links where anulado_en is null) <> 1 or public.seguimiento_publico((select valor from s where cual = 't4')) is null
     or exists (select 1 from public.seguimiento_links where empresa_id <> '00000000-0000-4000-8000-000000000001') then
    raise exception 'FALLA 6: la otra empresa cambió algo';
  end if;
end $$;
-- Un cliente de la otra empresa con su link: no muestra nada de Rovirosa
insert into public.clientes (id, empresa_id, nombre) values ('eeeeeeee-0000-4000-8000-0000000000aa', '00000000-0000-4000-8000-000000000002', 'Cliente ajeno');
set role authenticated;
do $$ declare d jsonb; begin
  d := public.link_seguimiento('eeeeeeee-0000-4000-8000-0000000000aa');
  insert into s values ('ajeno', d ->> 'token');
end $$;
reset role;
do $$ declare d jsonb; begin
  d := public.seguimiento_publico((select valor from s where cual = 'ajeno'));
  if d ->> 'empresa' <> 'Otra transportista' or jsonb_array_length(d -> 'autos') <> 0 then raise exception 'FALLA 6f: %', d; end if;
  raise notice 'OK 6f: el link de un cliente de otra empresa no muestra nada de Rovirosa';
end $$;

-- 7. Sin acceso directo a la tabla (ni el dueño): insert, update, delete y select del token fallan
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform pg_temp.espera_codigo($q$ insert into public.seguimiento_links (cliente_id, token, vence) values ('3341aa03-7be5-5a2d-81c7-cf14cd71e52a', repeat('b', 64), '2027-01-01') $q$, '42501', '7a');
  perform pg_temp.espera_codigo($q$ update public.seguimiento_links set vence = '2030-01-01' $q$, '42501', '7b');
  perform pg_temp.espera_codigo($q$ delete from public.seguimiento_links $q$, '42501', '7c');
  perform pg_temp.espera_codigo($q$ select token from public.seguimiento_links $q$, '42501', '7d');
  raise notice 'OK 7: nadie lee ni escribe directo en seguimiento_links (el token sale solo por función)';
end $$;
reset role;
-- Ni el dueño de la base borra o des-anula
do $$ begin
  perform pg_temp.espera_codigo('delete from public.seguimiento_links', 'P0001', '7e');
  perform pg_temp.espera_codigo('update public.seguimiento_links set anulado_en = null where anulado_en is not null', 'P0001', '7f');
  perform pg_temp.espera_codigo($q$ update public.seguimiento_links set token = repeat('d', 64) where anulado_en is null $q$, 'P0001', '7g');
  perform pg_temp.espera_codigo($q$ update public.seguimiento_links set cliente_id = '054b3dd0-0181-583c-b14b-9f4bd8f506b4' where anulado_en is null $q$, 'P0001', '7h');
  perform pg_temp.espera_codigo($q$ insert into public.seguimiento_links (empresa_id, cliente_id, token, vence) values ('00000000-0000-4000-8000-000000000002', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', repeat('e', 64), '2027-01-01') $q$, 'P0001', '7i');
  raise notice 'OK 7e: un link no se borra, no se des-anula, no cambia de token ni de cliente, y no se cuelga de un cliente de otra empresa';
end $$;

-- 8. Roles: el chofer 42501; sin sesión no puede crear, anular ni ver estado, pero sí abrir la página
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
do $$ begin
  perform pg_temp.espera_codigo($q$ select public.link_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a') $q$, '42501', '8a');
  perform pg_temp.espera_codigo($q$ select public.anular_link_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a') $q$, '42501', '8b');
  perform pg_temp.espera_codigo($q$ select public.estado_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a') $q$, '42501', '8c');
end $$;
reset role;
set role anon;
set request.jwt.claim.sub = '';
do $$ begin
  perform pg_temp.espera_codigo($q$ select public.link_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a') $q$, '42501', '8d');
  perform pg_temp.espera_codigo($q$ select public.anular_link_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a') $q$, '42501', '8e');
  perform pg_temp.espera_codigo($q$ select public.estado_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a') $q$, '42501', '8f');
  perform pg_temp.espera_codigo('select count(*) from public.seguimiento_links', '42501', '8g');
  if public.seguimiento_publico((select valor from s where cual = 't4')) is null then raise exception 'FALLA 8h: anon no abre la página'; end if;
  raise notice 'OK 8: el chofer recibe 42501; sin sesión no se crea, anula ni consulta, pero la página pública abre';
end $$;
reset role;
do $$ begin
  if not has_function_privilege('anon', 'public.seguimiento_publico(text)', 'execute')
     or has_function_privilege('anon', 'public.link_seguimiento(uuid, boolean)', 'execute')
     or has_function_privilege('anon', 'public.anular_link_seguimiento(uuid)', 'execute')
     or has_function_privilege('anon', 'public.estado_seguimiento(uuid)', 'execute')
     or has_function_privilege('anon', 'public.guardar_empresa(text, text, int, text, int)', 'execute')
     or has_function_privilege('authenticated', 'public.blindar_seguimiento_link()', 'execute')
     or has_function_privilege('authenticated', 'public.auditar_seguimiento_link()', 'execute') then
    raise exception 'FALLA 8i: permisos de funciones';
  end if;
  raise notice 'OK 8i: anon solo ejecuta seguimiento_publico; los triggers no se llaman a mano';
end $$;

-- 9. Cliente desactivado: la página da null y no se puede mandar (22023); reactivado, vuelve a andar
update public.clientes set activo = false where id = '3341aa03-7be5-5a2d-81c7-cf14cd71e52a';
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  if public.seguimiento_publico((select valor from s where cual = 't4')) is not null then raise exception 'FALLA 9a: cliente inactivo se ve'; end if;
  perform pg_temp.espera_codigo($q$ select public.link_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a') $q$, '22023', '9b');
end $$;
reset role;
update public.clientes set activo = true where id = '3341aa03-7be5-5a2d-81c7-cf14cd71e52a';
do $$ begin
  if public.seguimiento_publico((select valor from s where cual = 't4')) is null then raise exception 'FALLA 9c: reactivado no anda'; end if;
  raise notice 'OK 9: cliente desactivado → página null y 22023 al mandar; reactivado, el mismo link vuelve a andar';
end $$;

-- 10. Auditoría: altas y cambios de seguimiento_links quedan, sin el token
do $$ begin
  if (select count(*) from public.auditoria where tabla = 'seguimiento_links' and accion = 'INSERT') < 4
     or (select count(*) from public.auditoria where tabla = 'seguimiento_links' and accion = 'UPDATE') < 3 then
    raise exception 'FALLA 10: % altas, % cambios', (select count(*) from public.auditoria where tabla = 'seguimiento_links' and accion = 'INSERT'),
                                                  (select count(*) from public.auditoria where tabla = 'seguimiento_links' and accion = 'UPDATE');
  end if;
  if exists (select 1 from public.auditoria where tabla = 'seguimiento_links' and (despues ? 'token' or coalesce(antes ? 'token', false)))
     or exists (select 1 from public.auditoria a, s where a.tabla = 'seguimiento_links' and s.cual like 't%' and (a.despues::text || coalesce(a.antes::text, '')) like '%' || s.valor || '%') then
    raise exception 'FALLA 10: el token quedó en la auditoría';
  end if;
  raise notice 'OK 10: la auditoría registra altas y cambios del link, sin el token';
end $$;

-- 11. Empresa: WhatsApp de contacto con formato (CHECK y guardar_empresa), solo el dueño; null no lo toca
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ declare d jsonb; begin
  perform public.guardar_empresa('Rovirosa (demo)', null, 7, '5491164552139');
  perform public.guardar_empresa('Rovirosa (demo)', null, 7);
  if (select whatsapp_contacto from public.empresas where id = '00000000-0000-4000-8000-000000000001') <> '5491164552139' then raise exception 'FALLA 11a: null pisó el WhatsApp'; end if;
  perform pg_temp.espera_codigo($q$ select public.guardar_empresa('Rovirosa (demo)', null, 7, '11-ABC') $q$, '22023', '11b');
  d := public.seguimiento_publico((select valor from s where cual = 't4'));
  if d ->> 'whatsapp' <> '5491164552139' then raise exception 'FALLA 11c: %', d ->> 'whatsapp'; end if;
  perform public.guardar_empresa('Rovirosa (demo)', null, 7, '  ');
  if (select whatsapp_contacto from public.empresas where id = '00000000-0000-4000-8000-000000000001') is not null then raise exception 'FALLA 11d: no se borró'; end if;
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ begin
  perform pg_temp.espera_codigo($q$ select public.guardar_empresa('Rovirosa (demo)', null, 7, '5491100000000') $q$, '42501', '11e');
end $$;
reset role;
do $$ begin
  perform pg_temp.espera_codigo($q$ update public.empresas set whatsapp_contacto = '11 5555-1234' where id = '00000000-0000-4000-8000-000000000001' $q$, '23514', '11f');
  perform pg_temp.espera_codigo($q$ update public.empresas set seguimiento_vence_dias = 6 where id = '00000000-0000-4000-8000-000000000001' $q$, '23514', '11g');
  perform pg_temp.espera_codigo($q$ update public.empresas set seguimiento_entregados_dias = 91 where id = '00000000-0000-4000-8000-000000000001' $q$, '23514', '11h');
  if (select whatsapp_contacto from public.empresas where id = '00000000-0000-4000-8000-000000000001') is not null then raise exception 'FALLA 11e: el administrativo cambió el WhatsApp'; end if;
  raise notice 'OK 11: el dueño carga, deja y borra el WhatsApp de la empresa (sale en la página); formato inválido y plazos fuera de rango fallan; el administrativo no';
end $$;

-- 12. Los entregados visibles son un dato de la empresa: con 10 días, los de hace 14 o más no salen
update public.empresas set seguimiento_entregados_dias = 10 where id = '00000000-0000-4000-8000-000000000001';
do $$ declare v text; begin
  select string_agg(x ->> 'vehiculo', ',' order by x ->> 'vehiculo') into v
  from jsonb_array_elements(public.seguimiento_publico((select valor from s where cual = 't4')) -> 'autos') x where x ->> 'estado' = 'entregado';
  if v <> 'Audi RS6,BMW M3' then raise exception 'FALLA 12: %', v; end if;
  raise notice 'OK 12: los días de entregados visibles salen de la empresa (con 10, solo los de los últimos 10 días)';
end $$;

-- 13. Chasis corto (autos de colección): con 6 o menos, solo los últimos 3; si no, saldría entero
reset role;
update public.vehiculos set vin = 'ABC1GT' where id = 'eeeeeeee-0000-4000-8000-0000000000b2';
do $$ declare a jsonb; begin
  select x into a from jsonb_array_elements(public.seguimiento_publico((select valor from s where cual = 't4')) -> 'autos') x where x ->> 'vehiculo' = 'Ferrari F40';
  if a ->> 'chasis' is distinct from '…1GT' then raise exception 'FALLA 13: %', a ->> 'chasis'; end if;
end $$;
update public.vehiculos set vin = 'AB12345' where id = 'eeeeeeee-0000-4000-8000-0000000000b2';
do $$ declare a jsonb; begin
  select x into a from jsonb_array_elements(public.seguimiento_publico((select valor from s where cual = 't4')) -> 'autos') x where x ->> 'vehiculo' = 'Ferrari F40';
  if a ->> 'chasis' is distinct from '…B12345' then raise exception 'FALLA 13: %', a ->> 'chasis'; end if;
  raise notice 'OK 13: chasis de 6 o menos → «…» y los últimos 3; de 7 o más → los últimos 6 (nunca el chasis entero)';
end $$;

-- 14. Tope de 200 autos con "mas"
insert into public.vehiculos (id, empresa_id, cliente_id, marca, modelo, dominio)
select ('eeeeeeee-0000-4000-9000-' || lpad(n::text, 12, '0'))::uuid, '00000000-0000-4000-8000-000000000001', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'Tope', 'N' || n, 'TP' || lpad(n::text, 4, '0') || 'X'
from generate_series(1, 205) n;
insert into public.items_viaje (empresa_id, viaje_id, cliente_id, vehiculo_id, precio_centavos)
select '00000000-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-0000000000a1', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', ('eeeeeeee-0000-4000-9000-' || lpad(n::text, 12, '0'))::uuid, 1
from generate_series(1, 205) n;
do $$ declare d jsonb; begin
  d := public.seguimiento_publico((select valor from s where cual = 't4'));
  if jsonb_array_length(d -> 'autos') <> 200 or not (d ->> 'mas')::boolean then raise exception 'FALLA 14: % autos, mas = %', jsonb_array_length(d -> 'autos'), d ->> 'mas'; end if;
  raise notice 'OK 14: con más de 200 autos devuelve 200 y "mas": true';
end $$;
