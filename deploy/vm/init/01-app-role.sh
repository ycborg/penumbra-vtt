#!/bin/sh
# Roda uma vez, quando o volume é criado.
# A API usa o papel "penumbra_app": dono dos bancos dela, mas NÃO superusuário.
# "penumbra_shadow" é o banco descartável que o Prisma usa para validar migrações.
set -e
psql -v ON_ERROR_STOP=1 -v app_pw="$PENUMBRA_APP_PASSWORD" --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
CREATE ROLE penumbra_app LOGIN PASSWORD :'app_pw';
ALTER DATABASE penumbra OWNER TO penumbra_app;
ALTER SCHEMA public OWNER TO penumbra_app;
CREATE DATABASE penumbra_shadow OWNER penumbra_app;
SQL
