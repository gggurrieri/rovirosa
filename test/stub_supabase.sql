-- Simula lo mínimo de Supabase para probar la migración en un Postgres común.
do $$ begin
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin; end if;
end $$;
create schema auth;
create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as
$$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
                  (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
grant usage on schema auth to authenticated, anon;
grant usage on schema public to authenticated, anon;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
-- Llaves de acceso (Face ID): Supabase Auth las guarda acá.
create table auth.webauthn_credentials (id uuid primary key default gen_random_uuid(), user_id uuid not null, created_at timestamptz default now());
-- El pase (JWT) de quien llama, como en Supabase.
create function auth.jwt() returns jsonb language sql stable as
$$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant execute on function auth.jwt() to authenticated, anon;
-- pg_net: los pedidos HTTP quedan anotados en net.pedidos (no salen a internet).
-- Las respuestas las carga cada prueba en net._http_response, como haría pg_net.
create schema net;
create table net.pedidos (id bigint generated always as identity primary key, metodo text, url text, body jsonb);
create table net._http_response (id bigint, status_code int, content_type text, headers jsonb, content text,
  timed_out boolean, error_msg text, created timestamptz not null default now());
create function net.http_get(url text, params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
returns bigint language sql as $$ insert into net.pedidos (metodo, url) values ('GET', url) returning id $$;
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
returns bigint language sql as $$ insert into net.pedidos (metodo, url, body) values ('POST', url, body) returning id $$;
-- Vault: secretos desencriptados (en Supabase es una vista sobre vault.secrets).
create schema vault;
create table vault.decrypted_secrets (name text primary key, decrypted_secret text);
