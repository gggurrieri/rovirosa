-- =============================================================================
-- TrakRoad · Mantenimiento con avisos y gastos en moneda extranjera
--   1. controles_mantenimiento: el plan de cada unidad (service, RTO/VTV, seguro, cubiertas,
--      frenos o lo que la empresa quiera): cada cuántos km y/o cada cuántos meses, desde
--      cuándo (último hecho) y con cuánta anticipación avisar. Lo arma el dueño.
--   2. mantenimientos: lo que se hizo (fecha, km, costo, taller, detalle, foto de la factura),
--      atado o no a un control. Nada se borra: se anula con motivo. Lo carga la oficina.
--   3. Km de cada unidad sin cargarlos aparte: lecturas_km junta los km del tablero de los
--      tickets, los de salida y regreso de los viajes, los de cada mantenimiento y la última
--      corrección manual (unidades.km_actuales + km_actuales_fecha). La app elige el km actual
--      y descarta saltos imposibles (errores de tipeo).
--   4. Gastos en moneda extranjera: el ticket se guarda en su moneda (monto_moneda_centavos,
--      moneda) y en pesos (monto_centavos) con la cotización de la empresa (tabla cotizaciones);
--      la oficina la puede corregir al revisar. Todos los totales siguen en pesos.
-- Se puede volver a correr sin error.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Plan de mantenimiento
-- -----------------------------------------------------------------------------
create table if not exists public.controles_mantenimiento (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null default public.mi_empresa() references public.empresas (id),
  unidad_id     uuid not null references public.unidades (id),
  nombre        text not null check (length(trim(nombre)) between 2 and 60 and nombre !~ '[\x01-\x1f\x7f-\x9f]'),
  cada_km       int check (cada_km between 100 and 1000000),
  cada_meses    int check (cada_meses between 1 and 120),
  -- Último hecho antes de usar la app (después manda el último mantenimiento registrado)
  ultimo_fecha  date,
  ultimo_km     int check (ultimo_km between 0 and 9999999),
  aviso_km      int not null default 1500 check (aviso_km between 0 and 100000),
  aviso_dias    int not null default 15 check (aviso_dias between 0 and 365),
  activo        boolean not null default true,
  creado_en     timestamptz not null default now(),
  check (cada_km is not null or cada_meses is not null)
);
create index if not exists controles_unidad on public.controles_mantenimiento (unidad_id);

create table if not exists public.mantenimientos (
  id              uuid primary key,
  empresa_id      uuid not null references public.empresas (id),
  unidad_id       uuid not null references public.unidades (id),
  control_id      uuid references public.controles_mantenimiento (id),
  fecha           date not null,
  km              int check (km between 0 and 9999999),
  monto_centavos  bigint not null default 0 check (monto_centavos between 0 and 100000000000),
  proveedor       text check (length(proveedor) <= 80 and proveedor !~ '[\x01-\x1f\x7f-\x9f]'),
  detalle         text check (length(detalle) <= 300 and detalle !~ '[\x01-\x1f\x7f-\x9f]'),
  registrado_por  uuid not null,
  creado_en       timestamptz not null default now(),
  anulado_en      timestamptz,
  anulado_motivo  text,
  anulado_por     uuid,
  check ((anulado_en is null) = (anulado_motivo is null)),
  check (control_id is not null or detalle is not null)
);
create index if not exists mantenimientos_unidad on public.mantenimientos (unidad_id, fecha desc);

create table if not exists public.mantenimientos_fotos (
  mantenimiento_id  uuid primary key references public.mantenimientos (id),
  empresa_id        uuid not null references public.empresas (id),
  foto              text not null check (foto like 'data:image/jpeg;base64,%' and length(foto) between 500 and 380000)
);

-- Corrección manual del tablero (km_actuales ya existía): desde qué día vale
alter table public.unidades add column if not exists km_actuales_fecha date;

alter table public.controles_mantenimiento enable row level security;
alter table public.mantenimientos enable row level security;
alter table public.mantenimientos_fotos enable row level security;
drop policy if exists controles_mantenimiento_select on public.controles_mantenimiento;
create policy controles_mantenimiento_select on public.controles_mantenimiento for select to authenticated
  using (empresa_id = public.mi_empresa() and public.puedo_editar());
drop policy if exists mantenimientos_select on public.mantenimientos;
create policy mantenimientos_select on public.mantenimientos for select to authenticated
  using (empresa_id = public.mi_empresa() and public.puedo_editar());
drop policy if exists mantenimientos_fotos_select on public.mantenimientos_fotos;
create policy mantenimientos_fotos_select on public.mantenimientos_fotos for select to authenticated
  using (empresa_id = public.mi_empresa() and public.puedo_editar());
-- Sin políticas de escritura: todo pasa por las funciones de abajo (validan y auditan).
revoke all on public.controles_mantenimiento, public.mantenimientos, public.mantenimientos_fotos from anon;
revoke insert, update, delete, truncate on public.controles_mantenimiento, public.mantenimientos, public.mantenimientos_fotos from authenticated;

drop trigger if exists trg_aud_controles_mantenimiento on public.controles_mantenimiento;
create trigger trg_aud_controles_mantenimiento after insert or update on public.controles_mantenimiento
for each row execute function public.registrar_auditoria();
drop trigger if exists trg_aud_mantenimientos on public.mantenimientos;
create trigger trg_aud_mantenimientos after insert or update on public.mantenimientos
for each row execute function public.registrar_auditoria();

-- -----------------------------------------------------------------------------
-- 2. Funciones de mantenimiento
-- -----------------------------------------------------------------------------
-- Crear o cambiar un control (solo el dueño: es configuración).
create or replace function public.guardar_control(
  p_id uuid, p_unidad_id uuid, p_nombre text, p_cada_km int, p_cada_meses int,
  p_ultimo_fecha date, p_ultimo_km int, p_aviso_km int default 1500, p_aviso_dias int default 15, p_activo boolean default true)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := p_id;
  v_nombre text := regexp_replace(trim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
begin
  if public.mi_rol() is distinct from 'dueno' then
    raise exception 'Solo el dueño puede cambiar el plan de mantenimiento' using errcode = '42501';
  end if;
  if not exists (select 1 from public.unidades where id = p_unidad_id and empresa_id = public.mi_empresa()) then
    raise exception 'No se encontró la unidad' using errcode = 'P0002';
  end if;
  if length(v_nombre) < 2 or length(v_nombre) > 60 then
    raise exception 'Escribí el nombre del control (por ejemplo, Service)' using errcode = '22023';
  end if;
  if p_cada_km is null and p_cada_meses is null then
    raise exception 'Poné cada cuántos km o cada cuántos meses' using errcode = '22023';
  end if;
  if p_cada_km is not null and p_cada_km not between 100 and 1000000 then
    raise exception 'Revisá cada cuántos km' using errcode = '22023';
  end if;
  if p_cada_meses is not null and p_cada_meses not between 1 and 120 then
    raise exception 'Revisá cada cuántos meses (de 1 a 120)' using errcode = '22023';
  end if;
  if p_ultimo_fecha is not null and p_ultimo_fecha > public.hoy_ar() then
    raise exception 'La fecha del último no puede ser futura' using errcode = '22023';
  end if;
  if p_ultimo_km is not null and p_ultimo_km not between 0 and 9999999 then
    raise exception 'Revisá los km del último' using errcode = '22023';
  end if;
  if coalesce(p_aviso_km, 0) not between 0 and 100000 or coalesce(p_aviso_dias, 0) not between 0 and 365 then
    raise exception 'Revisá con cuánta anticipación avisar' using errcode = '22023';
  end if;

  if v_id is null then
    insert into public.controles_mantenimiento (empresa_id, unidad_id, nombre, cada_km, cada_meses, ultimo_fecha, ultimo_km, aviso_km, aviso_dias, activo)
    values (public.mi_empresa(), p_unidad_id, v_nombre, p_cada_km, p_cada_meses, p_ultimo_fecha, p_ultimo_km,
            coalesce(p_aviso_km, 1500), coalesce(p_aviso_dias, 15), coalesce(p_activo, true))
    returning id into v_id;
  else
    update public.controles_mantenimiento
    set nombre = v_nombre, cada_km = p_cada_km, cada_meses = p_cada_meses, ultimo_fecha = p_ultimo_fecha, ultimo_km = p_ultimo_km,
        aviso_km = coalesce(p_aviso_km, 1500), aviso_dias = coalesce(p_aviso_dias, 15), activo = coalesce(p_activo, true)
    where id = v_id and empresa_id = public.mi_empresa() and unidad_id = p_unidad_id;
    if not found then
      raise exception 'No se encontró el control' using errcode = 'P0002';
    end if;
  end if;
  return v_id;
end;
$$;

-- Registrar un mantenimiento (dueño y administración). Idempotente por id (reintentos).
create or replace function public.registrar_mantenimiento(
  p_id uuid, p_unidad_id uuid, p_control_id uuid, p_fecha date, p_km int, p_monto_centavos bigint,
  p_proveedor text, p_detalle text, p_foto text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_previo public.mantenimientos%rowtype;
  v_proveedor text := nullif(regexp_replace(trim(coalesce(p_proveedor, '')), '\s+', ' ', 'g'), '');
  v_detalle text := nullif(regexp_replace(trim(coalesce(p_detalle, '')), '\s+', ' ', 'g'), '');
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para registrar mantenimientos' using errcode = '42501';
  end if;
  if p_id is null then
    raise exception 'Falta el identificador del mantenimiento' using errcode = '22023';
  end if;
  select * into v_previo from public.mantenimientos where id = p_id;
  if found then
    if v_previo.empresa_id <> public.mi_empresa() or v_previo.unidad_id <> p_unidad_id then
      raise exception 'No se pudo guardar el mantenimiento' using errcode = '22023';
    end if;
    return jsonb_build_object('id', p_id, 'repetido', true);
  end if;
  if not exists (select 1 from public.unidades where id = p_unidad_id and empresa_id = public.mi_empresa()) then
    raise exception 'No se encontró la unidad' using errcode = 'P0002';
  end if;
  if p_control_id is not null and not exists (
    select 1 from public.controles_mantenimiento where id = p_control_id and unidad_id = p_unidad_id and empresa_id = public.mi_empresa()
  ) then
    raise exception 'Ese control no es de esta unidad' using errcode = '22023';
  end if;
  if p_control_id is null and v_detalle is null then
    raise exception 'Contá qué se hizo (por ejemplo, cambio de embrague)' using errcode = '22023';
  end if;
  if p_fecha is null or p_fecha > public.hoy_ar() then
    raise exception 'La fecha no puede ser futura' using errcode = '22023';
  end if;
  if p_km is not null and p_km not between 0 and 9999999 then
    raise exception 'Revisá los km del tablero' using errcode = '22023';
  end if;
  if coalesce(p_monto_centavos, 0) < 0 or p_monto_centavos > 100000000000 then
    raise exception 'Revisá el costo' using errcode = '22023';
  end if;
  if length(v_proveedor) > 80 or length(v_detalle) > 300 then
    raise exception 'El taller o el detalle son muy largos' using errcode = '22023';
  end if;
  if p_foto is not null and not public.foto_ticket_valida(p_foto) then
    raise exception 'La foto de la factura no se pudo leer. Sacala de nuevo' using errcode = '22023';
  end if;

  insert into public.mantenimientos (id, empresa_id, unidad_id, control_id, fecha, km, monto_centavos, proveedor, detalle, registrado_por)
  values (p_id, public.mi_empresa(), p_unidad_id, p_control_id, p_fecha, p_km, coalesce(p_monto_centavos, 0), v_proveedor, v_detalle, auth.uid());
  if p_foto is not null then
    insert into public.mantenimientos_fotos (mantenimiento_id, empresa_id, foto) values (p_id, public.mi_empresa(), p_foto);
  end if;
  return jsonb_build_object('id', p_id);
end;
$$;

create or replace function public.anular_mantenimiento(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_motivo text := nullif(regexp_replace(trim(coalesce(p_motivo, '')), '\s+', ' ', 'g'), '');
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para anular mantenimientos' using errcode = '42501';
  end if;
  if v_motivo is null or length(v_motivo) < 3 then
    raise exception 'Escribí el motivo de la anulación' using errcode = '22023';
  end if;
  update public.mantenimientos set anulado_en = now(), anulado_motivo = left(v_motivo, 300), anulado_por = auth.uid()
  where id = p_id and empresa_id = public.mi_empresa() and anulado_en is null;
  if not found then
    raise exception 'No se encontró el mantenimiento (o ya estaba anulado)' using errcode = 'P0002';
  end if;
end;
$$;

-- Corregir los km del tablero a mano (por ejemplo, el primer día, o si un ticket vino mal).
create or replace function public.corregir_km_unidad(p_unidad_id uuid, p_km int)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para corregir los km' using errcode = '42501';
  end if;
  if p_km is null or p_km not between 0 and 9999999 then
    raise exception 'Revisá los km del tablero' using errcode = '22023';
  end if;
  update public.unidades set km_actuales = p_km, km_actuales_fecha = public.hoy_ar()
  where id = p_unidad_id and empresa_id = public.mi_empresa();
  if not found then
    raise exception 'No se encontró la unidad' using errcode = 'P0002';
  end if;
end;
$$;

-- Todas las lecturas de km de las unidades (o de una). Security invoker: RLS decide.
-- fuente: ticket, salida, regreso, mantenimiento, manual.
create or replace function public.lecturas_km(p_unidad_id uuid default null)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select case when not public.puedo_editar() then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('unidad_id', l.unidad_id, 'fecha', l.fecha, 'km', l.km, 'fuente', l.fuente)
                     order by l.unidad_id, l.fecha, l.km)
    from (
      select g.unidad_id, g.fecha, g.km_tablero as km, 'ticket' as fuente
      from public.gastos g where g.km_tablero is not null and g.anulado_en is null and g.unidad_id is not null
      union all
      select v.unidad_id, v.fecha_salida, v.km_salida, 'salida'
      from public.viajes v where v.km_salida is not null and v.unidad_id is not null and v.estado <> 'cancelado'
      union all
      select v.unidad_id, coalesce(v.fecha_llegada_estimada, v.fecha_salida), v.km_regreso, 'regreso'
      from public.viajes v where v.km_regreso is not null and v.unidad_id is not null and v.estado <> 'cancelado'
      union all
      select m.unidad_id, m.fecha, m.km, 'mantenimiento'
      from public.mantenimientos m where m.km is not null and m.anulado_en is null
      union all
      select u.id, coalesce(u.km_actuales_fecha, u.creado_en::date), u.km_actuales, 'manual'
      from public.unidades u where u.km_actuales is not null
    ) l
    where p_unidad_id is null or l.unidad_id = p_unidad_id
  ), '[]'::jsonb) end
$$;

-- -----------------------------------------------------------------------------
-- 3. Moneda extranjera en gastos
-- -----------------------------------------------------------------------------
create table if not exists public.cotizaciones (
  empresa_id       uuid not null default public.mi_empresa() references public.empresas (id),
  moneda           char(3) not null check (moneda in ('USD', 'CLP', 'BRL', 'UYU', 'PYG', 'BOB')),
  -- Pesos argentinos por 1 unidad de la moneda (1 CLP = 1,25 ARS)
  valor            numeric(14, 6) not null check (valor > 0 and valor < 1000000),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid,
  primary key (empresa_id, moneda)
);
alter table public.cotizaciones enable row level security;
drop policy if exists cotizaciones_select on public.cotizaciones;
create policy cotizaciones_select on public.cotizaciones for select to authenticated
  using (empresa_id = public.mi_empresa() and public.puedo_editar());
revoke all on public.cotizaciones from anon;
revoke insert, update, delete, truncate on public.cotizaciones from authenticated;

alter table public.gastos add column if not exists moneda char(3) not null default 'ARS';
alter table public.gastos add column if not exists monto_moneda_centavos bigint;
alter table public.gastos add column if not exists cotizacion numeric(14, 6);
do $$
begin
  alter table public.gastos add constraint gastos_moneda_check check (
    moneda in ('ARS', 'USD', 'CLP', 'BRL', 'UYU', 'PYG', 'BOB')
    and ((moneda = 'ARS') = (cotizacion is null))
    and ((moneda = 'ARS') = (monto_moneda_centavos is null))
    and (monto_moneda_centavos is null or monto_moneda_centavos > 0)
    and (cotizacion is null or cotizacion > 0));
exception when duplicate_object then null;
end;
$$;

-- Guardar la cotización de una moneda (dueño y administración).
create or replace function public.guardar_cotizacion(p_moneda text, p_valor numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para cambiar cotizaciones' using errcode = '42501';
  end if;
  if p_moneda is null or p_moneda not in ('USD', 'CLP', 'BRL', 'UYU', 'PYG', 'BOB') then
    raise exception 'Moneda inválida' using errcode = '22023';
  end if;
  if p_valor is null or p_valor <= 0 or p_valor >= 1000000 then
    raise exception 'Revisá la cotización' using errcode = '22023';
  end if;
  insert into public.cotizaciones (empresa_id, moneda, valor, actualizado_en, actualizado_por)
  values (public.mi_empresa(), p_moneda, p_valor, now(), auth.uid())
  on conflict (empresa_id, moneda) do update set valor = excluded.valor, actualizado_en = now(), actualizado_por = auth.uid();
end;
$$;

-- El núcleo de carga de gastos, ahora con moneda (reemplaza al de 20261215000000_gastos.sql).
drop function if exists public.registrar_gasto_interno(uuid, uuid, text, date, bigint, numeric, int, text, text, boolean, uuid, uuid);
create or replace function public.registrar_gasto_interno(
  p_viaje_id uuid, p_id uuid, p_tipo text, p_fecha date, p_monto_centavos bigint,
  p_litros numeric, p_km int, p_detalle text, p_foto text, p_aceptar_duplicado boolean,
  p_link_id uuid, p_usuario uuid, p_moneda text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_viaje   public.viajes%rowtype;
  v_detalle text := nullif(regexp_replace(trim(coalesce(p_detalle, '')), '\s+', ' ', 'g'), '');
  v_previo  public.gastos%rowtype;
  v_moneda  text := coalesce(nullif(p_moneda, ''), 'ARS');
  v_cot     numeric;
  v_pesos   bigint;
begin
  if p_id is null then
    raise exception 'Falta el identificador del gasto' using errcode = '22023';
  end if;
  -- Reintento del mismo envío (por ejemplo, se cortó la señal): no se duplica
  select * into v_previo from public.gastos where id = p_id;
  if found then
    if v_previo.viaje_id <> p_viaje_id then
      raise exception 'No se pudo guardar el gasto' using errcode = '22023';
    end if;
    return jsonb_build_object('id', v_previo.id, 'repetido', true);
  end if;

  select * into v_viaje from public.viajes where id = p_viaje_id;
  if v_viaje.estado in ('cerrado', 'cancelado') then
    raise exception 'El viaje está cerrado: ya no se cargan gastos' using errcode = '22023';
  end if;
  if p_tipo is null or p_tipo not in ('combustible', 'peaje', 'viatico', 'otro') then
    raise exception 'Elegí el tipo de gasto' using errcode = '22023';
  end if;
  if coalesce(p_monto_centavos, 0) <= 0 then
    raise exception 'Escribí el monto del gasto' using errcode = '22023';
  end if;
  -- Moneda: pesos tal cual; otra moneda, con la cotización que cargó la oficina
  if v_moneda <> 'ARS' then
    select valor into v_cot from public.cotizaciones where empresa_id = v_viaje.empresa_id and moneda = v_moneda;
    if v_cot is null then
      raise exception 'Falta la cotización de %. Avisale a la oficina', v_moneda using errcode = '22023';
    end if;
    v_pesos := round(p_monto_centavos * v_cot);
  else
    v_pesos := p_monto_centavos;
  end if;
  if v_pesos <= 0 or v_pesos > 100000000000 or p_monto_centavos > 100000000000 then
    raise exception 'El monto es demasiado grande. Revisalo' using errcode = '22023';
  end if;
  if p_fecha is null or p_fecha > public.hoy_ar() then
    raise exception 'La fecha del gasto no puede ser futura' using errcode = '22023';
  end if;
  if p_fecha < v_viaje.fecha_salida - 7 then
    raise exception 'La fecha del gasto es muy anterior a la salida del viaje' using errcode = '22023';
  end if;
  if p_tipo <> 'combustible' and (p_litros is not null or p_km is not null) then
    raise exception 'Litros y kilómetros van solo con combustible' using errcode = '22023';
  end if;
  if p_litros is not null and (p_litros <= 0 or p_litros > 3000) then
    raise exception 'Revisá los litros' using errcode = '22023';
  end if;
  if p_km is not null and (p_km < 0 or p_km > 9999999) then
    raise exception 'Revisá los kilómetros del tablero' using errcode = '22023';
  end if;
  if p_tipo = 'otro' and v_detalle is null then
    raise exception 'Contá en una línea qué fue el gasto' using errcode = '22023';
  end if;
  if p_foto is not null and not public.foto_ticket_valida(p_foto) then
    raise exception 'La foto del ticket no se pudo leer. Sacala de nuevo' using errcode = '22023';
  end if;

  -- Posible duplicado: mismo viaje, tipo, día y monto, sin anular
  if not coalesce(p_aceptar_duplicado, false) and exists (
    select 1 from public.gastos
    where viaje_id = p_viaje_id and tipo = p_tipo and fecha = p_fecha
      and monto_centavos = v_pesos and anulado_en is null
  ) then
    return jsonb_build_object('duplicado', true);
  end if;

  insert into public.gastos (id, empresa_id, viaje_id, unidad_id, chofer_id, tipo, fecha, monto_centavos,
                             moneda, monto_moneda_centavos, cotizacion,
                             litros, km_tablero, detalle, link_id, registrado_por)
  values (p_id, v_viaje.empresa_id, p_viaje_id, v_viaje.unidad_id, v_viaje.chofer_id, p_tipo, p_fecha, v_pesos,
          v_moneda, case when v_moneda <> 'ARS' then p_monto_centavos end, v_cot,
          p_litros, p_km, v_detalle, p_link_id, p_usuario);
  if p_foto is not null then
    insert into public.gastos_fotos (gasto_id, empresa_id, foto) values (p_id, v_viaje.empresa_id, p_foto);
  end if;
  return jsonb_build_object('id', p_id, 'monto_centavos', v_pesos);
end;
$$;

-- El chofer, con moneda (misma lógica que en 20261215000000_gastos.sql, más p_moneda).
drop function if exists public.registrar_gasto_link(text, uuid, text, date, bigint, numeric, int, text, text, boolean);
create or replace function public.registrar_gasto_link(
  p_token text, p_id uuid, p_tipo text, p_fecha date, p_monto_centavos bigint,
  p_litros numeric, p_km int, p_detalle text, p_foto text, p_aceptar_duplicado boolean default false,
  p_moneda text default 'ARS')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.links_entrega%rowtype;
begin
  select * into v_link from public.link_para_gastos(p_token);
  if v_link.id is null then
    raise exception 'El link del viaje venció o fue anulado. Pedile uno nuevo a la oficina' using errcode = '42501';
  end if;
  if (select count(*) from public.gastos where link_id = v_link.id and creado_en > now() - interval '1 day') >= 30
     or (select count(*) from public.gastos where link_id = v_link.id) >= 150 then
    raise exception 'Llegaste al máximo de gastos con este link. Avisale a la oficina' using errcode = 'P0001';
  end if;
  return public.registrar_gasto_interno(v_link.viaje_id, p_id, p_tipo, p_fecha, p_monto_centavos, p_litros, p_km,
                                        p_detalle, p_foto, p_aceptar_duplicado, v_link.id, null, p_moneda);
end;
$$;

-- La oficina, con moneda.
drop function if exists public.registrar_gasto(uuid, uuid, text, date, bigint, numeric, int, text, text, boolean);
create or replace function public.registrar_gasto(
  p_viaje_id uuid, p_id uuid, p_tipo text, p_fecha date, p_monto_centavos bigint,
  p_litros numeric, p_km int, p_detalle text, p_foto text, p_aceptar_duplicado boolean default false,
  p_moneda text default 'ARS')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para cargar gastos' using errcode = '42501';
  end if;
  if not exists (select 1 from public.viajes where id = p_viaje_id and empresa_id = public.mi_empresa()) then
    raise exception 'No se encontró el viaje' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.gastos where id = p_id and empresa_id <> public.mi_empresa()) then
    raise exception 'No se pudo guardar el gasto' using errcode = '22023';
  end if;
  return public.registrar_gasto_interno(p_viaje_id, p_id, p_tipo, p_fecha, p_monto_centavos, p_litros, p_km,
                                        p_detalle, p_foto, p_aceptar_duplicado, null, auth.uid(), p_moneda);
end;
$$;

-- La oficina corrige la cotización de un gasto en otra moneda (recalcula los pesos).
create or replace function public.corregir_cotizacion_gasto(p_id uuid, p_cotizacion numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para corregir gastos' using errcode = '42501';
  end if;
  if p_cotizacion is null or p_cotizacion <= 0 or p_cotizacion >= 1000000 then
    raise exception 'Revisá la cotización' using errcode = '22023';
  end if;
  update public.gastos set cotizacion = p_cotizacion, monto_centavos = round(monto_moneda_centavos * p_cotizacion)
  where id = p_id and empresa_id = public.mi_empresa() and anulado_en is null and moneda <> 'ARS'
    and round(monto_moneda_centavos * p_cotizacion) between 1 and 100000000000;
  if not found then
    raise exception 'No se encontró el gasto en otra moneda (o está anulado)' using errcode = 'P0002';
  end if;
end;
$$;

-- Lo que ve el chofer: igual que antes, más la moneda de cada gasto y las monedas que puede usar.
create or replace function public.gastos_del_link(p_link_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', g.id, 'tipo', g.tipo, 'fecha', g.fecha, 'monto_centavos', g.monto_centavos,
           'moneda', g.moneda, 'monto_moneda_centavos', g.monto_moneda_centavos,
           'litros', g.litros, 'km_tablero', g.km_tablero, 'detalle', g.detalle,
           'con_foto', exists (select 1 from public.gastos_fotos f where f.gasto_id = g.id))
         order by g.fecha desc, g.creado_en desc), '[]'::jsonb)
  from public.gastos g
  where g.link_id = p_link_id and g.anulado_en is null
$$;

create or replace function public.chofer_por_link(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_link public.links_entrega%rowtype;
  v_entregas boolean;
begin
  select * into v_link from public.link_para_gastos(p_token);
  if v_link.id is null then
    return null;
  end if;
  v_entregas := (select id from public.viaje_de_link(p_token)) is not null;
  return (
    select jsonb_build_object(
      'empresa', (select nombre from public.empresas where id = v.empresa_id),
      'numero', v.numero,
      'origen', v.origen,
      'destino', v.destino,
      'fecha_salida', v.fecha_salida,
      'estado', v.estado,
      'unidad', (select nombre from public.unidades where id = v.unidad_id),
      'chofer', (select nombre from public.choferes where id = v.chofer_id),
      'autos', case when v_entregas then public.autos_para_entregar(v.id) end,
      'gastos', public.gastos_del_link(v_link.id),
      -- Monedas con cotización cargada (solo los códigos: el chofer no ve los valores)
      'monedas', coalesce((select jsonb_agg(c.moneda order by c.moneda) from public.cotizaciones c where c.empresa_id = v.empresa_id), '[]'::jsonb),
      'hoy', public.hoy_ar())
    from public.viajes v where v.id = v_link.viaje_id
  );
end;
$$;

-- Lista de la oficina con la moneda (misma firma).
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
           'monto_centavos', g.monto_centavos, 'moneda', g.moneda, 'monto_moneda_centavos', g.monto_moneda_centavos, 'cotizacion', g.cotizacion,
           'litros', g.litros, 'km_tablero', g.km_tablero, 'detalle', g.detalle,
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
-- 4. Permisos de las funciones
-- -----------------------------------------------------------------------------
revoke execute on function public.registrar_gasto_interno(uuid, uuid, text, date, bigint, numeric, int, text, text, boolean, uuid, uuid, text) from public, anon, authenticated;

revoke execute on function public.registrar_gasto_link(text, uuid, text, date, bigint, numeric, int, text, text, boolean, text) from public;
grant  execute on function public.registrar_gasto_link(text, uuid, text, date, bigint, numeric, int, text, text, boolean, text) to anon, authenticated;
revoke execute on function public.chofer_por_link(text) from public;
grant  execute on function public.chofer_por_link(text) to anon, authenticated;
revoke execute on function public.gastos_del_link(uuid) from public, anon, authenticated;

revoke execute on function public.registrar_gasto(uuid, uuid, text, date, bigint, numeric, int, text, text, boolean, text) from public, anon;
grant  execute on function public.registrar_gasto(uuid, uuid, text, date, bigint, numeric, int, text, text, boolean, text) to authenticated;
revoke execute on function public.gastos_lista(date, date, uuid, uuid, uuid, text, text, boolean) from public, anon;
grant  execute on function public.gastos_lista(date, date, uuid, uuid, uuid, text, text, boolean) to authenticated;

revoke execute on function public.guardar_cotizacion(text, numeric) from public, anon;
grant  execute on function public.guardar_cotizacion(text, numeric) to authenticated;
revoke execute on function public.corregir_cotizacion_gasto(uuid, numeric) from public, anon;
grant  execute on function public.corregir_cotizacion_gasto(uuid, numeric) to authenticated;

revoke execute on function public.guardar_control(uuid, uuid, text, int, int, date, int, int, int, boolean) from public, anon;
grant  execute on function public.guardar_control(uuid, uuid, text, int, int, date, int, int, int, boolean) to authenticated;
revoke execute on function public.registrar_mantenimiento(uuid, uuid, uuid, date, int, bigint, text, text, text) from public, anon;
grant  execute on function public.registrar_mantenimiento(uuid, uuid, uuid, date, int, bigint, text, text, text) to authenticated;
revoke execute on function public.anular_mantenimiento(uuid, text) from public, anon;
grant  execute on function public.anular_mantenimiento(uuid, text) to authenticated;
revoke execute on function public.corregir_km_unidad(uuid, int) from public, anon;
grant  execute on function public.corregir_km_unidad(uuid, int) to authenticated;
revoke execute on function public.lecturas_km(uuid) from public, anon;
grant  execute on function public.lecturas_km(uuid) to authenticated;
