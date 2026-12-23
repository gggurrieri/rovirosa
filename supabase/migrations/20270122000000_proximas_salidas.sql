-- =============================================================================
-- TrakRoad · Próximas salidas con lugares libres (entrega 4)
--   El cliente ve, dentro de su link de seguimiento, las salidas con lugar de los próximos días y
--   pide lugar. Nada se reserva sin aprobación: un pedido pendiente NO ocupa lugar; uno aprobado
--   reserva sus lugares hasta que la oficina carga los autos. Aprobar no crea ítems ni toca saldos.
--   1. Catálogo: 'proximas_salidas' (apagada por defecto). viajes.publicar_salida (true por
--      defecto: la oficina lo apaga por viaje). empresas.salidas_horizonte_dias (14, de 7 a 60).
--   2. pedidos_lugar: solo con funciones (RLS de lectura para dueño y administración), no se
--      borra, transiciones fijas (pendiente → aprobado | rechazado | cancelado; aprobado →
--      cancelado), auditoría. «Vencido» se calcula (estado_pedido_lugar), no se guarda.
--   3. Lugares: libres = capacidad − autos activos − reservas que faltan cargar. Una reserva se
--      consume sola con los autos de ESE cliente que se cargan en el viaje después de aprobarla
--      (reservas_viaje), o con «Ya lo cargué» (marcar_pedido_cargado). Nunca negativo.
--      Las reservas cuentan en los controles de capacidad: cargar un auto de otro cliente, cambiar
--      de unidad o achicar la unidad no pueden pisar una reserva (triggers; editar_viaje y
--      guardar_unidad no se reescriben).
--   4. Qué se publica (motivo_no_publicada; null = se publica): función prendida, publicar_salida,
--      programado o reprogramado, desde mañana y dentro del horizonte, con unidad, destino con
--      ciudad (localidad_salida, más estricta que la del seguimiento), la unidad sin bloqueo (service, taller) ese día y con lugar.
--   5. Para el cliente (anon, con el token del seguimiento; el mismo null para todo token que no
--      anda): salidas_publicas() (día, ciudades, lugares de 1 a 3 —3 = «3 o más»—, clave opaca y
--      sus pedidos; nunca ids, unidad, chofer, horario, direcciones, capacidad ni ocupación) y
--      pedir_lugar() (límites: 1 por minuto por link, 5 por cliente por día, 3 pendientes por
--      cliente, 1 pendiente por salida, 100 por empresa por día; textos recortados y sin
--      caracteres de control; la misma clave de envío no duplica).
--      Cuando exista la cuenta en solo lectura (modelo comercial), pedir_lugar ESCRIBE: tiene que
--      respetar ese chequeo.
--   6. Para la oficina (puedo_editar): aprobar (bloquea el viaje y después el pedido; con otra
--      fecha de salida pide confirmar), rechazar, cancelar una reserva (deshacer), «Ya lo cargué»,
--      publicar_salida, lugares_viaje y pedidos_lugar_oficina.
--   7. Viaje cancelado: sus pendientes y reservas sin cargar pasan a cancelado con motivo.
--   8. Notificación 'pedido_lugar' (por defecto solo al dueño; preferencia «pedidos»).
--      preparar_notificaciones copiada completa de 20270106000000 y datos_notificacion de
--      20270120000000; preferencias_efectivas, mis_preferencias_notificacion y una versión nueva
--      de guardar_preferencias_notificacion (las de 8 y 5 parámetros siguen andando).
--   9. guardar_empresa (copiada completa de 20270121000000) suma p_horizonte (null = no tocar).
-- Efecto conocido: version_viaje() hace md5 de la fila del viaje; la columna nueva cambia la
-- versión de todos los viajes una vez (un formulario de edición abierto durante el deploy pide
-- «Recargá»), y también cada vez que se prende o apaga «Mostrar en próximas salidas».
-- Se puede volver a correr sin error.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Catálogo, viajes y empresas
-- -----------------------------------------------------------------------------
insert into public.funciones (clave, nombre, descripcion, por_defecto, depende_de, orden) values
  ('proximas_salidas', 'Próximas salidas',
   'Tus clientes ven en su link de seguimiento las salidas con lugar y piden lugar. Nada se reserva sin tu aprobación.', false, null, 13)
on conflict (clave) do nothing;

alter table public.viajes add column if not exists publicar_salida boolean not null default true;
alter table public.empresas add column if not exists salidas_horizonte_dias int not null default 14;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'empresas_salidas_horizonte_dias' and conrelid = 'public.empresas'::regclass) then
    alter table public.empresas add constraint empresas_salidas_horizonte_dias check (salidas_horizonte_dias between 7 and 60);
  end if;
end;
$$;
create index if not exists viajes_salidas_publicadas on public.viajes (empresa_id, fecha_salida)
  where publicar_salida and estado in ('programado', 'reprogramado');

-- -----------------------------------------------------------------------------
-- 2. Pedidos de lugar
-- -----------------------------------------------------------------------------
-- Una ciudad escrita por el cliente: solo letras (con tildes y ñ), espacios, punto, coma, guion y
-- apóstrofo, con un «número de nombre» opcional al principio («25 de Mayo», «9 de Julio»). Fuera
-- de eso, sin dígitos, @, / ni nada con forma de link o alias («pago.rovirosa.mp»: un punto pegado
-- a una letra). Así lo que llega a la oficina (y a sus WhatsApp) no puede traer datos de pago.
create or replace function public.ciudad_valida(p_texto text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_texto ~ '^([0-9]{1,2} [dD]e )?[A-Za-zÀ-ÖØ-öø-ÿ .,''-]+$' and p_texto !~ '\.[A-Za-zÀ-ÖØ-öø-ÿ]'
$$;

create table if not exists public.pedidos_lugar (
  id                   uuid primary key default gen_random_uuid(),
  empresa_id           uuid not null default public.mi_empresa() references public.empresas (id),
  cliente_id           uuid not null references public.clientes (id),
  viaje_id             uuid not null references public.viajes (id),
  -- Con qué link se pidió (el cliente sale del token: no hay datos personales nuevos)
  seguimiento_link_id  uuid not null references public.seguimiento_links (id),
  lugares              smallint not null check (lugares between 1 and 9),
  ciudad_retiro        text not null check (char_length(ciudad_retiro) between 1 and 80 and public.ciudad_valida(ciudad_retiro)),
  ciudad_entrega       text check (char_length(ciudad_entrega) <= 80 and public.ciudad_valida(ciudad_entrega)),
  -- Qué autos son (opcional, lo escribe el cliente)
  detalle              text check (char_length(detalle) <= 300),
  -- El día que vio el cliente: si el viaje se reprograma, se nota la diferencia
  salida_pedida        date not null,
  -- Una por envío del formulario: el doble toque no duplica
  clave_envio          uuid,
  estado               text not null default 'pendiente' check (estado in ('pendiente', 'aprobado', 'rechazado', 'cancelado')),
  creado_en            timestamptz not null default now(),
  resuelto_en          timestamptz,
  resuelto_por         uuid,
  -- Interno: el cliente no lo ve
  motivo               text check (char_length(motivo) <= 300),
  -- Los autos ya están en el viaje: el pedido deja de reservar lugar
  cargado_en           timestamptz,
  cargado_por          uuid
);
create unique index if not exists pedidos_lugar_uno_pendiente on public.pedidos_lugar (cliente_id, viaje_id) where estado = 'pendiente';
create unique index if not exists pedidos_lugar_envio on public.pedidos_lugar (seguimiento_link_id, clave_envio) where clave_envio is not null;
create index if not exists pedidos_lugar_bandeja on public.pedidos_lugar (empresa_id, estado, creado_en desc);
create index if not exists pedidos_lugar_viaje on public.pedidos_lugar (viaje_id) where estado in ('pendiente', 'aprobado');
create index if not exists pedidos_lugar_cliente on public.pedidos_lugar (cliente_id, creado_en);
create index if not exists pedidos_lugar_empresa_dia on public.pedidos_lugar (empresa_id, creado_en);
create index if not exists pedidos_lugar_link on public.pedidos_lugar (seguimiento_link_id, creado_en);

alter table public.pedidos_lugar enable row level security;
drop policy if exists pedidos_lugar_select on public.pedidos_lugar;
create policy pedidos_lugar_select on public.pedidos_lugar for select to authenticated
  using (empresa_id = (select public.mi_empresa()) and (select public.puedo_editar()));
-- Sin políticas de insert/update/delete: se escribe solo con funciones.
revoke all on public.pedidos_lugar from public, anon, authenticated;
grant select on public.pedidos_lugar to authenticated;

create or replace function public.blindar_pedido_lugar()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Un pedido de lugar no se borra: se rechaza o se cancela';
  end if;
  if tg_op = 'INSERT' then
    if new.estado <> 'pendiente' or new.cargado_en is not null or new.resuelto_en is not null then
      raise exception 'Un pedido de lugar nuevo queda pendiente';
    end if;
    perform public.verificar_misma_empresa('public.clientes', new.cliente_id, new.empresa_id, 'El cliente');
    perform public.verificar_misma_empresa('public.viajes', new.viaje_id, new.empresa_id, 'El viaje');
    perform public.verificar_misma_empresa('public.seguimiento_links', new.seguimiento_link_id, new.empresa_id, 'El link');
    return new;
  end if;
  if (new.empresa_id, new.cliente_id, new.viaje_id, new.seguimiento_link_id, new.lugares, new.ciudad_retiro,
      new.ciudad_entrega, new.detalle, new.salida_pedida, new.clave_envio, new.creado_en)
     is distinct from
     (old.empresa_id, old.cliente_id, old.viaje_id, old.seguimiento_link_id, old.lugares, old.ciudad_retiro,
      old.ciudad_entrega, old.detalle, old.salida_pedida, old.clave_envio, old.creado_en) then
    raise exception 'Lo que pidió el cliente no se cambia';
  end if;
  -- Volver a pendiente («Deshacer» la aprobación): solo desde deshacer_aprobacion(), que marca el
  -- pedido en la transacción, y si los autos no están cargados.
  if old.estado = 'aprobado' and new.estado = 'pendiente' then
    if coalesce(current_setting('trakroad.deshacer_pedido', true), '') <> old.id::text or old.cargado_en is not null then
      raise exception 'Una aprobación se deshace con «Deshacer»';
    end if;
  elsif new.estado is distinct from old.estado
     and (old.estado, new.estado) not in (('pendiente', 'aprobado'), ('pendiente', 'rechazado'), ('pendiente', 'cancelado'), ('aprobado', 'cancelado')) then
    raise exception 'Un pedido % no puede pasar a %', old.estado, new.estado;
  end if;
  if old.cargado_en is not null and (new.cargado_en is distinct from old.cargado_en or new.estado <> old.estado) then
    raise exception 'El pedido ya está cargado en el viaje';
  end if;
  if new.cargado_en is not null and old.cargado_en is null and new.estado <> 'aprobado' then
    raise exception 'Solo se carga un pedido aprobado';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_blindar_pedido_lugar on public.pedidos_lugar;
create trigger trg_blindar_pedido_lugar before insert or update or delete on public.pedidos_lugar
for each row execute function public.blindar_pedido_lugar();

-- Auditoría sin el «qué autos son» (texto libre del cliente: puede traer datos personales). El
-- cliente pide sin sesión: el usuario queda null.
create or replace function public.auditar_pedido_lugar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.auditoria (empresa_id, tabla, registro_id, accion, antes, despues)
  values (new.empresa_id, 'pedidos_lugar', new.id, tg_op,
          case when tg_op = 'UPDATE' then to_jsonb(old) - 'detalle' end,
          to_jsonb(new) - 'detalle');
  return new;
end;
$$;
drop trigger if exists trg_aud_pedidos_lugar on public.pedidos_lugar;
create trigger trg_aud_pedidos_lugar after insert or update on public.pedidos_lugar
for each row execute function public.auditar_pedido_lugar();

-- -----------------------------------------------------------------------------
-- 3. Lugares libres
-- -----------------------------------------------------------------------------
-- ¿Una reserva todavía ocupa lugar? Solo mientras el viaje no salió: programado, reprogramado o
-- en retiro, y con la salida de hoy en adelante. Después, la aprobada sin cargar «salió sin cargar».
create or replace function public.reserva_vigente(p_viaje_estado text, p_salida date, p_hoy date)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_viaje_estado in ('programado', 'reprogramado', 'en_retiro') and p_salida >= p_hoy
$$;

-- Reservas de un viaje (pedidos aprobados sin «Ya lo cargué»), cuántos lugares le falta cargar a
-- cada una y si todavía ocupan lugar. Los autos de ese cliente cargados en el viaje desde que pidió
-- (aunque sea antes de aprobar) las van consumiendo, en orden de pedido.
create or replace function public.reservas_viaje(p_empresa uuid, p_viaje uuid)
returns table (pedido_id uuid, faltan int, vigente boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with r as (
    select p.id, p.cliente_id, p.lugares,
           sum(p.lugares) over (partition by p.cliente_id order by p.creado_en, p.id) as acumulado,
           min(p.creado_en) over (partition by p.cliente_id) as desde,
           public.reserva_vigente(v.estado, v.fecha_salida, public.hoy_ar()) as vigente
    from public.pedidos_lugar p
    join public.viajes v on v.id = p.viaje_id and v.empresa_id = p.empresa_id
    where p.empresa_id = p_empresa and p.viaje_id = p_viaje and p.estado = 'aprobado' and p.cargado_en is null
  )
  select r.id, greatest(0, least(r.lugares, r.acumulado - c.n))::int, r.vigente
  from r
  cross join lateral (
    select count(*) as n
    from public.items_viaje i
    where i.empresa_id = p_empresa and i.viaje_id = p_viaje and i.cliente_id = r.cliente_id
      and not i.cancelado and i.creado_en >= r.desde
  ) c
$$;

-- Lugares libres de un viaje (null si no tiene unidad). Nunca negativo: hay datos viejos o
-- cargados por la API que pueden pasarse de la capacidad.
create or replace function public.lugares_libres(p_empresa uuid, p_viaje uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(0, u.capacidad_autos
                     - (select count(*) from public.items_viaje i where i.viaje_id = v.id and i.empresa_id = v.empresa_id and not i.cancelado)
                     - coalesce((select sum(r.faltan) from public.reservas_viaje(v.empresa_id, v.id) r where r.vigente), 0))::int
  from public.viajes v
  join public.unidades u on u.id = v.unidad_id and u.empresa_id = v.empresa_id
  where v.id = p_viaje and v.empresa_id = p_empresa
$$;

-- Las reservas cuentan en la capacidad: si con lo que se carga (un auto de otro cliente, otra
-- unidad, una unidad más chica) no entran los autos más lo reservado, no se guarda.
create or replace function public.controlar_reservas(p_empresa uuid, p_viaje uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cap    int;
  v_nombre text;
  v_estado text;
  v_salida date;
  v_numero int;
  v_ocup   int;
  v_res    int;
begin
  if not exists (select 1 from public.pedidos_lugar p
                 where p.viaje_id = p_viaje and p.empresa_id = p_empresa and p.estado = 'aprobado' and p.cargado_en is null) then
    return;
  end if;
  -- El mismo bloqueo que toman aprobar_pedido_lugar y editar_viaje (si ya lo tiene, no espera)
  perform 1 from public.viajes v where v.id = p_viaje and v.empresa_id = p_empresa for update;
  select u.capacidad_autos, u.nombre, v.estado, v.fecha_salida, v.numero into v_cap, v_nombre, v_estado, v_salida, v_numero
  from public.viajes v join public.unidades u on u.id = v.unidad_id and u.empresa_id = v.empresa_id
  where v.id = p_viaje and v.empresa_id = p_empresa;
  if v_cap is null or v_estado not in ('programado', 'reprogramado') or v_salida < public.hoy_ar() then
    return;
  end if;
  select count(*) into v_ocup from public.items_viaje i where i.viaje_id = p_viaje and i.empresa_id = p_empresa and not i.cancelado;
  select coalesce(sum(r.faltan), 0) into v_res from public.reservas_viaje(p_empresa, p_viaje) r where r.vigente;
  if v_res > 0 and v_ocup + v_res > v_cap then
    raise exception '% lleva hasta % autos y hay % en %. Liberá una reserva o elegí otra unidad.',
      v_nombre, v_cap, case when v_res = 1 then '1 lugar reservado' else v_res || ' lugares reservados' end,
      public.codigo_viaje(v_numero) using errcode = '22023';
  end if;
end;
$$;

create or replace function public.controlar_reservas_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Al pasar un auto de viaje, cambiarle el cliente o volver a activarlo, ocupa lugar donde queda.
  if tg_op = 'UPDATE' and new.viaje_id = old.viaje_id and new.cliente_id = old.cliente_id
     and not (old.cancelado and not new.cancelado) then
    return null;
  end if;
  perform public.controlar_reservas(new.empresa_id, new.viaje_id);
  return null;
end;
$$;
drop trigger if exists trg_reservas_item on public.items_viaje;
create trigger trg_reservas_item after insert or update of viaje_id, cliente_id, cancelado on public.items_viaje
for each row execute function public.controlar_reservas_item();

-- Cambio de unidad: al final de la transacción (editar_viaje cambia la unidad antes de quitar autos).
create or replace function public.controlar_reservas_unidad_viaje()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.unidad_id is distinct from old.unidad_id then
    perform public.controlar_reservas(new.empresa_id, new.id);
  end if;
  return null;
end;
$$;
drop trigger if exists trg_reservas_unidad_viaje on public.viajes;
create constraint trigger trg_reservas_unidad_viaje after update of unidad_id on public.viajes
deferrable initially deferred
for each row execute function public.controlar_reservas_unidad_viaje();

-- Achicar la unidad (guardar_unidad): cada viaje por salir con reservas
create or replace function public.controlar_reservas_capacidad()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_viaje uuid;
begin
  if new.capacidad_autos < old.capacidad_autos then
    for v_viaje in
      select distinct p.viaje_id
      from public.pedidos_lugar p
      join public.viajes v on v.id = p.viaje_id and v.empresa_id = p.empresa_id
      where p.empresa_id = new.empresa_id and v.unidad_id = new.id and p.estado = 'aprobado' and p.cargado_en is null
        and v.estado in ('programado', 'reprogramado')
    loop
      perform public.controlar_reservas(new.empresa_id, v_viaje);
    end loop;
  end if;
  return null;
end;
$$;
drop trigger if exists trg_reservas_capacidad on public.unidades;
create trigger trg_reservas_capacidad after update of capacidad_autos on public.unidades
for each row execute function public.controlar_reservas_capacidad();

-- -----------------------------------------------------------------------------
-- 4. Qué se publica
-- -----------------------------------------------------------------------------
-- La ciudad que se publica en próximas salidas (más estricta que localidad_publica, que usa el
-- seguimiento): la misma parte del texto, pero null si tiene dígitos, más de 6 palabras o de 45
-- caracteres, o una palabra que delata un lugar privado o una dirección (sin tildes, palabra
-- entera). Null en el destino: la salida no se publica (motivo «destino»); en el origen: «Hacia …».
create or replace function public.localidad_salida(p_texto text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
           when l is null or l ~ '[0-9]' or char_length(l) > 45 or cardinality(regexp_split_to_array(l, '\s+')) > 6 then null
           when lower(translate(l, 'ÁÉÍÓÚÜáéíóúü', 'AEIOUUaeiouu')) ~
                '\m(casa|club|country|barrio|lote|galpon|haras|autodromo|estancia|campo|chacra|quinta|deposito|taller|concesionaria|calle|avenida|av|ruta|km|piso|depto|local|predio|parque industrial|nave|establecimiento)\M'
             then null
           else l
         end
  from (select public.localidad_publica(p_texto) as l) x
$$;

-- null = se publica. Si no, por qué (la pantalla del viaje lo dice con palabras):
-- apagada · no_publicar · estado · hoy (sale hoy o ya salió) · lejos (fuera del horizonte) ·
-- sin_unidad · destino (sin ciudad clara) · service (la unidad está bloqueada ese día) · sin_lugar
create or replace function public.motivo_no_publicada(p_empresa uuid, p_viaje uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v       record;
  v_hoy   date := public.hoy_ar();
  v_dias  int;
begin
  select vi.publicar_salida, vi.estado, vi.fecha_salida, vi.unidad_id, vi.destino into v
  from public.viajes vi where vi.id = p_viaje and vi.empresa_id = p_empresa;
  if not found then
    return 'no_encontrado';
  end if;
  if not public.funcion_activa_en(p_empresa, 'proximas_salidas') then return 'apagada'; end if;
  if not v.publicar_salida then return 'no_publicar'; end if;
  if v.estado not in ('programado', 'reprogramado') then return 'estado'; end if;
  if v.fecha_salida <= v_hoy then return 'hoy'; end if;
  select e.salidas_horizonte_dias into v_dias from public.empresas e where e.id = p_empresa;
  if v.fecha_salida > v_hoy + v_dias then return 'lejos'; end if;
  if v.unidad_id is null then return 'sin_unidad'; end if;
  if public.localidad_salida(v.destino) is null then return 'destino'; end if;
  if exists (select 1 from public.bloqueos_disponibilidad b
             where b.empresa_id = p_empresa and b.unidad_id = v.unidad_id and b.anulado_en is null
               and v.fecha_salida between b.desde and b.hasta) then
    return 'service';
  end if;
  if coalesce(public.lugares_libres(p_empresa, p_viaje), 0) <= 0 then return 'sin_lugar'; end if;
  return null;
end;
$$;

-- Referencia opaca de una salida: no expone el id y no sirve con otro token.
create or replace function public.clave_salida(p_token text, p_viaje uuid)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(encode(sha256(convert_to(p_token || p_viaje::text, 'UTF8')), 'hex'), 16)
$$;

-- Lo que escribe el cliente: sin caracteres de control ni invisibles, espacios juntados, recortado.
create or replace function public.texto_publico(p_texto text, p_max int)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(btrim(left(btrim(regexp_replace(regexp_replace(
           regexp_replace(coalesce(p_texto, ''), '[\u00AD\u034F\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFEFF]', '', 'g'),
           '[[:cntrl:]]', ' ', 'g'),
           '\s+', ' ', 'g')), p_max)), '')
$$;

-- Estado que se muestra: «vencido» (pendiente de una salida que ya pasó o ya no está programada),
-- «cargado» (aprobado con los autos ya en el viaje), «salio_sin_cargar» (aprobado, el viaje salió
-- y no se cargaron sus autos: ya no ocupa lugar) y «salida_cancelada» se calculan.
create or replace function public.estado_pedido_lugar(p_estado text, p_cargado timestamptz, p_faltan int, p_viaje_estado text, p_salida date, p_hoy date)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_estado = 'pendiente' then
      case when p_viaje_estado in ('programado', 'reprogramado') and p_salida >= p_hoy then 'pendiente' else 'vencido' end
    when p_estado = 'aprobado' then
      case when p_cargado is not null or coalesce(p_faltan, 0) = 0 then 'cargado'
           when not public.reserva_vigente(p_viaje_estado, p_salida, p_hoy) then 'salio_sin_cargar'
           else 'aprobado' end
    when p_estado = 'cancelado' and p_viaje_estado = 'cancelado' then 'salida_cancelada'
    else p_estado
  end
$$;

-- El mismo link que acepta seguimiento_publico: formato, no anulado, vigente y cliente activo.
create or replace function public.link_seguimiento_valido(p_token text)
returns table (empresa_id uuid, cliente_id uuid, link_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select s.empresa_id, s.cliente_id, s.id
  from public.seguimiento_links s
  join public.clientes c on c.id = s.cliente_id and c.empresa_id = s.empresa_id
  where p_token ~ '^[0-9a-f]{64}$' and s.token = p_token and s.anulado_en is null
    and s.vence >= public.hoy_ar() and c.activo
$$;

-- -----------------------------------------------------------------------------
-- 5. Para el cliente (sin sesión)
-- -----------------------------------------------------------------------------
create or replace function public.salidas_publicas(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  l          record;
  v_hoy      date := public.hoy_ar();
  v_dias     int;
  v_salidas  jsonb;
  v_pedidos  jsonb;
begin
  select * into l from public.link_seguimiento_valido(p_token);
  if not found then
    return null;
  end if;
  if not public.funcion_activa_en(l.empresa_id, 'proximas_salidas') then
    return jsonb_build_object('activa', false, 'horizonte', 0, 'salidas', '[]'::jsonb, 'pedidos', '[]'::jsonb);
  end if;
  select e.salidas_horizonte_dias into v_dias from public.empresas e where e.id = l.empresa_id;

  select coalesce(jsonb_agg(x.j order by x.fecha_salida, x.numero), '[]'::jsonb) into v_salidas
  from (
    select v.fecha_salida, v.numero, jsonb_build_object(
             'clave', public.clave_salida(p_token, v.id),
             'salida', v.fecha_salida,
             'origen', public.localidad_salida(v.origen),
             'destino', public.localidad_salida(v.destino),
             -- 3 = «3 o más»: nunca se publica cuánto carga el camión
             'lugares', least(3, public.lugares_libres(l.empresa_id, v.id)),
             'ya_pediste', exists (select 1 from public.pedidos_lugar p
                                   where p.viaje_id = v.id and p.empresa_id = l.empresa_id and p.cliente_id = l.cliente_id
                                     and p.estado = 'pendiente')) as j
    from public.viajes v
    where v.empresa_id = l.empresa_id and v.publicar_salida and v.estado in ('programado', 'reprogramado')
      and v.fecha_salida between v_hoy + 1 and v_hoy + v_dias
      and public.motivo_no_publicada(l.empresa_id, v.id) is null
    order by v.fecha_salida, v.numero
    limit 30
  ) x;

  -- Sus pedidos: los abiertos y los resueltos de los últimos 7 días. El aprobado deja de verse
  -- cuando la oficina carga los autos (desde ahí están en «En camino»).
  select coalesce(jsonb_agg(y.j order by y.creado_en desc), '[]'::jsonb) into v_pedidos
  from (
    select z.creado_en, jsonb_build_object(
             'estado', z.efectivo, 'lugares', z.lugares, 'salida', z.fecha_salida, 'salida_pedida', z.salida_pedida,
             'origen', public.localidad_salida(z.origen), 'destino', public.localidad_salida(z.destino),
             'pedido_el', (z.creado_en at time zone 'America/Argentina/Buenos_Aires')::date) as j
    from (
      select p.creado_en, p.lugares, p.salida_pedida, p.resuelto_en, v.fecha_salida, v.origen, v.destino,
             public.estado_pedido_lugar(p.estado, p.cargado_en, r.faltan, v.estado, v.fecha_salida, v_hoy) as efectivo
      from public.pedidos_lugar p
      join public.viajes v on v.id = p.viaje_id and v.empresa_id = p.empresa_id
      left join lateral (select rv.faltan from public.reservas_viaje(p.empresa_id, p.viaje_id) rv where rv.pedido_id = p.id) r on true
      where p.empresa_id = l.empresa_id and p.cliente_id = l.cliente_id
        and p.creado_en >= now() - interval '90 days'
    ) z
    where z.efectivo in ('pendiente', 'aprobado')
       or (z.efectivo in ('vencido', 'salio_sin_cargar') and z.fecha_salida >= v_hoy - 7)
       or (z.efectivo in ('rechazado', 'cancelado', 'salida_cancelada') and z.resuelto_en >= now() - interval '7 days')
    order by z.creado_en desc
    limit 20
  ) y;

  return jsonb_build_object('activa', true, 'horizonte', v_dias, 'salidas', v_salidas, 'pedidos', v_pedidos);
end;
$$;

-- Token que no anda: null (el mismo para todos los casos). Si no: {"ok": true, lugares, salida,
-- destino} o {"ok": false, "motivo": datos | no_disponible | ya_pediste | pendientes | espera | limite | no_entran}.
-- Sin raise con texto para anon.
create or replace function public.pedir_lugar(p_token text, p_clave text, p_lugares int, p_retiro text, p_entrega text, p_detalle text, p_envio uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  l          record;
  v          record;
  v_previo   record;
  v_hoy      date := public.hoy_ar();
  v_desde    timestamptz := public.hoy_ar()::timestamp at time zone 'America/Argentina/Buenos_Aires';
  v_dias     int;
  v_retiro   text := public.texto_publico(p_retiro, 80);
  v_entrega  text := public.texto_publico(p_entrega, 80);
  v_detalle  text := public.texto_publico(p_detalle, 300);
  v_libres   int;
begin
  select * into l from public.link_seguimiento_valido(p_token);
  if not found then
    return null;
  end if;
  -- Los pedidos de un cliente se resuelven de a uno: los contadores no chocan. «for no key update»:
  -- cargar un auto de este cliente (editar_viaje, que ya tiene el viaje) solo necesita «key share»
  -- del cliente y no queda esperando (con «for update» las dos se trababan).
  perform 1 from public.clientes c where c.id = l.cliente_id and c.empresa_id = l.empresa_id for no key update;

  -- El mismo envío (doble toque, reintento): la misma respuesta, sin otra fila.
  if p_envio is not null then
    select p.lugares, vi.fecha_salida, vi.destino into v_previo
    from public.pedidos_lugar p
    join public.viajes vi on vi.id = p.viaje_id and vi.empresa_id = p.empresa_id
    where p.seguimiento_link_id = l.link_id and p.empresa_id = l.empresa_id and p.clave_envio = p_envio;
    if found then
      return jsonb_build_object('ok', true, 'lugares', v_previo.lugares, 'salida', v_previo.fecha_salida,
                                'destino', public.localidad_salida(v_previo.destino));
    end if;
  end if;

  if not public.funcion_activa_en(l.empresa_id, 'proximas_salidas') or coalesce(p_clave, '') !~ '^[0-9a-f]{16}$' then
    return jsonb_build_object('ok', false, 'motivo', 'no_disponible');
  end if;
  if p_lugares is null or p_lugares < 1 or p_lugares > 4 or v_retiro is null or not public.ciudad_valida(v_retiro)
     or (v_entrega is not null and not public.ciudad_valida(v_entrega)) then
    return jsonb_build_object('ok', false, 'motivo', 'datos');
  end if;

  select e.salidas_horizonte_dias into v_dias from public.empresas e where e.id = l.empresa_id;
  select vi.id, vi.fecha_salida, vi.destino into v
  from public.viajes vi
  where vi.empresa_id = l.empresa_id and vi.fecha_salida between v_hoy + 1 and v_hoy + v_dias
    and public.clave_salida(p_token, vi.id) = p_clave
  limit 1;
  if not found or public.motivo_no_publicada(l.empresa_id, v.id) is not null then
    return jsonb_build_object('ok', false, 'motivo', 'no_disponible');
  end if;

  if exists (select 1 from public.pedidos_lugar p
             where p.cliente_id = l.cliente_id and p.empresa_id = l.empresa_id and p.viaje_id = v.id and p.estado = 'pendiente') then
    return jsonb_build_object('ok', false, 'motivo', 'ya_pediste');
  end if;
  -- 3 esperando confirmación (los vencidos no cuentan)
  if (select count(*) from public.pedidos_lugar p
      join public.viajes vi on vi.id = p.viaje_id and vi.empresa_id = p.empresa_id
      where p.cliente_id = l.cliente_id and p.empresa_id = l.empresa_id and p.estado = 'pendiente'
        and vi.estado in ('programado', 'reprogramado') and vi.fecha_salida >= v_hoy) >= 3 then
    return jsonb_build_object('ok', false, 'motivo', 'pendientes');
  end if;
  -- 1 por minuto por link («espera»), 5 por cliente por día y 100 por empresa por día («limite»)
  if exists (select 1 from public.pedidos_lugar p where p.seguimiento_link_id = l.link_id and p.creado_en > now() - interval '60 seconds') then
    return jsonb_build_object('ok', false, 'motivo', 'espera');
  end if;
  if (select count(*) from public.pedidos_lugar p where p.cliente_id = l.cliente_id and p.empresa_id = l.empresa_id and p.creado_en >= v_desde) >= 5
     or (select count(*) from public.pedidos_lugar p where p.empresa_id = l.empresa_id and p.creado_en >= v_desde) >= 100 then
    return jsonb_build_object('ok', false, 'motivo', 'limite');
  end if;

  v_libres := coalesce(public.lugares_libres(l.empresa_id, v.id), 0);
  if p_lugares > v_libres then
    return jsonb_build_object('ok', false, 'motivo', 'no_entran');
  end if;

  insert into public.pedidos_lugar (empresa_id, cliente_id, viaje_id, seguimiento_link_id, lugares, ciudad_retiro, ciudad_entrega,
                                    detalle, salida_pedida, clave_envio)
  values (l.empresa_id, l.cliente_id, v.id, l.link_id, p_lugares, v_retiro,
          coalesce(v_entrega, case when public.ciudad_valida(public.localidad_salida(v.destino)) then public.localidad_salida(v.destino) end),
          v_detalle, v.fecha_salida, p_envio);
  return jsonb_build_object('ok', true, 'lugares', p_lugares, 'salida', v.fecha_salida, 'destino', public.localidad_salida(v.destino));
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Para la oficina
-- -----------------------------------------------------------------------------
-- «Ya lo aprobó Rodrigo a las 14:32.» (dos personas resuelven el mismo pedido a la vez)
create or replace function public.texto_pedido_resuelto(p_estado text, p_por uuid, p_en timestamptz, p_empresa uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case p_estado when 'aprobado' then 'Ya lo aprobó ' when 'rechazado' then 'Ya lo rechazó ' else 'Ya lo canceló ' end
         || coalesce((select pf.nombre from public.perfiles pf where pf.user_id = p_por and pf.empresa_id = p_empresa), 'otra persona')
         || coalesce(' a las ' || to_char(p_en at time zone 'America/Argentina/Buenos_Aires', 'HH24:MI'), '') || '.'
$$;

-- Toma el viaje y después el pedido (for update), en ese orden: el mismo que editar_viaje y
-- cancelar_viaje (que bloquean el viaje). Devuelve el pedido.
create or replace function public.tomar_pedido_lugar(p_pedido uuid)
returns public.pedidos_lugar
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_viaje   uuid;
  p         public.pedidos_lugar;
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para resolver pedidos de lugar' using errcode = '42501';
  end if;
  select x.viaje_id into v_viaje from public.pedidos_lugar x where x.id = p_pedido and x.empresa_id = v_empresa;
  if not found then
    raise exception 'No se encontró el pedido' using errcode = 'P0002';
  end if;
  perform 1 from public.viajes v where v.id = v_viaje and v.empresa_id = v_empresa for update;
  select * into p from public.pedidos_lugar x where x.id = p_pedido and x.empresa_id = v_empresa for update;
  return p;
end;
$$;

-- {"ok": true, "libres": N, "cargado": bool} o, si la salida cambió de fecha y no se confirmó,
-- {"ok": false, "cambio_fecha": día}. Los autos de ese cliente cargados en el viaje desde que pidió
-- cuentan para la reserva: solo se exige lugar para los que faltan, y si ya están todos, el pedido
-- queda cargado.
create or replace function public.aprobar_pedido_lugar(p_pedido uuid, p_confirmar_cambio boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  p          public.pedidos_lugar := public.tomar_pedido_lugar(p_pedido);
  v          record;
  v_libres   int;
  v_antes    int;
  v_despues  int;
  v_faltan   int;
begin
  if p.estado <> 'pendiente' then
    raise exception '%', public.texto_pedido_resuelto(p.estado, p.resuelto_por, p.resuelto_en, p.empresa_id) using errcode = '22023';
  end if;
  select vi.estado, vi.fecha_salida, vi.unidad_id into v from public.viajes vi where vi.id = p.viaje_id and vi.empresa_id = p.empresa_id;
  if v.estado not in ('programado', 'reprogramado') or v.fecha_salida < public.hoy_ar() then
    raise exception 'La salida ya pasó o el viaje ya salió: el pedido venció' using errcode = '22023';
  end if;
  if not exists (select 1 from public.clientes c where c.id = p.cliente_id and c.empresa_id = p.empresa_id and c.activo) then
    raise exception 'El cliente está desactivado: activalo para aprobar' using errcode = '22023';
  end if;
  if v.unidad_id is null then
    raise exception 'Asigná una unidad al viaje para aprobar' using errcode = '22023';
  end if;
  if v.fecha_salida <> p.salida_pedida and not coalesce(p_confirmar_cambio, false) then
    return jsonb_build_object('ok', false, 'cambio_fecha', v.fecha_salida);
  end if;
  v_libres := coalesce(public.lugares_libres(p.empresa_id, p.viaje_id), 0);
  select coalesce(sum(r.faltan), 0) into v_antes from public.reservas_viaje(p.empresa_id, p.viaje_id) r where r.vigente;
  update public.pedidos_lugar set estado = 'aprobado', resuelto_en = now(), resuelto_por = auth.uid() where id = p.id;
  -- Lo que la aprobación suma de verdad (descontados los autos del cliente que ya están cargados)
  select coalesce(sum(r.faltan), 0) into v_despues from public.reservas_viaje(p.empresa_id, p.viaje_id) r where r.vigente;
  if v_despues - v_antes > v_libres then
    raise exception 'Quedan % en esta salida: no entran %', case when v_libres = 1 then '1 lugar' else v_libres || ' lugares' end,
      case when v_despues - v_antes = 1 then '1 auto' else (v_despues - v_antes) || ' autos' end using errcode = '22023';
  end if;
  select r.faltan into v_faltan from public.reservas_viaje(p.empresa_id, p.viaje_id) r where r.pedido_id = p.id;
  if coalesce(v_faltan, 0) = 0 then
    update public.pedidos_lugar set cargado_en = now(), cargado_por = auth.uid() where id = p.id;
  end if;
  return jsonb_build_object('ok', true, 'libres', greatest(0, v_libres - (v_despues - v_antes)), 'cargado', coalesce(v_faltan, 0) = 0);
end;
$$;

create or replace function public.rechazar_pedido_lugar(p_pedido uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.pedidos_lugar := public.tomar_pedido_lugar(p_pedido);
begin
  if p.estado <> 'pendiente' then
    raise exception '%', public.texto_pedido_resuelto(p.estado, p.resuelto_por, p.resuelto_en, p.empresa_id) using errcode = '22023';
  end if;
  update public.pedidos_lugar
  set estado = 'rechazado', resuelto_en = now(), resuelto_por = auth.uid(), motivo = public.texto_publico(p_motivo, 300)
  where id = p.id;
end;
$$;

-- Deshacer una aprobación o liberar una reserva: el pedido queda cancelado con motivo (nada se borra).
create or replace function public.cancelar_pedido_lugar(p_pedido uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.pedidos_lugar := public.tomar_pedido_lugar(p_pedido);
begin
  if p.estado <> 'aprobado' then
    raise exception 'Solo se libera una reserva aprobada' using errcode = '22023';
  end if;
  if p.cargado_en is not null then
    raise exception 'Los autos ya están cargados: quitalos desde Editar viaje' using errcode = '22023';
  end if;
  update public.pedidos_lugar
  set estado = 'cancelado', resuelto_en = now(), resuelto_por = auth.uid(),
      motivo = coalesce(public.texto_publico(p_motivo, 300), 'Se liberó la reserva')
  where id = p.id;
end;
$$;

-- «Deshacer» la aprobación: el pedido vuelve a esperar respuesta (la reserva se libera). Nada se
-- borra: la auditoría guarda la aprobación y su vuelta atrás.
create or replace function public.deshacer_aprobacion(p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.pedidos_lugar := public.tomar_pedido_lugar(p_pedido);
begin
  if p.estado <> 'aprobado' then
    raise exception 'Solo se deshace un pedido aprobado' using errcode = '22023';
  end if;
  if p.cargado_en is not null then
    raise exception 'Los autos ya están cargados: quitalos desde Editar viaje' using errcode = '22023';
  end if;
  if exists (select 1 from public.pedidos_lugar x
             where x.cliente_id = p.cliente_id and x.viaje_id = p.viaje_id and x.estado = 'pendiente' and x.id <> p.id) then
    raise exception 'El cliente ya volvió a pedir en esta salida: liberá la reserva' using errcode = '22023';
  end if;
  perform set_config('trakroad.deshacer_pedido', p.id::text, true);
  update public.pedidos_lugar set estado = 'pendiente', resuelto_en = null, resuelto_por = null where id = p.id;
  perform set_config('trakroad.deshacer_pedido', '', true);
end;
$$;

-- «Ya lo cargué»: los autos del pedido ya están en el viaje y la reserva deja de ocupar lugar.
create or replace function public.marcar_pedido_cargado(p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.pedidos_lugar := public.tomar_pedido_lugar(p_pedido);
begin
  if p.estado <> 'aprobado' then
    raise exception 'Solo se marca como cargado un pedido aprobado' using errcode = '22023';
  end if;
  if p.cargado_en is null then
    update public.pedidos_lugar set cargado_en = now(), cargado_por = auth.uid() where id = p.id;
  end if;
end;
$$;

create or replace function public.publicar_salida(p_viaje_id uuid, p_publicar boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_estado  text;
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para cambiar el viaje' using errcode = '42501';
  end if;
  if p_publicar is null then
    raise exception 'Elegí si se muestra o no' using errcode = '22023';
  end if;
  select v.estado into v_estado from public.viajes v where v.id = p_viaje_id and v.empresa_id = v_empresa for update;
  if not found then
    raise exception 'No se encontró el viaje' using errcode = 'P0002';
  end if;
  if v_estado not in ('programado', 'reprogramado') then
    raise exception 'Solo se muestran los viajes que todavía no salieron' using errcode = '22023';
  end if;
  update public.viajes set publicar_salida = p_publicar where id = p_viaje_id and empresa_id = v_empresa and publicar_salida is distinct from p_publicar;
end;
$$;

-- Cómo ve el cliente una salida: lo mismo que arma salidas_publicas (sin clave ni lugares).
create or replace function public.vista_cliente_salida(p_empresa uuid, p_viaje uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('salida', v.fecha_salida, 'origen', public.localidad_salida(v.origen), 'destino', public.localidad_salida(v.destino))
  from public.viajes v where v.id = p_viaje and v.empresa_id = p_empresa
$$;

-- «Salidas que ven tus clientes» (Configuración → Empresa): las que se publican ahora y las que
-- quedaron afuera solo por un destino que no parece una ciudad (con el texto cargado, para editarlo).
create or replace function public.salidas_vista_cliente()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_hoy     date := public.hoy_ar();
  v_dias    int;
  v_r       jsonb;
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para ver las salidas' using errcode = '42501';
  end if;
  if not public.funcion_activa_en(v_empresa, 'proximas_salidas') then
    return null;
  end if;
  select e.salidas_horizonte_dias into v_dias from public.empresas e where e.id = v_empresa;
  select coalesce(jsonb_agg(x.j order by x.fecha_salida, x.numero), '[]'::jsonb) into v_r
  from (
    select y.fecha_salida, y.numero,
           jsonb_build_object('viaje_id', y.id, 'numero', y.numero, 'motivo', y.motivo,
                              'destino_cargado', case when y.motivo = 'destino' then y.destino end)
             || public.vista_cliente_salida(v_empresa, y.id) as j
    from (
      select v.id, v.numero, v.fecha_salida, v.destino, public.motivo_no_publicada(v_empresa, v.id) as motivo
      from public.viajes v
      where v.empresa_id = v_empresa and v.publicar_salida and v.estado in ('programado', 'reprogramado')
        and v.fecha_salida between v_hoy + 1 and v_hoy + v_dias
    ) y
    where y.motivo is null or y.motivo = 'destino'
    order by y.fecha_salida, y.numero
    limit 60
  ) x;
  return v_r;
end;
$$;

-- Sección «Lugares» del viaje: ocupación, reservas y por qué no se publica.
create or replace function public.lugares_viaje(p_viaje_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_empresa uuid := public.mi_empresa();
  v         record;
  v_ocup    int;
  v_res     int;
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para ver los lugares' using errcode = '42501';
  end if;
  select vi.id, vi.publicar_salida, vi.fecha_salida, u.capacidad_autos, e.salidas_horizonte_dias into v
  from public.viajes vi
  join public.empresas e on e.id = vi.empresa_id
  left join public.unidades u on u.id = vi.unidad_id and u.empresa_id = vi.empresa_id
  where vi.id = p_viaje_id and vi.empresa_id = v_empresa;
  if not found then
    return null;
  end if;
  select count(*) into v_ocup from public.items_viaje i where i.viaje_id = v.id and i.empresa_id = v_empresa and not i.cancelado;
  select coalesce(sum(r.faltan), 0) into v_res from public.reservas_viaje(v_empresa, v.id) r where r.vigente;
  return jsonb_build_object(
    'activa', public.funcion_activa_en(v_empresa, 'proximas_salidas'),
    'publicar', v.publicar_salida,
    'capacidad', v.capacidad_autos,
    'ocupados', v_ocup,
    'reservados', v_res,
    'libres', case when v.capacidad_autos is null then null else greatest(0, v.capacidad_autos - v_ocup - v_res) end,
    'sobrevendido', v.capacidad_autos is not null and v_ocup + v_res > v.capacidad_autos,
    'motivo', public.motivo_no_publicada(v_empresa, v.id),
    -- Lo que ve el cliente (las mismas funciones que salidas_publicas), o null si no se publica
    'publico', case when public.motivo_no_publicada(v_empresa, v.id) is null then public.vista_cliente_salida(v_empresa, v.id) end,
    'desde', v.fecha_salida - v.salidas_horizonte_dias);
end;
$$;

-- Bandeja de la oficina: p_ver = pendientes | cargar | resueltos | todos (con p_viaje o p_pedido).
create or replace function public.pedidos_lugar_oficina(p_ver text default 'pendientes', p_viaje uuid default null, p_pedido uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_empresa uuid := public.mi_empresa();
  v_hoy     date := public.hoy_ar();
  v_r       jsonb;
begin
  if not public.puedo_editar() then
    raise exception 'No tenés permiso para ver los pedidos de lugar' using errcode = '42501';
  end if;
  if coalesce(p_ver, '') not in ('pendientes', 'cargar', 'resueltos', 'todos') then
    raise exception 'No pudimos leer el filtro' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(x.j order by
           case when p_ver in ('pendientes', 'cargar') then x.fecha_salida end,
           case when p_ver in ('pendientes', 'cargar') then x.creado_en end,
           coalesce(x.resuelto_en, x.creado_en) desc), '[]'::jsonb)
  into v_r
  from (
    select z.*, jsonb_build_object(
             'id', z.id, 'estado', z.efectivo, 'cliente_id', z.cliente_id, 'cliente', z.cliente, 'cliente_activo', z.cliente_activo,
             'whatsapp', z.whatsapp, 'lugares', z.lugares, 'faltan', z.faltan, 'retiro', z.ciudad_retiro, 'entrega', z.ciudad_entrega,
             'detalle', z.detalle, 'motivo', z.motivo, 'creado_en', z.creado_en, 'resuelto_en', z.resuelto_en,
             'resuelto_por', z.resuelto_por_nombre, 'cargado_en', z.cargado_en,
             'viaje_id', z.viaje_id, 'viaje_numero', z.numero, 'viaje_estado', z.viaje_estado, 'salida', z.fecha_salida,
             'salida_pedida', z.salida_pedida, 'origen', z.origen, 'destino', z.destino, 'unidad', z.unidad,
             'capacidad', z.capacidad, 'ocupados', z.ocupados, 'reservados', z.reservados,
             'libres', case when z.capacidad is null then null else greatest(0, z.capacidad - z.ocupados - z.reservados) end) as j
    from (
      select p.id, p.cliente_id, c.nombre as cliente, c.activo as cliente_activo, c.whatsapp, p.lugares, r.faltan,
             p.ciudad_retiro, p.ciudad_entrega, p.detalle, p.motivo, p.creado_en, p.resuelto_en, pf.nombre as resuelto_por_nombre,
             p.cargado_en, p.viaje_id, v.numero, v.estado as viaje_estado, v.fecha_salida, p.salida_pedida, v.origen, v.destino,
             u.nombre as unidad, u.capacidad_autos as capacidad,
             (select count(*) from public.items_viaje i where i.viaje_id = v.id and i.empresa_id = v.empresa_id and not i.cancelado)::int as ocupados,
             coalesce((select sum(rv.faltan) from public.reservas_viaje(v.empresa_id, v.id) rv where rv.vigente), 0)::int as reservados,
             public.estado_pedido_lugar(p.estado, p.cargado_en, r.faltan, v.estado, v.fecha_salida, v_hoy) as efectivo
      from public.pedidos_lugar p
      join public.clientes c on c.id = p.cliente_id and c.empresa_id = p.empresa_id
      join public.viajes v on v.id = p.viaje_id and v.empresa_id = p.empresa_id
      left join public.unidades u on u.id = v.unidad_id and u.empresa_id = v.empresa_id
      left join public.perfiles pf on pf.user_id = p.resuelto_por and pf.empresa_id = p.empresa_id
      left join lateral (select rv.faltan from public.reservas_viaje(p.empresa_id, p.viaje_id) rv where rv.pedido_id = p.id) r on true
      where p.empresa_id = v_empresa
        and (p_viaje is null or p.viaje_id = p_viaje)
        and (p_pedido is null or p.id = p_pedido)
        and (p_ver in ('pendientes', 'cargar') and p.estado in ('pendiente', 'aprobado') or p_ver in ('resueltos', 'todos'))
    ) z
    where case p_ver
            when 'pendientes' then z.efectivo = 'pendiente'
            when 'cargar' then z.efectivo = 'aprobado' and z.viaje_estado in ('programado', 'reprogramado', 'en_retiro')
            when 'resueltos' then not (z.efectivo = 'pendiente' or (z.efectivo = 'aprobado' and z.viaje_estado in ('programado', 'reprogramado', 'en_retiro')))
            else true
          end
    order by case when p_ver in ('pendientes', 'cargar') then z.fecha_salida end,
             coalesce(z.resuelto_en, z.creado_en) desc
    limit 200
  ) x;
  return v_r;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Viaje cancelado: sus pendientes y reservas sin cargar quedan sin efecto
-- -----------------------------------------------------------------------------
-- cancelar_viaje ya bloquea el viaje: el orden es viaje y después pedido.
create or replace function public.cancelar_pedidos_de_viaje()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.estado = 'cancelado' and old.estado is distinct from 'cancelado' then
    update public.pedidos_lugar
    set estado = 'cancelado', motivo = 'Se canceló el viaje', resuelto_en = now(), resuelto_por = auth.uid()
    where viaje_id = new.id and empresa_id = new.empresa_id
      and (estado = 'pendiente' or (estado = 'aprobado' and cargado_en is null));
  end if;
  return null;
end;
$$;
drop trigger if exists trg_pedidos_viaje_cancelado on public.viajes;
create trigger trg_pedidos_viaje_cancelado after update of estado on public.viajes
for each row execute function public.cancelar_pedidos_de_viaje();

-- -----------------------------------------------------------------------------
-- 8. Notificación de un pedido nuevo
-- -----------------------------------------------------------------------------
alter table public.notificaciones drop constraint if exists notificaciones_tipo_check;
alter table public.notificaciones add constraint notificaciones_tipo_check
  check (tipo in ('resumen_cobros', 'proximo_viaje', 'prueba', 'pago_recibido', 'auto_entregado', 'viaje_agregado', 'mantenimiento', 'pedido_lugar'));
alter table public.notificaciones_eventos drop constraint if exists notificaciones_eventos_tipo_check;
alter table public.notificaciones_eventos add constraint notificaciones_eventos_tipo_check
  check (tipo in ('pago', 'constancia', 'viaje_manana', 'control', 'pedido'));
-- null = el valor por defecto del rol: prendido para el dueño, apagado para el administrativo
alter table public.preferencias_notificacion add column if not exists pedidos boolean;
create index if not exists pedidos_lugar_pendientes_empresa on public.pedidos_lugar (empresa_id, creado_en) where estado = 'pendiente';

-- Cambia lo que devuelve (suma pedidos): se reemplaza entera.
drop function if exists public.preferencias_efectivas();
create function public.preferencias_efectivas()
returns table (
  user_id uuid, empresa_id uuid, rol text,
  resumen_cobros boolean, proximo_viaje boolean, ocultar_montos boolean,
  pagos boolean, entregas boolean, mantenimiento boolean, pedidos boolean,
  silencio_desde int, silencio_hasta int, hora_resumen int, hora_proximo_viaje int
)
language sql
stable
security definer
set search_path = ''
as $$
  select pf.user_id, pf.empresa_id, pf.rol,
         coalesce(pr.resumen_cobros, pf.rol = 'dueno'),
         coalesce(pr.proximo_viaje, true),
         coalesce(pr.ocultar_montos, pf.rol = 'dueno'),
         coalesce(pr.pagos, pf.rol = 'dueno'),
         coalesce(pr.entregas, true),
         coalesce(pr.mantenimiento, true),
         coalesce(pr.pedidos, pf.rol = 'dueno'),
         coalesce(pr.silencio_desde, 22)::int, coalesce(pr.silencio_hasta, 8)::int,
         coalesce(pr.hora_resumen, 9)::int, coalesce(pr.hora_proximo_viaje, 19)::int
  from public.perfiles pf
  left join public.preferencias_notificacion pr on pr.user_id = pf.user_id and pr.empresa_id = pf.empresa_id
  where pf.activo and pf.rol in ('dueno', 'administrativo')
$$;
revoke execute on function public.preferencias_efectivas() from public, anon, authenticated;

create or replace function public.mis_preferencias_notificacion()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'resumen_cobros', e.resumen_cobros, 'proximo_viaje', e.proximo_viaje, 'ocultar_montos', e.ocultar_montos,
    'pagos', e.pagos, 'entregas', e.entregas, 'mantenimiento', e.mantenimiento, 'pedidos', e.pedidos,
    'silencio_desde', e.silencio_desde, 'silencio_hasta', e.silencio_hasta,
    'hora_resumen', e.hora_resumen, 'hora_proximo_viaje', e.hora_proximo_viaje)
  from public.preferencias_efectivas() e
  where e.user_id = auth.uid() and e.empresa_id = public.mi_empresa()
$$;
revoke execute on function public.mis_preferencias_notificacion() from public, anon;
grant  execute on function public.mis_preferencias_notificacion() to authenticated;

-- Versión con «Pedidos de lugar». Las de 8 y 5 parámetros quedan (no tocan las columnas nuevas).
create or replace function public.guardar_preferencias_notificacion(
  p_resumen_cobros boolean,
  p_proximo_viaje  boolean,
  p_ocultar_montos boolean,
  p_pagos          boolean,
  p_entregas       boolean,
  p_mantenimiento  boolean,
  p_pedidos        boolean,
  p_silencio_desde int,
  p_silencio_hasta int
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_empresa uuid := public.exigir_usuario_notificaciones();
begin
  if p_resumen_cobros is null or p_proximo_viaje is null or p_ocultar_montos is null
     or p_pagos is null or p_entregas is null or p_mantenimiento is null or p_pedidos is null
     or p_silencio_desde is null or p_silencio_hasta is null
     or p_silencio_desde not between 0 and 23 or p_silencio_hasta not between 0 and 23 then
    raise exception 'Revisá los datos de las notificaciones' using errcode = '22023';
  end if;
  insert into public.preferencias_notificacion
    (user_id, empresa_id, resumen_cobros, proximo_viaje, ocultar_montos, pagos, entregas, mantenimiento, pedidos, silencio_desde, silencio_hasta)
  values (auth.uid(), v_empresa, p_resumen_cobros, p_proximo_viaje, p_ocultar_montos, p_pagos, p_entregas, p_mantenimiento, p_pedidos,
          p_silencio_desde, p_silencio_hasta)
  on conflict (user_id) do update
    set empresa_id = excluded.empresa_id, resumen_cobros = excluded.resumen_cobros,
        proximo_viaje = excluded.proximo_viaje, ocultar_montos = excluded.ocultar_montos,
        pagos = excluded.pagos, entregas = excluded.entregas, mantenimiento = excluded.mantenimiento,
        pedidos = excluded.pedidos,
        silencio_desde = excluded.silencio_desde, silencio_hasta = excluded.silencio_hasta,
        cambiado_en = now();
end;
$$;
revoke execute on function public.guardar_preferencias_notificacion(boolean, boolean, boolean, boolean, boolean, boolean, boolean, int, int) from public, anon;
grant  execute on function public.guardar_preferencias_notificacion(boolean, boolean, boolean, boolean, boolean, boolean, boolean, int, int) to authenticated;

-- Copiada completa de 20270120000000; suma 'pedido_lugar' (cliente, lugares, ciudad de destino y
-- día; solo los que siguen pendientes; sin montos ni contactos).
create or replace function public.datos_notificacion(p_tipo text, p_empresa uuid, p_refs uuid[], p_datos jsonb, p_ocultar boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case p_tipo
    when 'pago_recibido' then jsonb_build_object('pagos', coalesce((
      select jsonb_agg(case when p_ocultar then jsonb_build_object('cliente', c.nombre)
                            else jsonb_build_object('cliente', c.nombre, 'monto', p.monto_centavos, 'moneda', p.moneda) end
                       order by p.creado_en)
      from public.pagos p
      join public.clientes c on c.id = p.cliente_id and c.empresa_id = p.empresa_id
      where p.id = any (p_refs) and p.empresa_id = p_empresa and p.anulado_en is null), '[]'::jsonb))
    when 'auto_entregado' then jsonb_build_object('entregas', coalesce((
      select jsonb_agg(jsonb_build_object('viaje', x.numero, 'autos', x.autos) order by x.numero)
      from (select v.numero,
                   jsonb_agg(jsonb_build_object('dominio', ve.dominio, 'marca', ve.marca, 'modelo', ve.modelo)
                             order by ve.dominio nulls last, ve.marca) as autos
            from public.constancias k
            join public.viajes v on v.id = k.viaje_id and v.empresa_id = k.empresa_id
            join public.constancia_items ci on ci.constancia_id = k.id and not ci.anulado and ci.empresa_id = k.empresa_id
            join public.items_viaje it on it.id = ci.item_id and it.empresa_id = k.empresa_id
            left join public.vehiculos ve on ve.id = it.vehiculo_id and ve.empresa_id = k.empresa_id
            where k.id = any (p_refs) and k.empresa_id = p_empresa and k.anulada_en is null
            group by v.numero) x), '[]'::jsonb),
      -- Todas las constancias vigentes del aviso ya se le mandaron al cliente
      'mandadas', not exists (
        select 1 from public.constancias k
        where k.id = any (p_refs) and k.empresa_id = p_empresa and k.anulada_en is null
          and not exists (select 1 from public.constancia_envios e where e.constancia_id = k.id and e.empresa_id = k.empresa_id)))
    when 'pedido_lugar' then jsonb_build_object('pedidos', coalesce((
      select jsonb_agg(jsonb_build_object('cliente', c.nombre, 'lugares', p.lugares,
                                          'destino', public.localidad_publica(v.destino), 'salida', v.fecha_salida)
                       order by p.creado_en)
      from public.pedidos_lugar p
      join public.clientes c on c.id = p.cliente_id and c.empresa_id = p.empresa_id
      join public.viajes v on v.id = p.viaje_id and v.empresa_id = p.empresa_id
      where p.id = any (p_refs) and p.empresa_id = p_empresa and p.estado = 'pendiente'), '[]'::jsonb))
    else case when p_ocultar then p_datos - 'montos' else p_datos end
  end
$$;
revoke execute on function public.datos_notificacion(text, uuid, uuid[], jsonb, boolean) from public, anon, authenticated;

-- Copiada completa de 20270106000000; suma los pedidos de lugar (como los pagos: agrupados en un
-- aviso por corrida, dentro del tope de 8, respetan el silencio; con la preferencia apagada se dan
-- por vistos; se descartan si ya no queda ninguno pendiente) y cuenta 'pedido_lugar' en el tope.
create or replace function public.preparar_notificaciones(p_ahora timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hoy       date := (p_ahora at time zone 'America/Argentina/Buenos_Aires')::date;
  v_hora      int := extract(hour from p_ahora at time zone 'America/Argentina/Buenos_Aires')::int;
  v_fin_hoy   timestamptz := (v_hoy + 1)::timestamp at time zone 'America/Argentina/Buenos_Aires';
  v_inicio    timestamptz := v_hoy::timestamp at time zone 'America/Argentina/Buenos_Aires';
  v_clave     text := to_char(p_ahora at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS');
  v_tope      constant int := 8;
  v_salida    jsonb;
  v_cantidad  int;
begin
  create temporary table if not exists dest_notif (
    user_id uuid, empresa_id uuid, resumen_cobros boolean, proximo_viaje boolean, ocultar boolean,
    pagos boolean, entregas boolean, mantenimiento boolean,
    silencio boolean, hora_resumen int, hora_proximo_viaje int, desde timestamptz, pedidos boolean
  ) on commit drop;
  truncate dest_notif;
  -- Quién puede recibir ahora: activo, con un dispositivo, con la funcionalidad prendida.
  -- «desde»: las novedades de las últimas 48 h, y nunca de antes de activar el primer dispositivo.
  insert into dest_notif
  select e.user_id, e.empresa_id, e.resumen_cobros, e.proximo_viaje, e.ocultar_montos,
         e.pagos, e.entregas, e.mantenimiento,
         public.en_silencio(v_hora, e.silencio_desde, e.silencio_hasta), e.hora_resumen, e.hora_proximo_viaje,
         greatest(p_ahora - interval '48 hours', s.primera), e.pedidos
  from public.preferencias_efectivas() e
  join lateral (select min(s.creado_en) as primera from public.suscripciones_push s
                where s.user_id = e.user_id and s.empresa_id = e.empresa_id and s.baja_en is null) s on s.primera is not null
  where public.funcion_activa_en(e.empresa_id, 'notificaciones');

  -- Resumen de cobros: autos entregados con saldo, por moneda, una vez por día.
  insert into public.notificaciones (empresa_id, user_id, tipo, clave, datos, url, vence_en, creado_en)
  select d.empresa_id, d.user_id, 'resumen_cobros', v_hoy::text,
         case when d.ocultar then jsonb_build_object('clientes', s.clientes, 'vencidos', s.vencidos)
              else jsonb_build_object('clientes', s.clientes, 'vencidos', s.vencidos, 'montos', s.montos) end,
         '/cobros', v_fin_hoy, p_ahora
  from dest_notif d
  cross join lateral (
    select count(distinct i.cliente_id)::int as clientes,
           count(distinct i.cliente_id) filter (where i.vencido)::int as vencidos,
           (select jsonb_object_agg(m.moneda, m.total)
              from (select x.moneda, sum(x.saldo_centavos) as total
                    from public.v_items_saldo x
                    where x.empresa_id = d.empresa_id and x.estado_cobro in ('pendiente', 'parcial')
                      and x.fecha_entrega is not null and x.saldo_centavos > 0
                    group by x.moneda) m) as montos
    from public.v_items_saldo i
    where i.empresa_id = d.empresa_id and i.estado_cobro in ('pendiente', 'parcial')
      and i.fecha_entrega is not null and i.saldo_centavos > 0
  ) s
  where d.resumen_cobros and v_hora >= d.hora_resumen and not d.silencio and s.clientes > 0
    and not exists (select 1 from public.notificaciones n
                    where n.user_id = d.user_id and n.tipo = 'resumen_cobros' and n.clave = v_hoy::text)
  on conflict (user_id, tipo, clave) do nothing;

  -- Mañana sale un viaje: todos los del día siguiente en una sola notificación. Los viajes quedan
  -- como avisados (para no repetirlos como «viaje agregado»).
  with candidatos as (
    select d.empresa_id, d.user_id, vj.n, vj.primero, vj.lista, vj.ids
    from dest_notif d
    cross join lateral (
      select count(*)::int as n,
             (array_agg(v.id order by v.numero))[1] as primero,
             array_agg(v.id order by v.numero) as ids,
             jsonb_agg(jsonb_build_object(
               'numero', v.numero, 'origen', v.origen, 'destino', v.destino, 'unidad', u.nombre,
               'autos', (select count(*) from public.items_viaje it where it.viaje_id = v.id and not it.cancelado))
               order by v.numero) as lista
      from public.viajes v
      left join public.unidades u on u.id = v.unidad_id and u.empresa_id = v.empresa_id
      where v.empresa_id = d.empresa_id and v.fecha_salida = v_hoy + 1 and v.estado in ('programado', 'reprogramado')
    ) vj
    where d.proximo_viaje and v_hora >= d.hora_proximo_viaje and not d.silencio and vj.n > 0
      and not exists (select 1 from public.notificaciones n
                      where n.user_id = d.user_id and n.tipo = 'proximo_viaje' and n.clave = (v_hoy + 1)::text)
  ), nuevas as (
    insert into public.notificaciones (empresa_id, user_id, tipo, clave, datos, url, vence_en, refs, creado_en)
    select c.empresa_id, c.user_id, 'proximo_viaje', (v_hoy + 1)::text, jsonb_build_object('viajes', c.lista),
           case when c.n = 1 then '/viajes/' || c.primero else '/calendario' end, v_fin_hoy, c.ids, p_ahora
    from candidatos c
    on conflict (user_id, tipo, clave) do nothing
    returning id, empresa_id, user_id, refs
  )
  insert into public.notificaciones_eventos (empresa_id, user_id, tipo, ref_id, variante, notificacion_id)
  select n.empresa_id, n.user_id, 'viaje_manana', r.id, (v_hoy + 1)::text, n.id
  from nuevas n cross join lateral unnest(n.refs) as r(id)
  on conflict do nothing;

  -- Viaje agregado: ya salió el aviso de «mañana sale» de ese día y apareció otro viaje para ese
  -- día (cargado o movido). Mira mañana y también hoy: lo que se cargó de noche para el día
  -- siguiente (en el silencio o con el tope lleno) sale a la mañana, como «para hoy». No se le
  -- avisa a quien cargó o tocó el viaje después del aviso.
  with candidatos as (
    select d.empresa_id, d.user_id,
           count(*)::int as n,
           (array_agg(v.id order by v.fecha_salida, v.numero))[1] as primero,
           array_agg(v.id order by v.fecha_salida, v.numero) as ids,
           jsonb_agg(jsonb_build_object(
             'numero', v.numero, 'origen', v.origen, 'destino', v.destino, 'unidad', u.nombre,
             'cuando', case when v.fecha_salida = v_hoy then 'hoy' else 'manana' end,
             'autos', (select count(*) from public.items_viaje it where it.viaje_id = v.id and not it.cancelado))
             order by v.fecha_salida, v.numero) as lista
    from dest_notif d
    join public.notificaciones pv on pv.user_id = d.user_id and pv.empresa_id = d.empresa_id
                                 and pv.tipo = 'proximo_viaje' and pv.clave in (v_hoy::text, (v_hoy + 1)::text) and pv.refs is not null
    join public.viajes v on v.empresa_id = d.empresa_id and v.fecha_salida = pv.clave::date and v.estado in ('programado', 'reprogramado')
    left join public.unidades u on u.id = v.unidad_id and u.empresa_id = v.empresa_id
    where d.proximo_viaje and not d.silencio
      and not (v.creado_por is not distinct from d.user_id and v.creado_en > pv.creado_en)
      and not exists (select 1 from public.auditoria a
                      where a.tabla = 'viajes' and a.registro_id = v.id and a.empresa_id = d.empresa_id
                        and a.usuario = d.user_id and a.en > pv.creado_en)
      and not exists (select 1 from public.notificaciones_eventos ev
                      where ev.user_id = d.user_id and ev.tipo = 'viaje_manana' and ev.ref_id = v.id and ev.variante = pv.clave)
      and (select count(*) from public.notificaciones n2
           where n2.user_id = d.user_id and n2.creado_en >= v_inicio
             and n2.tipo in ('pago_recibido', 'auto_entregado', 'viaje_agregado', 'mantenimiento', 'pedido_lugar')) < v_tope
    group by d.empresa_id, d.user_id
  ), nuevas as (
    insert into public.notificaciones (empresa_id, user_id, tipo, clave, datos, url, vence_en, refs, creado_en)
    select c.empresa_id, c.user_id, 'viaje_agregado', v_clave, jsonb_build_object('viajes', c.lista),
           case when c.n = 1 then '/viajes/' || c.primero else '/calendario' end, v_fin_hoy, c.ids, p_ahora
    from candidatos c
    on conflict (user_id, tipo, clave) do nothing
    returning id, empresa_id, user_id, refs
  )
  insert into public.notificaciones_eventos (empresa_id, user_id, tipo, ref_id, variante, notificacion_id)
  select n.empresa_id, n.user_id, 'viaje_manana', v.id, v.fecha_salida::text, n.id
  from nuevas n join public.viajes v on v.id = any (n.refs) and v.empresa_id = n.empresa_id
  on conflict do nothing;

  -- Pagos registrados por otro usuario, juntos en un aviso.
  with candidatos as (
    select d.empresa_id, d.user_id, array_agg(p.id order by p.creado_en) as ids
    from dest_notif d
    join public.pagos p on p.empresa_id = d.empresa_id and p.anulado_en is null and p.creado_en > d.desde
                       and p.creado_en <= p_ahora and p.creado_por is distinct from d.user_id
    where d.pagos and not d.silencio
      and not exists (select 1 from public.notificaciones_eventos ev
                      where ev.user_id = d.user_id and ev.tipo = 'pago' and ev.ref_id = p.id)
      and (select count(*) from public.notificaciones n2
           where n2.user_id = d.user_id and n2.creado_en >= v_inicio
             and n2.tipo in ('pago_recibido', 'auto_entregado', 'viaje_agregado', 'mantenimiento', 'pedido_lugar')) < v_tope
    group by d.empresa_id, d.user_id
  ), nuevas as (
    insert into public.notificaciones (empresa_id, user_id, tipo, clave, url, vence_en, refs, creado_en)
    select c.empresa_id, c.user_id, 'pago_recibido', v_clave, '/cobros', p_ahora + interval '12 hours', c.ids, p_ahora
    from candidatos c
    on conflict (user_id, tipo, clave) do nothing
    returning id, empresa_id, user_id, refs
  )
  insert into public.notificaciones_eventos (empresa_id, user_id, tipo, ref_id, notificacion_id)
  select n.empresa_id, n.user_id, 'pago', r.id, n.id
  from nuevas n cross join lateral unnest(n.refs) as r(id)
  on conflict do nothing;

  -- Autos entregados (constancias que cargó el chofer u otro usuario), juntos en un aviso.
  with candidatos as (
    select d.empresa_id, d.user_id, array_agg(k.id order by k.entregado_en) as ids,
           count(distinct k.viaje_id)::int as viajes, (array_agg(k.viaje_id))[1] as viaje
    from dest_notif d
    join public.constancias k on k.empresa_id = d.empresa_id and k.anulada_en is null and k.entregado_en > d.desde
                             and k.entregado_en <= p_ahora and k.registrado_por is distinct from d.user_id
    where d.entregas and not d.silencio
      and not exists (select 1 from public.notificaciones_eventos ev
                      where ev.user_id = d.user_id and ev.tipo = 'constancia' and ev.ref_id = k.id)
      and (select count(*) from public.notificaciones n2
           where n2.user_id = d.user_id and n2.creado_en >= v_inicio
             and n2.tipo in ('pago_recibido', 'auto_entregado', 'viaje_agregado', 'mantenimiento', 'pedido_lugar')) < v_tope
    group by d.empresa_id, d.user_id
  ), nuevas as (
    insert into public.notificaciones (empresa_id, user_id, tipo, clave, url, vence_en, refs, creado_en)
    select c.empresa_id, c.user_id, 'auto_entregado', v_clave,
           case when c.viajes = 1 then '/viajes/' || c.viaje else '/viajes' end, p_ahora + interval '12 hours', c.ids, p_ahora
    from candidatos c
    on conflict (user_id, tipo, clave) do nothing
    returning id, empresa_id, user_id, refs
  )
  insert into public.notificaciones_eventos (empresa_id, user_id, tipo, ref_id, notificacion_id)
  select n.empresa_id, n.user_id, 'constancia', r.id, n.id
  from nuevas n cross join lateral unnest(n.refs) as r(id)
  on conflict do nothing;

  -- Pedidos de lugar desde el link de seguimiento (los clientes no tienen usuario), juntos en un aviso.
  with candidatos as (
    select d.empresa_id, d.user_id, array_agg(p.id order by p.creado_en) as ids
    from dest_notif d
    join public.pedidos_lugar p on p.empresa_id = d.empresa_id and p.estado = 'pendiente' and p.creado_en > d.desde
                               and p.creado_en <= p_ahora
    where d.pedidos and not d.silencio
      and not exists (select 1 from public.notificaciones_eventos ev
                      where ev.user_id = d.user_id and ev.tipo = 'pedido' and ev.ref_id = p.id)
      and (select count(*) from public.notificaciones n2
           where n2.user_id = d.user_id and n2.creado_en >= v_inicio
             and n2.tipo in ('pago_recibido', 'auto_entregado', 'viaje_agregado', 'mantenimiento', 'pedido_lugar')) < v_tope
    group by d.empresa_id, d.user_id
  ), nuevas as (
    insert into public.notificaciones (empresa_id, user_id, tipo, clave, url, vence_en, refs, creado_en)
    select c.empresa_id, c.user_id, 'pedido_lugar', v_clave,
           case when cardinality(c.ids) = 1 then '/pedidos/' || c.ids[1] else '/pedidos' end, p_ahora + interval '12 hours', c.ids, p_ahora
    from candidatos c
    on conflict (user_id, tipo, clave) do nothing
    returning id, empresa_id, user_id, refs
  )
  insert into public.notificaciones_eventos (empresa_id, user_id, tipo, ref_id, notificacion_id)
  select n.empresa_id, n.user_id, 'pedido', r.id, n.id
  from nuevas n cross join lateral unnest(n.refs) as r(id)
  on conflict do nothing;

  -- Con «Entró un pago», «Auto entregado» o «Pedidos de lugar» apagado, lo que pasa se da por visto
  -- (evento sin aviso): al prenderlo no llega lo de cuando estaba apagado. El silencio, en cambio, acumula.
  insert into public.notificaciones_eventos (empresa_id, user_id, tipo, ref_id, notificacion_id)
  select d.empresa_id, d.user_id, 'pago', p.id, null
  from dest_notif d
  join public.pagos p on p.empresa_id = d.empresa_id and p.anulado_en is null and p.creado_en > d.desde
                     and p.creado_en <= p_ahora and p.creado_por is distinct from d.user_id
  where not d.pagos
  on conflict do nothing;
  insert into public.notificaciones_eventos (empresa_id, user_id, tipo, ref_id, notificacion_id)
  select d.empresa_id, d.user_id, 'constancia', k.id, null
  from dest_notif d
  join public.constancias k on k.empresa_id = d.empresa_id and k.anulada_en is null and k.entregado_en > d.desde
                           and k.entregado_en <= p_ahora and k.registrado_por is distinct from d.user_id
  where not d.entregas
  on conflict do nothing;
  insert into public.notificaciones_eventos (empresa_id, user_id, tipo, ref_id, notificacion_id)
  select d.empresa_id, d.user_id, 'pedido', p.id, null
  from dest_notif d
  join public.pedidos_lugar p on p.empresa_id = d.empresa_id and p.estado = 'pendiente' and p.creado_en > d.desde
                             and p.creado_en <= p_ahora
  where not d.pedidos
  on conflict do nothing;

  -- Mantenimiento: una vez por día desde la hora del resumen, los controles que pasaron a
  -- «próximo» o «vencido» y todavía no se avisaron en ese estado. Se calcula una vez por empresa.
  create temporary table if not exists ctl_notif (
    empresa_id uuid, control_id uuid, unidad_id uuid, unidad text, control text, estado text, por text,
    faltan_km bigint, faltan_dias int, variante text
  ) on commit drop;
  truncate ctl_notif;
  insert into ctl_notif
  select e.empresa_id, x.control_id, x.unidad_id, x.unidad, x.control, x.estado, x.por, x.faltan_km, x.faltan_dias,
         x.estado || ':' || coalesce(x.proxima_fecha::text, '') || ':' || coalesce(x.proximo_km::text, '')
  from (select distinct d.empresa_id from dest_notif d
        where d.mantenimiento and not d.silencio and v_hora >= d.hora_resumen
          and not exists (select 1 from public.notificaciones n
                          where n.user_id = d.user_id and n.tipo = 'mantenimiento' and n.clave = v_hoy::text)) e
  cross join lateral public.estado_controles_empresa(e.empresa_id, v_hoy) x
  where x.estado in ('proximo', 'vencido');

  with candidatos as (
    select d.empresa_id, d.user_id, count(*)::int as n, (array_agg(c.unidad_id))[1] as unidad,
           count(distinct c.unidad_id)::int as unidades,
           array_agg(c.control_id order by (c.estado = 'vencido') desc, c.unidad, c.control) as ids,
           jsonb_agg(jsonb_build_object('unidad', c.unidad, 'control', c.control, 'estado', c.estado, 'por', c.por,
                                        'faltan_km', c.faltan_km, 'faltan_dias', c.faltan_dias)
                     order by (c.estado = 'vencido') desc, c.unidad, c.control) as lista
    from dest_notif d
    join ctl_notif c on c.empresa_id = d.empresa_id
    where d.mantenimiento and not d.silencio and v_hora >= d.hora_resumen
      and not exists (select 1 from public.notificaciones_eventos ev
                      where ev.user_id = d.user_id and ev.tipo = 'control' and ev.ref_id = c.control_id and ev.variante = c.variante)
      and (select count(*) from public.notificaciones n2
           where n2.user_id = d.user_id and n2.creado_en >= v_inicio
             and n2.tipo in ('pago_recibido', 'auto_entregado', 'viaje_agregado', 'mantenimiento', 'pedido_lugar')) < v_tope
    group by d.empresa_id, d.user_id
  ), nuevas as (
    insert into public.notificaciones (empresa_id, user_id, tipo, clave, datos, url, vence_en, refs, creado_en)
    select c.empresa_id, c.user_id, 'mantenimiento', v_hoy::text, jsonb_build_object('controles', c.lista),
           case when c.unidades = 1 then '/mantenimiento/' || c.unidad else '/mantenimiento' end, v_fin_hoy, c.ids, p_ahora
    from candidatos c
    on conflict (user_id, tipo, clave) do nothing
    returning id, empresa_id, user_id, refs
  )
  insert into public.notificaciones_eventos (empresa_id, user_id, tipo, ref_id, variante, notificacion_id)
  select n.empresa_id, n.user_id, 'control', c.control_id, c.variante, n.id
  from nuevas n join ctl_notif c on c.empresa_id = n.empresa_id and c.control_id = any (n.refs)
  on conflict do nothing;

  -- Lo que ya no tiene sentido mandar (sobre todo en un reintento): todos los pagos o todas las
  -- entregas se anularon, los viajes ya no salen hoy ni mañana, los controles se desactivaron o
  -- ningún pedido de lugar sigue pendiente.
  update public.notificaciones n
     set descartada_en = p_ahora,
         descartada_motivo = case n.tipo when 'pago_recibido' then 'pagos anulados'
                                         when 'auto_entregado' then 'entregas anuladas'
                                         when 'viaje_agregado' then 'viajes cambiados'
                                         when 'pedido_lugar' then 'pedidos resueltos'
                                         else 'controles desactivados' end
   where n.enviado_en is null and n.descartada_en is null
     and n.tipo in ('pago_recibido', 'auto_entregado', 'viaje_agregado', 'mantenimiento', 'pedido_lugar')
     and n.vence_en > p_ahora
     and case n.tipo
           when 'pago_recibido' then not exists (select 1 from public.pagos p
                                                 where p.id = any (n.refs) and p.empresa_id = n.empresa_id and p.anulado_en is null)
           -- Una constancia vigente con todos sus autos anulados tampoco tiene qué avisar.
           when 'auto_entregado' then not exists (select 1 from public.constancias k
                            join public.constancia_items ci on ci.constancia_id = k.id and ci.empresa_id = k.empresa_id and not ci.anulado
                            where k.id = any (n.refs) and k.empresa_id = n.empresa_id and k.anulada_en is null)
           -- Un reintento manda los datos de cuando se armó: si ningún viaje sigue programado para
           -- ese día o el siguiente (se movió o se canceló), el aviso ya no es cierto.
           when 'viaje_agregado' then not exists (select 1 from public.viajes v
                            where v.id = any (n.refs) and v.empresa_id = n.empresa_id
                              and v.estado in ('programado', 'reprogramado')
                              and v.fecha_salida between (n.creado_en at time zone 'America/Argentina/Buenos_Aires')::date
                                                     and (n.creado_en at time zone 'America/Argentina/Buenos_Aires')::date + 1)
           when 'pedido_lugar' then not exists (select 1 from public.pedidos_lugar p
                            where p.id = any (n.refs) and p.empresa_id = n.empresa_id and p.estado = 'pendiente')
           else not exists (select 1 from public.controles_mantenimiento cm
                            join public.unidades u on u.id = cm.unidad_id and u.empresa_id = cm.empresa_id and u.activa
                            where cm.id = any (n.refs) and cm.empresa_id = n.empresa_id and cm.activo)
         end;

  -- Pendientes (las nuevas y las que fallaron hace poco), de usuarios que siguen activos, con su
  -- rol, la funcionalidad prendida y las preferencias de AHORA (pueden haber cambiado).
  -- El intento se cuenta al entregarlas: cada aviso sale como mucho 3 veces. Tandas de 100 y
  -- hasta 10 dispositivos por aviso.
  with elegidas as (
    select n.id, e.ocultar_montos as ocultar
    from public.notificaciones n
    join public.preferencias_efectivas() e on e.user_id = n.user_id and e.empresa_id = n.empresa_id
    where n.enviado_en is null and n.descartada_en is null and n.tipo <> 'prueba' and n.intentos < 3 and n.vence_en > p_ahora
      and public.funcion_activa_en(n.empresa_id, 'notificaciones')
      and case n.tipo when 'resumen_cobros' then e.resumen_cobros
                      when 'proximo_viaje' then e.proximo_viaje
                      when 'viaje_agregado' then e.proximo_viaje
                      when 'pago_recibido' then e.pagos
                      when 'auto_entregado' then e.entregas
                      when 'mantenimiento' then e.mantenimiento
                      when 'pedido_lugar' then e.pedidos
                      else false end
      and not public.en_silencio(v_hora, e.silencio_desde, e.silencio_hasta)
      and exists (select 1 from public.suscripciones_push s
                  where s.user_id = n.user_id and s.empresa_id = n.empresa_id and s.baja_en is null)
    order by n.creado_en
    limit 100
    for update of n skip locked
  ), entregadas as (
    update public.notificaciones n set intentos = n.intentos + 1
      from elegidas e
     where n.id = e.id
    returning n.id, n.user_id, n.empresa_id, n.tipo, n.datos, n.url, n.refs, n.creado_en, e.ocultar
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id, 'tipo', m.tipo,
           'datos', public.datos_notificacion(m.tipo, m.empresa_id, m.refs, m.datos, m.ocultar),
           'url', m.url,
           'suscripciones', (select jsonb_agg(jsonb_build_object('id', x.id, 'endpoint', x.endpoint, 'p256dh', x.p256dh, 'auth', x.auth))
                               from (select s.id, s.endpoint, s.p256dh, s.auth
                                       from public.suscripciones_push s
                                      where s.user_id = m.user_id and s.empresa_id = m.empresa_id and s.baja_en is null
                                      order by s.creado_en desc limit 10) x))
           order by m.creado_en), '[]'::jsonb),
         count(*)::int
    into v_salida, v_cantidad
  from entregadas m;

  return jsonb_build_object('notificaciones', v_salida, 'cantidad', v_cantidad);
end;
$$;
revoke execute on function public.preparar_notificaciones(timestamptz) from public, anon, authenticated;

update public.funciones
   set descripcion = 'Avisos en el celular: cobros, pagos recibidos, entregas, viajes de mañana, mantenimiento y pedidos de lugar.'
 where clave = 'notificaciones';

-- -----------------------------------------------------------------------------
-- 9. Datos de la empresa: suma el horizonte de las próximas salidas
--    (copiada completa de 20270121000000_seguimiento_cliente.sql)
-- -----------------------------------------------------------------------------
drop function if exists public.guardar_empresa(text, text, int, text);
create or replace function public.guardar_empresa(p_nombre text, p_cuit text, p_dias_vencimiento int, p_whatsapp text default null, p_horizonte int default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- null = no tocar; '' (o solo espacios) = borrar
  v_whatsapp text := trim(p_whatsapp);
begin
  if public.mi_rol() is distinct from 'dueno' then
    raise exception 'Solo el dueño puede cambiar la configuración' using errcode = '42501';
  end if;
  if nullif(trim(coalesce(p_nombre, '')), '') is null then
    raise exception 'Escribí el nombre de la empresa' using errcode = '22023';
  end if;
  if p_dias_vencimiento is null or p_dias_vencimiento < 0 or p_dias_vencimiento > 180 then
    raise exception 'Los días para vencer van de 0 a 180' using errcode = '22023';
  end if;
  if v_whatsapp <> '' and v_whatsapp !~ '^\+?[0-9]{8,19}$' then
    raise exception 'Revisá el WhatsApp: con característica, por ejemplo 11 5555 1234' using errcode = '22023';
  end if;
  -- null = no tocar
  if p_horizonte is not null and (p_horizonte < 7 or p_horizonte > 60) then
    raise exception 'Las próximas salidas se muestran de 7 a 60 días' using errcode = '22023';
  end if;
  update public.empresas
  set nombre = trim(p_nombre), cuit = nullif(trim(coalesce(p_cuit, '')), ''), dias_vencimiento = p_dias_vencimiento,
      whatsapp_contacto = case when p_whatsapp is null then whatsapp_contacto else nullif(v_whatsapp, '') end,
      salidas_horizonte_dias = coalesce(p_horizonte, salidas_horizonte_dias)
  where id = public.mi_empresa();
end;
$$;

-- -----------------------------------------------------------------------------
-- 10. Permisos
-- -----------------------------------------------------------------------------
-- De uso interno (triggers y ayudas): nadie las llama directo.
revoke all on function public.blindar_pedido_lugar() from public, anon, authenticated;
revoke all on function public.reservas_viaje(uuid, uuid) from public, anon, authenticated;
revoke all on function public.lugares_libres(uuid, uuid) from public, anon, authenticated;
revoke all on function public.controlar_reservas(uuid, uuid) from public, anon, authenticated;
revoke all on function public.controlar_reservas_item() from public, anon, authenticated;
revoke all on function public.controlar_reservas_unidad_viaje() from public, anon, authenticated;
revoke all on function public.controlar_reservas_capacidad() from public, anon, authenticated;
revoke all on function public.motivo_no_publicada(uuid, uuid) from public, anon, authenticated;
revoke all on function public.clave_salida(text, uuid) from public, anon, authenticated;
revoke all on function public.texto_publico(text, int) from public, anon, authenticated;
revoke all on function public.estado_pedido_lugar(text, timestamptz, int, text, date, date) from public, anon, authenticated;
revoke all on function public.link_seguimiento_valido(text) from public, anon, authenticated;
revoke all on function public.texto_pedido_resuelto(text, uuid, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.tomar_pedido_lugar(uuid) from public, anon, authenticated;
revoke all on function public.cancelar_pedidos_de_viaje() from public, anon, authenticated;
revoke all on function public.ciudad_valida(text) from public, anon, authenticated;
revoke all on function public.localidad_salida(text) from public, anon, authenticated;
revoke all on function public.vista_cliente_salida(uuid, uuid) from public, anon, authenticated;
revoke all on function public.reserva_vigente(text, date, date) from public, anon, authenticated;
revoke all on function public.auditar_pedido_lugar() from public, anon, authenticated;
-- El cliente, con su token
revoke all on function public.salidas_publicas(text) from public;
revoke all on function public.pedir_lugar(text, text, int, text, text, text, uuid) from public;
grant execute on function public.salidas_publicas(text) to anon, authenticated;
grant execute on function public.pedir_lugar(text, text, int, text, text, text, uuid) to anon, authenticated;
-- La oficina (cada una exige puedo_editar)
revoke all on function public.aprobar_pedido_lugar(uuid, boolean) from public, anon;
revoke all on function public.rechazar_pedido_lugar(uuid, text) from public, anon;
revoke all on function public.cancelar_pedido_lugar(uuid, text) from public, anon;
revoke all on function public.marcar_pedido_cargado(uuid) from public, anon;
revoke all on function public.deshacer_aprobacion(uuid) from public, anon;
revoke all on function public.publicar_salida(uuid, boolean) from public, anon;
revoke all on function public.lugares_viaje(uuid) from public, anon;
revoke all on function public.salidas_vista_cliente() from public, anon;
revoke all on function public.pedidos_lugar_oficina(text, uuid, uuid) from public, anon;
grant execute on function public.aprobar_pedido_lugar(uuid, boolean) to authenticated;
grant execute on function public.rechazar_pedido_lugar(uuid, text) to authenticated;
grant execute on function public.cancelar_pedido_lugar(uuid, text) to authenticated;
grant execute on function public.marcar_pedido_cargado(uuid) to authenticated;
grant execute on function public.deshacer_aprobacion(uuid) to authenticated;
grant execute on function public.publicar_salida(uuid, boolean) to authenticated;
grant execute on function public.lugares_viaje(uuid) to authenticated;
grant execute on function public.salidas_vista_cliente() to authenticated;
grant execute on function public.pedidos_lugar_oficina(text, uuid, uuid) to authenticated;
revoke all on function public.guardar_empresa(text, text, int, text, int) from public, anon;
grant execute on function public.guardar_empresa(text, text, int, text, int) to authenticated;
