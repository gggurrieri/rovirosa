-- Asistente con IA, paso 1 de acciones: el asistente PROPONE cambiar el estado de un viaje y la
-- persona confirma con un toque. La IA nunca escribe: la propuesta la registra la server action con
-- lo que armó el código (no el modelo), y el cambio lo hace cambiar_estado_viaje con la sesión de quien
-- confirma (RLS, permisos, auditoría). Esta tabla mide cuántas se confirman, se descartan, se deshacen
-- o fallan. Sin texto ni datos personales.
--
-- Solo «en retiro» y «en viaje»: «entregado» queda en la pantalla del viaje (entrega con firma, y
-- deshacerla borra las fechas de entrega de todos los autos).

-- -----------------------------------------------------------------------------
-- 1. Tabla
-- -----------------------------------------------------------------------------
create table if not exists public.propuestas_ia (
  id           bigint generated always as identity primary key,
  empresa_id   uuid not null references public.empresas (id),
  quien        uuid not null,
  -- Soporte con perfil en la empresa: no cuenta para las métricas.
  es_soporte   boolean not null default false,
  consulta_id  bigint not null references public.consultas_ia (id),
  viaje_id     uuid not null references public.viajes (id),
  dia          date not null,
  accion       text not null default 'estado_viaje' check (accion in ('estado_viaje')),
  desde        text not null,
  hacia        text not null,
  check ((desde, hacia) in (('programado', 'en_retiro'), ('reprogramado', 'en_retiro'),
                            ('programado', 'en_viaje'), ('reprogramado', 'en_viaje'), ('en_retiro', 'en_viaje'))),
  resultado    text not null default 'propuesta'
               check (resultado in ('propuesta', 'confirmada', 'descartada', 'deshecha', 'error')),
  creada_en    timestamptz not null default now(),
  cerrada_en   timestamptz,
  deshecha_en  timestamptz,
  check ((resultado = 'propuesta') = (cerrada_en is null)),
  check ((resultado = 'deshecha') = (deshecha_en is not null))
);
create index if not exists propuestas_ia_empresa_dia on public.propuestas_ia (empresa_id, dia);
create index if not exists propuestas_ia_dia on public.propuestas_ia (dia);
create index if not exists propuestas_ia_consulta on public.propuestas_ia (consulta_id);
create index if not exists propuestas_ia_viaje on public.propuestas_ia (viaje_id);
alter table public.propuestas_ia enable row level security;
revoke all on public.propuestas_ia from public, anon, authenticated;

-- Nada se borra; los campos fijos no cambian; solo propuesta → confirmada|descartada|error y confirmada → deshecha.
create or replace function public.blindar_propuesta_ia()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE'
     or (new.empresa_id, new.quien, new.es_soporte, new.consulta_id, new.viaje_id, new.dia, new.accion, new.desde, new.hacia, new.creada_en)
        is distinct from
        (old.empresa_id, old.quien, old.es_soporte, old.consulta_id, old.viaje_id, old.dia, old.accion, old.desde, old.hacia, old.creada_en)
     or not ((old.resultado = 'propuesta' and new.resultado in ('confirmada', 'descartada', 'error'))
             or (old.resultado = 'confirmada' and new.resultado = 'deshecha')) then
    raise exception 'Propuesta cerrada o campo fijo' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.blindar_propuesta_ia() from public, anon, authenticated;
drop trigger if exists trg_blindar_propuesta_ia on public.propuestas_ia;
create trigger trg_blindar_propuesta_ia before update or delete on public.propuestas_ia
for each row execute function public.blindar_propuesta_ia();

-- -----------------------------------------------------------------------------
-- 2. Registrar (la server action, con lo que armó el código)
-- -----------------------------------------------------------------------------
-- Atada a una consulta propia de los últimos 15 minutos, como mucho 3 por consulta: así el volumen lo
-- frenan los topes de consultas que ya existen. El mismo error para una consulta ajena o inexistente.
create or replace function public.registrar_propuesta_ia(p_consulta bigint, p_viaje uuid, p_hacia text)
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_quien uuid := auth.uid();
  v_rol text := public.mi_rol();
  v_estado text;
  v_id bigint;
begin
  if v_quien is null or v_empresa is null or v_rol is null or v_rol not in ('dueno', 'administrativo')
     or not public.puedo_editar()
     or not public.funcion_activa_en(v_empresa, 'asistente_beta')
     or coalesce((select a.modo from public.asistente_empresa a where a.empresa_id = v_empresa), 'beta') <> 'ia' then
    raise exception 'No podés usar el asistente para cambiar viajes' using errcode = '42501';
  end if;
  -- for update: dos registros a la vez sobre la misma consulta no se saltan el tope de 3.
  perform 1 from public.consultas_ia c
  where c.id = p_consulta and c.quien = v_quien and c.empresa_id = v_empresa
    and c.reservada_en > now() - interval '15 minutes'
  for update;
  if not found or (select count(*) from public.propuestas_ia p where p.consulta_id = p_consulta) >= 3 then
    raise exception 'Propuesta inválida' using errcode = '22023';
  end if;
  -- Definer: el filtro por empresa va explícito.
  select v.estado into v_estado from public.viajes v where v.id = p_viaje and v.empresa_id = v_empresa;
  if v_estado is null or (v_estado, p_hacia) not in (('programado', 'en_retiro'), ('reprogramado', 'en_retiro'),
       ('programado', 'en_viaje'), ('reprogramado', 'en_viaje'), ('en_retiro', 'en_viaje')) then
    raise exception 'Propuesta inválida' using errcode = '22023';
  end if;
  insert into public.propuestas_ia (empresa_id, quien, es_soporte, consulta_id, viaje_id, dia, desde, hacia)
  values (v_empresa, v_quien, public.soy_admin_plataforma(), p_consulta, p_viaje, public.hoy_ar(), v_estado, p_hacia)
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.registrar_propuesta_ia(bigint, uuid, text) from public, anon;
grant  execute on function public.registrar_propuesta_ia(bigint, uuid, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Leer y cerrar (definer: solo filas propias)
-- -----------------------------------------------------------------------------
-- Bloquea la propuesta propia (for update) y la devuelve. Ajena o inexistente: sin filas.
create or replace function public.tomar_propuesta_ia(p_id bigint)
returns table (viaje_id uuid, desde text, hacia text, resultado text, cerrada_en timestamptz, vigente boolean)
language sql
volatile
security definer
set search_path = ''
as $$
  -- vigente: de menos de 15 minutos y con el asistente con IA todavía prendido en la empresa.
  select p.viaje_id, p.desde, p.hacia, p.resultado, p.cerrada_en,
         p.creada_en > now() - interval '15 minutes'
         and public.funcion_activa_en(p.empresa_id, 'asistente_beta')
         and coalesce((select a.modo from public.asistente_empresa a where a.empresa_id = p.empresa_id), 'beta') = 'ia'
  from public.propuestas_ia p
  where p.id = p_id and p.quien = auth.uid() and p.empresa_id = public.mi_empresa()
  for update
$$;
revoke execute on function public.tomar_propuesta_ia(bigint) from public, anon;
grant  execute on function public.tomar_propuesta_ia(bigint) to authenticated;

-- true si quedó en ese resultado (también si ya estaba). «confirmada» y «deshecha» solo si el viaje
-- está de verdad en el estado que corresponde y el cambio pasó en la misma transacción (ver abajo).
create or replace function public.cerrar_propuesta_ia(p_id bigint, p_resultado text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  p public.propuestas_ia%rowtype;
  v_estado text;
begin
  if p_resultado is null or p_resultado not in ('confirmada', 'descartada', 'deshecha', 'error') then
    raise exception 'Resultado inválido' using errcode = '22023';
  end if;
  select * into p from public.propuestas_ia x
  where x.id = p_id and x.quien = auth.uid() and x.empresa_id = public.mi_empresa()
  for update;
  if not found then return false; end if;
  if p.resultado = p_resultado then return true; end if;
  if not ((p.resultado = 'propuesta' and p_resultado in ('confirmada', 'descartada', 'error'))
          or (p.resultado = 'confirmada' and p_resultado = 'deshecha')) then
    return false;
  end if;
  if p_resultado in ('confirmada', 'deshecha') then
    -- Solo cuenta un cambio hecho en ESTA transacción por quien llama (confirmar/deshacer_propuesta_ia):
    -- llamada directa después de cambiar el viaje a mano, no infla las métricas. now() es fijo en la
    -- transacción, así que la fila de auditoría del cambio tiene exactamente este en.
    if p_resultado = 'deshecha' and p.cerrada_en < now() - interval '15 minutes' then
      return false;
    end if;
    select v.estado into v_estado from public.viajes v where v.id = p.viaje_id and v.empresa_id = p.empresa_id;
    if v_estado is distinct from (case when p_resultado = 'confirmada' then p.hacia else p.desde end)
       or not exists (select 1 from public.auditoria a
                      where a.tabla = 'viajes' and a.registro_id = p.viaje_id and a.en = now()
                        and a.usuario = auth.uid()
                        and a.despues ->> 'estado' = (case when p_resultado = 'confirmada' then p.hacia else p.desde end)) then
      return false;
    end if;
  end if;
  update public.propuestas_ia x
  set resultado = p_resultado,
      cerrada_en = coalesce(x.cerrada_en, now()),
      deshecha_en = case when p_resultado = 'deshecha' then now() else null end
  where x.id = p_id;
  return true;
end;
$$;
revoke execute on function public.cerrar_propuesta_ia(bigint, text) from public, anon;
grant  execute on function public.cerrar_propuesta_ia(bigint, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Confirmar y deshacer: INVOKER (cambiar_estado_viaje corre con la RLS y los permisos de quien toca)
-- -----------------------------------------------------------------------------
-- 'hecho' | 'ya' (doble toque). Si el viaje cambió mientras tanto, cambiar_estado_viaje da error y no
-- cambia nada (la action marca la propuesta como 'error' aparte).
create or replace function public.confirmar_propuesta_ia(p_id bigint)
returns text
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  p record;
begin
  select * into p from public.tomar_propuesta_ia(p_id);
  if not found then
    raise exception 'No se encontró la propuesta' using errcode = 'P0002';
  end if;
  if p.resultado = 'confirmada' then return 'ya'; end if;
  if p.resultado <> 'propuesta' then
    raise exception 'Esta propuesta ya no se puede confirmar' using errcode = '22023';
  end if;
  if not p.vigente then
    raise exception 'Esta propuesta venció: volvé a preguntar' using errcode = '22023';
  end if;
  perform public.cambiar_estado_viaje(p.viaje_id, p.desde, p.hacia, null);
  if not public.cerrar_propuesta_ia(p_id, 'confirmada') then
    raise exception 'No se pudo confirmar la propuesta' using errcode = '22023';
  end if;
  return 'hecho';
end;
$$;
revoke execute on function public.confirmar_propuesta_ia(bigint) from public, anon;
grant  execute on function public.confirmar_propuesta_ia(bigint) to authenticated;

-- Vuelve al estado anterior, dentro de los 15 minutos de confirmar. «reprogramado → en retiro» no tiene
-- vuelta (cambiar_estado_viaje no la permite). Si falla, la propuesta sigue confirmada.
create or replace function public.deshacer_propuesta_ia(p_id bigint)
returns text
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  p record;
begin
  select * into p from public.tomar_propuesta_ia(p_id);
  if not found then
    raise exception 'No se encontró la propuesta' using errcode = 'P0002';
  end if;
  if p.resultado = 'deshecha' then return 'ya'; end if;
  if p.resultado <> 'confirmada' or p.cerrada_en < now() - interval '15 minutes'
     or (p.desde, p.hacia) not in (('programado', 'en_retiro'), ('programado', 'en_viaje'),
                                   ('reprogramado', 'en_viaje'), ('en_retiro', 'en_viaje')) then
    raise exception 'Este cambio ya no se puede deshacer desde acá: hacelo desde el viaje' using errcode = '22023';
  end if;
  perform public.cambiar_estado_viaje(p.viaje_id, p.hacia, p.desde, null);
  if not public.cerrar_propuesta_ia(p_id, 'deshecha') then
    raise exception 'No se pudo deshacer' using errcode = '22023';
  end if;
  return 'hecho';
end;
$$;
revoke execute on function public.deshacer_propuesta_ia(bigint) from public, anon;
grant  execute on function public.deshacer_propuesta_ia(bigint) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Backoffice: las propuestas del mes, por resultado y por empresa (cuerpo copiado de 20270124)
-- -----------------------------------------------------------------------------
create or replace function public.asistente_ia_plataforma()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_hoy date := public.hoy_ar();
  v_mes date := date_trunc('month', public.hoy_ar())::date;
begin
  if not public.soporte_con_llave() then
    return null;
  end if;
  return jsonb_build_object(
    'hoy', v_hoy,
    'tope_global', (select c.tope_ia_diario from public.plataforma_config c),
    'usadas_hoy_global', (select count(*) from public.consultas_ia q
                          where q.dia = v_hoy and q.resultado not in ('tope_empresa', 'tope_global')),
    'empresas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'nombre', e.nombre, 'es_prueba', e.es_prueba,
               'funcion_activa', public.funcion_activa_en(e.id, 'asistente_beta'),
               'modo', coalesce(a.modo, 'beta'),
               'tope', coalesce(a.tope_diario, 50),
               'hoy', (select count(*) from public.consultas_ia q
                       where q.empresa_id = e.id and q.dia = v_hoy and q.resultado not in ('tope_empresa', 'tope_global')),
               'hoy_rechazos_tope', (select count(*) from public.consultas_ia q
                                     where q.empresa_id = e.id and q.dia = v_hoy and q.resultado in ('tope_empresa', 'tope_global')),
               'abandonadas', (select count(*) from public.consultas_ia q
                               where q.empresa_id = e.id and q.resultado = 'reservada' and q.reservada_en < now() - interval '15 minutes'),
               'mes_consultas', (select count(*) from public.consultas_ia q
                                 where q.empresa_id = e.id and q.dia >= v_mes and not q.es_soporte
                                   and q.resultado not in ('tope_empresa', 'tope_global')),
               'mes_costo_micro_usd', (select coalesce(sum(q.costo_micro_usd), 0) from public.consultas_ia q
                                       where q.empresa_id = e.id and q.dia >= v_mes),
               'pct_respondidas', (select case when count(*) = 0 then null
                                               else round(100.0 * count(*) filter (where q.resultado = 'respondida') / count(*)) end
                                   from public.consultas_ia q
                                   where q.empresa_id = e.id and q.dia >= v_mes and not q.es_soporte
                                     and q.resultado not in ('reservada', 'tope_empresa', 'tope_global')),
               'mes_propuestas', (select count(*) from public.propuestas_ia p
                                  where p.empresa_id = e.id and p.dia >= v_mes and not p.es_soporte),
               'mes_confirmadas', (select count(*) from public.propuestas_ia p
                                   where p.empresa_id = e.id and p.dia >= v_mes and not p.es_soporte
                                     and p.resultado in ('confirmada', 'deshecha')),
               'mes_deshechas', (select count(*) from public.propuestas_ia p
                                 where p.empresa_id = e.id and p.dia >= v_mes and not p.es_soporte and p.resultado = 'deshecha'))
             order by e.es_prueba, e.nombre)
      from public.empresas e
      left join public.asistente_empresa a on a.empresa_id = e.id
      where public.funcion_activa_en(e.id, 'asistente_beta') or a.empresa_id is not null), '[]'::jsonb),
    'por_herramienta', coalesce((
      select jsonb_agg(jsonb_build_object('herramienta', h, 'n', n, 'pct_respondidas', pct) order by n desc, h)
      from (
        select h, count(*) as n,
               round(100.0 * count(*) filter (where q.resultado = 'respondida') / count(*)) as pct
        from public.consultas_ia q, unnest(q.herramientas) h
        where q.dia >= v_mes and not q.es_soporte
        group by h
      ) x), '[]'::jsonb),
    'por_resultado', coalesce((
      select jsonb_object_agg(resultado, n)
      from (select q.resultado, count(*) as n from public.consultas_ia q
            where q.dia >= v_mes and not q.es_soporte group by q.resultado) x), '{}'::jsonb),
    -- Propuestas del asistente (paso 1): «sin_respuesta» = siguen abiertas después de 15 minutos.
    'propuestas_por_resultado', coalesce((
      select jsonb_object_agg(r, n)
      from (select case when p.resultado = 'propuesta' and p.creada_en < now() - interval '15 minutes' then 'sin_respuesta'
                        else p.resultado end as r, count(*) as n
            from public.propuestas_ia p
            where p.dia >= v_mes and not p.es_soporte group by 1) x), '{}'::jsonb),
    'cambios', coalesce((
      select jsonb_agg(jsonb_build_object('en', a.en, 'empresa', (select nombre from public.empresas where id = a.empresa_id),
               'antes', a.antes, 'despues', a.despues) order by a.en desc, a.id desc)
      from (select * from public.auditoria where tabla in ('asistente_empresa', 'plataforma_config')
            and (tabla = 'asistente_empresa' or despues ? 'tope_ia_diario')
            order by en desc, id desc limit 20) a), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.asistente_ia_plataforma() from public, anon;
grant  execute on function public.asistente_ia_plataforma() to authenticated;
