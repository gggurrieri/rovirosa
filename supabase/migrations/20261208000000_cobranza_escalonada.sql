-- =============================================================================
-- TrakRoad · Cobranza escalonada
--   1. Plazos por empresa: 1.er recordatorio, 2.º recordatorio y aviso al dueño
--      (por defecto, pasados 7, 15 y 30 días desde la entrega más vieja sin cobrar;
--      "pasados" como en vencido: el día 8 ya corresponde el 1.º).
--      Mensaje propio para el 2.º recordatorio (más firme).
--   2. Cada recordatorio guarda su etapa (1, 2 o 3) y su canal (whatsapp o llamada).
--   3. v_cobranza: por cliente, en qué etapa está y si falta mandar la de ahora.
--      Una etapa ya enviada no vuelve a pedirse; si el cliente paga lo más viejo,
--      la cuenta arranca de nuevo desde la siguiente deuda.
--   4. registrar_recordatorio() anota la etapa; registrar_llamada() la del dueño.
--   5. guardar_cobranza(): el dueño guarda datos, mensajes y plazos.
-- Se puede volver a correr sin error.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Plazos y mensaje del 2.º recordatorio
-- -----------------------------------------------------------------------------
alter table public.empresas add column if not exists recordatorio_1_dias int not null default 7;
alter table public.empresas add column if not exists recordatorio_2_dias int not null default 15;
alter table public.empresas add column if not exists aviso_dueno_dias    int not null default 30;
alter table public.empresas add column if not exists mensaje_recordatorio_2 text;
alter table public.empresas drop constraint if exists empresas_plazos_cobranza;
alter table public.empresas add constraint empresas_plazos_cobranza
  check (recordatorio_1_dias >= 0 and recordatorio_1_dias < recordatorio_2_dias
         and recordatorio_2_dias < aviso_dueno_dias and aviso_dueno_dias <= 365);
alter table public.empresas drop constraint if exists empresas_mensaje_2_largo;
alter table public.empresas add constraint empresas_mensaje_2_largo
  check (length(coalesce(mensaje_recordatorio_2, '')) <= 1000);

-- -----------------------------------------------------------------------------
-- 2. Etapa y canal de cada recordatorio (los anteriores quedan como 1.º por WhatsApp)
-- -----------------------------------------------------------------------------
alter table public.recordatorios add column if not exists etapa smallint not null default 1;
alter table public.recordatorios add column if not exists canal text not null default 'whatsapp';
alter table public.recordatorios drop constraint if exists recordatorios_etapa_canal;
alter table public.recordatorios add constraint recordatorios_etapa_canal
  check ((canal = 'whatsapp' and etapa in (1, 2)) or (canal = 'llamada' and etapa = 3));

-- -----------------------------------------------------------------------------
-- 3. En qué etapa está cada cliente que debe autos ya entregados
-- -----------------------------------------------------------------------------
create or replace view public.v_cobranza
with (security_invoker = true)
as
with deuda as (
  select i.cliente_id,
         min(i.fecha_entrega) as desde,
         sum(i.saldo_centavos) filter (where i.moneda = 'ARS') as saldo_ars,
         sum(i.saldo_centavos) filter (where i.moneda = 'USD') as saldo_usd,
         count(*) as autos
  from public.v_items_saldo i
  where i.estado_cobro <> 'cancelado' and i.saldo_centavos > 0 and i.fecha_entrega is not null
  group by i.cliente_id
),
calculo as (
  select c.id as cliente_id, c.empresa_id, c.nombre, c.whatsapp,
         d.desde, d.autos,
         coalesce(d.saldo_ars, 0) as saldo_ars,
         coalesce(d.saldo_usd, 0) as saldo_usd,
         public.hoy_ar() - d.desde as dias,
         case
           when public.hoy_ar() - d.desde > e.aviso_dueno_dias    then 3
           when public.hoy_ar() - d.desde > e.recordatorio_2_dias then 2
           when public.hoy_ar() - d.desde > e.recordatorio_1_dias then 1
           else 0
         end as etapa,
         -- Solo cuentan los recordatorios mandados desde la entrega más vieja que se debe
         coalesce((select max(r.etapa) from public.recordatorios r
                   where r.cliente_id = c.id
                     and (r.enviado_en at time zone 'America/Argentina/Buenos_Aires')::date >= d.desde), 0) as etapa_hecha,
         (select max(r.enviado_en) from public.recordatorios r
          where r.cliente_id = c.id
            and (r.enviado_en at time zone 'America/Argentina/Buenos_Aires')::date >= d.desde) as ultimo_en
  from deuda d
  join public.clientes c on c.id = d.cliente_id
  join public.empresas e on e.id = c.empresa_id
)
select *, etapa > etapa_hecha as pendiente
from calculo;

-- -----------------------------------------------------------------------------
-- 4. Registrar recordatorios (con su etapa) y llamadas del dueño
-- -----------------------------------------------------------------------------
-- Misma firma que antes; ahora también anota y devuelve la etapa.
create or replace function public.registrar_recordatorio(p_cliente_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_cliente public.clientes%rowtype;
  v_ars     bigint;
  v_usd     bigint;
  v_autos   int;
  v_etapa   smallint;
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para mandar recordatorios' using errcode = '42501';
  end if;
  select * into v_cliente from public.clientes where id = p_cliente_id;
  if not found then
    raise exception 'No se encontró el cliente' using errcode = 'P0002';
  end if;
  if nullif(trim(coalesce(v_cliente.whatsapp, '')), '') is null then
    raise exception 'Cargá el WhatsApp del cliente' using errcode = '22023';
  end if;
  select coalesce(sum(saldo_centavos) filter (where moneda = 'ARS'), 0),
         coalesce(sum(saldo_centavos) filter (where moneda = 'USD'), 0),
         count(*)
  into v_ars, v_usd, v_autos
  from public.v_items_saldo
  where cliente_id = p_cliente_id and estado_cobro <> 'cancelado' and saldo_centavos > 0;
  if v_autos = 0 then
    raise exception 'El cliente no debe nada' using errcode = '22023';
  end if;

  -- Antes del 2.º plazo sale el mensaje amable; desde ahí, el firme (también pasado el aviso al dueño).
  select least(greatest(etapa, 1), 2) into v_etapa from public.v_cobranza where cliente_id = p_cliente_id;
  v_etapa := coalesce(v_etapa, 1);

  insert into public.recordatorios (cliente_id, saldo_ars, saldo_usd, autos, etapa, canal)
  values (p_cliente_id, v_ars, v_usd, v_autos, v_etapa, 'whatsapp');

  return jsonb_build_object(
    'cliente', v_cliente.nombre,
    'whatsapp', v_cliente.whatsapp,
    'etapa', v_etapa,
    'empresa', (select nombre from public.empresas where id = v_cliente.empresa_id),
    'datos_cobro', (select datos_cobro from public.empresas where id = v_cliente.empresa_id),
    'mensaje', (select case when v_etapa = 2 then mensaje_recordatorio_2 else mensaje_recordatorio end
                from public.empresas where id = v_cliente.empresa_id),
    'autos', (select jsonb_agg(jsonb_build_object(
                'vehiculo', vehiculo, 'origen', origen, 'destino', coalesce((select i.entrega_direccion from public.items_viaje i where i.id = v_items_saldo.id), destino),
                'fecha_entrega', fecha_entrega, 'moneda', moneda, 'saldo', saldo_centavos)
                order by fecha_salida, viaje_numero)
              from public.v_items_saldo
              where cliente_id = p_cliente_id and estado_cobro <> 'cancelado' and saldo_centavos > 0)
  );
end;
$$;

-- "Ya lo llamé": el dueño deja constancia de la llamada a los 30 días.
create or replace function public.registrar_llamada(p_cliente_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_ars   bigint;
  v_usd   bigint;
  v_autos int;
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para registrar llamadas' using errcode = '42501';
  end if;
  if not exists (select 1 from public.clientes where id = p_cliente_id) then
    raise exception 'No se encontró el cliente' using errcode = 'P0002';
  end if;
  select coalesce(sum(saldo_centavos) filter (where moneda = 'ARS'), 0),
         coalesce(sum(saldo_centavos) filter (where moneda = 'USD'), 0),
         count(*)
  into v_ars, v_usd, v_autos
  from public.v_items_saldo
  where cliente_id = p_cliente_id and estado_cobro <> 'cancelado' and saldo_centavos > 0;
  if v_autos = 0 then
    raise exception 'El cliente no debe nada' using errcode = '22023';
  end if;
  insert into public.recordatorios (cliente_id, saldo_ars, saldo_usd, autos, etapa, canal)
  values (p_cliente_id, v_ars, v_usd, v_autos, 3, 'llamada');
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. El dueño guarda datos para cobrar, mensajes y plazos
-- -----------------------------------------------------------------------------
create or replace function public.guardar_cobranza(
  p_datos text, p_mensaje text, p_mensaje_2 text,
  p_dias_1 int, p_dias_2 int, p_dias_3 int)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if coalesce(public.mi_rol(), '') <> 'dueno' then
    raise exception 'Solo el dueño puede cambiar los datos para cobrar' using errcode = '42501';
  end if;
  if p_dias_1 is null or p_dias_2 is null or p_dias_3 is null
     or p_dias_1 < 0 or p_dias_3 > 365 or not (p_dias_1 < p_dias_2 and p_dias_2 < p_dias_3) then
    raise exception 'Los plazos tienen que ir de menor a mayor (por ejemplo 7, 15 y 30 días), hasta 365' using errcode = '22023';
  end if;
  update public.empresas
  set datos_cobro = nullif(trim(p_datos), ''),
      mensaje_recordatorio = nullif(trim(p_mensaje), ''),
      mensaje_recordatorio_2 = nullif(trim(p_mensaje_2), ''),
      recordatorio_1_dias = p_dias_1,
      recordatorio_2_dias = p_dias_2,
      aviso_dueno_dias = p_dias_3
  where id = public.mi_empresa();
end;
$$;

revoke execute on function public.registrar_recordatorio(uuid) from public, anon;
revoke execute on function public.registrar_llamada(uuid) from public, anon;
revoke execute on function public.guardar_cobranza(text, text, text, int, int, int) from public, anon;
grant  execute on function public.registrar_recordatorio(uuid) to authenticated;
grant  execute on function public.registrar_llamada(uuid) to authenticated;
grant  execute on function public.guardar_cobranza(text, text, text, int, int, int) to authenticated;
grant  select on public.v_cobranza to authenticated;
