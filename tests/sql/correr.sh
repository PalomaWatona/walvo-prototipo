#!/usr/bin/env bash
# Aplica todas las migraciones y el seed en un Postgres local temporal y corre las pruebas de seguridad, del cargo de servicio, de los referidos, de las urgencias, del mapa, del precio de la bencina, de los permisos de escritura, de la postulación de prestador, de quién ve el RUT de los prestadores y de cotizar con fotos.
# Necesita Postgres 15 o más nuevo con pgcrypto (initdb, pg_ctl y psql en el PATH, o PG_BIN apuntando a ellos).
# Uso: tests/sql/correr.sh
set -euo pipefail
raiz="$(cd "$(dirname "$0")/../.." && pwd)"
bin="${PG_BIN:-$(dirname "$(command -v initdb || echo /usr/lib/postgresql/16/bin/initdb)")}"
psql_bin="$(command -v psql || echo "$bin/psql")"
datos="$(mktemp -d)"
puerto="${PUERTO:-54329}"
trap '"$bin/pg_ctl" -D "$datos" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$datos"' EXIT

"$bin/initdb" -D "$datos" -U postgres -A trust >/dev/null
"$bin/pg_ctl" -D "$datos" -o "-p $puerto -k $datos -c listen_addresses=''" -l "$datos/log" -w start >/dev/null
sql() { "$psql_bin" -h "$datos" -p "$puerto" -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X "$@"; }

sql -f "$raiz/tests/sql/supabase-simulado.sql"
for m in "$raiz"/supabase/migrations/*.sql; do sql -f "$m"; done
sql -f "$raiz/supabase/seed.sql"
sql -f "$raiz/tests/sql/seguridad.sql"
sql -f "$raiz/tests/sql/cargo_y_referidos.sql"
sql -f "$raiz/tests/sql/urgencias.sql"
sql -f "$raiz/tests/sql/mapa.sql"
sql -f "$raiz/tests/sql/bencina.sql"
sql -f "$raiz/tests/sql/permisos.sql"
sql -f "$raiz/tests/sql/postulacion.sql"
sql -f "$raiz/tests/sql/rut.sql"
sql -f "$raiz/tests/sql/cotizaciones.sql"   # cotizar con fotos
