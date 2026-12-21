-- Pruebas de la constancia de entrega con firma: link del chofer, entrega, constancia y aislamiento.
-- Base con: stub_supabase.sql → stub_storage.sql → migraciones → seed.sql → reloj fijo (hoy = 25/11/2026).
-- En el seed, el viaje #12 está "en viaje" con 2 autos de 2 clientes, sin entregar.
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

-- Estas pruebas son de la firma y la constancia: las fotos se prueban en pruebas_fotos.sql.
update public.empresas set fotos_obligatorias = false where id = '00000000-0000-4000-8000-000000000001';

-- Un viaje programado con 2 autos del MISMO cliente (Norte), para probar la entrega con el link.
insert into public.viajes (id, empresa_id, fecha_salida, fecha_llegada_estimada, origen, destino)
values ('cccccccc-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', '2026-11-24', '2026-11-26', 'Buenos Aires', 'Córdoba');
insert into public.items_viaje (id, empresa_id, viaje_id, cliente_id, precio_centavos, entrega_direccion)
select ('cccccccc-0000-4000-8000-00000000001' || n)::uuid, '00000000-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001',
       (select id from public.clientes where nombre like 'Concesionaria Norte%'), 50000000, 'Concesionaria Norte, Av. Colón 1234'
from generate_series(1, 2) n;
-- Entrega 1b: para entregar, cada auto necesita patente o chasis. Los dos autos de Norte con su
-- ficha y chasis; los del viaje #12 (seed, sin datos), con chasis. Lo que pasa sin identificar se
-- prueba en pruebas_identificacion_obligatoria.sql.
insert into public.vehiculos (id, empresa_id, cliente_id, marca, modelo, vin)
select ('cccccccc-0000-4000-8000-00000000002' || n)::uuid, '00000000-0000-4000-8000-000000000001',
       (select id from public.clientes where nombre like 'Concesionaria Norte%'), 'Toyota', 'Hilux ' || n, 'CHASISNORTE' || n
from generate_series(1, 2) n;
update public.items_viaje set vehiculo_id = ('cccccccc-0000-4000-8000-00000000002' || right(id::text, 1))::uuid
where viaje_id = 'cccccccc-0000-4000-8000-000000000001';
update public.vehiculos set vin = upper(left(md5(id::text), 12))
where id in (select i.vehiculo_id from public.items_viaje i join public.viajes v on v.id = i.viaje_id where v.numero = 12)
  and dominio is null and vin is null;

create temp table r as
select (select id from public.viajes where numero = 12) as v12,
       array(select id from public.items_viaje where viaje_id = (select id from public.viajes where numero = 12) order by id) as items12,
       'cccccccc-0000-4000-8000-000000000001'::uuid as vn,
       array['cccccccc-0000-4000-8000-000000000011'::uuid, 'cccccccc-0000-4000-8000-000000000012'::uuid] as itemsn,
       -- Firma de verdad: PNG en blanco de 600 × 240 (como sale del recuadro)
       'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADwCAYAAADcthp2AAACRUlEQVR42u3BMQEAAADCoPVPbQwfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgay2gAAWZOb6AAAAAASUVORK5CYII='::text as firma,
       -- PNG que dice medir 5000 × 5000 (para tirar abajo el armado del PDF)
       'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAE4gAABOICAYAAABytg0kAAAAC0lEQVR42mNgQAcAABIAAeRVjecAAAAASUVORK5CYII=' || repeat('A', 200) as firma_gigante;
grant select on r to anon, authenticated;
create temp table t (cual text primary key, token text);
grant select, insert, update on t to anon, authenticated;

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

-- 1. El dueño genera el link del chofer (siempre el mismo hasta que se anule)
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ declare a text; b text; begin
  a := public.link_entrega((select vn from r));
  b := public.link_entrega((select vn from r));
  if a !~ '^[0-9a-f]{64}$' or a <> b then raise exception 'FALLA 1: %/%', a, b; end if;
  insert into t values ('norte', a);
  insert into t values ('v12', public.link_entrega((select v12 from r)));
  if (select vence from public.links_entrega where token = a) <> date '2026-11-29' then
    raise exception 'FALLA 1: vence %', (select vence from public.links_entrega where token = a);
  end if;
  raise notice 'OK 1: el link del chofer es secreto, se reutiliza y vence 3 días después de la llegada estimada';
end $$;

-- 2. El chofer (sin sesión) ve el viaje SIN precios ni cobros
reset role;
set role anon;
set request.jwt.claim.sub = '';
do $$ declare d jsonb; begin
  d := public.entrega_por_link((select token from t where cual = 'norte'));
  if d is null or jsonb_array_length(d -> 'autos') <> 2 or d ->> 'destino' <> 'Córdoba'
     or (d -> 'autos' -> 0 ->> 'entrega') <> 'Concesionaria Norte, Av. Colón 1234' then
    raise exception 'FALLA 2: %', d;
  end if;
  if d::text ~* 'precio|saldo|centavos|cobr|pago|moneda|dni' then raise exception 'FALLA 2: el chofer ve datos de plata: %', d; end if;
  if public.entrega_por_link(repeat('0', 64)) is not null or public.entrega_por_link('cualquiera') is not null then
    raise exception 'FALLA 2: un link inventado abre algo';
  end if;
  raise notice 'OK 2: con el link, el chofer ve autos y lugares de entrega, sin precios ni cobros; un link inventado no abre nada';
end $$;

-- 3. Validaciones de la entrega
do $$ declare tok text := (select token from t where cual = 'norte'); begin
  perform pg_temp.espera_error(format($q$ select public.registrar_constancia_link(%L, '{}', 'Juan Pérez', '30123456', '', (select firma from r)) $q$, tok), 'Elegí al menos un auto', '3a');
  perform pg_temp.espera_error(format($q$ select public.registrar_constancia_link(%L, (select itemsn from r), 'Jo', '30123456', '', (select firma from r)) $q$, tok), 'Escribí el nombre', '3b');
  perform pg_temp.espera_error(format($q$ select public.registrar_constancia_link(%L, (select itemsn from r), 'Juan Pérez', '301234', '', (select firma from r)) $q$, tok), 'Revisá el DNI', '3c');
  perform pg_temp.espera_error(format($q$ select public.registrar_constancia_link(%L, (select itemsn from r), 'Juan Pérez', '30123456', '', '') $q$, tok), 'Falta la firma', '3d');
  perform pg_temp.espera_error(format($q$ select public.registrar_constancia_link(%L, (select itemsn from r), 'Juan Pérez', '30123456', '', 'data:image/png;base64,' || repeat('A', 400)) $q$, tok), 'La firma no se pudo leer', '3f');
  perform pg_temp.espera_error(format($q$ select public.registrar_constancia_link(%L, (select itemsn from r), 'Juan Pérez', '30123456', '', (select firma_gigante from r)) $q$, tok), 'La firma no se pudo leer', '3g');
  perform pg_temp.espera_error(format($q$ select public.registrar_constancia_link(%L, (select itemsn from r), 'Juan' || chr(129) || 'Pérez', '30123456', '', (select firma from r)) $q$, tok), 'new row for relation "constancias" violates check constraint', '3h');
  -- Autos de otro viaje (los del #12) con el link de este viaje
  perform pg_temp.espera_error(format($q$ select public.registrar_constancia_link(%L, (select items12 from r), 'Juan Pérez', '30123456', '', (select firma from r)) $q$, tok), 'Algún auto ya se entregó o no es de este viaje', '3e');
  raise notice 'OK 3: sin autos, nombre corto, DNI inválido, sin firma, firma que no es PNG o gigante, caracteres raros o autos de otro viaje: no se registra';
end $$;

-- 4. El chofer entrega los 2 autos con nombre, DNI y firma
do $$ declare d jsonb; begin
  d := public.registrar_constancia_link((select token from t where cual = 'norte'), (select itemsn from r), '  Juan   Pérez ', '30.123.456', 'Rayón en puerta trasera', (select firma from r));
  if d ->> 'estado_viaje' <> 'entregado' or (d ->> 'token') !~ '^[0-9a-f]{64}$' then raise exception 'FALLA 4: %', d; end if;
  insert into t values ('constancia', d ->> 'token');
  raise notice 'OK 4: el chofer entrega los 2 autos y el viaje queda entregado';
end $$;

reset role;
do $$ begin
  if (select count(*) from public.items_viaje where id in (select unnest(itemsn) from r) and fecha_entrega = date '2026-11-25') <> 2 then
    raise exception 'FALLA 5: fecha de entrega';
  end if;
  if (select estado from public.viajes where id = (select vn from r)) <> 'entregado' then raise exception 'FALLA 5: estado'; end if;
  if (select receptor_nombre || '/' || receptor_dni from public.constancias where token = (select token from t where cual = 'constancia')) <> 'Juan Pérez/30123456' then
    raise exception 'FALLA 5: receptor';
  end if;
  if (select link_id is not null and registrado_por is null from public.constancias where token = (select token from t where cual = 'constancia')) is not true then
    raise exception 'FALLA 5: origen';
  end if;
  if not exists (select 1 from public.auditoria where tabla = 'constancias') then raise exception 'FALLA 5: auditoría'; end if;
  raise notice 'OK 5: los autos quedan entregados hoy (desde ahí cuenta la cobranza), con nombre y DNI limpios y en auditoría';
end $$;

-- 6. Con todo entregado, el link deja de mostrar el viaje (direcciones y contactos) y no se entrega dos veces
set role anon;
do $$ begin
  if public.entrega_por_link((select token from t where cual = 'norte')) is not null then
    raise exception 'FALLA 6: el link sigue mostrando el viaje entregado';
  end if;
  perform pg_temp.espera_error(
    format($q$ select public.registrar_constancia_link(%L, (select itemsn from r), 'Otra Persona', '20111222', '', (select firma from r)) $q$, (select token from t where cual = 'norte')),
    'El link de entrega venció o fue anulado', '6a');
  raise notice 'OK 6: con el viaje entregado, el link ya no muestra nada ni permite entregar de nuevo';
end $$;

-- 7. La constancia para el cliente: con su link, sin precios, con DNI completo
do $$ declare d jsonb; begin
  d := public.constancia_publica((select token from t where cual = 'constancia'));
  if d ->> 'receptor_dni' <> '30123456' or jsonb_array_length(d -> 'autos') <> 2 or d ->> 'observaciones' <> 'Rayón en puerta trasera'
     or d ->> 'firma' not like 'data:image/png;base64,%' then
    raise exception 'FALLA 7: %', d;
  end if;
  if d::text like '%Av. Colón%' or (d -> 'autos' -> 0 ->> 'entrega') <> 'Córdoba' then
    raise exception 'FALLA 7: la constancia pública muestra la dirección exacta: %', d -> 'autos';
  end if;
  if (d - 'firma')::text ~* 'precio|saldo|centavos|cobr|pago' then raise exception 'FALLA 7: la constancia muestra plata'; end if;
  if public.constancia_publica(repeat('0', 64)) is not null then raise exception 'FALLA 7: token inventado'; end if;
  raise notice 'OK 7: la constancia se lee solo con su link, con DNI completo, la ciudad (no la dirección) y sin datos de plata';
end $$;

-- 8. Una constancia es de un solo cliente: el viaje #12 tiene autos de 2 clientes
do $$ begin
  perform pg_temp.espera_error(
    format($q$ select public.registrar_constancia_link(%L, (select items12 from r), 'Ana Gómez', '27888999', '', (select firma from r)) $q$, (select token from t where cual = 'v12')),
    'Una constancia es para los autos de un solo cliente', '8a');
  raise notice 'OK 8: no se mezclan autos de dos clientes en una constancia';
end $$;

-- 9. El dueño entrega desde la app (la Amarok); anular el link lo deja sin efecto
reset role;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ declare d jsonb; begin
  d := public.registrar_constancia((select v12 from r), array[(select items12[1] from r)], 'Ana Gómez', '27888999', '', (select firma from r));
  if d ->> 'estado_viaje' <> 'en_viaje' then raise exception 'FALLA 9: %', d; end if;
  if (select registrado_por from public.constancias where token = d ->> 'token') <> 'aaaaaaaa-0000-4000-8000-000000000001' then raise exception 'FALLA 9: quién'; end if;
  perform public.anular_link_entrega((select v12 from r));
  raise notice 'OK 9: el dueño entrega desde la app y queda a su nombre; puede anular el link del chofer';
end $$;
reset role;
set role anon;
do $$ begin
  if public.entrega_por_link((select token from t where cual = 'v12')) is not null then raise exception 'FALLA 9: el link anulado sigue abriendo'; end if;
  perform pg_temp.espera_error(
    format($q$ select public.registrar_constancia_link(%L, array[(select items12[2] from r)], 'Ana Gómez', '27888999', '', (select firma from r)) $q$, (select token from t where cual = 'v12')),
    'El link de entrega venció o fue anulado', '9a');
  -- Sin sesión no se llega a las funciones de la app ni a las tablas
  perform pg_temp.espera_error($q$ select public.registrar_constancia((select v12 from r), array[(select items12[2] from r)], 'X Y Z', '27888999', '', (select firma from r)) $q$, 'permission denied', '9b');
  perform pg_temp.espera_error($q$ select count(*) from public.constancias $q$, 'permission denied', '9c');
  perform pg_temp.espera_error($q$ select count(*) from public.links_entrega $q$, 'permission denied', '9d');
  perform pg_temp.espera_error($q$ select public.viaje_de_link('x') $q$, 'permission denied', '9e');
  perform pg_temp.espera_error($q$ select public.autos_para_entregar((select v12 from r)) $q$, 'permission denied', '9f');
  perform pg_temp.espera_error($q$ select public.registrar_constancia_interna((select v12 from r), '{}', 'a', 'b', 'c', 'd', null, null) $q$, 'permission denied', '9g');
  raise notice 'OK 9b: el link anulado deja de andar, y sin sesión no se ven tablas ni funciones de la app';
end $$;

-- 10. Links vencidos: el del chofer y el de la constancia
reset role;
update public.links_entrega set vence = date '2026-11-24' where viaje_id = (select v12 from r);
update public.links_entrega set revocado_en = null where viaje_id = (select v12 from r);
update public.constancias set token_vence = date '2026-11-24' where token = (select token from t where cual = 'constancia');
set role anon;
do $$ begin
  if public.entrega_por_link((select token from t where cual = 'v12')) is not null then raise exception 'FALLA 10: link vencido abre'; end if;
  if public.constancia_publica((select token from t where cual = 'constancia')) is not null then raise exception 'FALLA 10: constancia vencida abre'; end if;
  raise notice 'OK 10: un link vencido (del chofer o de la constancia) no abre';
end $$;

-- 10b. Renovar y anular el link de la constancia; anular una constancia mal cargada
reset role;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ declare nuevo text; v_id uuid; begin
  select id into v_id from public.constancias where token = (select token from t where cual = 'constancia');
  nuevo := public.renovar_link_constancia(v_id);
  if public.constancia_publica(nuevo) is null or public.constancia_publica((select token from t where cual = 'constancia')) is not null then
    raise exception 'FALLA 10b: renovar';
  end if;
  perform public.anular_link_constancia(v_id);
  if public.constancia_publica(nuevo) is not null then raise exception 'FALLA 10b: anular link'; end if;
  perform pg_temp.espera_error(format($q$ select public.anular_constancia(%L, 'no') $q$, v_id), 'Escribí el motivo', '10b1');
  perform public.anular_constancia(v_id, 'Se cargó en el viaje equivocado');
  perform pg_temp.espera_error(format($q$ select public.anular_constancia(%L, 'otra vez más') $q$, v_id), 'La constancia ya estaba anulada', '10b2');
  raise notice 'OK 10b: el link de la constancia se renueva (el viejo deja de andar) y se anula; una constancia se anula solo con motivo';
end $$;
reset role;
do $$ begin
  if (select count(*) from public.items_viaje where id in (select unnest(itemsn) from r) and fecha_entrega is null) <> 2
     or (select estado from public.viajes where id = (select vn from r)) <> 'en_viaje' then
    raise exception 'FALLA 10c: anular no liberó los autos';
  end if;
  if (select despues ->> 'anulada_motivo' from public.auditoria where tabla = 'constancias' and accion = 'UPDATE' order by id desc limit 1) is distinct from 'Se cargó en el viaje equivocado' then
    raise exception 'FALLA 10c: auditoría de la anulación';
  end if;
  if exists (select 1 from public.auditoria where tabla = 'constancias' and (despues ? 'firma' or despues ? 'token')) then
    raise exception 'FALLA 10c: la auditoría copió la firma o el token';
  end if;
  raise notice 'OK 10c: anular libera los autos (se pueden volver a entregar) y queda en auditoría, sin copiar firma ni token';
end $$;
-- Los autos liberados se pueden volver a entregar desde la app
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform public.registrar_constancia((select vn from r), (select itemsn from r), 'Pedro López', '20333444', '', (select firma from r));
  raise notice 'OK 10d: después de anular, los autos se vuelven a entregar con otra constancia';
end $$;
reset role;

-- 11. Permisos y aislamiento entre empresas (ids reales)
reset role;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
do $$ begin
  perform pg_temp.espera_error($q$ select public.link_entrega((select v12 from r)) $q$, 'No tenés permiso', '11a');
  perform pg_temp.espera_error($q$ select public.registrar_constancia((select v12 from r), array[(select items12[2] from r)], 'X Y Z', '27888999', '', (select firma from r)) $q$, 'No tenés permiso', '11b');
  if (select count(*) from public.constancias) <> 0 then raise exception 'FALLA 11: el chofer ve constancias'; end if;
  raise notice 'OK 11a: el chofer con usuario no genera links ni ve constancias';
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ begin
  perform pg_temp.espera_error($q$ select public.link_entrega((select v12 from r)) $q$, 'No se encontró el viaje', '11c');
  perform pg_temp.espera_error($q$ select public.registrar_constancia((select v12 from r), array[(select items12[2] from r)], 'X Y Z', '27888999', '', (select firma from r)) $q$, 'No se encontró el viaje', '11d');
  if public.autos_para_entregar_app((select v12 from r)) is not null then raise exception 'FALLA 11: otra empresa ve autos'; end if;
  perform public.anular_link_entrega((select vn from r));
  if (select count(*) from public.constancias) + (select count(*) from public.links_entrega) <> 0 then raise exception 'FALLA 11: otra empresa ve constancias o links'; end if;
  raise notice 'OK 11b: otra empresa no genera links, no entrega ni ve constancias de Rovirosa con ids reales';
end $$;
reset role;
do $$ begin
  if (select count(*) from public.links_entrega where revocado_en is not null and viaje_id = (select vn from r)) <> 0 then
    raise exception 'FALLA 11: otra empresa anuló un link de Rovirosa';
  end if;
  raise notice 'OK 11c: anular un link de otra empresa no hace nada';
end $$;

-- 12. Sin borrar: nadie actualiza ni borra constancias por la API (ni siquiera el dueño)
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform pg_temp.espera_error($q$ update public.constancias set receptor_dni = '11111111' $q$, 'permission denied', '12a');
  perform pg_temp.espera_error($q$ delete from public.constancia_items $q$, 'permission denied', '12b');
  perform pg_temp.espera_error($q$ update public.links_entrega set vence = '2030-01-01' $q$, 'permission denied', '12c');
  raise notice 'OK 12: las constancias y los links no se cambian ni se borran por fuera de las funciones';
end $$;

-- 13. La firma no se lee por la API (ni el dueño); el PDF la sigue teniendo por su función
do $$ begin
  perform pg_temp.espera_error($q$ select firma from public.constancias $q$, 'permission denied', '13a');
  perform pg_temp.espera_error($q$ select * from public.constancias $q$, 'permission denied', '13b');
  if (select count(*) from (select id, numero, receptor_nombre, receptor_dni, token, token_vence from public.constancias) x) = 0 then
    raise exception 'FALLA 13: el dueño dejó de ver sus constancias';
  end if;
  raise notice 'OK 13a: nadie lee la firma por la API, el resto de la constancia sí';
end $$;
reset role;
insert into t select 'vigente', token from public.constancias
where anulada_en is null and token_anulado_en is null and token_vence >= public.hoy_ar() limit 1;
set role anon;
set request.jwt.claim.sub = '';
do $$ declare d jsonb; begin
  d := public.constancia_publica((select token from t where cual = 'vigente'));
  if coalesce(d ->> 'firma', '') not like 'data:image/png;base64,%' then raise exception 'FALLA 13: el PDF se quedó sin firma'; end if;
  raise notice 'OK 13b: el PDF de la constancia sigue teniendo la firma';
end $$;
