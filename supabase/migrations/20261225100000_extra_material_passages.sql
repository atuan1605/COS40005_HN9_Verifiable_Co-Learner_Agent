-- The search index of the Extra Materials (Spec 10): one record per file with its indexing
-- status, and the file's passages with their gte-small vectors. Server-only. A file's id is its
-- url in the published course spec.

create schema if not exists extensions;
create extension if not exists vector with schema extensions;
grant usage on schema extensions to service_role;

create table public.extra_material_files (
  course_id text not null references public.courses (id) on delete cascade,
  url text not null check (btrim(url) <> ''),
  title text not null check (btrim(title) <> ''),
  status text not null check (status in ('ready', 'failed')),
  passage_count integer not null,
  -- Why the file could not be indexed.
  error text,
  indexed_at timestamptz not null default now(),
  primary key (course_id, url),
  check ((status = 'ready' and passage_count > 0 and error is null) or (status = 'failed' and passage_count = 0))
);

create table public.extra_material_passages (
  id text primary key,
  course_id text not null,
  url text not null,
  position integer not null,
  section text not null,
  page integer,
  text text not null,
  embedding extensions.vector(384) not null,
  foreign key (course_id, url) references public.extra_material_files (course_id, url) on delete cascade
);

create index extra_material_passages_file on public.extra_material_passages (course_id, url);

alter table public.extra_material_files enable row level security;
alter table public.extra_material_passages enable row level security;
revoke all on public.extra_material_files, public.extra_material_passages from public, anon, authenticated;
grant select, insert, update, delete on public.extra_material_files, public.extra_material_passages to service_role;

-- Records a file as indexed and replaces its passages in one transaction, so a search never sees
-- half a file.
create function public.replace_extra_material_passages(
  p_course_id text, p_url text, p_title text, p_passages jsonb
) returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.extra_material_files (course_id, url, title, status, passage_count, error, indexed_at)
  values (p_course_id, p_url, p_title, 'ready', pg_catalog.jsonb_array_length(p_passages), null, pg_catalog.now())
  on conflict (course_id, url) do update
    set title = excluded.title, status = excluded.status, passage_count = excluded.passage_count,
        error = null, indexed_at = excluded.indexed_at;

  delete from public.extra_material_passages where course_id = p_course_id and url = p_url;

  insert into public.extra_material_passages (id, course_id, url, position, section, page, text, embedding)
  select item.value ->> 'id', p_course_id, p_url, item.position - 1, item.value ->> 'section',
    (item.value ->> 'page')::integer, item.value ->> 'text', (item.value ->> 'embedding')::extensions.vector
  from pg_catalog.jsonb_array_elements(p_passages) with ordinality as item (value, position);
end;
$$;

-- Cosine search over one course's passages, only of files in the published course spec, under
-- the title the spec gives them. An exact scan: the corpus is small, so there is no vector index.
create function public.match_extra_material_passages(
  p_course_id text, p_embedding extensions.vector(384), p_limit integer
) returns table (
  id text, url text, title text, course_id text, section text, page integer, "text" text, score double precision
)
language sql
stable
security invoker
set search_path = ''
as $$
  select passage.id, passage.url, published.title, passage.course_id, passage.section, passage.page, passage.text,
    1 - (passage.embedding operator(extensions.<=>) p_embedding)
  from public.extra_material_passages as passage
  cross join lateral (
    select file.value ->> 'title' as title
    from public.courses as course,
      pg_catalog.jsonb_array_elements(course.spec -> 'extraMaterials') as file (value)
    where course.id = passage.course_id and file.value ->> 'url' = passage.url
    limit 1
  ) as published
  where passage.course_id = p_course_id
  order by passage.embedding operator(extensions.<=>) p_embedding, passage.id
  limit greatest(p_limit, 0);
$$;

revoke all on function public.replace_extra_material_passages(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.replace_extra_material_passages(text, text, text, jsonb) to service_role;
revoke all on function public.match_extra_material_passages(text, extensions.vector, integer) from public, anon, authenticated;
grant execute on function public.match_extra_material_passages(text, extensions.vector, integer) to service_role;
