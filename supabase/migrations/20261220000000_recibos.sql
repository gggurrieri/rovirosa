-- =============================================================================
-- Recibo de pago en PDF (para mandarle al cliente por WhatsApp)
--
--   * Tabla aparte `recibos` (uno por pago): número correlativo POR EMPRESA (0001, 0002…) y un
--     token secreto para el link sin login. Se crea la primera vez que alguien lo emite, así la
--     numeración no tiene huecos y el token no queda copiado en la auditoría de pagos.
--   * emitir_recibo(pago): dueño o administración; devuelve el mismo recibo si ya existe.
--   * Al emitirse se guarda una foto fija del contenido (`detalle`): el documento numerado no
--     cambia aunque después se apliquen o desapliquen montos. Solo la marca ANULADO es en vivo.
--   * recibo_publico(token): lo que se ve en el PDF, sin sesión. Nunca DNI, notas ni comprobantes.
--     De los viajes que todavía no se entregaron no muestra origen ni destino (el link se reenvía).
--   * Si el pago se anula, el recibo sigue existiendo y el PDF lo marca ANULADO.
--   * La base exige que un pago se aplique solo a autos del mismo cliente (antes lo hacía la app).
--   * No reemplaza la factura (ARCA): el PDF lo aclara.
-- =============================================================================

create table if not exists public.recibos (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null default public.mi_empresa() references public.empresas (id),
  pago_id     uuid not null unique references public.pagos (id),
  numero      int not null check (numero > 0),
  token       text not null unique check (token ~ '^[0-9a-f]{64}$'),
  detalle     jsonb not null,
  creado_por  uuid default auth.uid(),
  creado_en   timestamptz not null default now(),
  unique (empresa_id, numero)
);

alter table public.recibos enable row level security;
drop policy if exists recibos_select on public.recibos;
create policy recibos_select on public.recibos for select to authenticated
  using (empresa_id = public.mi_empresa() and public.puedo_editar());
-- Sin insert/update/delete directos: solo con emitir_recibo()
revoke all on public.recibos from anon, authenticated;
grant select on public.recibos to authenticated;

-- El recibo y su pago son de la misma empresa (también para cambios hechos fuera de la app)
create or replace function public.blindar_recibo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    raise exception 'Un recibo emitido no se cambia';
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Un recibo emitido no se borra';
  end if;
  if not exists (select 1 from public.pagos where id = new.pago_id and empresa_id = new.empresa_id) then
    raise exception 'El pago no es de esta empresa';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_blindar_recibo on public.recibos;
create trigger trg_blindar_recibo before insert or update or delete on public.recibos
for each row execute function public.blindar_recibo();

-- Auditoría sin copiar el token (es la llave del link)
create or replace function public.auditar_recibo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.auditoria (empresa_id, tabla, registro_id, accion, antes, despues)
  values (new.empresa_id, 'recibos', new.id, tg_op, null, to_jsonb(new) - 'token');
  return new;
end;
$$;
drop trigger if exists trg_aud_recibos on public.recibos;
create trigger trg_aud_recibos after insert on public.recibos
for each row execute function public.auditar_recibo();

-- -----------------------------------------------------------------------------
-- Foto fija del contenido al emitir. De los viajes no entregados, sin origen ni destino.
-- -----------------------------------------------------------------------------
create or replace function public.detalle_recibo(p_pago_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'fecha', p.fecha,
    'cliente', c.nombre,
    'monto_centavos', p.monto_centavos,
    'moneda', p.moneda,
    'medio', p.medio,
    'aplicaciones', coalesce((
      select jsonb_agg(jsonb_build_object(
               'viaje', v.numero,
               'origen', case when i.fecha_entrega is not null or v.estado in ('entregado', 'cerrado') then v.origen end,
               'destino', case when i.fecha_entrega is not null or v.estado in ('entregado', 'cerrado') then v.destino end,
               'vehiculo', nullif(trim(concat_ws(' ', ve.marca, ve.modelo, ve.anio::text)), ''),
               'monto_centavos', a.monto_centavos) order by v.numero, a.creado_en)
      from public.aplicaciones_pago a
      join public.items_viaje i on i.id = a.item_id
      join public.viajes v on v.id = i.viaje_id
      left join public.vehiculos ve on ve.id = i.vehiculo_id
      where a.pago_id = p.id and a.desaplicado_en is null), '[]'::jsonb),
    'a_favor_centavos', p.monto_centavos - coalesce((
      select sum(a.monto_centavos) from public.aplicaciones_pago a
      where a.pago_id = p.id and a.desaplicado_en is null), 0))
  from public.pagos p
  join public.clientes c on c.id = p.cliente_id
  where p.id = p_pago_id
$$;

-- -----------------------------------------------------------------------------
-- Emitir (o devolver el que ya existe)
-- -----------------------------------------------------------------------------
create or replace function public.emitir_recibo(p_pago_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_anulado timestamptz;
  v_numero  int;
  v_token   text;
begin
  if not public.puedo_editar() then
    raise exception 'Solo el dueño o administración emiten recibos';
  end if;
  select anulado_en into v_anulado from public.pagos where id = p_pago_id and empresa_id = v_empresa;
  if not found then
    raise exception 'No existe ese pago';
  end if;

  select numero, token into v_numero, v_token from public.recibos where pago_id = p_pago_id;
  if found then
    return jsonb_build_object('numero', v_numero, 'token', v_token);
  end if;
  if v_anulado is not null then
    raise exception 'El pago está anulado: no se le hace recibo';
  end if;

  -- Un número por vez en cada empresa (bloqueo hasta el final de la transacción)
  perform pg_advisory_xact_lock(hashtextextended('recibo:' || v_empresa::text, 0));
  select numero, token into v_numero, v_token from public.recibos where pago_id = p_pago_id;
  if found then
    return jsonb_build_object('numero', v_numero, 'token', v_token);
  end if;
  -- Con el pago bloqueado: que no lo anulen ni le cambien las aplicaciones mientras se emite
  select anulado_en into v_anulado from public.pagos where id = p_pago_id for update;
  if v_anulado is not null then
    raise exception 'El pago está anulado: no se le hace recibo';
  end if;
  select coalesce(max(numero), 0) + 1 into v_numero from public.recibos where empresa_id = v_empresa;
  v_token := public.token_nuevo();
  insert into public.recibos (empresa_id, pago_id, numero, token, detalle)
  values (v_empresa, p_pago_id, v_numero, v_token, public.detalle_recibo(p_pago_id));
  return jsonb_build_object('numero', v_numero, 'token', v_token);
end;
$$;

-- -----------------------------------------------------------------------------
-- Lo que muestra el PDF, con el link secreto (sin sesión)
-- -----------------------------------------------------------------------------
create or replace function public.recibo_publico(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select r.detalle || jsonb_build_object(
    'numero', r.numero,
    'empresa', e.nombre,
    'cuit', e.cuit,
    'emitido_en', r.creado_en,
    'anulado', p.anulado_en is not null)
    || case when p.anulado_en is not null then jsonb_build_object('a_favor_centavos', 0) else '{}'::jsonb end
  from public.recibos r
  join public.pagos p on p.id = r.pago_id
  join public.empresas e on e.id = r.empresa_id
  where p_token ~ '^[0-9a-f]{64}$' and r.token = p_token
$$;

revoke all on function public.emitir_recibo(uuid) from public, anon;
grant execute on function public.emitir_recibo(uuid) to authenticated;
revoke all on function public.recibo_publico(text) from public;
grant execute on function public.recibo_publico(text) to anon, authenticated;
revoke all on function public.blindar_recibo() from public, anon, authenticated;
revoke all on function public.auditar_recibo() from public, anon, authenticated;
revoke all on function public.detalle_recibo(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Un pago se aplica solo a autos de su mismo cliente (la app ya lo hacía; ahora también la base,
-- porque el recibo es público y listaría autos de otro). Igual a la versión anterior + ese control.
-- -----------------------------------------------------------------------------
create or replace function public.validar_aplicacion()
returns trigger
language plpgsql
as $$
declare
  v_pago  public.pagos%rowtype;
  v_item  public.items_viaje%rowtype;
  v_aplicado_pago  bigint;
  v_cobrado_item   bigint;
begin
  if tg_op = 'UPDATE' then
    return new;
  end if;

  select * into v_pago from public.pagos where id = new.pago_id for update;
  select * into v_item from public.items_viaje where id = new.item_id for update;

  if v_pago.id is null then
    raise exception 'El pago no existe';
  end if;
  if v_item.id is null then
    raise exception 'El auto no existe';
  end if;
  if v_pago.anulado_en is not null then
    raise exception 'El pago está anulado';
  end if;
  if v_item.cancelado then
    raise exception 'El auto está cancelado: no se le aplican pagos' using errcode = '22023';
  end if;
  if v_pago.empresa_id is distinct from v_item.empresa_id
     or new.empresa_id is distinct from v_pago.empresa_id then
    raise exception 'El pago y el ítem son de empresas distintas';
  end if;
  if v_pago.cliente_id <> v_item.cliente_id then
    raise exception 'El pago es de otro cliente: no se aplica a este auto' using errcode = '22023';
  end if;
  if v_pago.moneda <> v_item.moneda then
    raise exception 'El pago está en % y el ítem en %', v_pago.moneda, v_item.moneda;
  end if;

  select coalesce(sum(a.monto_centavos), 0) into v_aplicado_pago
  from public.aplicaciones_pago a
  where a.pago_id = new.pago_id and a.id <> new.id and a.desaplicado_en is null;

  if v_aplicado_pago + new.monto_centavos > v_pago.monto_centavos then
    raise exception 'Se aplicaría más que el monto del pago';
  end if;

  select coalesce(sum(a.monto_centavos), 0) into v_cobrado_item
  from public.aplicaciones_pago a
  join public.pagos p on p.id = a.pago_id and p.anulado_en is null
  where a.item_id = new.item_id and a.id <> new.id and a.desaplicado_en is null;

  if v_cobrado_item + new.monto_centavos > v_item.precio_centavos then
    raise exception 'Se cobraría más que el precio del ítem';
  end if;

  return new;
end;
$$;
