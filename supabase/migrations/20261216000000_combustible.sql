-- =============================================================================
-- TrakRoad · Combustible esperado contra real (gastos, entrega B)
--   1. Consumo esperado, cargado por el dueño:
--      - por ruta y unidad (tarifas_consumo.litros_esperados, ida y vuelta), lo más preciso;
--      - por unidad (unidades.litros_cada_100km), de respaldo para viajes sin ruta.
--      Vacío = "no lo sé": la app no inventa un número.
--   2. Umbrales del semáforo por empresa (empresas.combustible_amarillo / _rojo, en %).
--   3. guardar_consumo: guarda todo lo anterior de una vez (solo el dueño).
--   4. combustible_viajes: por viaje, los datos para comparar (lo esperado, los litros
--      cargados con tickets y las cargas sin litros). La cuenta la hace la app.
--   5. gastos_lista suma unidad_id y chofer_id (para el resumen por unidad y por chofer).
-- Se puede volver a correr sin error.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1 y 2. Columnas
-- -----------------------------------------------------------------------------
alter table public.unidades add column if not exists litros_cada_100km numeric(5, 1);
alter table public.empresas add column if not exists combustible_amarillo smallint not null default 10;
alter table public.empresas add column if not exists combustible_rojo smallint not null default 20;
-- En tarifas_consumo, vacío (null) = todavía no se sabe cuánto gasta esa unidad en esa ruta
alter table public.tarifas_consumo alter column litros_esperados drop not null;

do $$
begin
  alter table public.unidades add constraint unidades_litros_cada_100km_check
    check (litros_cada_100km > 0 and litros_cada_100km <= 200);
exception when duplicate_object then null;
end;
$$;
do $$
begin
  alter table public.empresas add constraint empresas_combustible_umbrales_check
    check (combustible_amarillo between 1 and 100 and combustible_rojo between 2 and 200 and combustible_rojo > combustible_amarillo);
exception when duplicate_object then null;
end;
$$;
do $$
begin
  alter table public.tarifas_consumo add constraint tarifas_consumo_litros_maximo_check
    check (litros_esperados <= 10000);
exception when duplicate_object then null;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Guardar el consumo esperado y los umbrales (solo el dueño)
--   p_unidades: [{"unidad_id": "...", "litros_cada_100km": 35.5 | null}]
--   p_rutas:    [{"tarifa_id": "...", "unidad_id": "...", "litros": 462 | null}]
-- -----------------------------------------------------------------------------
create or replace function public.guardar_consumo(p_unidades jsonb, p_rutas jsonb, p_amarillo int, p_rojo int)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  e jsonb;
  v_litros numeric;
begin
  if public.mi_rol() is distinct from 'dueno' then
    raise exception 'Solo el dueño puede cambiar la configuración' using errcode = '42501';
  end if;
  if coalesce(jsonb_typeof(p_unidades), 'array') <> 'array' or coalesce(jsonb_typeof(p_rutas), 'array') <> 'array'
     or jsonb_array_length(coalesce(p_unidades, '[]')) > 200 or jsonb_array_length(coalesce(p_rutas, '[]')) > 3000 then
    raise exception 'Datos de consumo inválidos' using errcode = '22023';
  end if;
  if p_amarillo is null or p_rojo is null or p_amarillo not between 1 and 100 or p_rojo not between 2 and 200 then
    raise exception 'Revisá los porcentajes del semáforo' using errcode = '22023';
  end if;
  if p_rojo <= p_amarillo then
    raise exception 'El rojo tiene que ser un porcentaje mayor que el amarillo' using errcode = '22023';
  end if;

  update public.empresas set combustible_amarillo = p_amarillo, combustible_rojo = p_rojo
  where id = public.mi_empresa();

  for e in select * from jsonb_array_elements(coalesce(p_unidades, '[]')) loop
    v_litros := nullif(e ->> 'litros_cada_100km', '')::numeric;
    if v_litros is not null and (v_litros <= 0 or v_litros > 200) then
      raise exception 'Revisá los litros cada 100 km (entre 1 y 200)' using errcode = '22023';
    end if;
    update public.unidades set litros_cada_100km = round(v_litros, 1)
    where id = (e ->> 'unidad_id')::uuid and empresa_id = public.mi_empresa();
    if not found then
      raise exception 'No se encontró la unidad' using errcode = 'P0002';
    end if;
  end loop;

  for e in select * from jsonb_array_elements(coalesce(p_rutas, '[]')) loop
    v_litros := nullif(e ->> 'litros', '')::numeric;
    if v_litros is not null and (v_litros <= 0 or v_litros > 10000) then
      raise exception 'Revisá los litros de la ruta (más que cero)' using errcode = '22023';
    end if;
    -- La tarifa y la unidad tienen que ser de la empresa (además lo controla blindar_consumo)
    if not exists (select 1 from public.tarifas where id = (e ->> 'tarifa_id')::uuid and empresa_id = public.mi_empresa())
       or not exists (select 1 from public.unidades where id = (e ->> 'unidad_id')::uuid and empresa_id = public.mi_empresa()) then
      raise exception 'No se encontró la ruta o la unidad' using errcode = 'P0002';
    end if;
    insert into public.tarifas_consumo (tarifa_id, unidad_id, empresa_id, litros_esperados)
    values ((e ->> 'tarifa_id')::uuid, (e ->> 'unidad_id')::uuid, public.mi_empresa(), round(v_litros, 1))
    on conflict (tarifa_id, unidad_id) do update set litros_esperados = excluded.litros_esperados
      where tarifas_consumo.litros_esperados is distinct from excluded.litros_esperados;
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Combustible por viaje: lo esperado y lo cargado
--   Security invoker: RLS decide (solo la propia empresa; los gastos, dueño y administración).
--   Un chofer con usuario no ve gastos: para no mostrarle "0 litros" se devuelve vacío.
-- -----------------------------------------------------------------------------
create or replace function public.combustible_viajes(p_desde date default null, p_hasta date default null, p_viaje_id uuid default null)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select case when not public.puedo_editar() then '[]'::jsonb else (
    select coalesce(jsonb_agg(jsonb_build_object(
             'viaje_id', v.id, 'numero', v.numero, 'fecha_salida', v.fecha_salida, 'estado', v.estado,
             'origen', v.origen, 'destino', v.destino,
             'unidad_id', v.unidad_id, 'unidad', u.nombre, 'chofer_id', v.chofer_id, 'chofer', c.nombre,
             'tarifa_km', t.km, 'km_salida', v.km_salida, 'km_regreso', v.km_regreso,
             'litros_ruta', tc.litros_esperados, 'litros_cada_100km', u.litros_cada_100km,
             'litros_cargados', coalesce(g.litros, 0), 'pesos_combustible', coalesce(g.pesos, 0),
             'cargas', coalesce(g.cargas, 0), 'cargas_sin_litros', coalesce(g.sin_litros, 0))
           order by v.fecha_salida desc, v.numero desc), '[]'::jsonb)
    from public.viajes v
    left join public.unidades u on u.id = v.unidad_id
    left join public.choferes c on c.id = v.chofer_id
    left join public.tarifas t on t.id = v.tarifa_id
    left join public.tarifas_consumo tc on tc.tarifa_id = v.tarifa_id and tc.unidad_id = v.unidad_id
    left join lateral (
      select sum(x.litros) as litros, sum(x.monto_centavos) as pesos, count(*) as cargas,
             count(*) filter (where x.litros is null) as sin_litros
      from public.gastos x
      where x.viaje_id = v.id and x.tipo = 'combustible' and x.anulado_en is null
    ) g on true
    where v.estado <> 'cancelado'
      and (p_viaje_id is null or v.id = p_viaje_id)
      and (p_desde is null or v.fecha_salida >= p_desde)
      and (p_hasta is null or v.fecha_salida <= p_hasta)
  ) end
$$;

-- -----------------------------------------------------------------------------
-- 5. gastos_lista con unidad_id y chofer_id (misma firma que en 20261215000000_gastos.sql)
-- -----------------------------------------------------------------------------
create or replace function public.gastos_lista(
  p_desde date default null, p_hasta date default null, p_viaje_id uuid default null,
  p_unidad_id uuid default null, p_chofer_id uuid default null, p_tipo text default null,
  p_revision text default null, p_anulados boolean default false)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', g.id, 'viaje_id', g.viaje_id, 'viaje_numero', v.numero, 'origen', v.origen, 'destino', v.destino,
           'unidad_id', g.unidad_id, 'unidad', u.nombre, 'chofer_id', g.chofer_id, 'chofer', c.nombre,
           'tipo', g.tipo, 'fecha', g.fecha,
           'monto_centavos', g.monto_centavos, 'litros', g.litros, 'km_tablero', g.km_tablero, 'detalle', g.detalle,
           'con_foto', exists (select 1 from public.gastos_fotos f where f.gasto_id = g.id),
           'cargado_por', case when g.link_id is not null then 'Chofer (link)'
                               else coalesce((select p.nombre from public.perfiles p where p.user_id = g.registrado_por), 'Oficina') end,
           'revision', g.revision, 'revision_nota', g.revision_nota,
           'anulado_en', g.anulado_en, 'anulado_motivo', g.anulado_motivo, 'creado_en', g.creado_en)
         order by g.fecha desc, g.creado_en desc), '[]'::jsonb)
  from public.gastos g
  join public.viajes v on v.id = g.viaje_id
  left join public.unidades u on u.id = g.unidad_id
  left join public.choferes c on c.id = g.chofer_id
  where (p_desde is null or g.fecha >= p_desde)
    and (p_hasta is null or g.fecha <= p_hasta)
    and (p_viaje_id is null or g.viaje_id = p_viaje_id)
    and (p_unidad_id is null or g.unidad_id = p_unidad_id)
    and (p_chofer_id is null or g.chofer_id = p_chofer_id)
    and (p_tipo is null or g.tipo = p_tipo)
    and (p_revision is null or (g.revision = p_revision and g.anulado_en is null))
    and (p_anulados or g.anulado_en is null)
$$;

-- -----------------------------------------------------------------------------
-- Permisos
-- -----------------------------------------------------------------------------
revoke execute on function public.guardar_consumo(jsonb, jsonb, int, int) from public, anon;
grant  execute on function public.guardar_consumo(jsonb, jsonb, int, int) to authenticated;
revoke execute on function public.combustible_viajes(date, date, uuid) from public, anon;
grant  execute on function public.combustible_viajes(date, date, uuid) to authenticated;
revoke execute on function public.gastos_lista(date, date, uuid, uuid, uuid, text, text, boolean) from public, anon;
grant  execute on function public.gastos_lista(date, date, uuid, uuid, uuid, text, text, boolean) to authenticated;
