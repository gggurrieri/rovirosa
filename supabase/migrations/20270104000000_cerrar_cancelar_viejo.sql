-- Cierra la función vieja cancelar_viaje(uuid, text, text, text): desde 20270103 la app usa la de
-- 5 datos (con motivo), y la vieja permitía cancelar sin motivo (el viaje quedaba «Sin dato»).
--
-- La nueva es security invoker y llamaba a la vieja, así que quien la usa necesitaba permiso sobre
-- las dos. Por eso primero la nueva pasa a tener toda la lógica adentro (igual que la vieja: permiso,
-- viaje bloqueado, estado, auto por auto con cancelar_item) y recién después se saca el permiso.
-- La vieja no se borra (nada se borra): queda sin permiso para authenticated.
--
-- También se cierra el otro camino para cancelar sin motivo: cambiar_estado_viaje(…, 'cancelado')
-- (o un update directo). Un viaje pasa a «Cancelado» solo desde cancelar_viaje.

create or replace function public.proteger_cancelacion()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    -- (fila) is null solo es verdadero si las cuatro están vacías.
    if not ((new.cancelado_tipo, new.cancelado_motivo, new.cancelado_en, new.cancelado_montos) is null) then
      raise exception 'El motivo de la cancelación no se edita' using errcode = '42501';
    end if;
    return new;
  end if;
  if coalesce(current_setting('rovirosa.cancelando', true), '') = 'si' then
    return new;
  end if;
  if new.estado = 'cancelado' and old.estado is distinct from 'cancelado' then
    raise exception 'Para cancelar un viaje usá «Cancelar viaje» y elegí el motivo' using errcode = '22023';
  end if;
  if (new.cancelado_tipo, new.cancelado_motivo, new.cancelado_en, new.cancelado_montos)
     is distinct from (old.cancelado_tipo, old.cancelado_motivo, old.cancelado_en, old.cancelado_montos) then
    raise exception 'El motivo de la cancelación no se edita' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.cancelar_viaje(
  p_viaje_id uuid,
  p_desde    text,
  p_anticipo text,
  p_motivo   text,
  p_tipo     text
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_detalle text := nullif(trim(coalesce(p_motivo, '')), '');
  v_texto   text;
  v_estado  text;
  v_item    uuid;
  v_montos  jsonb;
begin
  if coalesce(p_tipo, '') not in ('cliente_desistio', 'reprogramado', 'sin_unidad', 'precio', 'clima_ruta', 'otro') then
    raise exception 'Elegí el motivo de la cancelación' using errcode = '22023';
  end if;
  if p_tipo = 'otro' and v_detalle is null then
    raise exception 'Contá el motivo en «Otro»' using errcode = '22023';
  end if;
  if char_length(v_detalle) > 300 then
    raise exception 'El detalle es muy largo (máximo 300 letras)' using errcode = '22023';
  end if;
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para cancelar viajes' using errcode = '42501';
  end if;

  -- Bloquea el viaje antes de leer los precios (que nadie los edite en el medio).
  select estado into v_estado from public.viajes where id = p_viaje_id for update;
  if not found then
    raise exception 'No se encontró el viaje' using errcode = 'P0002';
  end if;
  if v_estado <> p_desde then
    raise exception 'El viaje cambió mientras lo mirabas. Recargá la página';
  end if;
  if v_estado not in ('programado', 'reprogramado', 'en_retiro') then
    raise exception 'Solo se cancela un viaje que todavía no salió' using errcode = '22023';
  end if;

  select jsonb_object_agg(moneda, total) into v_montos
  from (select moneda, sum(precio_centavos) as total
        from public.items_viaje where viaje_id = p_viaje_id and not cancelado group by moneda) m;

  -- Texto para la auditoría (y para cancelar_item, que con pagos pide motivo).
  v_texto := coalesce(public.nombre_motivo_cancelacion(p_tipo) || ': ' || v_detalle, public.nombre_motivo_cancelacion(p_tipo));
  perform set_config('rovirosa.motivo', v_texto, true);
  for v_item in select id from public.items_viaje where viaje_id = p_viaje_id and not cancelado
  loop
    perform public.cancelar_item(v_item, p_anticipo, v_texto);
  end loop;

  perform set_config('rovirosa.cancelando', 'si', true);
  update public.viajes
     set estado = 'cancelado', cancelado_tipo = p_tipo, cancelado_motivo = v_detalle, cancelado_en = now(), cancelado_montos = v_montos
   where id = p_viaje_id;
  perform set_config('rovirosa.cancelando', '', true);
end;
$$;
revoke execute on function public.cancelar_viaje(uuid, text, text, text, text) from public, anon;
grant  execute on function public.cancelar_viaje(uuid, text, text, text, text) to authenticated;

revoke execute on function public.cancelar_viaje(uuid, text, text, text) from public, anon, authenticated;
comment on function public.cancelar_viaje(uuid, text, text, text) is
  'Reemplazada por cancelar_viaje(uuid, text, text, text, text) en 20270104. Sin permiso para nadie: se conserva para no borrar.';
