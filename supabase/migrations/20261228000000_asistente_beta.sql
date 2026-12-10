-- =============================================================================
-- Asistente beta: saber qué le preguntaría el dueño a TrakRoad, con sus palabras
-- =============================================================================
-- Prueba de demanda («puerta falsa») antes de construir el asistente con IA (prioridad 3).
-- Soporte la prende por empresa. Solo el dueño la ve: escribe o dicta, y TrakRoad le contesta
-- con un atajo a la pantalla real (si reconoce el tema) o «todavía no sé contestar eso».
-- Nunca muestra datos inventados.
--
-- Acá SÍ se guarda el texto: es el objetivo. Con aviso previo en la pantalla (Ley 25.326),
-- solo lo lee soporte habiendo entrado con Face ID (la empresa no lo ve) y a los 90 días el
-- texto se vence: queda el tema, la vía y la pantalla. Es la única excepción a «nada se borra»,
-- y aplica a texto libre que puede traer datos de terceros, no a datos del negocio.
-- Nadie lee ni escribe las tablas directo: solo con las funciones de abajo.

-- -----------------------------------------------------------------------------
-- 1. El interruptor por empresa (apagado si no hay fila). Tabla aparte de empresas: la política
--    de update de empresas deja al dueño cambiar sus columnas, y esto lo decide solo soporte.
-- -----------------------------------------------------------------------------
create table if not exists public.asistente_beta (
  empresa_id    uuid primary key references public.empresas (id),
  activo        boolean not null,
  cambiado_en   timestamptz not null default now(),
  cambiado_por  uuid not null
);
alter table public.asistente_beta enable row level security;
revoke all on public.asistente_beta from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Las preguntas
-- -----------------------------------------------------------------------------
create table if not exists public.preguntas_asistente (
  id          bigint generated always as identity primary key,
  empresa_id  uuid not null references public.empresas (id),
  quien       uuid not null,
  -- null cuando venció (90 días): queda el resto de la fila.
  texto       text check (texto is null or char_length(texto) between 1 and 300),
  vencida_en  timestamptz,
  clave       text not null check (clave ~ '^[A-Za-z0-9]{1,40}$'),
  via         text not null check (via in ('escrito', 'dictado')),
  ruta        text not null check (ruta ~ '^/[a-z0-9/\[\]-]{0,80}$'),
  en          timestamptz not null default now(),
  check ((texto is null) = (vencida_en is not null))
);
create index if not exists preguntas_asistente_empresa on public.preguntas_asistente (empresa_id, en desc);
create index if not exists preguntas_asistente_quien on public.preguntas_asistente (quien, en desc);
alter table public.preguntas_asistente enable row level security;
revoke all on public.preguntas_asistente from public, anon, authenticated;

-- ¿Quien pide ve el asistente beta? Solo el dueño, y solo si su empresa lo tiene prendido.
create or replace function public.asistente_beta_activo()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.mi_rol() = 'dueno' and exists (
    select 1 from public.asistente_beta b where b.empresa_id = public.mi_empresa() and b.activo
  ), false)
$$;
revoke execute on function public.asistente_beta_activo() from public, anon;
grant  execute on function public.asistente_beta_activo() to authenticated;

-- Guarda una pregunta. Sin la beta prendida no guarda nada. Tope por persona por hora.
create or replace function public.guardar_pregunta_asistente(p_texto text, p_clave text, p_via text, p_ruta text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_texto text := btrim(coalesce(p_texto, ''));
begin
  if not public.asistente_beta_activo() then
    return false;
  end if;
  if char_length(v_texto) not between 1 and 300
     or p_clave is null or p_clave !~ '^[A-Za-z0-9]{1,40}$'
     or p_via is null or p_via not in ('escrito', 'dictado')
     or p_ruta is null or p_ruta !~ '^/[a-z0-9/\[\]-]{0,80}$' then
    raise exception 'Pregunta del asistente inválida' using errcode = '22023';
  end if;
  if (select count(*) from public.preguntas_asistente p
      where p.quien = auth.uid() and p.en > now() - interval '1 hour') >= 60 then
    return false;
  end if;
  insert into public.preguntas_asistente (empresa_id, quien, texto, clave, via, ruta)
  values (public.mi_empresa(), auth.uid(), v_texto, p_clave, p_via, p_ruta);
  return true;
end;
$$;
revoke execute on function public.guardar_pregunta_asistente(text, text, text, text) from public, anon;
grant  execute on function public.guardar_pregunta_asistente(text, text, text, text) to authenticated;

-- ¿Soporte que entró con Face ID? (cruza empresas y lee texto libre)
create or replace function public.soporte_con_llave()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.soy_admin_plataforma() and exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) m
    where m ->> 'method' = 'passkey'
  )
$$;
revoke execute on function public.soporte_con_llave() from public, anon;
grant  execute on function public.soporte_con_llave() to authenticated;

-- Prende o apaga la beta de una empresa. Solo soporte con Face ID. Queda en la auditoría.
create or replace function public.cambiar_asistente_beta(p_empresa uuid, p_activo boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes boolean;
begin
  if not public.soporte_con_llave() then
    raise exception 'Solo soporte de TrakRoad, entrando con Face ID' using errcode = '42501';
  end if;
  if p_empresa is null or p_activo is null or not exists (select 1 from public.empresas where id = p_empresa) then
    raise exception 'Empresa inválida' using errcode = '22023';
  end if;
  select activo into v_antes from public.asistente_beta where empresa_id = p_empresa;
  insert into public.asistente_beta (empresa_id, activo, cambiado_en, cambiado_por)
  values (p_empresa, p_activo, now(), auth.uid())
  on conflict (empresa_id) do update set activo = excluded.activo, cambiado_en = excluded.cambiado_en, cambiado_por = excluded.cambiado_por;
  insert into public.auditoria (empresa_id, tabla, registro_id, accion, antes, despues)
  values (p_empresa, 'asistente_beta', p_empresa, 'UPDATE',
          jsonb_build_object('activo', coalesce(v_antes, false)), jsonb_build_object('activo', p_activo));
end;
$$;
revoke execute on function public.cambiar_asistente_beta(uuid, boolean) from public, anon;
grant  execute on function public.cambiar_asistente_beta(uuid, boolean) to authenticated;

-- Para /plataforma: la beta de una empresa y sus últimas preguntas. null si no es soporte con Face ID.
create or replace function public.preguntas_plataforma(p_empresa uuid, p_limite int default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limite int := least(greatest(coalesce(p_limite, 50), 1), 200);
begin
  if not public.soporte_con_llave() then
    return null;
  end if;
  return jsonb_build_object(
    'activo', coalesce((select activo from public.asistente_beta where empresa_id = p_empresa), false),
    'desde', (select cambiado_en from public.asistente_beta where empresa_id = p_empresa and activo),
    'total', (select count(*) from public.preguntas_asistente where empresa_id = p_empresa),
    -- Si la tarea diaria no corre (sin pg_cron), quedan textos de más de 90 días: /plataforma avisa.
    'sin_vencer', (select count(*) from public.preguntas_asistente where texto is not null and en < now() - interval '91 days'),
    'ultimas', coalesce((
      select jsonb_agg(jsonb_build_object('en', en, 'texto', texto, 'clave', clave, 'via', via, 'ruta', ruta) order by en desc, id desc)
      from (select * from public.preguntas_asistente where empresa_id = p_empresa order by en desc, id desc limit v_limite) x
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.preguntas_plataforma(uuid, int) from public, anon;
grant  execute on function public.preguntas_plataforma(uuid, int) to authenticated;

-- A los 90 días se vence el texto (queda el tema). Corre todos los días; nadie la llama desde la app.
create or replace function public.vencer_preguntas_asistente()
returns integer
language sql
security definer
set search_path = ''
as $$
  with v as (
    update public.preguntas_asistente set texto = null, vencida_en = now()
    where texto is not null and en < now() - interval '90 days'
    returning 1
  )
  select count(*)::int from v
$$;
revoke execute on function public.vencer_preguntas_asistente() from public, anon, authenticated;

do $$ begin
  if to_regnamespace('cron') is not null then
    perform cron.schedule('trakroad-vencer-preguntas', '17 7 * * *', 'select public.vencer_preguntas_asistente()'); -- 4:17 de Argentina
  end if;
end $$;
