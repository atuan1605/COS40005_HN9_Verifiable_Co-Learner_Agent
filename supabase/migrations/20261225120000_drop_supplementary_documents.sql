-- The local corpus and its ingest command are gone (Spec 10, ADR 0026): every Extra Materials
-- file is indexed in extra_material_files, so nothing writes or reads this table any more.
drop table public.supplementary_documents;
