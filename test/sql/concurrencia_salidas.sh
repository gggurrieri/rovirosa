#!/usr/bin/env bash
# Próximas salidas (migración 20270122000000), con dos sesiones de verdad en paralelo:
#   S1: dos aprobaciones de 1 lugar con 1 libre: la primera tarda 2 s en confirmar, la segunda espera
#       el bloqueo del viaje y falla con «Quedan 0 lugares».
#   S2: una aprobación y editar_viaje agregando un auto de otro cliente a la vez: el auto espera y no
#       entra (pisaría la reserva).
#   S3: al revés: primero el auto y después la aprobación, que falla con «Quedan 0 lugares».
#   S4: el cliente pide lugar (bloquea su fila de clientes) mientras la oficina edita la misma salida
#       y le carga un auto a ese cliente: no se traban (deadlock); las dos terminan bien.
# Usa las variables PG* estándar. Sale con error si algo no da.
set -euo pipefail
cd "$(dirname "$0")/../.."
BASE=${BASE_PRUEBAS:-rovirosa_pruebas}_salidas
MIGRACIONES=(supabase/migrations/*.sql)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

psql -q -d postgres -c "drop database if exists $BASE with (force)" -c "create database $BASE" >/dev/null
psql -q -d "$BASE" -v ON_ERROR_STOP=1 -f test/stub_supabase.sql -f test/stub_storage.sql \
  -f "${MIGRACIONES[0]}" -f supabase/seed.sql $(printf -- '-f %s ' "${MIGRACIONES[@]:1}") -f test/reloj_fijo.sql >/dev/null 2>&1
psql -q -d "$BASE" -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'), ('aaaaaaaa-0000-4000-8000-000000000005', 'admin@demo.com');
insert into public.perfiles (user_id, empresa_id, nombre, rol) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno'),
  ('aaaaaaaa-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', 'Admin', 'administrativo');
insert into public.funciones_empresa (empresa_id, funcion, activa, cambiado_por)
values ('00000000-0000-4000-8000-000000000001', 'proximas_salidas', true, 'aaaaaaaa-0000-4000-8000-000000000001');
-- Tres salidas en Mosquito 1 (3 autos) con 2 autos cargados: queda 1 lugar en cada una
insert into public.viajes (id, empresa_id, fecha_salida, origen, destino, estado, unidad_id)
select ('ffffffff-0000-4000-8000-00000000000' || n)::uuid, '00000000-0000-4000-8000-000000000001', '2026-11-28', 'Pilar', 'Córdoba', 'programado', 'b76b4d15-f492-5f03-a9f7-1cd35af0fb9a'
from generate_series(1, 4) n;
insert into public.items_viaje (empresa_id, viaje_id, cliente_id, precio_centavos)
select '00000000-0000-4000-8000-000000000001', ('ffffffff-0000-4000-8000-00000000000' || n)::uuid, '054b3dd0-0181-583c-b14b-9f4bd8f506b4', 1000
from generate_series(1, 3) n, generate_series(1, 2) m;
insert into public.seguimiento_links (id, empresa_id, cliente_id, token, vence) values
  ('ffffffff-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-000000000001', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', repeat('aa', 32), '2027-01-01'),
  ('ffffffff-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-000000000001', 'f48a9120-6439-5000-b13b-a967451ae8d3', repeat('bb', 32), '2027-01-01'),
  ('ffffffff-0000-4000-8000-0000000000e3', '00000000-0000-4000-8000-000000000001', '5771025e-21a2-5ae0-b3aa-e8fc57540370', repeat('cc', 32), '2027-01-01');
-- S1: dos pendientes de 1 en la salida 1; S2 y S3: uno en la 2 y otro en la 3
insert into public.pedidos_lugar (id, empresa_id, cliente_id, viaje_id, seguimiento_link_id, lugares, ciudad_retiro, salida_pedida) values
  ('ffffffff-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-000000000001', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'ffffffff-0000-4000-8000-000000000001', 'ffffffff-0000-4000-8000-0000000000e1', 1, 'Pilar', '2026-11-28'),
  ('ffffffff-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-000000000001', 'f48a9120-6439-5000-b13b-a967451ae8d3', 'ffffffff-0000-4000-8000-000000000001', 'ffffffff-0000-4000-8000-0000000000e2', 1, 'Tigre', '2026-11-28'),
  ('ffffffff-0000-4000-8000-0000000000d3', '00000000-0000-4000-8000-000000000001', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'ffffffff-0000-4000-8000-000000000002', 'ffffffff-0000-4000-8000-0000000000e1', 1, 'Pilar', '2026-11-28'),
  ('ffffffff-0000-4000-8000-0000000000d4', '00000000-0000-4000-8000-000000000001', '3341aa03-7be5-5a2d-81c7-cf14cd71e52a', 'ffffffff-0000-4000-8000-000000000003', 'ffffffff-0000-4000-8000-0000000000e1', 1, 'Pilar', '2026-11-28');
SQL

# aprobar_pedido_lugar como un usuario; $1 usuario, $2 pedido, $3 segundos de espera antes de confirmar
aprobar() {
  psql -qtA -d "$BASE" -v ON_ERROR_STOP=1 <<SQL 2>&1 | grep -oE "^R=.*|ERROR: .*" | sed 's/^R=//'
begin;
select set_config('request.jwt.claim.sub', '$1', true);
set local role authenticated;
select 'R=' || (public.aprobar_pedido_lugar('$2') ->> 'ok');
select pg_sleep($3);
commit;
SQL
}
# editar_viaje agregando un auto de Colección Ruiz; $1 viaje, $2 segundos de espera antes de confirmar
agregar() {
  psql -qtA -d "$BASE" -v ON_ERROR_STOP=1 <<SQL 2>&1 | grep -oE "^R=.*|ERROR: .*" | sed 's/^R=//'
begin;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000005', true);
set local role authenticated;
select 'R=' || (public.editar_viaje('$1', public.version_viaje('$1'),
  '{"agregar": [{"cliente_id": "054b3dd0-0181-583c-b14b-9f4bd8f506b4", "vehiculo": {"marca": "Ford", "modelo": "Ka", "dominio": "AB123CD"}, "precio_centavos": 1000}]}'::jsonb, null) ->> 'cambios');
select pg_sleep($2);
commit;
SQL
}

fallas=0
esperar() { if [ "$2" = "$3" ]; then echo "   OK $1"; else echo "   FALLA $1: «$2» (esperaba «$3»)"; fallas=$((fallas + 1)); fi; }
estado() { psql -tA -d "$BASE" -c "select estado from public.pedidos_lugar where id = '$1'"; }

# S1
inicio=$(date +%s.%N)
aprobar aaaaaaaa-0000-4000-8000-000000000001 ffffffff-0000-4000-8000-0000000000d1 2 >"$TMP/a" &
p1=$!; sleep 0.5
aprobar aaaaaaaa-0000-4000-8000-000000000005 ffffffff-0000-4000-8000-0000000000d2 0 >"$TMP/b" &
p2=$!
wait $p1 $p2 || true
duracion=$(echo "$(date +%s.%N) - $inicio" | bc)
esperar "S1: la primera aprobación de 1 lugar con 1 libre pasa" "$(cat "$TMP/a")" "true"
esperar "S1b: la segunda, a la vez, falla con «Quedan 0 lugares»" "$(cat "$TMP/b")" "ERROR:  Quedan 0 lugares en esta salida: no entran 1 auto"
esperar "S1c: queda una sola aprobada" "$(estado ffffffff-0000-4000-8000-0000000000d1)/$(estado ffffffff-0000-4000-8000-0000000000d2)" "aprobado/pendiente"
esperar "S1d: la segunda esperó a que la primera confirmara (bloqueo del viaje)" "$(echo "$duracion >= 2" | bc)" "1"

# S2: aprobación primero, el auto de otro cliente después
aprobar aaaaaaaa-0000-4000-8000-000000000001 ffffffff-0000-4000-8000-0000000000d3 2 >"$TMP/c" &
p1=$!; sleep 0.5
agregar ffffffff-0000-4000-8000-000000000002 0 >"$TMP/d" &
p2=$!
wait $p1 $p2 || true
esperar "S2: la aprobación pasa" "$(cat "$TMP/c")" "true"
esperar "S2b: editar_viaje con un auto de otro cliente, a la vez, no pisa la reserva" "$(cat "$TMP/d")" "ERROR:  Mosquito 1 lleva hasta 3 autos y hay 1 lugar reservado en $(psql -tA -d "$BASE" -c "select public.codigo_viaje(numero) from public.viajes where id = 'ffffffff-0000-4000-8000-000000000002'"). Liberá una reserva o elegí otra unidad."
esperar "S2c: el viaje sigue con 2 autos" "$(psql -tA -d "$BASE" -c "select count(*) from public.items_viaje where viaje_id = 'ffffffff-0000-4000-8000-000000000002' and not cancelado")" "2"

# S3: el auto primero, la aprobación después
agregar ffffffff-0000-4000-8000-000000000003 2 >"$TMP/e" &
p1=$!; sleep 0.5
aprobar aaaaaaaa-0000-4000-8000-000000000001 ffffffff-0000-4000-8000-0000000000d4 0 >"$TMP/f" &
p2=$!
wait $p1 $p2 || true
esperar "S3: editar_viaje agrega el auto" "$(cat "$TMP/e")" "1"
esperar "S3b: la aprobación que esperaba falla con «Quedan 0 lugares»" "$(cat "$TMP/f")" "ERROR:  Quedan 0 lugares en esta salida: no entran 1 auto"
esperar "S3c: el pedido sigue pendiente" "$(estado ffffffff-0000-4000-8000-0000000000d4)" "pendiente"

# S4: la oficina toma la salida 4 (vacía) y a los 2 s le carga un auto de Gómez; mientras tanto Gómez
# pide lugar en esa salida desde su link. Antes («for update» en clientes) era un deadlock.
psql -qtA -d "$BASE" -v ON_ERROR_STOP=1 >"$TMP/g" 2>&1 <<'SQL' &
begin;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000005', true);
set local role authenticated;
select 1 from public.viajes where id = 'ffffffff-0000-4000-8000-000000000004' for update;
select pg_sleep(2);
select 'R=' || (public.editar_viaje('ffffffff-0000-4000-8000-000000000004', public.version_viaje('ffffffff-0000-4000-8000-000000000004'),
  '{"agregar": [{"cliente_id": "5771025e-21a2-5ae0-b3aa-e8fc57540370", "vehiculo": {"marca": "Ford", "modelo": "Ka", "dominio": "AC456EF"}, "precio_centavos": 1000}]}'::jsonb, null) ->> 'cambios');
commit;
SQL
clave=$(psql -tA -d "$BASE" -c "select public.clave_salida(repeat('cc', 32), 'ffffffff-0000-4000-8000-000000000004')")
p1=$!; sleep 0.5
psql -qtA -d "$BASE" -v ON_ERROR_STOP=1 >"$TMP/h" 2>&1 <<SQL &
begin;
set local role anon;
select 'R=' || (public.pedir_lugar(repeat('cc', 32), '$clave', 1, 'Pilar', null, null) ->> 'ok');
commit;
SQL
p2=$!
wait $p1 $p2 || true
esperar "S4: editar_viaje carga el auto del cliente que está pidiendo" "$(grep -oE "^R=.*|ERROR: .*" "$TMP/g" | sed 's/^R=//')" "1"
esperar "S4b: el pedido de lugar del mismo cliente, a la vez, también entra (sin deadlock)" "$(grep -oE "^R=.*|ERROR: .*" "$TMP/h" | sed 's/^R=//')" "true"

psql -q -d postgres -c "drop database if exists $BASE with (force)" >/dev/null
[ "$fallas" -eq 0 ] || exit 1
