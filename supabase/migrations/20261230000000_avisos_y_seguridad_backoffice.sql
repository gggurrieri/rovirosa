-- =============================================================================
-- Avisos a los usuarios + seguridad del backoffice
-- =============================================================================
-- 1. Para CAMBIAR algo desde el backoffice (funcionalidades, avisos) hace falta haber entrado
--    con Face ID hace 15 minutos o menos: una sesión de soporte robada o un equipo olvidado
--    abierto no alcanza para apagar funciones en todas las empresas. Para mirar sigue alcanzando
--    con haber entrado con Face ID.
-- 2. El interruptor general (todas las empresas) pide un motivo, que queda en la auditoría.
-- 3. Avisos: soporte publica un mensaje para todas las empresas o para una, con fecha de inicio
--    y de fin (por ejemplo, «el sábado de 22 a 23 h TrakRoad no va a andar»). Lo ven el dueño y
--    la oficina arriba de cada pantalla. No se borran: se terminan antes de tiempo.
--
-- Ojo: los interruptores de funcionalidades son de PRODUCTO, no un límite de seguridad. Frenan
-- lo nuevo (altas) pero no, por ejemplo, editar o anular lo ya cargado. El futuro «solo lectura
-- si no paga» necesita su propio control en la base.

-- -----------------------------------------------------------------------------
-- 1. Face ID reciente
-- -----------------------------------------------------------------------------
create or replace function public.soporte_con_llave_reciente()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.soy_admin_plataforma() and exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) m
    where m ->> 'method' = 'passkey'
      and jsonb_typeof(m -> 'timestamp') = 'number'
      and (m ->> 'timestamp')::numeric >= extract(epoch from now()) - 15 * 60
  )
$$;
revoke execute on function public.soporte_con_llave_reciente() from public, anon;
grant  execute on function public.soporte_con_llave_reciente() to authenticated;

-- Para escribir: soporte, con Face ID, y reciente. Cada caso con su error (la app explica qué hacer).
create or replace function public.exigir_soporte_para_cambiar()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.soporte_con_llave() then
    raise exception 'Solo soporte de TrakRoad, entrando con Face ID' using errcode = '42501';
  end if;
  if not public.soporte_con_llave_reciente() then
    raise exception 'Por seguridad, volvé a identificarte con Face ID' using errcode = '28000';
  end if;
end;
$$;
revoke execute on function public.exigir_soporte_para_cambiar() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Prender y apagar: Face ID reciente y, para todas las empresas, con motivo
-- -----------------------------------------------------------------------------
drop function if exists public.cambiar_funcion(uuid, text, boolean);
create or replace function public.cambiar_funcion(p_empresa uuid, p_funcion text, p_activa boolean, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes boolean;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  perform public.exigir_soporte_para_cambiar();
  if p_activa is null or not exists (select 1 from public.funciones where clave = p_funcion) then
    raise exception 'Funcionalidad inválida' using errcode = '22023';
  end if;
  if char_length(coalesce(v_motivo, '')) > 200 then
    raise exception 'El motivo es muy largo (hasta 200 letras)' using errcode = '22023';
  end if;
  -- El motivo solo se guarda en el interruptor general: la auditoría de una empresa la lee su dueño,
  -- y ahí no tiene que aparecer una nota interna de soporte.
  if p_empresa is not null then
    v_motivo := null;
  end if;
  if p_empresa is null then
    if char_length(coalesce(v_motivo, '')) < 5 then
      raise exception 'Contá el motivo: cambia para todas las empresas' using errcode = '22023';
    end if;
    select not apagada_global into v_antes from public.funciones where clave = p_funcion;
    update public.funciones set apagada_global = not p_activa, cambiado_en = now(), cambiado_por = auth.uid()
    where clave = p_funcion;
  else
    if not exists (select 1 from public.empresas where id = p_empresa) then
      raise exception 'Empresa inválida' using errcode = '22023';
    end if;
    select coalesce(fe.activa, f.por_defecto) into v_antes
    from public.funciones f left join public.funciones_empresa fe on fe.funcion = f.clave and fe.empresa_id = p_empresa
    where f.clave = p_funcion;
    insert into public.funciones_empresa (empresa_id, funcion, activa, cambiado_en, cambiado_por)
    values (p_empresa, p_funcion, p_activa, now(), auth.uid())
    on conflict (empresa_id, funcion) do update
      set activa = excluded.activa, cambiado_en = excluded.cambiado_en, cambiado_por = excluded.cambiado_por;
  end if;
  insert into public.auditoria (empresa_id, tabla, registro_id, accion, antes, despues)
  values (p_empresa, case when p_empresa is null then 'funciones' else 'funciones_empresa' end, p_empresa, 'UPDATE',
          jsonb_build_object('funcion', p_funcion, 'activa', v_antes),
          jsonb_strip_nulls(jsonb_build_object('funcion', p_funcion, 'activa', p_activa, 'motivo', v_motivo)));
end;
$$;
revoke execute on function public.cambiar_funcion(uuid, text, boolean, text) from public, anon;
grant  execute on function public.cambiar_funcion(uuid, text, boolean, text) to authenticated;

-- El backoffice: además, si la empresa pide fotos obligatorias (para avisar antes de apagarlas)
-- y el motivo de cada cambio.
create or replace function public.funciones_plataforma()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.soporte_con_llave() then
    return null;
  end if;
  return jsonb_build_object(
    'catalogo', (
      select jsonb_agg(jsonb_build_object('clave', f.clave, 'nombre', f.nombre, 'descripcion', f.descripcion,
               'por_defecto', f.por_defecto, 'depende_de', f.depende_de, 'apagada_global', f.apagada_global) order by f.orden)
      from public.funciones f),
    'empresas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'nombre', e.nombre, 'es_prueba', e.es_prueba, 'fotos_obligatorias', e.fotos_obligatorias,
               'activas', (select coalesce(jsonb_agg(f.clave order by f.orden), '[]'::jsonb) from public.funciones f
                           where public.funcion_activa_en(e.id, f.clave)),
               'elegidas', (select coalesce(jsonb_object_agg(fe.funcion, fe.activa), '{}'::jsonb)
                            from public.funciones_empresa fe where fe.empresa_id = e.id))
             order by e.es_prueba, e.nombre)
      from public.empresas e), '[]'::jsonb),
    'cambios', coalesce((
      select jsonb_agg(jsonb_build_object('en', a.en, 'empresa', (select nombre from public.empresas where id = a.empresa_id),
               'funcion', a.despues ->> 'funcion', 'activa', (a.despues ->> 'activa')::boolean,
               'motivo', a.despues ->> 'motivo') order by a.en desc, a.id desc)
      from (select * from public.auditoria where tabla in ('funciones', 'funciones_empresa') order by en desc, id desc limit 20) a
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.funciones_plataforma() from public, anon;
grant  execute on function public.funciones_plataforma() to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Avisos a los usuarios
-- -----------------------------------------------------------------------------
create table if not exists public.avisos (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid references public.empresas (id),  -- null: todas las empresas
  texto          text not null check (char_length(texto) between 3 and 200),
  tono           text not null check (tono in ('info', 'advertencia', 'urgente')),
  desde          timestamptz not null,
  hasta          timestamptz not null,
  creado_en      timestamptz not null default now(),
  creado_por     uuid not null,
  terminado_en   timestamptz,
  terminado_por  uuid,
  check (hasta > desde)
);
create index if not exists avisos_vigentes on public.avisos (hasta) where terminado_en is null;
alter table public.avisos enable row level security;
revoke all on public.avisos from public, anon, authenticated;

-- Los avisos vigentes para la empresa de quien pide (los urgentes primero; como mucho 3).
create or replace function public.mis_avisos()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'texto', a.texto, 'tono', a.tono, 'hasta', a.hasta)
                            order by a.orden, a.desde desc), '[]'::jsonb)
  from (
    select x.*, case x.tono when 'urgente' then 0 when 'advertencia' then 1 else 2 end as orden
    from public.avisos x
    where public.mi_empresa() is not null
      and (x.empresa_id is null or x.empresa_id = public.mi_empresa())
      and x.terminado_en is null and x.desde <= now() and x.hasta > now()
    order by orden, x.desde desc
    limit 3
  ) a
$$;
revoke execute on function public.mis_avisos() from public, anon;
grant  execute on function public.mis_avisos() to authenticated;

create or replace function public.crear_aviso(p_empresa uuid, p_texto text, p_tono text, p_desde timestamptz, p_hasta timestamptz)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_texto text := btrim(coalesce(p_texto, ''));
  v_id uuid;
begin
  perform public.exigir_soporte_para_cambiar();
  if char_length(v_texto) not between 3 and 200 then
    raise exception 'El mensaje va de 3 a 200 letras' using errcode = '22023';
  end if;
  if p_tono is null or p_tono not in ('info', 'advertencia', 'urgente') then
    raise exception 'Tono inválido' using errcode = '22023';
  end if;
  if p_desde is null or p_hasta is null or p_hasta <= p_desde then
    raise exception 'El fin tiene que ser después del inicio' using errcode = '22023';
  end if;
  if p_hasta <= now() then
    raise exception 'El aviso ya terminó: elegí un fin en el futuro' using errcode = '22023';
  end if;
  if p_hasta > p_desde + interval '60 days' or p_desde > now() + interval '180 days' then
    raise exception 'Un aviso dura hasta 60 días y empieza en los próximos 6 meses' using errcode = '22023';
  end if;
  if p_empresa is not null and not exists (select 1 from public.empresas where id = p_empresa) then
    raise exception 'Empresa inválida' using errcode = '22023';
  end if;
  -- Tope para no tapar la pantalla (los urgentes no se cierran): hasta 5 sin terminar por destino.
  if (select count(*) from public.avisos a
       where a.empresa_id is not distinct from p_empresa and a.terminado_en is null and a.hasta > now()) >= 5 then
    raise exception 'Ya hay 5 avisos activos o programados para ese destino: terminá alguno antes' using errcode = '22023';
  end if;
  insert into public.avisos (empresa_id, texto, tono, desde, hasta, creado_por)
  values (p_empresa, v_texto, p_tono, p_desde, p_hasta, auth.uid())
  returning id into v_id;
  insert into public.auditoria (empresa_id, tabla, registro_id, accion, despues)
  values (p_empresa, 'avisos', v_id, 'INSERT',
          jsonb_build_object('texto', v_texto, 'tono', p_tono, 'desde', p_desde, 'hasta', p_hasta));
  return v_id;
end;
$$;
revoke execute on function public.crear_aviso(uuid, text, text, timestamptz, timestamptz) from public, anon;
grant  execute on function public.crear_aviso(uuid, text, text, timestamptz, timestamptz) to authenticated;

-- Terminar antes de tiempo (no se borra: queda en la lista como terminado).
create or replace function public.terminar_aviso(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_empresa uuid;
begin
  perform public.exigir_soporte_para_cambiar();
  update public.avisos set terminado_en = now(), terminado_por = auth.uid()
  where id = p_id and terminado_en is null and hasta > now()
  returning empresa_id into v_empresa;
  if not found then
    raise exception 'Ese aviso no existe o ya terminó' using errcode = '22023';
  end if;
  insert into public.auditoria (empresa_id, tabla, registro_id, accion, despues)
  values (v_empresa, 'avisos', p_id, 'UPDATE', jsonb_build_object('terminado_en', now()));
end;
$$;
revoke execute on function public.terminar_aviso(uuid) from public, anon;
grant  execute on function public.terminar_aviso(uuid) to authenticated;

-- Para el backoffice: los últimos 30 avisos (vigentes, programados y terminados).
create or replace function public.avisos_plataforma()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when not public.soporte_con_llave() then null else coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', a.id, 'empresa', (select nombre from public.empresas where id = a.empresa_id),
             'texto', a.texto, 'tono', a.tono, 'desde', a.desde, 'hasta', a.hasta,
             'terminado_en', a.terminado_en, 'creado_en', a.creado_en) order by a.creado_en desc)
    from (select * from public.avisos order by creado_en desc limit 30) a
  ), '[]'::jsonb) end
$$;
revoke execute on function public.avisos_plataforma() from public, anon;
grant  execute on function public.avisos_plataforma() to authenticated;
