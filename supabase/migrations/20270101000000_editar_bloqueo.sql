-- =============================================================================
-- TrakRoad · Editar un bloqueo (fechas, motivo y notas)
--   Antes un bloqueo solo se anulaba y había que cargar otro. Ahora se corrige
--   con editar_bloqueo(): mismas validaciones que al crearlo, avisa los choques
--   con viajes y el cambio queda en la auditoría (valor anterior y nuevo).
--   Qué se bloquea (unidad o chofer) no cambia: para eso se anula y se carga otro.
--   Un UPDATE directo a la tabla sigue rechazado: solo se edita con la función.
--   Además: quien anula es siempre el usuario de la sesión, y creado_por/creado_en no cambian.
-- Se puede volver a correr sin error.
-- =============================================================================

create or replace function public.proteger_bloqueo()
returns trigger
language plpgsql
as $$
declare
  -- Lo marca editar_bloqueo() solo durante su propia transacción, para ese bloqueo.
  v_editando boolean := coalesce(current_setting('rovirosa.editando_bloqueo', true), '') = old.id::text;
begin
  if old.anulado_en is not null then
    raise exception 'El bloqueo ya estaba anulado' using errcode = '22023';
  end if;
  if (new.unidad_id, new.chofer_id, new.empresa_id) is distinct from (old.unidad_id, old.chofer_id, old.empresa_id) then
    raise exception 'Un bloqueo no cambia de unidad o chofer: anulalo y cargá otro' using errcode = '22023';
  end if;
  -- Quién y cuándo lo cargó no se reescribe.
  if (new.creado_por, new.creado_en) is distinct from (old.creado_por, old.creado_en) then
    raise exception 'Un bloqueo no cambia quién ni cuándo lo cargó' using errcode = '22023';
  end if;
  if (new.desde, new.hasta, new.motivo, new.notas) is distinct from (old.desde, old.hasta, old.motivo, old.notas)
     and not v_editando then
    raise exception 'Un bloqueo no se edita directo: usá editar_bloqueo' using errcode = '22023';
  end if;
  if new.anulado_en is not null then
    if nullif(trim(coalesce(new.anulado_motivo, '')), '') is null then
      raise exception 'Escribí el motivo' using errcode = '22023';
    end if;
    -- Quien anula es siempre el usuario de la sesión (no se puede atribuir a otro).
    new.anulado_por := auth.uid();
  end if;
  return new;
end;
$$;

-- Devuelve { id, choques: [{ numero, fecha_salida }] }, igual que crear_bloqueo().
create or replace function public.editar_bloqueo(
  p_id uuid, p_desde date, p_hasta date, p_motivo text, p_notas text
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_b public.bloqueos_disponibilidad%rowtype;
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para editar bloqueos' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null then
    raise exception 'Elegí las fechas' using errcode = '22023';
  end if;
  if p_hasta < p_desde then
    raise exception 'La fecha "hasta" no puede ser antes de "desde"' using errcode = '22023';
  end if;
  if p_hasta - p_desde > 365 then
    raise exception 'Un bloqueo dura hasta un año' using errcode = '22023';
  end if;
  if coalesce(p_motivo, '') not in ('service', 'vtv', 'taller', 'franco', 'vacaciones', 'otro') then
    raise exception 'Elegí el motivo' using errcode = '22023';
  end if;
  if length(coalesce(p_notas, '')) > 300 then
    raise exception 'Las notas van hasta 300 letras' using errcode = '22023';
  end if;

  -- RLS: solo se ven (y se encuentran) los bloqueos de la propia empresa.
  select * into v_b from public.bloqueos_disponibilidad where id = p_id for update;
  if not found or v_b.anulado_en is not null then
    raise exception 'No se encontró el bloqueo (o ya estaba anulado)' using errcode = 'P0002';
  end if;

  perform set_config('rovirosa.editando_bloqueo', p_id::text, true);
  perform set_config('rovirosa.motivo', 'Edición de bloqueo', true);
  update public.bloqueos_disponibilidad
  set desde = p_desde, hasta = p_hasta, motivo = p_motivo, notas = nullif(trim(coalesce(p_notas, '')), '')
  where id = p_id;
  perform set_config('rovirosa.editando_bloqueo', '', true);

  return jsonb_build_object(
    'id', p_id,
    'choques', coalesce((
      select jsonb_agg(jsonb_build_object('numero', v.numero, 'fecha_salida', v.fecha_salida) order by v.fecha_salida, v.numero)
      from public.viajes v
      where v.estado <> 'cancelado'
        and ((v_b.unidad_id is not null and v.unidad_id = v_b.unidad_id) or (v_b.chofer_id is not null and v.chofer_id = v_b.chofer_id))
        and v.fecha_salida <= p_hasta
        and coalesce(v.fecha_llegada_estimada, v.fecha_salida) >= p_desde
    ), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.editar_bloqueo(uuid, date, date, text, text) from public, anon;
grant  execute on function public.editar_bloqueo(uuid, date, date, text, text) to authenticated;
