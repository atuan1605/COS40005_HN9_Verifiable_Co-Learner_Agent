import type { PGlite } from '@electric-sql/pglite'
import type { InterviewRpc } from '../../server/storage/supabase-interview-store'

// What Supabase provides that the migrations build on.
export const supabaseStubs = `
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create role supabase_auth_admin;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, created_at timestamptz not null default now());
  create function auth.jwt() returns jsonb language sql stable
    as $$ select coalesce(nullif(current_setting('test.jwt', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean);
  create table storage.objects (id serial primary key, bucket_id text, name text);
  create function storage.foldername(name text) returns text[] language sql
    as $$ select string_to_array(name, '/') $$;
`

// Calls a database function by name with named arguments, as supabase-js does over HTTP.
export function rpcOn(db: PGlite): InterviewRpc {
  return async (name, args) => {
    const names = Object.keys(args)
    const call = `select public.${name}(${names.map((argument, index) => `${argument} => $${index + 1}`).join(', ')}) as result`
    return (await db.query<{ result: unknown }>(call, names.map(argument => args[argument]))).rows[0]!.result
  }
}
