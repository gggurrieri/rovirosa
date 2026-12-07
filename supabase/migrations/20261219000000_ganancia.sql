-- TrakRoad · Ganancia real por viaje (Gastos C)
--
--   1. Cómo se le paga al chofer, por empresa: no se descuenta (sueldo fijo), monto por viaje,
--      monto por día de viaje o porcentaje del precio. Lo cambia solo el dueño.
--   2. ganancia_viajes(): por viaje, lo que entró (precio de los autos o la seña retenida, por
--      moneda), los gastos del viaje en pesos por tipo y lo que falta revisar. La cuenta de la
--      ganancia (y si es provisoria) la hace la app (lib/ganancia.ts), con tests.
--
-- La ven el dueño y la administración (puedo_editar). La empresa la filtra RLS, como siempre.

-- -----------------------------------------------------------------------------
-- 1. Costo del chofer por empresa
-- -----------------------------------------------------------------------------
alter table public.empresas add column if not exists costo_chofer_modo text not null default 'ninguno';
alter table public.empresas add column if not exists costo_chofer_valor bigint not null default 0;
alter table public.empresas drop constraint if exists empresas_costo_chofer;
alter table public.empresas add constraint empresas_costo_chofer check (
  costo_chofer_modo in ('ninguno', 'por_viaje', 'por_dia', 'porcentaje')
  and case costo_chofer_modo
        when 'ninguno' then costo_chofer_valor = 0
        when 'porcentaje' then costo_chofer_valor between 1 and 10000          -- centésimos de punto
        else costo_chofer_valor between 1 and 10000000000                      -- centavos
      end
);

create or replace function public.guardar_costo_chofer(p_modo text, p_valor bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.mi_rol() is distinct from 'dueno' then
    raise exception 'Solo el dueño cambia este ajuste' using errcode = '42501';
  end if;
  if coalesce(p_modo, '') not in ('ninguno', 'por_viaje', 'por_dia', 'porcentaje') then
    raise exception 'Elegí una forma de pago del chofer' using errcode = '22023';
  end if;
  if p_modo = 'porcentaje' and (p_valor is null or p_valor not between 1 and 10000) then
    raise exception 'El porcentaje tiene que ser mayor a 0 y hasta 100' using errcode = '22023';
  end if;
  if p_modo in ('por_viaje', 'por_dia') and (p_valor is null or p_valor not between 1 and 10000000000) then
    raise exception 'Cargá un monto mayor a cero' using errcode = '22023';
  end if;
  update public.empresas
     set costo_chofer_modo = p_modo,
         costo_chofer_valor = case when p_modo = 'ninguno' then 0 else p_valor end
   where id = public.mi_empresa();
end;
$$;

-- El cambio queda en la auditoría por trg_aud_empresas (20261203000000_configuracion.sql).

-- -----------------------------------------------------------------------------
-- 2. Números de cada viaje para calcular la ganancia
-- -----------------------------------------------------------------------------
create or replace function public.ganancia_viajes(p_desde date default null, p_hasta date default null, p_viaje_id uuid default null)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select case when not coalesce(public.puedo_editar(), false) then '[]'::jsonb else (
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

revoke execute on function public.guardar_costo_chofer(text, bigint) from public, anon;
grant  execute on function public.guardar_costo_chofer(text, bigint) to authenticated;
revoke execute on function public.ganancia_viajes(date, date, uuid) from public, anon;
grant  execute on function public.ganancia_viajes(date, date, uuid) to authenticated;
