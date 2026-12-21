#!/usr/bin/env bash
# Dos personas cargan un viaje a la vez en la misma empresa (dos sesiones de verdad, en paralelo):
# 1. la primera tarda 2 s en confirmar: la segunda espera y sale con el número siguiente (sin repetir);
# 2. la primera se arrepiente (rollback): la segunda usa ese mismo número (sin saltos);
# 3. otra empresa carga mientras tanto: no espera a nadie y arranca en su 1.
# Usa las variables PG* estándar. Sale con error si algo no da.
set -euo pipefail
cd "$(dirname "$0")/../.."
BASE=${BASE_PRUEBAS:-rovirosa_pruebas}_concurrencia
MIGRACIONES=(supabase/migrations/*.sql)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

psql -q -d postgres -c "drop database if exists $BASE with (force)" -c "create database $BASE" >/dev/null
psql -q -d "$BASE" -v ON_ERROR_STOP=1 -f test/stub_supabase.sql -f test/stub_storage.sql \
  -f "${MIGRACIONES[0]}" -f supabase/seed.sql $(printf -- '-f %s ' "${MIGRACIONES[@]:1}") >/dev/null 2>&1
psql -q -d "$BASE" -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'), ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa.com');
insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista');
insert into public.perfiles (user_id, empresa_id, nombre, rol, activo) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno', true);
insert into public.unidades (id, empresa_id, nombre, tipo, capacidad_autos) values
  ('99999999-8888-4000-8000-0000000000a9', '00000000-0000-4000-8000-000000000002', 'Mosquito ajeno', 'mosquito', 8);
insert into public.clientes (id, empresa_id, nombre) values
  ('99999999-8888-4000-8000-0000000000c9', '00000000-0000-4000-8000-000000000002', 'Cliente ajeno');
SQL

# crear_viaje como un usuario; $1 usuario, $2 id del viaje, $3 «commit» o «rollback», $4 segundos de espera antes de terminar
cargar() {
  local usuario=$1 id=$2 fin=$3 espera=$4 unidad cliente
  if [ "$usuario" = "aaaaaaaa-0000-4000-8000-000000000003" ]; then
    unidad="'99999999-8888-4000-8000-0000000000a9'"; cliente="'99999999-8888-4000-8000-0000000000c9'"
  else
    unidad="(select id from public.unidades where nombre = 'Mosquito 1')"; cliente="(select id from public.clientes where nombre = 'Colección Ruiz (ficticia)')"
  fi
  psql -qtA -d "$BASE" -v ON_ERROR_STOP=1 <<SQL | sed -n 's/^N=//p'
begin;
select set_config('request.jwt.claim.sub', '$usuario', true);
set local role authenticated;
select 'N=' || ((public.crear_viaje('$id', '2026-12-20', null, 'Buenos Aires', 'Rosario', null, 'ARS', $unidad, null, null,
  jsonb_build_array(jsonb_build_object('cliente_id', $cliente,
    'vehiculo', jsonb_build_object('marca', 'Audi', 'modelo', 'A4', 'chasis', 'CONC' || substr(replace('$id', '-', ''), 21, 12)), 'precio_centavos', 1)))) ->> 'numero');
select pg_sleep($espera);
$fin;
SQL
}

fallas=0
esperar() { if [ "$2" = "$3" ]; then echo "   OK $1"; else echo "   FALLA $1: «$2» (esperaba «$3»)"; fallas=$((fallas + 1)); fi; }

# 1. A la vez, la primera confirma tarde
inicio=$(date +%s.%N)
cargar aaaaaaaa-0000-4000-8000-000000000001 99999999-8888-4000-8000-000000000001 commit 2 >"$TMP/1a" &
p1=$!; sleep 0.5
cargar aaaaaaaa-0000-4000-8000-000000000001 99999999-8888-4000-8000-000000000002 commit 0 >"$TMP/1b" &
p2=$!; sleep 0.3
# 3. Mientras tanto, otra empresa no espera
t0=$(date +%s.%N)
cargar aaaaaaaa-0000-4000-8000-000000000003 99999999-8888-4000-8000-000000000101 commit 0 >"$TMP/3"
t3=$(echo "$(date +%s.%N) - $t0" | bc)
wait $p1 $p2
duracion=$(echo "$(date +%s.%N) - $inicio" | bc)
esperar "C1: dos cargas a la vez salen con números seguidos (13 y 14), sin repetir" "$(cat "$TMP/1a") $(cat "$TMP/1b")" "13 14"
esperar "C1b: la segunda esperó a que la primera confirmara" "$(echo "$duracion >= 2" | bc)" "1"
esperar "C3: otra empresa carga a la vez sin esperar y arranca en su 1" "$(cat "$TMP/3") $(echo "$t3 < 1.5" | bc)" "1 1"

# 2. La primera se arrepiente: la segunda usa ese número
cargar aaaaaaaa-0000-4000-8000-000000000001 99999999-8888-4000-8000-000000000003 rollback 2 >"$TMP/2a" &
p1=$!; sleep 0.5
cargar aaaaaaaa-0000-4000-8000-000000000001 99999999-8888-4000-8000-000000000004 commit 0 >"$TMP/2b" &
p2=$!
wait $p1 $p2
esperar "C2: si la primera hace rollback, la segunda usa su número (15) y no queda hueco" "$(cat "$TMP/2a") $(cat "$TMP/2b")" "15 15"
esperar "C2b: la empresa quedó 1..15 sin huecos ni repetidos" \
  "$(psql -tA -d "$BASE" -c "select count(*) || '/' || count(distinct numero) || '/' || max(numero) from public.viajes where empresa_id = '00000000-0000-4000-8000-000000000001'")" "15/15/15"

psql -q -d postgres -c "drop database if exists $BASE with (force)" >/dev/null
[ "$fallas" -eq 0 ] || exit 1
