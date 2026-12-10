-- =============================================================================
-- Medir el asistente: qué tipo de preguntas le hacen, cómo y si sirvió
-- =============================================================================
-- Para decidir con datos cuándo vale la pena la versión con IA (prioridad 3).
-- Se guarda SOLO el tipo de respuesta (deuda, clienteNuevo, noSe…), cómo se preguntó
-- (escrito, sugerencia, dictado), la pantalla (sin ids) y el voto. NUNCA el texto de
-- la pregunta: puede traer nombres, teléfonos o montos de clientes (Ley 25.326).
-- Nadie lee ni escribe la tabla directo: se escribe con dos funciones y solo soporte
-- ve el resumen (asistente_plataforma). Nada se borra.

create table if not exists public.consultas_asistente (
  id          bigint generated always as identity primary key,
  empresa_id  uuid not null references public.empresas (id),
  quien       uuid not null,
  clave       text not null check (clave ~ '^[A-Za-z0-9]{1,40}$'),
  via         text not null check (via in ('escrito', 'sugerencia', 'dictado')),
  ruta        text not null check (ruta ~ '^/[a-z0-9/\[\]-]{0,80}$'),
  voto        text check (voto in ('si', 'no')),
  en          timestamptz not null default now()
);
create index if not exists consultas_asistente_en on public.consultas_asistente (en desc);
create index if not exists consultas_asistente_quien on public.consultas_asistente (quien, en desc);

alter table public.consultas_asistente enable row level security;
revoke all on public.consultas_asistente from public, anon, authenticated;

-- Registra una consulta y devuelve su id (para el voto). Con un tope por persona, para
-- que un error en la pantalla no llene la tabla.
create or replace function public.registrar_consulta_asistente(p_clave text, p_via text, p_ruta text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_quien   uuid := auth.uid();
  v_id      bigint;
begin
  if v_empresa is null or v_quien is null then
    return null;
  end if;
  if p_clave is null or p_clave !~ '^[A-Za-z0-9]{1,40}$'
     or p_via is null or p_via not in ('escrito', 'sugerencia', 'dictado')
     or p_ruta is null or p_ruta !~ '^/[a-z0-9/\[\]-]{0,80}$' then
    raise exception 'Consulta del asistente inválida' using errcode = '22023';
  end if;
  if (select count(*) from public.consultas_asistente c
      where c.quien = v_quien and c.en > now() - interval '1 hour') >= 200 then
    return null;
  end if;
  insert into public.consultas_asistente (empresa_id, quien, clave, via, ruta)
  values (v_empresa, v_quien, p_clave, p_via, p_ruta)
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.registrar_consulta_asistente(text, text, text) from public, anon;
grant  execute on function public.registrar_consulta_asistente(text, text, text) to authenticated;

-- «¿Te sirvió?»: solo quien preguntó, y solo el mismo día. Se puede cambiar de opinión.
create or replace function public.votar_consulta_asistente(p_id bigint, p_voto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_voto is null or p_voto not in ('si', 'no') then
    raise exception 'Voto inválido' using errcode = '22023';
  end if;
  update public.consultas_asistente
  set voto = p_voto
  where id = p_id and quien = auth.uid() and en > now() - interval '1 day';
end;
$$;
revoke execute on function public.votar_consulta_asistente(bigint, text) from public, anon;
grant  execute on function public.votar_consulta_asistente(bigint, text) to authenticated;

-- Resumen para soporte (/plataforma): últimos p_dias días, todas las empresas.
-- Sin empresas ni personas: solo cuántas consultas de cada tipo, cómo y dónde.
create or replace function public.asistente_plataforma(p_dias int default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_dias int := least(greatest(coalesce(p_dias, 30), 1), 365);
begin
  if not public.soy_admin_plataforma() then
    return null;
  end if;
  return (
    with c as (
      select * from public.consultas_asistente where en > now() - make_interval(days => v_dias)
    )
    select jsonb_build_object(
      'dias', v_dias,
      'total', (select count(*) from c),
      'personas', (select count(distinct quien) from c),
      'no_se', (select count(*) from c where clave = 'noSe'),
      'votos_si', (select count(*) from c where voto = 'si'),
      'votos_no', (select count(*) from c where voto = 'no'),
      'por_clave', coalesce((
        select jsonb_agg(jsonb_build_object('clave', clave, 'n', n, 'si', si, 'no', no) order by n desc, clave)
        from (select clave, count(*) n, count(*) filter (where voto = 'si') si, count(*) filter (where voto = 'no') no
              from c group by clave) x), '[]'::jsonb),
      'por_via', coalesce((
        select jsonb_object_agg(via, n) from (select via, count(*) n from c group by via) x), '{}'::jsonb),
      'por_ruta', coalesce((
        select jsonb_agg(jsonb_build_object('ruta', ruta, 'n', n) order by n desc, ruta)
        from (select ruta, count(*) n from c group by ruta order by n desc, ruta limit 5) x), '[]'::jsonb)
    )
  );
end;
$$;
revoke execute on function public.asistente_plataforma(int) from public, anon;
grant  execute on function public.asistente_plataforma(int) to authenticated;
