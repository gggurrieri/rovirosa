-- =============================================================================
-- Exportar todos los datos (solo el dueño)
-- =============================================================================
-- La exportación lee con la sesión del dueño: RLS sigue separando empresas.
-- Esta migración agrega lo que falta para que eso sea seguro:
--   1. La auditoría deja de guardar secretos (tokens del link del chofer y del
--      calendario) y limpia los que ya tenía.
--   2. Los cambios de configuración de la empresa quedan con su empresa_id.
--   3. Vistas de exportación sin firma ni tokens.
--   4. registrar_exportacion(): solo el dueño, queda en la auditoría.

-- -----------------------------------------------------------------------------
-- 1 y 2. Auditoría sin secretos y con empresa en los cambios de "empresas"
-- -----------------------------------------------------------------------------
create or replace function public.registrar_auditoria()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_fila jsonb := to_jsonb(coalesce(new, old));
begin
  if tg_op = 'UPDATE' and to_jsonb(old) = to_jsonb(new) then
    return new;
  end if;
  insert into public.auditoria (empresa_id, tabla, registro_id, accion, antes, despues, motivo)
  values (
    coalesce(v_fila ->> 'empresa_id', case when tg_table_name = 'empresas' then v_fila ->> 'id' end)::uuid,
    tg_table_name,
    coalesce(v_fila ->> 'id', v_fila ->> 'user_id')::uuid,
    tg_op,
    -- Un token es una llave de acceso (link del chofer, calendario): no se copia.
    case when tg_op <> 'INSERT' then to_jsonb(old) - 'token' end,
    case when tg_op <> 'DELETE' then to_jsonb(new) - 'token' end,
    nullif(current_setting('rovirosa.motivo', true), '')
  );
  return coalesce(new, old);
end;
$$;

-- Se quita el secreto, no se borra el registro.
update public.auditoria
set antes = antes - 'token', despues = despues - 'token'
where (antes ? 'token') or (despues ? 'token');

-- Los cambios de configuración que quedaron sin empresa.
update public.auditoria
set empresa_id = registro_id
where tabla = 'empresas' and empresa_id is null
  and exists (select 1 from public.empresas e where e.id = auditoria.registro_id);

create index if not exists auditoria_empresa_id on public.auditoria (empresa_id, id);

-- -----------------------------------------------------------------------------
-- 3. Vistas de exportación (security_invoker: respetan RLS de quien consulta)
-- -----------------------------------------------------------------------------
-- Constancias sin la firma (imagen) ni el link de la constancia.
create or replace view public.v_export_constancias with (security_invoker = true) as
select
  c.id,
  c.numero,
  v.numero as viaje_numero,
  cl.nombre as cliente,
  c.receptor_nombre,
  c.receptor_dni,
  c.observaciones,
  c.fecha,
  c.entregado_en,
  case when c.link_id is not null then 'Chofer (link)' else coalesce(p.nombre, 'Usuario') end as cargada_por,
  c.anulada_en,
  c.anulada_motivo,
  pa.nombre as anulada_por
from public.constancias c
join public.viajes v on v.id = c.viaje_id
join public.clientes cl on cl.id = c.cliente_id
left join public.perfiles p on p.user_id = c.registrado_por
left join public.perfiles pa on pa.user_id = c.anulada_por
where public.mi_rol() = 'dueno';

-- Historial de cambios con el nombre de quien lo hizo, sin secretos y sin los emails de los
-- usuarios (minimización: el nombre alcanza para saber quién hizo qué).
create or replace view public.v_export_auditoria with (security_invoker = true) as
select
  a.id,
  a.en,
  a.tabla,
  a.registro_id,
  a.accion,
  a.motivo,
  coalesce(p.nombre, case when a.usuario is null then 'Sistema o link del chofer' else 'Usuario' end) as usuario,
  a.antes - 'token' - 'firma' - 'email' as antes,
  a.despues - 'token' - 'firma' - 'email' as despues
from public.auditoria a
left join public.perfiles p on p.user_id = a.usuario;

revoke all on public.v_export_constancias, public.v_export_auditoria from public, anon;
grant select on public.v_export_constancias, public.v_export_auditoria to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Registrar la exportación (solo el dueño, hasta 10 por hora)
-- -----------------------------------------------------------------------------
create or replace function public.registrar_exportacion(p_resumen jsonb default '{}'::jsonb)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_id uuid := gen_random_uuid();
  v_empresa uuid := public.mi_empresa();
begin
  if auth.uid() is null or v_empresa is null then
    raise exception 'Iniciá sesión para exportar.' using errcode = '42501';
  end if;
  if public.mi_rol() is distinct from 'dueno' then
    raise exception 'Solo el dueño puede exportar los datos.' using errcode = '42501';
  end if;
  if p_resumen is null or jsonb_typeof(p_resumen) <> 'object' or length(p_resumen::text) > 4000 then
    raise exception 'Resumen de exportación inválido.';
  end if;
  -- De a una por empresa: sin esto, varios pedidos juntos pasarían el tope a la vez.
  perform pg_advisory_xact_lock(hashtext('exportacion:' || v_empresa::text));
  if (select count(*) from public.auditoria
      where empresa_id = v_empresa and tabla = 'exportacion' and en > now() - interval '1 hour') >= 10 then
    raise exception 'Exportaste muchas veces seguidas. Probá de nuevo en un rato.';
  end if;
  insert into public.auditoria (empresa_id, tabla, registro_id, accion, despues, usuario)
  values (v_empresa, 'exportacion', v_id, 'EXPORTAR', p_resumen, auth.uid());
  return v_id;
end;
$$;

revoke execute on function public.registrar_exportacion(jsonb) from public, anon;
grant execute on function public.registrar_exportacion(jsonb) to authenticated;
