-- =============================================================================
-- Avisos: eliminar de la lista + registro de prendidos y apagados
-- =============================================================================
-- 1. «Eliminar» un aviso lo saca de la lista del backoffice y, si se estaba mostrando o estaba
--    programado, lo apaga en el acto. Como en todo TrakRoad, nada se borra de verdad: el aviso
--    queda en la tabla con eliminado_en / eliminado_por y en la auditoría.
-- 2. avisos_eventos: una fila por cada vez que un aviso se publica (prende), se termina antes de
--    tiempo (apaga) o se elimina. Guarda una copia del texto y las fechas, así el registro se
--    entiende aunque el aviso ya no esté en la lista. La escribe un trigger: no hay forma de
--    cambiar un aviso sin que quede anotado.

-- -----------------------------------------------------------------------------
-- 1. Columnas para eliminar sin borrar
-- -----------------------------------------------------------------------------
alter table public.avisos add column if not exists eliminado_en  timestamptz;
alter table public.avisos add column if not exists eliminado_por uuid;

-- -----------------------------------------------------------------------------
-- 2. Registro de eventos
-- -----------------------------------------------------------------------------
create table if not exists public.avisos_eventos (
  id          uuid primary key default gen_random_uuid(),
  aviso_id    uuid not null references public.avisos (id),
  empresa_id  uuid references public.empresas (id),  -- null: el aviso era para todas las empresas
  evento      text not null check (evento in ('publicado', 'terminado', 'eliminado')),
  texto       text not null,
  tono        text not null,
  desde       timestamptz not null,
  hasta       timestamptz not null,
  en          timestamptz not null default now(),
  por         uuid
);
create index if not exists avisos_eventos_en on public.avisos_eventos (en desc);
create index if not exists avisos_eventos_aviso on public.avisos_eventos (aviso_id);
alter table public.avisos_eventos enable row level security;
-- Nadie la lee ni la escribe directo: la escribe el trigger y la lee registro_avisos() (soporte).
revoke all on public.avisos_eventos from public, anon, authenticated;

-- Sin security definer: solo escriben en avisos funciones que ya lo son.
-- Eliminar uno que se mostraba lo apaga y lo elimina en la misma escritura: quedan las dos filas.
create or replace function public.registrar_evento_aviso()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.avisos_eventos (aviso_id, empresa_id, evento, texto, tono, desde, hasta, en, por)
    values (new.id, new.empresa_id, 'publicado', new.texto, new.tono, new.desde, new.hasta, new.creado_en, new.creado_por);
    return new;
  end if;
  if new.terminado_en is not null and old.terminado_en is null then
    insert into public.avisos_eventos (aviso_id, empresa_id, evento, texto, tono, desde, hasta, en, por)
    values (new.id, new.empresa_id, 'terminado', new.texto, new.tono, new.desde, new.hasta, new.terminado_en, new.terminado_por);
  end if;
  if new.eliminado_en is not null and old.eliminado_en is null then
    insert into public.avisos_eventos (aviso_id, empresa_id, evento, texto, tono, desde, hasta, en, por)
    values (new.id, new.empresa_id, 'eliminado', new.texto, new.tono, new.desde, new.hasta, new.eliminado_en, new.eliminado_por);
  end if;
  return new;
end;
$$;
revoke execute on function public.registrar_evento_aviso() from public, anon, authenticated;

drop trigger if exists avisos_registrar_evento on public.avisos;
create trigger avisos_registrar_evento
  after insert or update on public.avisos
  for each row execute function public.registrar_evento_aviso();

-- El registro solo se agrega: ni el dueño de la base lo cambia o borra sin que salte.
create or replace function public.registro_avisos_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'El registro de avisos no se cambia ni se borra' using errcode = '42501';
end;
$$;
revoke execute on function public.registro_avisos_inmutable() from public, anon, authenticated;

drop trigger if exists avisos_eventos_inmutable on public.avisos_eventos;
create trigger avisos_eventos_inmutable
  before update or delete on public.avisos_eventos
  for each row execute function public.registro_avisos_inmutable();

-- Un aviso eliminado no vuelve: ni se «des-elimina» ni se cambia el quién o el cuándo.
create or replace function public.proteger_aviso_eliminado()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.eliminado_en is not null and (new.eliminado_en is distinct from old.eliminado_en
       or new.eliminado_por is distinct from old.eliminado_por
       or new.terminado_en is distinct from old.terminado_en) then
    raise exception 'Ese aviso ya estaba eliminado' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke execute on function public.proteger_aviso_eliminado() from public, anon, authenticated;

drop trigger if exists avisos_proteger_eliminado on public.avisos;
create trigger avisos_proteger_eliminado
  before update on public.avisos
  for each row execute function public.proteger_aviso_eliminado();

-- Los avisos que ya existían: se anotan su publicación y, si corresponde, su final antes de tiempo.
insert into public.avisos_eventos (aviso_id, empresa_id, evento, texto, tono, desde, hasta, en, por)
select a.id, a.empresa_id, 'publicado', a.texto, a.tono, a.desde, a.hasta, a.creado_en, a.creado_por
from public.avisos a
where not exists (select 1 from public.avisos_eventos e where e.aviso_id = a.id and e.evento = 'publicado');
insert into public.avisos_eventos (aviso_id, empresa_id, evento, texto, tono, desde, hasta, en, por)
select a.id, a.empresa_id, 'terminado', a.texto, a.tono, a.desde, a.hasta, a.terminado_en, a.terminado_por
from public.avisos a
where a.terminado_en is not null
  and not exists (select 1 from public.avisos_eventos e where e.aviso_id = a.id and e.evento = 'terminado');

-- -----------------------------------------------------------------------------
-- 3. Eliminar
-- -----------------------------------------------------------------------------
create or replace function public.eliminar_aviso(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_empresa uuid;
begin
  perform public.exigir_soporte_para_cambiar();
  -- Si todavía se mostraba o estaba programado, se apaga en el mismo momento.
  update public.avisos
     set eliminado_en = now(), eliminado_por = auth.uid(),
         terminado_en = case when terminado_en is null and hasta > now() then now() else terminado_en end,
         terminado_por = case when terminado_en is null and hasta > now() then auth.uid() else terminado_por end
   where id = p_id and eliminado_en is null
  returning empresa_id into v_empresa;
  if not found then
    raise exception 'Ese aviso no existe o ya estaba eliminado' using errcode = '22023';
  end if;
  insert into public.auditoria (empresa_id, tabla, registro_id, accion, despues)
  values (v_empresa, 'avisos', p_id, 'UPDATE', jsonb_build_object('eliminado_en', now()));
end;
$$;
revoke execute on function public.eliminar_aviso(uuid) from public, anon;
grant  execute on function public.eliminar_aviso(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Lecturas: los eliminados no se muestran ni se listan
-- -----------------------------------------------------------------------------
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
      and x.terminado_en is null and x.eliminado_en is null and x.desde <= now() and x.hasta > now()
    order by orden, x.desde desc
    limit 3
  ) a
$$;

-- Misma forma que antes (la app publicada sigue andando mientras se despliega la nueva).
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
    from (select * from public.avisos where eliminado_en is null order by creado_en desc limit 30) a
  ), '[]'::jsonb) end
$$;

-- El registro para el backoffice: los últimos 50 eventos, incluidos los de avisos eliminados.
create or replace function public.registro_avisos()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when not public.soporte_con_llave() then null else coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', e.id, 'aviso_id', e.aviso_id, 'evento', e.evento, 'en', e.en,
             'empresa', (select nombre from public.empresas where id = e.empresa_id),
             'texto', e.texto, 'tono', e.tono, 'desde', e.desde, 'hasta', e.hasta) order by e.en desc, e.orden)
    from (select x.*, case x.evento when 'eliminado' then 0 when 'terminado' then 1 else 2 end as orden
          from public.avisos_eventos x order by x.en desc, orden limit 50) e
  ), '[]'::jsonb) end
$$;
revoke execute on function public.registro_avisos() from public, anon;
grant  execute on function public.registro_avisos() to authenticated;
