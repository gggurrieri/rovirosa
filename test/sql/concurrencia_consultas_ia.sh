#!/usr/bin/env bash
# Asistente con IA (migración 20270124000000), con dos sesiones de verdad en paralelo:
#   C1: queda 1 consulta en el tope de la empresa y reservan dos a la vez: la primera tarda 2 s en
#       confirmar, la segunda espera el cerrojo y recibe «tope_empresa». Queda una sola reservada.
#   C2: queda 1 en el tope global y reservan a la vez la empresa A y la B: una pasa y la otra recibe
#       «tope_global», sin trabarse.
#   C3: dos cierres simultáneos de la misma consulta: uno da true y el otro false.
# Usa las variables PG* estándar. Sale con error si algo no da.
set -euo pipefail
cd "$(dirname "$0")/../.."
BASE=${BASE_PRUEBAS:-rovirosa_pruebas}_consultas_ia
MIGRACIONES=(supabase/migrations/*.sql)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

psql -q -d postgres -c "drop database if exists $BASE with (force)" -c "create database $BASE" >/dev/null
psql -q -d "$BASE" -v ON_ERROR_STOP=1 -f test/stub_supabase.sql -f test/stub_storage.sql \
  -f "${MIGRACIONES[0]}" -f supabase/seed.sql $(printf -- '-f %s ' "${MIGRACIONES[@]:1}") -f test/reloj_fijo.sql >/dev/null 2>&1
psql -q -d "$BASE" -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'admin@demo.com'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'otra@empresa.com');
insert into public.empresas (id, nombre) values ('00000000-0000-4000-8000-000000000002', 'Otra transportista');
insert into public.perfiles (user_id, empresa_id, nombre, rol) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno'),
  ('aaaaaaaa-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'Admin', 'administrativo'),
  ('aaaaaaaa-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Otra', 'dueno');
insert into public.funciones_empresa (empresa_id, funcion, activa, cambiado_por) values
  ('00000000-0000-4000-8000-000000000001', 'asistente_beta', true, 'aaaaaaaa-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000002', 'asistente_beta', true, 'aaaaaaaa-0000-4000-8000-000000000003');
-- Empresa A con tope 1; B con tope 10; global holgado para C1
insert into public.asistente_empresa (empresa_id, modo, tope_diario, cambiado_por) values
  ('00000000-0000-4000-8000-000000000001', 'ia', 1, 'aaaaaaaa-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000002', 'ia', 10, 'aaaaaaaa-0000-4000-8000-000000000003');
update public.plataforma_config set tope_ia_diario = 100;
SQL

# reservar_consulta_ia como un usuario; $1 usuario, $2 segundos de espera antes de confirmar
reservar() {
  psql -qtA -d "$BASE" -v ON_ERROR_STOP=1 <<SQL 2>&1 | grep -oE "^R=.*|ERROR: .*" | sed 's/^R=//'
begin;
select set_config('request.jwt.claim.sub', '$1', true);
set local role authenticated;
select 'R=' || coalesce(public.reservar_consulta_ia() ->> 'motivo', 'ok');
select pg_sleep($2);
commit;
SQL
}
# cerrar_consulta_ia; $1 id, $2 segundos de espera antes de confirmar
cerrar() {
  psql -qtA -d "$BASE" -v ON_ERROR_STOP=1 <<SQL 2>&1 | grep -oE "^R=.*|ERROR: .*" | sed 's/^R=//'
begin;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000001', true);
set local role authenticated;
select 'R=' || public.cerrar_consulta_ia($1, 'respondida', '{deudas_clientes}', 100, 10, 15, 900);
select pg_sleep($2);
commit;
SQL
}

fallas=0
esperar() { if [ "$2" = "$3" ]; then echo "   OK $1"; else echo "   FALLA $1: «$2» (esperaba «$3»)"; fallas=$((fallas + 1)); fi; }
contar() { psql -tA -d "$BASE" -c "select count(*) from public.consultas_ia where $1"; }

# C1
inicio=$(date +%s.%N)
reservar aaaaaaaa-0000-4000-8000-000000000001 2 >"$TMP/a" &
p1=$!; sleep 0.5
reservar aaaaaaaa-0000-4000-8000-000000000002 0 >"$TMP/b" &
p2=$!
wait $p1 $p2 || true
duracion=$(echo "$(date +%s.%N) - $inicio" | bc)
esperar "C1: la primera reserva con 1 lugar en el tope pasa" "$(cat "$TMP/a")" "ok"
esperar "C1b: la segunda, a la vez, recibe tope_empresa" "$(cat "$TMP/b")" "tope_empresa"
esperar "C1c: queda una sola reservada" "$(contar "empresa_id = '00000000-0000-4000-8000-000000000001' and resultado = 'reservada'")" "1"
esperar "C1d: la segunda esperó el cerrojo" "$(echo "$duracion >= 2" | bc)" "1"

# C2: global = lo usado + 1
psql -q -d "$BASE" -c "update public.plataforma_config set tope_ia_diario = (select count(*) from public.consultas_ia where resultado not in ('tope_empresa', 'tope_global')) + 1;
update public.asistente_empresa set tope_diario = 10 where empresa_id = '00000000-0000-4000-8000-000000000001'" >/dev/null
reservar aaaaaaaa-0000-4000-8000-000000000002 2 >"$TMP/c" &
p1=$!; sleep 0.5
reservar aaaaaaaa-0000-4000-8000-000000000003 0 >"$TMP/d" &
p2=$!
wait $p1 $p2 || true
esperar "C2: la empresa A toma el último lugar global" "$(cat "$TMP/c")" "ok"
esperar "C2b: la empresa B, a la vez, recibe tope_global (sin trabarse)" "$(cat "$TMP/d")" "tope_global"

# C3
id=$(psql -tA -d "$BASE" -c "select id from public.consultas_ia where quien = 'aaaaaaaa-0000-4000-8000-000000000001' and resultado = 'reservada' limit 1")
cerrar "$id" 2 >"$TMP/e" &
p1=$!; sleep 0.5
cerrar "$id" 0 >"$TMP/f" &
p2=$!
wait $p1 $p2 || true
esperar "C3: dos cierres a la vez: el primero da true y el segundo false" "$(cat "$TMP/e")/$(cat "$TMP/f")" "true/false"

psql -q -d postgres -c "drop database if exists $BASE with (force)" >/dev/null
[ "$fallas" -eq 0 ] || exit 1
