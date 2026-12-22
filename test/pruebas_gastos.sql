-- Pruebas de gastos de viaje: el chofer con su link, la oficina desde la app, revisión,
-- anulación, duplicados y aislamiento entre empresas.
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

-- Un viaje de la otra empresa (para probar el aislamiento con ids reales)
insert into public.viajes (id, empresa_id, fecha_salida, origen, destino)
values ('dddddddd-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '2026-11-24', 'Rosario', 'Salta');

create temp table r as
select (select id from public.viajes where empresa_id = '00000000-0000-4000-8000-000000000001' and numero = 12) as v12,
       'dddddddd-0000-4000-8000-000000000001'::uuid as votra,
       -- JPEG mínimo de verdad (empieza con FF D8 FF)
       'data:image/jpeg;base64,/9j/4AAQSkZJRg' || repeat('A', 600) as foto,
       'data:image/png;base64,iVBORw0KGgo' || repeat('A', 600) as foto_png;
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

-- 1. El dueño genera el link del chofer del #12
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  insert into t values ('v12', public.link_entrega((select v12 from r)));
  raise notice 'OK 1: el link del chofer del viaje #12 está listo';
end $$;

-- 2. El chofer (sin sesión) carga combustible con foto, litros y km
reset role;
set role anon;
set request.jwt.claim.sub = '';
do $$ declare tok text := (select token from t where cual = 'v12'); d jsonb; begin
  d := public.registrar_gasto_link(tok, 'eeeeeeee-0000-4000-8000-000000000001', 'combustible', date '2026-11-25', 18500000, 210.5, 154320, null, (select foto from r));
  if d ->> 'id' <> 'eeeeeeee-0000-4000-8000-000000000001' then raise exception 'FALLA 2: %', d; end if;
  -- Reintento del mismo envío (se cortó la señal): no se duplica
  d := public.registrar_gasto_link(tok, 'eeeeeeee-0000-4000-8000-000000000001', 'combustible', date '2026-11-25', 18500000, 210.5, 154320, null, (select foto from r));
  if (d ->> 'repetido')::boolean is not true then raise exception 'FALLA 2: reintento %', d; end if;
  -- Peaje sin foto
  perform public.registrar_gasto_link(tok, 'eeeeeeee-0000-4000-8000-000000000002', 'peaje', date '2026-11-24', 450000, null, null, '  Peaje   Zárate ', null);
  raise notice 'OK 2: el chofer carga combustible (con foto, litros y km) y un peaje sin foto; un reintento no duplica';
end $$;

-- 3. Lo que ve el chofer: sus gastos, sin precios ni cobros, sin la foto
do $$ declare d jsonb; begin
  d := public.chofer_por_link((select token from t where cual = 'v12'));
  if d is null or jsonb_array_length(d -> 'gastos') <> 2 or jsonb_array_length(d -> 'autos') <> 2 then raise exception 'FALLA 3: %', d; end if;
  if (d -> 'gastos' -> 0 ->> 'con_foto')::boolean is not true or (d -> 'gastos' -> 1 ->> 'detalle') <> 'Peaje Zárate' then raise exception 'FALLA 3: %', d -> 'gastos'; end if;
  -- La moneda de sus propios tickets sí la ve; la de los autos (precios), no
  if d::text ~* 'precio|saldo|cobr|pago|dni|base64|revision|observ|cotizacion' or (d -> 'autos')::text ~* 'moneda' then raise exception 'FALLA 3: el chofer ve datos que no son suyos: %', d; end if;
  if public.chofer_por_link(repeat('0', 64)) is not null then raise exception 'FALLA 3: un link inventado abre algo'; end if;
  raise notice 'OK 3: el chofer ve sus gastos (sin la foto ni la revisión) y los autos, sin precios; un link inventado no abre nada';
end $$;

-- 4. Validaciones
do $$ declare tok text := (select token from t where cual = 'v12'); begin
  perform pg_temp.espera_error(format($q$ select public.registrar_gasto_link(%L, gen_random_uuid(), 'nafta', date '2026-11-25', 1000, null, null, null, null) $q$, tok), 'Elegí el tipo de gasto', '4a');
  perform pg_temp.espera_error(format($q$ select public.registrar_gasto_link(%L, gen_random_uuid(), 'peaje', date '2026-11-25', 0, null, null, null, null) $q$, tok), 'Escribí el monto', '4b');
  perform pg_temp.espera_error(format($q$ select public.registrar_gasto_link(%L, gen_random_uuid(), 'peaje', date '2026-11-26', 1000, null, null, null, null) $q$, tok), 'La fecha del gasto no puede ser futura', '4c');
  perform pg_temp.espera_error(format($q$ select public.registrar_gasto_link(%L, gen_random_uuid(), 'peaje', date '2026-10-01', 1000, null, null, null, null) $q$, tok), 'La fecha del gasto es muy anterior', '4d');
  perform pg_temp.espera_error(format($q$ select public.registrar_gasto_link(%L, gen_random_uuid(), 'peaje', date '2026-11-25', 1000, 30, null, null, null) $q$, tok), 'Litros y kilómetros van solo con combustible', '4e');
  perform pg_temp.espera_error(format($q$ select public.registrar_gasto_link(%L, gen_random_uuid(), 'combustible', date '2026-11-25', 1000, 5000, null, null, null) $q$, tok), 'Revisá los litros', '4f');
  perform pg_temp.espera_error(format($q$ select public.registrar_gasto_link(%L, gen_random_uuid(), 'otro', date '2026-11-25', 1000, null, null, '  ', null) $q$, tok), 'Contá en una línea', '4g');
  perform pg_temp.espera_error(format($q$ select public.registrar_gasto_link(%L, gen_random_uuid(), 'peaje', date '2026-11-25', 1000, null, null, null, (select foto_png from r)) $q$, tok), 'La foto del ticket no se pudo leer', '4h');
  perform pg_temp.espera_error(format($q$ select public.registrar_gasto_link(%L, gen_random_uuid(), 'peaje', date '2026-11-25', 1000, null, null, null, 'data:image/jpeg;base64,/9j/' || repeat('A', 400000)) $q$, tok), 'La foto del ticket no se pudo leer', '4i');
  perform pg_temp.espera_error(format($q$ select public.registrar_gasto_link(%L, gen_random_uuid(), 'peaje', date '2026-11-25', 200000000000, null, null, null, null) $q$, tok), 'El monto es demasiado grande', '4j');
  perform pg_temp.espera_error(format($q$ select public.registrar_gasto_link(%L, gen_random_uuid(), 'otro', date '2026-11-25', 1000, null, null, 'Lavado' || chr(7), null) $q$, tok), 'new row for relation "gastos" violates check constraint', '4k');
  perform pg_temp.espera_error($q$ select public.registrar_gasto_link('cualquiera', gen_random_uuid(), 'peaje', date '2026-11-25', 1000, null, null, null, null) $q$, 'El link del viaje venció o fue anulado', '4l');
  raise notice 'OK 4: tipo inválido, sin monto, fecha futura o muy vieja, litros en un peaje o absurdos, "otro" sin detalle, foto que no es JPEG o gigante, monto absurdo, caracteres raros o link inventado: no se guarda';
end $$;

-- 5. Posible duplicado: avisa y no guarda, salvo que se confirme
do $$ declare tok text := (select token from t where cual = 'v12'); d jsonb; begin
  d := public.registrar_gasto_link(tok, 'eeeeeeee-0000-4000-8000-000000000003', 'peaje', date '2026-11-24', 450000, null, null, null, null);
  if (d ->> 'duplicado')::boolean is not true then raise exception 'FALLA 5: %', d; end if;
  if exists (select 1 from public.chofer_por_link(tok) x, jsonb_array_elements(x -> 'gastos') g where g ->> 'id' = 'eeeeeeee-0000-4000-8000-000000000003') then
    raise exception 'FALLA 5: lo guardó igual';
  end if;
  d := public.registrar_gasto_link(tok, 'eeeeeeee-0000-4000-8000-000000000003', 'peaje', date '2026-11-24', 450000, null, null, null, null, true);
  if d ->> 'id' is null then raise exception 'FALLA 5: confirmado %', d; end if;
  raise notice 'OK 5: mismo tipo, día y monto avisa "posible duplicado"; confirmado, se guarda';
end $$;

-- 6. El chofer anula un gasto pendiente (y no uno que la oficina ya revisó)
do $$ begin
  perform public.anular_gasto_link((select token from t where cual = 'v12'), 'eeeeeeee-0000-4000-8000-000000000003');
  if jsonb_array_length(public.chofer_por_link((select token from t where cual = 'v12')) -> 'gastos') <> 2 then raise exception 'FALLA 6'; end if;
  raise notice 'OK 6: el chofer anula un gasto que cargó por error y deja de verlo';
end $$;

-- 7. El link no ve ni toca tablas: todo pasa por las funciones
do $$ begin
  perform pg_temp.espera_error('select count(*) from public.gastos', 'permission denied', '7a');
  perform pg_temp.espera_error('select count(*) from public.gastos_fotos', 'permission denied', '7b');
  perform pg_temp.espera_error('select public.gastos_lista()', 'permission denied', '7e');
  perform pg_temp.espera_error($q$ select public.registrar_gasto((select v12 from r), gen_random_uuid(), 'peaje', date '2026-11-25', 1000, null, null, null, null) $q$, 'permission denied', '7c');
  perform pg_temp.espera_error($q$ select public.registrar_gasto_interno((select v12 from r), gen_random_uuid(), 'peaje', date '2026-11-25', 1000, null, null, null, null, false, null, null, 'ARS') $q$, 'permission denied', '7d');
  raise notice 'OK 7: sin sesión no se leen las tablas de gastos ni se usan las funciones de la oficina';
end $$;

-- 8. La oficina (administrativo) ve los gastos con unidad y chofer del viaje, carga uno y revisa
reset role;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000005';
do $$ declare d jsonb; begin
  if (select count(*) from public.gastos where anulado_en is null) <> 2 then raise exception 'FALLA 8: ve % gastos', (select count(*) from public.gastos where anulado_en is null); end if;
  if (select count(*) from public.gastos_fotos) <> 1 then raise exception 'FALLA 8: fotos'; end if;
  if exists (select 1 from public.gastos g join public.viajes v on v.id = g.viaje_id
             where g.unidad_id is distinct from v.unidad_id or g.chofer_id is distinct from v.chofer_id) then
    raise exception 'FALLA 8: unidad o chofer del viaje';
  end if;
  d := public.registrar_gasto((select v12 from r), 'eeeeeeee-0000-4000-8000-000000000004', 'viatico', date '2026-11-25', 2500000, null, null, 'Almuerzo', null);
  if d ->> 'id' is null then raise exception 'FALLA 8: %', d; end if;
  if (select registrado_por from public.gastos where id = 'eeeeeeee-0000-4000-8000-000000000004') <> 'aaaaaaaa-0000-4000-8000-000000000005' then
    raise exception 'FALLA 8: quién lo cargó';
  end if;
  perform public.revisar_gasto('eeeeeeee-0000-4000-8000-000000000001', 'aprobado');
  perform pg_temp.espera_error($q$ select public.revisar_gasto('eeeeeeee-0000-4000-8000-000000000002', 'observado', ' ') $q$, 'Escribí qué hay que revisar', '8a');
  perform public.revisar_gasto('eeeeeeee-0000-4000-8000-000000000002', 'observado', 'Falta el ticket');
  if (select revision || '/' || revision_nota from public.gastos where id = 'eeeeeeee-0000-4000-8000-000000000002') <> 'observado/Falta el ticket' then
    raise exception 'FALLA 8: revisión';
  end if;
  d := public.gastos_lista(p_viaje_id => (select v12 from r));
  if jsonb_array_length(d) <> 3 or (d -> 0 ->> 'viaje_numero')::int <> 12 or d -> 0 ->> 'unidad' <> 'Mosquito 2'
     or (select count(*) from jsonb_array_elements(d) x where x ->> 'cargado_por' = 'Admin') <> 1
     or (select count(*) from jsonb_array_elements(d) x where x ->> 'cargado_por' = 'Chofer (link)') <> 2 then
    raise exception 'FALLA 8: lista %', d;
  end if;
  if jsonb_array_length(public.gastos_lista(p_tipo => 'peaje')) <> 1 or jsonb_array_length(public.gastos_lista(p_anulados => true)) <> 4
     or jsonb_array_length(public.gastos_lista(p_desde => date '2026-11-25')) <> 2 or d::text like '%base64%' then
    raise exception 'FALLA 8: filtros';
  end if;
  raise notice 'OK 8: la oficina ve los gastos (con la unidad y el chofer del viaje), carga un viático, aprueba y observa con nota';
end $$;

-- 9. Un gasto revisado ya no lo anula el chofer
reset role;
set role anon;
set request.jwt.claim.sub = '';
do $$ begin
  perform pg_temp.espera_error(format($q$ select public.anular_gasto_link(%L, 'eeeeeeee-0000-4000-8000-000000000001') $q$, (select token from t where cual = 'v12')), 'Ese gasto ya lo revisó la oficina', '9a');
  -- Ni un gasto de la oficina (no lo cargó con su link)
  perform pg_temp.espera_error(format($q$ select public.anular_gasto_link(%L, 'eeeeeeee-0000-4000-8000-000000000004') $q$, (select token from t where cual = 'v12')), 'Ese gasto ya lo revisó la oficina', '9b');
  if (select count(*) from jsonb_array_elements(public.chofer_por_link((select token from t where cual = 'v12')) -> 'gastos')) <> 2 then
    raise exception 'FALLA 9: el chofer ve gastos de la oficina';
  end if;
  raise notice 'OK 9: el chofer no anula un gasto revisado ni uno de la oficina, y solo ve los que cargó él';
end $$;

-- 10. La oficina anula con motivo; nada se borra y todo queda en auditoría
reset role;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ begin
  perform pg_temp.espera_error($q$ select public.anular_gasto('eeeeeeee-0000-4000-8000-000000000004', '') $q$, 'Escribí el motivo', '10a');
  perform public.anular_gasto('eeeeeeee-0000-4000-8000-000000000004', 'Cargado dos veces');
  perform pg_temp.espera_error($q$ select public.revisar_gasto('eeeeeeee-0000-4000-8000-000000000004', 'aprobado') $q$, 'No se encontró el gasto (o está anulado)', '10b');
  perform pg_temp.espera_error($q$ select public.anular_gasto('eeeeeeee-0000-4000-8000-000000000004', 'Otra vez') $q$, 'No se encontró el gasto (o ya estaba anulado)', '10c');
  perform pg_temp.espera_error($q$ delete from public.gastos $q$, 'permission denied', '10d');
  perform pg_temp.espera_error($q$ update public.gastos set monto_centavos = 1 $q$, 'permission denied', '10e');
  raise notice 'OK 10: la oficina anula con motivo, no revisa un anulado, no anula dos veces y nadie borra ni edita a mano';
end $$;
reset role;
do $$ begin
  if (select count(*) from public.gastos) <> 4 then raise exception 'FALLA 10: se borró algo'; end if;
  if (select count(*) from public.auditoria where tabla = 'gastos') < 7 then
    raise exception 'FALLA 10: auditoría (%)', (select count(*) from public.auditoria where tabla = 'gastos');
  end if;
  if exists (select 1 from public.auditoria where tabla = 'gastos' and (despues::text like '%base64%')) then raise exception 'FALLA 10: la foto en auditoría'; end if;
  raise notice 'OK 10b: los 4 gastos siguen en la base y cada cambio quedó en auditoría (sin la foto)';
end $$;

-- 11. Aislamiento: la otra empresa no ve ni toca los gastos de Rovirosa (ids reales)
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ begin
  if (select count(*) from public.gastos) <> 0 or (select count(*) from public.gastos_fotos) <> 0
     or jsonb_array_length(public.gastos_lista(p_anulados => true)) <> 0 then raise exception 'FALLA 11: ve gastos ajenos'; end if;
  perform pg_temp.espera_error($q$ select public.registrar_gasto((select v12 from r), gen_random_uuid(), 'peaje', date '2026-11-25', 1000, null, null, null, null) $q$, 'No se encontró el viaje', '11a');
  perform pg_temp.espera_error($q$ select public.revisar_gasto('eeeeeeee-0000-4000-8000-000000000002', 'aprobado') $q$, 'No se encontró el gasto', '11b');
  perform pg_temp.espera_error($q$ select public.anular_gasto('eeeeeeee-0000-4000-8000-000000000002', 'Me lo quiero borrar') $q$, 'No se encontró el gasto', '11c');
  -- Reusar el id de un gasto ajeno en su propio viaje no devuelve nada ajeno
  perform pg_temp.espera_error($q$ select public.registrar_gasto((select votra from r), 'eeeeeeee-0000-4000-8000-000000000001', 'peaje', date '2026-11-25', 1000, null, null, null, null) $q$, 'No se pudo guardar el gasto', '11d');
  perform public.registrar_gasto((select votra from r), gen_random_uuid(), 'peaje', date '2026-11-25', 1000, null, null, null, null);
  if (select count(*) from public.gastos) <> 1 then raise exception 'FALLA 11: su propio gasto'; end if;
  raise notice 'OK 11: otra empresa no ve, carga, revisa ni anula gastos de Rovirosa (ni reusando su id), y sí carga los suyos';
end $$;

-- 12. Un usuario con rol chofer (sin permiso de edición) no ve ni carga gastos desde la app
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000002';
do $$ begin
  if (select count(*) from public.gastos) <> 0 then raise exception 'FALLA 12: ve gastos'; end if;
  perform pg_temp.espera_error($q$ select public.registrar_gasto((select v12 from r), gen_random_uuid(), 'peaje', date '2026-11-25', 1000, null, null, null, null) $q$, 'No tenés permiso', '12a');
  raise notice 'OK 12: el rol chofer no ve ni carga gastos desde la app';
end $$;

-- 12b. Tope del link público: 30 gastos por día
reset role;
insert into public.gastos (id, empresa_id, viaje_id, tipo, fecha, monto_centavos, link_id)
select gen_random_uuid(), '00000000-0000-4000-8000-000000000001', (select v12 from r), 'peaje', date '2026-11-25', 1000 + n,
       (select id from public.links_entrega where token = (select token from t where cual = 'v12'))
from generate_series(1, 27) n;
set role anon;
set request.jwt.claim.sub = '';
do $$ begin
  perform pg_temp.espera_error(format($q$ select public.registrar_gasto_link(%L, gen_random_uuid(), 'peaje', date '2026-11-25', 99, null, null, null, null) $q$, (select token from t where cual = 'v12')), 'Llegaste al máximo de gastos con este link', '12b');
  raise notice 'OK 12b: un link no carga más de 30 gastos por día (si se filtra, no llena la base)';
end $$;
reset role;
-- (solo en la prueba: se sacan los 27 de relleno para seguir)
delete from public.gastos where monto_centavos between 1001 and 1027 and tipo = 'peaje';

-- 13. El link sirve para gastos después de la entrega, pero no con el viaje cerrado ni anulado
reset role;
update public.viajes set estado = 'entregado' where id = (select v12 from r);
set role anon;
set request.jwt.claim.sub = '';
do $$ declare d jsonb; begin
  d := public.chofer_por_link((select token from t where cual = 'v12'));
  if d is null or d -> 'autos' <> 'null'::jsonb or jsonb_array_length(d -> 'gastos') <> 2 then raise exception 'FALLA 13: %', d; end if;
  perform public.registrar_gasto_link((select token from t where cual = 'v12'), gen_random_uuid(), 'combustible', date '2026-11-25', 9000000, 100, null, null, null);
  raise notice 'OK 13: con el viaje entregado, el chofer sigue cargando gastos de la vuelta (sin ver direcciones)';
end $$;
reset role;
update public.viajes set estado = 'cerrado' where id = (select v12 from r);
set role anon;
do $$ begin
  if public.chofer_por_link((select token from t where cual = 'v12')) is not null then raise exception 'FALLA 13b: cerrado abre'; end if;
  perform pg_temp.espera_error(format($q$ select public.registrar_gasto_link(%L, gen_random_uuid(), 'peaje', date '2026-11-25', 1000, null, null, null, null) $q$, (select token from t where cual = 'v12')), 'El link del viaje venció o fue anulado', '13c');
  raise notice 'OK 13b: con el viaje cerrado, el link ya no abre ni carga gastos';
end $$;
reset role;
