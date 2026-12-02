create table public.supplementary_documents (
  course_id text not null references public.courses (id) on delete cascade,
  document_id text not null check (btrim(document_id) <> ''),
  title text not null check (btrim(title) <> ''),
  authors text[] not null default '{}',
  status text not null check (status in ('ready', 'failed')),
  passage_count integer not null,
  primary key (course_id, document_id),
  check ((status = 'ready' and passage_count > 0) or (status = 'failed' and passage_count = 0))
);

alter table public.supplementary_documents enable row level security;
revoke all on public.supplementary_documents from public, anon, authenticated;
grant select, insert, update on public.supplementary_documents to service_role;
