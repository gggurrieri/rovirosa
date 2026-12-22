#!/usr/bin/env bash
# Dos toques a la vez en «📍 Mandar seguimiento» de un cliente que todavía no tiene link (dos
# sesiones de verdad, en paralelo; migración 20270121000000): la primera tarda 2 s en confirmar, la
# segunda espera (for update sobre el cliente) y devuelve el MISMO link, sin chocar contra el índice
# único. Queda un solo link vigente.
# Usa las variables PG* estándar. Sale con error si algo no da.
set -euo pipefail
cd "$(dirname "$0")/../.."
BASE=${BASE_PRUEBAS:-rovirosa_pruebas}_seguimiento
MIGRACIONES=(supabase/migrations/*.sql)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

psql -q -d postgres -c "drop database if exists $BASE with (force)" -c "create database $BASE" >/dev/null
psql -q -d "$BASE" -v ON_ERROR_STOP=1 -f test/stub_supabase.sql -f test/stub_storage.sql \
  -f "${MIGRACIONES[0]}" -f supabase/seed.sql $(printf -- '-f %s ' "${MIGRACIONES[@]:1}") >/dev/null 2>&1
psql -q -d "$BASE" -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-000000000001', 'dueno@demo.com'), ('aaaaaaaa-0000-4000-8000-000000000005', 'admin@demo.com');
insert into public.perfiles (user_id, empresa_id, nombre, rol, activo) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Dueño demo', 'dueno', true),
  ('aaaaaaaa-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', 'Admin', 'administrativo', true);
SQL

# link_seguimiento como un usuario; $1 usuario, $2 segundos de espera antes de confirmar
mandar() {
  psql -qtA -d "$BASE" -v ON_ERROR_STOP=1 <<SQL | sed -n 's/^R=//p'
begin;
select set_config('request.jwt.claim.sub', '$1', true);
set local role authenticated;
select 'R=' || (r ->> 'token') from public.link_seguimiento('3341aa03-7be5-5a2d-81c7-cf14cd71e52a') r;
select pg_sleep($2);
commit;
SQL
}

fallas=0
esperar() { if [ "$2" = "$3" ]; then echo "   OK $1"; else echo "   FALLA $1: «$2» (esperaba «$3»)"; fallas=$((fallas + 1)); fi; }

inicio=$(date +%s.%N)
mandar aaaaaaaa-0000-4000-8000-000000000001 2 >"$TMP/a" 2>"$TMP/a.err" &
p1=$!; sleep 0.5
mandar aaaaaaaa-0000-4000-8000-000000000005 0 >"$TMP/b" 2>"$TMP/b.err" &
p2=$!
wait $p1 $p2 || true
duracion=$(echo "$(date +%s.%N) - $inicio" | bc)
esperar "S1: dos toques a la vez sin link previo: ninguno falla" "$(cat "$TMP/a.err" "$TMP/b.err")" ""
esperar "S1b: los dos devuelven el mismo link" "$(grep -cE '^[0-9a-f]{64}$' "$TMP/a") $(cat "$TMP/a")" "1 $(cat "$TMP/b")"
esperar "S1c: queda un solo link (vigente)" "$(psql -tA -d "$BASE" -c "select count(*) || '/' || count(*) filter (where anulado_en is null) from public.seguimiento_links")" "1/1"
esperar "S1d: la segunda esperó a que la primera confirmara (for update)" "$(echo "$duracion >= 2" | bc)" "1"

psql -q -d postgres -c "drop database if exists $BASE with (force)" >/dev/null
[ "$fallas" -eq 0 ] || exit 1
