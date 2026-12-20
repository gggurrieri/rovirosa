-- =============================================================================
-- Quién ve la ganancia y los márgenes
-- =============================================================================
-- La especificación dice que el administrativo ve todo menos configuración y márgenes,
-- pero ganancia_viajes() solo pedía puedo_editar() (dueño o administrativo).
--
--   1. empresas.admin_ve_ganancia: lo prende el dueño. Viene apagado.
--   2. veo_ganancia(): dueño siempre; administrativo solo si su empresa lo prendió.
--   3. ganancia_viajes() devuelve [] a quien no ve la ganancia (el bloqueo es de la base,
--      no de la pantalla).
--   4. guardar_admin_ve_ganancia(): solo el dueño. El cambio queda en auditoría por el
--      trigger trg_aud_empresas.
--
-- Precios, gastos, mantenimientos y costos fijos los sigue viendo el administrativo
-- (los carga él). Lo que se oculta es el número armado: ganancia y margen.
-- =============================================================================

alter table public.empresas add column if not exists admin_ve_ganancia boolean not null default false;

-- -----------------------------------------------------------------------------
-- 1. ¿Este usuario ve la ganancia?
-- -----------------------------------------------------------------------------
create or replace function public.veo_ganancia()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case public.mi_rol()
           when 'dueno' then true
           when 'administrativo' then coalesce((select e.admin_ve_ganancia from public.empresas e where e.id = public.mi_empresa()), false)
           else false
         end
$$;

revoke execute on function public.veo_ganancia() from public, anon;
grant  execute on function public.veo_ganancia() to authenticated;

-- -----------------------------------------------------------------------------
-- 2. El dueño prende o apaga el interruptor
-- -----------------------------------------------------------------------------
create or replace function public.guardar_admin_ve_ganancia(p_valor boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.mi_rol() is distinct from 'dueno' then
    raise exception 'Solo el dueño cambia este ajuste' using errcode = '42501';
  end if;
  if p_valor is null then
    raise exception 'Elegí si el administrativo ve la ganancia' using errcode = '22023';
  end if;
  update public.empresas set admin_ve_ganancia = p_valor where id = public.mi_empresa();
end;
$$;

revoke execute on function public.guardar_admin_ve_ganancia(boolean) from public, anon;
grant  execute on function public.guardar_admin_ve_ganancia(boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Ganancia de los viajes: igual que en 20261219, con veo_ganancia() en lugar de puedo_editar()
-- -----------------------------------------------------------------------------
create or replace function public.ganancia_viajes(p_desde date default null, p_hasta date default null, p_viaje_id uuid default null)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select case when not coalesce(public.veo_ganancia(), false) then '[]'::jsonb else (
    select coalesce(jsonb_agg(jsonb_build_object(
             'viaje_id', v.id, 'numero', v.numero, 'fecha_salida', v.fecha_salida,
             'fecha_llegada_estimada', v.fecha_llegada_estimada, 'estado', v.estado,
             'origen', v.origen, 'destino', v.destino,
             'unidad_id', v.unidad_id, 'unidad', u.nombre, 'chofer_id', v.chofer_id, 'chofer', c.nombre,
             'ingresos_ars', coalesce(i.ars, 0), 'ingresos_usd', coalesce(i.usd, 0),
             'gastos', jsonb_build_object(
               'combustible', coalesce(g.combustible, 0), 'peaje', coalesce(g.peaje, 0),
               'viatico', coalesce(g.viatico, 0), 'otro', coalesce(g.otro, 0)),
             'gastos_pendientes', coalesce(g.pendientes, 0), 'gastos_observados', coalesce(g.observados, 0),
             'cargas_combustible', coalesce(g.cargas, 0))
           order by v.fecha_salida desc, v.numero desc), '[]'::jsonb)
    from public.viajes v
    left join public.unidades u on u.id = v.unidad_id
    left join public.choferes c on c.id = v.chofer_id
    -- Lo que entró por los autos: el precio, o lo cobrado si el auto se canceló (seña retenida).
    left join lateral (
      select sum(case when s.estado_cobro = 'cancelado' then s.cobrado_centavos else s.precio_centavos end)
               filter (where s.moneda = 'ARS') as ars,
             sum(case when s.estado_cobro = 'cancelado' then s.cobrado_centavos else s.precio_centavos end)
               filter (where s.moneda = 'USD') as usd
      from public.v_items_saldo s
      where s.viaje_id = v.id
    ) i on true
    left join lateral (
      select sum(x.monto_centavos) filter (where x.tipo = 'combustible') as combustible,
             sum(x.monto_centavos) filter (where x.tipo = 'peaje') as peaje,
             sum(x.monto_centavos) filter (where x.tipo = 'viatico') as viatico,
             sum(x.monto_centavos) filter (where x.tipo = 'otro') as otro,
             count(*) filter (where x.revision = 'pendiente') as pendientes,
             count(*) filter (where x.revision = 'observado') as observados,
             count(*) filter (where x.tipo = 'combustible') as cargas
      from public.gastos x
      where x.viaje_id = v.id and x.anulado_en is null
    ) g on true
    where (p_viaje_id is null or v.id = p_viaje_id)
      and (p_desde is null or v.fecha_salida >= p_desde)
      and (p_hasta is null or v.fecha_salida <= p_hasta)
  ) end
$$;

revoke execute on function public.ganancia_viajes(date, date, uuid) from public, anon;
grant  execute on function public.ganancia_viajes(date, date, uuid) to authenticated;
