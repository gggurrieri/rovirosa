-- =============================================================================
-- Asistente con IA, etapa 1: responde con los datos de la empresa (solo consultas)
-- =============================================================================
-- Sigue siendo la funcionalidad «asistente_beta» del backoffice. Ahora la usan el dueño y el
-- administrativo (nunca el chofer) y tiene dos modos por empresa:
--   beta: como hasta ahora (guarda la pregunta y lleva a la pantalla);
--   ia:   una server action le pregunta a la API de Anthropic con herramientas de solo lectura que
--         corren con la sesión de quien pregunta (RLS). Si algo falla, vuelve al modo beta.
--
-- Tope diario de consultas con IA por empresa y uno global de plataforma. La reserva se hace ANTES de
-- llamar a la API y cuenta aunque la action muera sin cerrarla. Lo que de verdad limita la plata es el
-- límite de gasto de la consola de Anthropic: acá se cuentan consultas, y el costo lo informa la action
-- (sirve para el producto, nunca para facturar).
--
-- El modo y el tope NO van en «empresas»: el dueño puede editar cualquier columna de su empresa y se
-- subiría el tope. Van en una tabla aparte que solo escribe soporte con Face ID reciente.
-- consultas_ia no guarda el texto de la pregunta (lo guarda preguntas_asistente, que vence a los 90 días).
-- Nadie lee ni escribe estas tablas directo: solo con las funciones de abajo.

-- -----------------------------------------------------------------------------
-- 1. Tope global y descripción de la funcionalidad
-- -----------------------------------------------------------------------------
-- 0 = IA apagada para todas las empresas (la beta sigue andando).
alter table public.plataforma_config
  add column if not exists tope_ia_diario int not null default 200 check (tope_ia_diario between 0 and 100000);

update public.funciones
set nombre = 'Asistente',
    descripcion = 'Dueño y oficina preguntan con sus palabras. Beta: se guarda la pregunta. Con IA: responde con los datos.'
where clave = 'asistente_beta';

-- -----------------------------------------------------------------------------
-- 2. Modo y tope por empresa
-- -----------------------------------------------------------------------------
-- Sin default mi_empresa(): la escribe soporte, que es de otra empresa.
create table if not exists public.asistente_empresa (
  empresa_id   uuid primary key references public.empresas (id),
  modo         text not null default 'beta' check (modo in ('beta', 'ia')),
  tope_diario  int  not null default 50 check (tope_diario between 0 and 1000),
  cambiado_en  timestamptz not null default now(),
  cambiado_por uuid not null
);
alter table public.asistente_empresa enable row level security;
revoke all on public.asistente_empresa from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Consultas con IA (sin texto)
-- -----------------------------------------------------------------------------
create table if not exists public.consultas_ia (
  id               bigint generated always as identity primary key,
  empresa_id       uuid not null references public.empresas (id),
  quien            uuid not null,
  rol              text not null check (rol in ('dueno', 'administrativo')),
  -- Soporte con perfil en la empresa: cuenta para el tope (gasta igual) pero no para las métricas.
  es_soporte       boolean not null default false,
  -- El día argentino al reservar (hoy_ar()): el tope y el costo del mes salen de acá.
  dia              date not null,
  reservada_en     timestamptz not null default now(),
  resultado        text not null default 'reservada' check (resultado in (
                     'reservada', 'respondida', 'sin_herramienta', 'fallback_verificador',
                     'fallback_api', 'fallback_lento', 'fallback_sin_credito', 'rechazo',
                     'tope_empresa', 'tope_global')),
  cerrada_en       timestamptz,
  herramientas     text[] not null default '{}' check (cardinality(herramientas) <= 20),
  modelo           text check (modelo ~ '^[a-z0-9.-]{1,60}$'),
  tokens_entrada   int    check (tokens_entrada between 0 and 2000000),
  tokens_salida    int    check (tokens_salida between 0 and 200000),
  costo_micro_usd  bigint check (costo_micro_usd between 0 and 10000000),
  ms               int    check (ms between 0 and 600000),
  check ((resultado = 'reservada') = (cerrada_en is null))
);
create index if not exists consultas_ia_empresa_dia on public.consultas_ia (empresa_id, dia);
create index if not exists consultas_ia_dia on public.consultas_ia (dia);
create index if not exists consultas_ia_quien on public.consultas_ia (quien, reservada_en desc);
alter table public.consultas_ia enable row level security;
revoke all on public.consultas_ia from public, anon, authenticated;

-- Nada se borra; una consulta cerrada no cambia; los campos fijos no se tocan.
create or replace function public.blindar_consulta_ia()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' or old.resultado <> 'reservada'
     or (new.empresa_id, new.quien, new.rol, new.es_soporte, new.dia, new.reservada_en) is distinct from
        (old.empresa_id, old.quien, old.rol, old.es_soporte, old.dia, old.reservada_en) then
    raise exception 'Consulta cerrada o campo fijo' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.blindar_consulta_ia() from public, anon, authenticated;
drop trigger if exists trg_blindar_consulta_ia on public.consultas_ia;
create trigger trg_blindar_consulta_ia before update or delete on public.consultas_ia
for each row execute function public.blindar_consulta_ia();

-- -----------------------------------------------------------------------------
-- 4. Quién ve el asistente: dueño y administrativo (antes, solo el dueño)
-- -----------------------------------------------------------------------------
create or replace function public.asistente_beta_activo()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.mi_rol() in ('dueno', 'administrativo')
                  and public.funcion_activa_en(public.mi_empresa(), 'asistente_beta'), false)
$$;
revoke execute on function public.asistente_beta_activo() from public, anon;
grant  execute on function public.asistente_beta_activo() to authenticated;

-- Para el layout y la action: {"modo": "no"|"beta"|"ia", "tope": 50, "usadas": 12, "quedan": 38, "cupo_general": true}.
-- No expone el tope ni el uso global (son datos de otras empresas): solo si queda cupo general.
create or replace function public.mi_asistente()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_dia date := public.hoy_ar();
  v_modo text;
  v_tope int;
  v_usadas int;
begin
  if not public.asistente_beta_activo() then
    return jsonb_build_object('modo', 'no');
  end if;
  select coalesce(a.modo, 'beta'), coalesce(a.tope_diario, 50) into v_modo, v_tope
  from (select 1) x left join public.asistente_empresa a on a.empresa_id = v_empresa;
  if v_modo <> 'ia' then
    return jsonb_build_object('modo', 'beta');
  end if;
  select count(*) into v_usadas from public.consultas_ia c
  where c.empresa_id = v_empresa and c.dia = v_dia and c.resultado not in ('tope_empresa', 'tope_global');
  return jsonb_build_object(
    'modo', 'ia',
    'tope', v_tope,
    'usadas', v_usadas,
    'quedan', greatest(v_tope - v_usadas, 0),
    'cupo_general', (select count(*) from public.consultas_ia c
                     where c.dia = v_dia and c.resultado not in ('tope_empresa', 'tope_global'))
                    < (select coalesce(p.tope_ia_diario, 0) from public.plataforma_config p)
  );
end;
$$;
revoke execute on function public.mi_asistente() from public, anon;
grant  execute on function public.mi_asistente() to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Reservar y cerrar una consulta
-- -----------------------------------------------------------------------------
-- {"ok": true, "id": 123, "quedan": 37} | {"ok": false, "motivo": "sin_permiso"|"apagado"|"tope_persona"|"tope_empresa"|"tope_global"}
-- VOLÁTIL a propósito: después del cerrojo, cada conteo tiene que ver lo que confirmó el pedido anterior.
create or replace function public.reservar_consulta_ia()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_rol text := public.mi_rol();
  v_quien uuid := auth.uid();
  v_dia date := public.hoy_ar();
  v_soporte boolean := public.soy_admin_plataforma();
  v_modo text;
  v_tope int;
  v_global int;
  v_usadas int;
  v_id bigint;
begin
  if v_quien is null or v_empresa is null or v_rol is null or v_rol not in ('dueno', 'administrativo') then
    return jsonb_build_object('ok', false, 'motivo', 'sin_permiso');
  end if;
  select coalesce(a.modo, 'beta'), coalesce(a.tope_diario, 50) into v_modo, v_tope
  from (select 1) x left join public.asistente_empresa a on a.empresa_id = v_empresa;
  if v_modo <> 'ia' or not public.funcion_activa_en(v_empresa, 'asistente_beta') then
    return jsonb_build_object('ok', false, 'motivo', 'apagado');
  end if;
  -- Un solo cerrojo, global y siempre en el mismo orden: dos pedidos a la vez no pasan el tope.
  select c.tope_ia_diario into v_global from public.plataforma_config c for update;
  -- Freno contra bucles (bajo el cerrojo, para que pedidos a la vez no lo salten): no registra fila, así quien insiste no llena la tabla.
  if (select count(*) from public.consultas_ia c where c.quien = v_quien and c.reservada_en > now() - interval '1 minute') >= 10
     or (select count(*) from public.consultas_ia c where c.quien = v_quien and c.reservada_en > now() - interval '1 hour') >= 60 then
    return jsonb_build_object('ok', false, 'motivo', 'tope_persona');
  end if;
  select count(*) into v_usadas from public.consultas_ia c
  where c.empresa_id = v_empresa and c.dia = v_dia and c.resultado not in ('tope_empresa', 'tope_global');
  if v_usadas >= v_tope then
    insert into public.consultas_ia (empresa_id, quien, rol, es_soporte, dia, resultado, cerrada_en)
    values (v_empresa, v_quien, v_rol, v_soporte, v_dia, 'tope_empresa', now());
    return jsonb_build_object('ok', false, 'motivo', 'tope_empresa');
  end if;
  if (select count(*) from public.consultas_ia c
      where c.dia = v_dia and c.resultado not in ('tope_empresa', 'tope_global')) >= coalesce(v_global, 0) then
    insert into public.consultas_ia (empresa_id, quien, rol, es_soporte, dia, resultado, cerrada_en)
    values (v_empresa, v_quien, v_rol, v_soporte, v_dia, 'tope_global', now());
    return jsonb_build_object('ok', false, 'motivo', 'tope_global');
  end if;
  insert into public.consultas_ia (empresa_id, quien, rol, es_soporte, dia)
  values (v_empresa, v_quien, v_rol, v_soporte, v_dia) returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'quedan', v_tope - v_usadas - 1);
end;
$$;
revoke execute on function public.reservar_consulta_ia() from public, anon;
grant  execute on function public.reservar_consulta_ia() to authenticated;

-- Solo quien reservó, de su empresa, una sola vez, dentro de los 15 minutos. false si no corresponde.
create or replace function public.cerrar_consulta_ia(
  p_id bigint, p_resultado text, p_herramientas text[], p_tokens_entrada int, p_tokens_salida int,
  p_costo_micro_usd bigint, p_ms int, p_modelo text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_resultado is null or p_resultado not in ('respondida', 'sin_herramienta', 'fallback_verificador',
                                                'fallback_api', 'fallback_lento', 'fallback_sin_credito', 'rechazo')
     or cardinality(coalesce(p_herramientas, '{}')) > 20
     or exists (select 1 from unnest(coalesce(p_herramientas, '{}')) h where h is null or h !~ '^[a-z_]{2,40}$')
     or coalesce(p_tokens_entrada, 0) not between 0 and 2000000
     or coalesce(p_tokens_salida, 0) not between 0 and 200000
     or coalesce(p_costo_micro_usd, 0) not between 0 and 10000000
     or coalesce(p_ms, 0) not between 0 and 600000
     or (p_modelo is not null and p_modelo !~ '^[a-z0-9.-]{1,60}$') then
    raise exception 'Cierre de consulta inválido' using errcode = '22023';
  end if;
  update public.consultas_ia c
  set resultado = p_resultado, cerrada_en = now(), herramientas = coalesce(p_herramientas, '{}'),
      tokens_entrada = p_tokens_entrada, tokens_salida = p_tokens_salida,
      costo_micro_usd = p_costo_micro_usd, ms = p_ms, modelo = p_modelo
  where c.id = p_id and c.quien = auth.uid() and c.empresa_id = public.mi_empresa()
    and c.resultado = 'reservada' and c.reservada_en > now() - interval '15 minutes';
  -- Dos cierres a la vez: el segundo espera la fila, se vuelve a evaluar el where y da false.
  return found;
end;
$$;
revoke execute on function public.cerrar_consulta_ia(bigint, text, text[], int, int, bigint, int, text) from public, anon;
grant  execute on function public.cerrar_consulta_ia(bigint, text, text[], int, int, bigint, int, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Backoffice: cambiar modo y topes (soporte con Face ID reciente), y el resumen
-- -----------------------------------------------------------------------------
create or replace function public.cambiar_asistente_empresa(p_empresa uuid, p_modo text, p_tope int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes jsonb;
begin
  -- 42501 sin Face ID; 28000 si el Face ID tiene más de 15 minutos (la app ofrece identificarse otra vez).
  perform public.exigir_soporte_para_cambiar();
  if p_modo is null or p_modo not in ('beta', 'ia') or p_tope is null or p_tope not between 0 and 1000
     or not exists (select 1 from public.empresas where id = p_empresa) then
    raise exception 'Modo o tope del asistente inválido' using errcode = '22023';
  end if;
  select jsonb_build_object('modo', coalesce(a.modo, 'beta'), 'tope_diario', coalesce(a.tope_diario, 50)) into v_antes
  from (select 1) x left join public.asistente_empresa a on a.empresa_id = p_empresa;
  insert into public.asistente_empresa (empresa_id, modo, tope_diario, cambiado_en, cambiado_por)
  values (p_empresa, p_modo, p_tope, now(), auth.uid())
  on conflict (empresa_id) do update
    set modo = excluded.modo, tope_diario = excluded.tope_diario, cambiado_en = excluded.cambiado_en, cambiado_por = excluded.cambiado_por;
  insert into public.auditoria (empresa_id, tabla, registro_id, accion, antes, despues)
  values (p_empresa, 'asistente_empresa', p_empresa, 'UPDATE', v_antes, jsonb_build_object('modo', p_modo, 'tope_diario', p_tope));
end;
$$;
revoke execute on function public.cambiar_asistente_empresa(uuid, text, int) from public, anon;
grant  execute on function public.cambiar_asistente_empresa(uuid, text, int) to authenticated;

create or replace function public.cambiar_tope_ia_global(p_tope int, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes int;
begin
  -- 42501 sin Face ID; 28000 si el Face ID tiene más de 15 minutos (la app ofrece identificarse otra vez).
  perform public.exigir_soporte_para_cambiar();
  if p_tope is null or p_tope not between 0 and 100000 or char_length(btrim(coalesce(p_motivo, ''))) not between 5 and 300 then
    raise exception 'Contá el motivo (5 letras o más) y un tope de 0 a 100.000' using errcode = '22023';
  end if;
  select c.tope_ia_diario into v_antes from public.plataforma_config c for update;
  update public.plataforma_config set tope_ia_diario = p_tope;
  insert into public.auditoria (empresa_id, tabla, registro_id, accion, antes, despues)
  values (null, 'plataforma_config', null, 'UPDATE', jsonb_build_object('tope_ia_diario', v_antes),
          jsonb_build_object('tope_ia_diario', p_tope, 'motivo', btrim(p_motivo)));
end;
$$;
revoke execute on function public.cambiar_tope_ia_global(int, text) from public, anon;
grant  execute on function public.cambiar_tope_ia_global(int, text) to authenticated;

-- /plataforma (soporte con Face ID; si no, null). Las métricas no cuentan a soporte (es_soporte).
-- «respondidas»: % de respondida sobre las cerradas, sin contar los rechazos por tope.
-- «abandonadas»: reservadas hace más de 15 minutos que nunca se cerraron (la action murió).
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
                                     and q.resultado not in ('reservada', 'tope_empresa', 'tope_global')))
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
