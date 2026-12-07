-- =============================================================================
-- Costos fijos mensuales (seguro, patente, GPS, contador…) para la ganancia real del mes
--
--   * Cada fila es un tramo de un costo: monto, moneda (ARS o USD), frecuencia (mensual o anual:
--     el anual se reparte en 12) y desde/hasta qué mes vale (el día 1 de cada mes). Hasta vacío =
--     sigue vigente. Puede ser de una unidad o de toda la empresa (unidad vacía).
--   * Cambiar el monto cierra el tramo anterior y abre uno nuevo desde el mes elegido: los meses
--     pasados no se recalculan. Si el mes es el mismo en que arrancó, es una corrección.
--   * Nada se borra: dar de baja pone el último mes; anular (cargado por error) lo saca de todo.
--   * Dueño y administración (igual que gastos y cotizaciones). Solo con funciones; todo auditado.
--   * No controla si se pagó: solo se descuenta de la ganancia del mes (Métricas).
-- =============================================================================

create table if not exists public.costos_fijos (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null default public.mi_empresa() references public.empresas (id),
  nombre          text not null check (length(trim(nombre)) between 2 and 60 and nombre !~ '[\x01-\x1f\x7f-\x9f]'),
  unidad_id       uuid references public.unidades (id),
  monto_centavos  bigint not null check (monto_centavos between 1 and 100000000000),
  moneda          char(3) not null default 'ARS' check (moneda in ('ARS', 'USD')),
  frecuencia      text not null default 'mensual' check (frecuencia in ('mensual', 'anual')),
  desde           date not null check (extract(day from desde) = 1),
  hasta           date check (extract(day from hasta) = 1),
  anterior_id     uuid references public.costos_fijos (id),
  creado_por      uuid default auth.uid(),
  creado_en       timestamptz not null default now(),
  anulado_en      timestamptz,
  anulado_motivo  text check (length(anulado_motivo) <= 300),
  anulado_por     uuid,
  check (hasta is null or hasta >= desde),
  check ((anulado_en is null) = (anulado_motivo is null))
);
create index if not exists costos_fijos_empresa on public.costos_fijos (empresa_id, desde);

alter table public.costos_fijos enable row level security;
drop policy if exists costos_fijos_select on public.costos_fijos;
create policy costos_fijos_select on public.costos_fijos for select to authenticated
  using (empresa_id = public.mi_empresa() and public.puedo_editar());
-- Sin políticas de escritura: todo pasa por las funciones de abajo (validan y auditan).
revoke all on public.costos_fijos from anon;
revoke insert, update, delete, truncate on public.costos_fijos from authenticated;

drop trigger if exists trg_aud_costos_fijos on public.costos_fijos;
create trigger trg_aud_costos_fijos after insert or update on public.costos_fijos
for each row execute function public.registrar_auditoria();

-- La unidad (si hay) es de la misma empresa, también para cambios hechos fuera de la app
create or replace function public.blindar_costo_fijo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Un costo fijo no se borra: se da de baja o se anula';
  end if;
  if new.unidad_id is not null
     and not exists (select 1 from public.unidades where id = new.unidad_id and empresa_id = new.empresa_id) then
    raise exception 'La unidad no es de esta empresa';
  end if;
  if new.anterior_id is not null
     and not exists (select 1 from public.costos_fijos where id = new.anterior_id and empresa_id = new.empresa_id) then
    raise exception 'El costo anterior no es de esta empresa';
  end if;
  if tg_op = 'UPDATE' and old.anulado_en is not null then
    raise exception 'Un costo anulado no se cambia';
  end if;
  if tg_op = 'UPDATE' and (new.empresa_id <> old.empresa_id or new.moneda <> old.moneda or new.frecuencia <> old.frecuencia
                           or new.desde <> old.desde or new.anterior_id is distinct from old.anterior_id) then
    raise exception 'Empresa, moneda, frecuencia y mes de inicio de un costo no se cambian';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_blindar_costo_fijo on public.costos_fijos;
create trigger trg_blindar_costo_fijo before insert or update or delete on public.costos_fijos
for each row execute function public.blindar_costo_fijo();

-- Primer día del mes (con un piso razonable para no cargar el año 1900 por error)
create or replace function public.mes_costo_fijo(p_mes date)
returns date
language plpgsql
immutable
set search_path = public
as $$
begin
  if p_mes is null then
    raise exception 'Elegí el mes' using errcode = '22023';
  end if;
  if p_mes < date '2020-01-01' or p_mes > date '2100-12-01' then
    raise exception 'Revisá el mes' using errcode = '22023';
  end if;
  return date_trunc('month', p_mes)::date;
end;
$$;

-- -----------------------------------------------------------------------------
-- Cargar un costo fijo
-- -----------------------------------------------------------------------------
create or replace function public.guardar_costo_fijo(
  p_nombre text, p_unidad_id uuid, p_monto_centavos bigint, p_moneda text, p_frecuencia text, p_desde date)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_nombre text := regexp_replace(trim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
begin
  if not public.puedo_editar() then
    raise exception 'Solo el dueño o administración cargan costos fijos' using errcode = '42501';
  end if;
  if length(v_nombre) < 2 or length(v_nombre) > 60 or v_nombre ~ '[\x01-\x1f\x7f-\x9f]' then
    raise exception 'Escribí qué es (por ejemplo, Seguro)' using errcode = '22023';
  end if;
  if p_unidad_id is not null and not exists (select 1 from public.unidades where id = p_unidad_id and empresa_id = public.mi_empresa()) then
    raise exception 'No se encontró la unidad' using errcode = 'P0002';
  end if;
  if p_monto_centavos is null or p_monto_centavos not between 1 and 100000000000 then
    raise exception 'Revisá el monto' using errcode = '22023';
  end if;
  if coalesce(p_moneda, '') not in ('ARS', 'USD') then
    raise exception 'La moneda tiene que ser pesos o dólares' using errcode = '22023';
  end if;
  if coalesce(p_frecuencia, '') not in ('mensual', 'anual') then
    raise exception 'Elegí si se paga por mes o por año' using errcode = '22023';
  end if;
  insert into public.costos_fijos (empresa_id, nombre, unidad_id, monto_centavos, moneda, frecuencia, desde)
  values (public.mi_empresa(), v_nombre, p_unidad_id, p_monto_centavos, p_moneda, p_frecuencia, public.mes_costo_fijo(p_desde))
  returning id into v_id;
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Cambiar el monto desde un mes (los meses anteriores quedan como estaban)
-- -----------------------------------------------------------------------------
create or replace function public.cambiar_monto_costo_fijo(p_id uuid, p_monto_centavos bigint, p_desde date)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.costos_fijos%rowtype;
  v_desde date := public.mes_costo_fijo(p_desde);
  v_id uuid;
begin
  if not public.puedo_editar() then
    raise exception 'Solo el dueño o administración cambian costos fijos' using errcode = '42501';
  end if;
  select * into v from public.costos_fijos
  where id = p_id and empresa_id = public.mi_empresa() and anulado_en is null
  for update;
  if not found then
    raise exception 'No se encontró el costo' using errcode = 'P0002';
  end if;
  if v.hasta is not null then
    raise exception 'Ese costo ya tiene un último mes: cambiá el monto del tramo vigente' using errcode = '22023';
  end if;
  if p_monto_centavos is null or p_monto_centavos not between 1 and 100000000000 then
    raise exception 'Revisá el monto' using errcode = '22023';
  end if;
  if v_desde < v.desde then
    raise exception 'El nuevo monto no puede empezar antes que el costo' using errcode = '22023';
  end if;

  -- Mismo mes de inicio: es una corrección del monto cargado
  if v_desde = v.desde then
    update public.costos_fijos set monto_centavos = p_monto_centavos where id = v.id;
    return v.id;
  end if;

  update public.costos_fijos set hasta = (v_desde - interval '1 month')::date where id = v.id;
  insert into public.costos_fijos (empresa_id, nombre, unidad_id, monto_centavos, moneda, frecuencia, desde, anterior_id)
  values (v.empresa_id, v.nombre, v.unidad_id, p_monto_centavos, v.moneda, v.frecuencia, v_desde, v.id)
  returning id into v_id;
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Dar de baja: cuenta hasta el mes indicado (incluido) y después no
-- -----------------------------------------------------------------------------
create or replace function public.dar_de_baja_costo_fijo(p_id uuid, p_ultimo_mes date)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.costos_fijos%rowtype;
  v_hasta date := public.mes_costo_fijo(p_ultimo_mes);
begin
  if not public.puedo_editar() then
    raise exception 'Solo el dueño o administración dan de baja costos fijos' using errcode = '42501';
  end if;
  select * into v from public.costos_fijos
  where id = p_id and empresa_id = public.mi_empresa() and anulado_en is null
  for update;
  if not found then
    raise exception 'No se encontró el costo' using errcode = 'P0002';
  end if;
  if v.hasta is not null then
    raise exception 'Ese costo ya estaba dado de baja' using errcode = '22023';
  end if;
  if v_hasta < v.desde then
    raise exception 'El último mes no puede ser anterior al primero. Si lo cargaste por error, anulalo' using errcode = '22023';
  end if;
  update public.costos_fijos set hasta = v_hasta where id = v.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Anular (cargado por error): deja de contar en todos los meses. Con motivo.
-- Si el tramo vino de un cambio de monto, el anterior vuelve a cubrir sus meses (y si este
-- estaba dado de baja, el anterior queda dado de baja en el mismo mes).
-- -----------------------------------------------------------------------------
create or replace function public.anular_costo_fijo(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.costos_fijos%rowtype;
  v_motivo text := nullif(regexp_replace(trim(coalesce(p_motivo, '')), '\s+', ' ', 'g'), '');
begin
  if not public.puedo_editar() then
    raise exception 'Solo el dueño o administración anulan costos fijos' using errcode = '42501';
  end if;
  if v_motivo is null or length(v_motivo) < 3 then
    raise exception 'Escribí el motivo de la anulación' using errcode = '22023';
  end if;
  select * into v from public.costos_fijos
  where id = p_id and empresa_id = public.mi_empresa() and anulado_en is null
  for update;
  if not found then
    raise exception 'No se encontró el costo (o ya estaba anulado)' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.costos_fijos where anterior_id = v.id and anulado_en is null) then
    raise exception 'Ese monto ya tiene uno más nuevo: anulá primero el más nuevo' using errcode = '22023';
  end if;
  update public.costos_fijos set anulado_en = now(), anulado_motivo = left(v_motivo, 300), anulado_por = auth.uid()
  where id = v.id;
  if v.anterior_id is not null then
    update public.costos_fijos set hasta = v.hasta
    where id = v.anterior_id and anulado_en is null and hasta = (v.desde - interval '1 month')::date;
  end if;
end;
$$;

revoke all on function public.guardar_costo_fijo(text, uuid, bigint, text, text, date) from public, anon;
grant execute on function public.guardar_costo_fijo(text, uuid, bigint, text, text, date) to authenticated;
revoke all on function public.cambiar_monto_costo_fijo(uuid, bigint, date) from public, anon;
grant execute on function public.cambiar_monto_costo_fijo(uuid, bigint, date) to authenticated;
revoke all on function public.dar_de_baja_costo_fijo(uuid, date) from public, anon;
grant execute on function public.dar_de_baja_costo_fijo(uuid, date) to authenticated;
revoke all on function public.anular_costo_fijo(uuid, text) from public, anon;
grant execute on function public.anular_costo_fijo(uuid, text) to authenticated;
revoke all on function public.blindar_costo_fijo() from public, anon, authenticated;
revoke all on function public.mes_costo_fijo(date) from public, anon;
grant execute on function public.mes_costo_fijo(date) to authenticated;
