-- Pruebas de fechas de entrega reales y del estado «Reprogramado» (20270111000000_fechas_de_entrega.sql).
-- Base con: stub_supabase.sql → stub_storage.sql → migraciones → seed.sql → reloj fijo (hoy = 25/11/2026).
\set ON_ERROR_STOP 1

insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com') on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno')
on conflict do nothing;
update public.empresas set fotos_obligatorias = false where id = '00000000-0000-4000-8000-000000000001';

-- Tres viajes de la empresa demo, cada uno con un auto de Concesionaria Norte:
--   f1: programado, sale el 30/11 (futuro)      f2: en viaje, salió el 24/11 (pasado)
--   f3: programado, sale el 28/11 (para reprogramar)   f4: programado, para editar desde la app
insert into public.viajes (id, empresa_id, fecha_salida, fecha_llegada_estimada, origen, destino, estado) values
  ('ffffffff-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', '2026-11-30', '2026-12-02', 'Buenos Aires', 'Córdoba', 'programado'),
  ('ffffffff-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', '2026-11-24', '2026-11-26', 'Buenos Aires', 'Rosario', 'en_viaje'),
  ('ffffffff-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '2026-11-28', '2026-11-29', 'Buenos Aires', 'Mendoza', 'programado'),
  ('ffffffff-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000001', '2026-12-10', '2026-12-11', 'Buenos Aires', 'Neuquén', 'programado');
insert into public.items_viaje (id, empresa_id, viaje_id, cliente_id, precio_centavos)
select ('ffffffff-0000-4000-8000-00000000001' || n)::uuid, '00000000-0000-4000-8000-000000000001',
       ('ffffffff-0000-4000-8000-00000000000' || n)::uuid,
       (select id from public.clientes where nombre like 'Concesionaria Norte%'), 50000000
from generate_series(1, 3) n;
-- Entrega 1b: para entregar, cada auto necesita ficha con patente o N.º de chasis (lo que pasa
-- sin identificar se prueba en pruebas_identificacion_obligatoria.sql).
insert into public.vehiculos (id, empresa_id, cliente_id, marca, modelo)
select md5('auto' || i.id::text)::uuid, i.empresa_id, i.cliente_id, 'Auto', 'de prueba'
from public.items_viaje i where i.vehiculo_id is null on conflict do nothing;
update public.items_viaje set vehiculo_id = md5('auto' || id::text)::uuid where vehiculo_id is null;
update public.vehiculos set vin = upper(left(md5(id::text), 12)) where dominio is null and vin is null;

create temp table r as select 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADwCAYAAADcthp2AAACRUlEQVR42u3BMQEAAADCoPVPbQwfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgay2gAAWZOb6AAAAAASUVORK5CYII='::text as firma;
grant select on r to authenticated;

set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';

-- 1. Entregar con firma ANTES de la fecha de salida: todo queda con la fecha de hoy
do $$ declare d jsonb; begin
  d := public.registrar_constancia('ffffffff-0000-4000-8000-000000000001', array['ffffffff-0000-4000-8000-000000000011'::uuid],
                                   'Receptor Prueba', '30111222', null, (select firma from r));
  if (select fecha from public.constancias where numero = (d ->> 'numero')::bigint
        and viaje_id = 'ffffffff-0000-4000-8000-000000000001') <> date '2026-11-25' then
    raise exception 'FALLA 1: la constancia no tiene la fecha de hoy';
  end if;
  if (select fecha_entrega from public.items_viaje where id = 'ffffffff-0000-4000-8000-000000000011') <> date '2026-11-25' then
    raise exception 'FALLA 1: el auto no quedó entregado hoy';
  end if;
  if (select fecha_salida from public.viajes where id = 'ffffffff-0000-4000-8000-000000000001') <> date '2026-11-25' then
    raise exception 'FALLA 1: la salida no se corrigió a hoy';
  end if;
  if d ->> 'estado_viaje' <> 'entregado' then raise exception 'FALLA 1: estado %', d ->> 'estado_viaje'; end if;
  raise notice 'OK 1: entregar antes de la salida usa la fecha de hoy y corrige la salida a hoy';
end $$;

-- 2. Entregar un viaje que ya salió: la salida no se toca
do $$ declare d jsonb; begin
  d := public.registrar_constancia('ffffffff-0000-4000-8000-000000000002', array['ffffffff-0000-4000-8000-000000000012'::uuid],
                                   'Receptor Prueba', '30111222', null, (select firma from r));
  if (select fecha_salida from public.viajes where id = 'ffffffff-0000-4000-8000-000000000002') <> date '2026-11-24'
     or (select fecha_entrega from public.items_viaje where id = 'ffffffff-0000-4000-8000-000000000012') <> date '2026-11-25' then
    raise exception 'FALLA 2: cambió la salida o la entrega no es de hoy';
  end if;
  raise notice 'OK 2: si el viaje ya salió, la salida queda como estaba y la entrega es de hoy';
end $$;

-- 3. Cambiar la fecha de un viaje programado lo deja «Reprogramado»; otros cambios no
reset role;
do $$ begin
  update public.viajes set notas = 'otra nota' where id = 'ffffffff-0000-4000-8000-000000000003';
  if (select estado from public.viajes where id = 'ffffffff-0000-4000-8000-000000000003') <> 'programado' then
    raise exception 'FALLA 3: cambiar una nota lo reprogramó';
  end if;
  update public.viajes set fecha_salida = '2026-11-28' where id = 'ffffffff-0000-4000-8000-000000000003';
  if (select estado from public.viajes where id = 'ffffffff-0000-4000-8000-000000000003') <> 'programado' then
    raise exception 'FALLA 3: guardar la misma fecha lo reprogramó';
  end if;
  update public.viajes set fecha_salida = '2026-11-29' where id = 'ffffffff-0000-4000-8000-000000000003';
  if (select estado from public.viajes where id = 'ffffffff-0000-4000-8000-000000000003') <> 'reprogramado' then
    raise exception 'FALLA 3: cambiar la fecha no lo reprogramó';
  end if;
  update public.viajes set fecha_salida = '2026-11-28' where id = 'ffffffff-0000-4000-8000-000000000003';
  if (select estado from public.viajes where id = 'ffffffff-0000-4000-8000-000000000003') <> 'reprogramado' then
    raise exception 'FALLA 3: reprogramar dos veces lo sacó de reprogramado';
  end if;
  raise notice 'OK 3: solo cambiar la fecha de un viaje programado lo pasa a reprogramado';
end $$;

-- 3b. La excepción de la salida es solo para adelantarla a hoy en un viaje en curso
do $$ declare v uuid; begin
  insert into public.viajes (empresa_id, fecha_salida, fecha_llegada_estimada, origen, destino, estado)
  values ('00000000-0000-4000-8000-000000000001', '2026-12-01', '2026-12-03', 'Buenos Aires', 'Salta', 'en_viaje') returning id into v;
  begin
    update public.viajes set fecha_salida = '2026-11-26' where id = v;
    raise exception 'FALLA 3b: dejó mover la salida de un viaje en curso a otro día';
  exception when others then if sqlerrm like 'FALLA%' then raise; end if; end;
  begin
    update public.viajes set fecha_salida = public.hoy_ar(), destino = 'Jujuy' where id = v;
    raise exception 'FALLA 3b: dejó cambiar el destino junto con la salida';
  exception when others then if sqlerrm like 'FALLA%' then raise; end if; end;
  begin
    update public.viajes set fecha_salida = public.hoy_ar() where id = v;
    raise exception 'FALLA 3b: dejó adelantar la salida con un update directo, sin entregar';
  exception when others then if sqlerrm like 'FALLA%' then raise; end if; end;
  if (select fecha_salida from public.viajes where id = v) <> date '2026-12-01' then raise exception 'FALLA 3b: cambió la salida'; end if;
  raise notice 'OK 3b: en un viaje en curso la salida no se puede mover a mano (ni siquiera a hoy)';
end $$;

-- 4. Desde la app (editar_viaje, como el dueño) también queda reprogramado y en la auditoría
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000001';
do $$ declare v uuid := 'ffffffff-0000-4000-8000-000000000004'; begin
  perform public.editar_viaje(v, public.version_viaje(v),
                              jsonb_build_object('viaje', jsonb_build_object('fecha_salida', '2026-12-20', 'fecha_llegada', '2026-12-22')));
  if (select estado from public.viajes where id = v) <> 'reprogramado' then
    raise exception 'FALLA 4: editar la fecha desde la app no lo reprogramó';
  end if;
  raise notice 'OK 4: editar la fecha desde la app lo deja reprogramado';
end $$;

-- 5. La salida corregida por la entrega queda en la auditoría con su motivo
reset role;
do $$ begin
  if not exists (select 1 from public.auditoria where tabla = 'viajes' and registro_id = 'ffffffff-0000-4000-8000-000000000001'
                 and (antes ->> 'fecha_salida') = '2026-11-30' and (despues ->> 'fecha_salida') = '2026-11-25'
                 and motivo like 'Entrega con firma antes de la salida%') then
    raise exception 'FALLA 5: el cambio de salida no quedó en la auditoría con motivo';
  end if;
  if exists (select 1 from public.auditoria where tabla = 'constancias' and motivo like 'Entrega con firma antes%') then
    raise exception 'FALLA 5: el motivo se pegó a otros cambios de la entrega';
  end if;
  raise notice 'OK 5: el cambio de salida queda en la auditoría con su motivo (y solo ese cambio)';
end $$;

-- 6. Otra empresa y el link sin sesión no pueden tocar la salida ni reprogramar (ids reales)
insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa.com') on conflict do nothing;
insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista') on conflict do nothing;
insert into public.perfiles (user_id, empresa_id, nombre, rol) values
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno') on conflict do nothing;
insert into public.viajes (id, empresa_id, fecha_salida, fecha_llegada_estimada, origen, destino, estado) values
  ('ffffffff-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', '2026-12-05', '2026-12-06', 'Buenos Aires', 'Tandil', 'programado');
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000003';
do $$ declare n int; begin
  update public.viajes set fecha_salida = '2026-12-04' where id = 'ffffffff-0000-4000-8000-000000000005';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALLA 6: otra empresa cambió la fecha de un viaje ajeno'; end if;
end $$;
reset role;
set role anon;
set request.jwt.claim.sub = '';
do $$ begin
  begin
    update public.viajes set fecha_salida = '2026-12-04' where id = 'ffffffff-0000-4000-8000-000000000005';
    raise exception 'FALLA 6: sin sesión pudo cambiar un viaje';
  exception when others then if sqlerrm like 'FALLA%' then raise; end if; end;
end $$;
reset role;
do $$ begin
  if (select (estado, fecha_salida) from public.viajes where id = 'ffffffff-0000-4000-8000-000000000005')
     is distinct from ('programado'::text, date '2026-12-05') then
    raise exception 'FALLA 6: el viaje cambió';
  end if;
  raise notice 'OK 6: otra empresa (id real) y el link sin sesión no pueden cambiar la fecha ni reprogramar';
end $$;
