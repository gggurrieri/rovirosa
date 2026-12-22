#!/usr/bin/env bash
# Dos toques a la vez en «Mandar por WhatsApp» de la misma constancia (dos sesiones de verdad, en
# paralelo; migración 20270120000000):
# 1. el mismo usuario y el mismo canal: la primera sesión tarda 2 s en confirmar, la segunda espera
#    (for update) y, al ver el envío recién anotado, no anota otro: queda UNA sola fila;
# 2. dos usuarios distintos a la vez: dos filas, y el link sigue siendo el mismo (no se renueva).
# Usa las variables PG* estándar. Sale con error si algo no da.
set -euo pipefail
cd "$(dirname "$0")/../.."
BASE=${BASE_PRUEBAS:-rovirosa_pruebas}_envio_constancia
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
-- Una constancia del viaje #12 con su link vigente (cargada como dueño de la base)
insert into public.constancias (id, empresa_id, viaje_id, cliente_id, receptor_nombre, receptor_dni, firma, fecha, registrado_por, token, token_vence)
select 'eeeeeeee-0000-4000-8000-000000000001', v.empresa_id, v.id, i.cliente_id, 'Ana Gómez', '27888999',
       'data:image/png;base64,' || repeat('A', 300), public.hoy_ar(), 'aaaaaaaa-0000-4000-8000-000000000001', public.token_nuevo(), public.hoy_ar() + 90
from public.viajes v join public.items_viaje i on i.viaje_id = v.id
where v.numero = 12 and v.empresa_id = '00000000-0000-4000-8000-000000000001'
order by i.id limit 1;
insert into public.constancia_items (constancia_id, item_id, empresa_id)
select c.id, i.id, c.empresa_id from public.constancias c join public.items_viaje i on i.viaje_id = c.viaje_id and i.cliente_id = c.cliente_id
where c.id = 'eeeeeeee-0000-4000-8000-000000000001';
SQL
TOKEN=$(psql -tA -d "$BASE" -c "select token from public.constancias where id = 'eeeeeeee-0000-4000-8000-000000000001'")

# registrar_envio_constancia como un usuario; $1 usuario, $2 canal, $3 segundos de espera antes de confirmar
mandar() {
  psql -qtA -d "$BASE" -v ON_ERROR_STOP=1 <<SQL | sed -n 's/^R=//p'
begin;
select set_config('request.jwt.claim.sub', '$1', true);
set local role authenticated;
select 'R=' || (r ->> 'anotado') || ' ' || (r ->> 'token') from public.registrar_envio_constancia('eeeeeeee-0000-4000-8000-000000000001', '$2', true, '$TOKEN') r;
select pg_sleep($3);
commit;
SQL
}
filas() { psql -tA -d "$BASE" -c "select count(*) from public.constancia_envios where constancia_id = 'eeeeeeee-0000-4000-8000-000000000001' $1"; }

fallas=0
esperar() { if [ "$2" = "$3" ]; then echo "   OK $1"; else echo "   FALLA $1: «$2» (esperaba «$3»)"; fallas=$((fallas + 1)); fi; }

# 1. Mismo usuario y canal, a la vez
inicio=$(date +%s.%N)
mandar aaaaaaaa-0000-4000-8000-000000000001 whatsapp 2 >"$TMP/1a" &
p1=$!; sleep 0.5
mandar aaaaaaaa-0000-4000-8000-000000000001 whatsapp 0 >"$TMP/1b" &
p2=$!
wait $p1 $p2
duracion=$(echo "$(date +%s.%N) - $inicio" | bc)
esperar "E1: doble toque a la vez (mismo usuario y canal) deja una sola fila" "$(filas "and canal = 'whatsapp'")" "1"
esperar "E1b: la primera anota y la segunda no, las dos con el mismo link" "$(cat "$TMP/1a") / $(cat "$TMP/1b")" "true $TOKEN / false $TOKEN"
esperar "E1c: la segunda esperó a que la primera confirmara (for update)" "$(echo "$duracion >= 2" | bc)" "1"

# 2. Dos usuarios a la vez, por mail
mandar aaaaaaaa-0000-4000-8000-000000000001 mail 2 >"$TMP/2a" &
p1=$!; sleep 0.5
mandar aaaaaaaa-0000-4000-8000-000000000005 mail 0 >"$TMP/2b" &
p2=$!
wait $p1 $p2
esperar "E2: dos usuarios a la vez anotan dos envíos por mail" "$(filas "and canal = 'mail'")" "2"
esperar "E2b: el link no cambió (no se renueva al mandar)" \
  "$(psql -tA -d "$BASE" -c "select token = '$TOKEN' from public.constancias where id = 'eeeeeeee-0000-4000-8000-000000000001'") $(cut -d' ' -f2 "$TMP/2a") $(cut -d' ' -f2 "$TMP/2b")" "t $TOKEN $TOKEN"

psql -q -d postgres -c "drop database if exists $BASE with (force)" >/dev/null
[ "$fallas" -eq 0 ] || exit 1
