# Passage search

The Passage search component makes the published Extra Materials of each course searchable ([ADR 0026](../../../adr/platform.md#0026-extra-materials-are-searched-in-pgvector-with-gte-small-when-a-student-asks-with-find)). Its public entry point is `web/server/passage-search/index.ts`. The `PassageSearch` interface replaces a file's passages with `indexDocument(document, passages)`, where the document's id is the file's url in the published course spec, and returns the top passages with `search(courseId, query, limit)`. A passage carries its stable id, document id and title, section, text and PDF page number. Search adds a cosine similarity score.

| Responsibility | Implementation |
|---|---|
| Read documents | `read-sections.ts`: PDF.js extracts text and one-based pages. PDF bookmarks or larger visible headings give the section names, with the file's title as the fallback. |
| Prepare passages | `split.ts` cuts sections by characters, at most 1200 with 150 overlap, on whitespace, which keeps code-heavy text under the model's 512 tokens without a tokenizer. |
| Embed | `embed.ts` calls the `embed` Edge Function (`supabase/functions/embed`), which runs `gte-small`, mean pooled and normalized, and accepts the server's `sb_secret_` key in the `apikey` header (for now also the project's legacy `service_role` key); a 401 is reported as the key being refused. `pnpm off-eval:embed` checks the deployed function. |
| Store and search | `supabase.ts` writes `extra_material_files` (status and passage count per file) and `extra_material_passages` (a `vector(384)` each), both server-only. `match_extra_material_passages` ranks by cosine similarity inside one course and returns only files in the published spec, under the title the spec gives. |

`createMemoryPassageSearch` is the in-memory implementation that tests and the injection run use.

## Indexing on publish

`createSupabasePassageSearch` and `createMemoryPassageSearch` are also an `ExtraMaterialIndex`: `files(courseId)` lists each file's status and `recordFailure(document, reason)` keeps why a file has no passages. `index-extra-materials.ts` reads a published file, takes its sections and pages with `readSections` (from bytes; the PDF.js worker runs in the same thread, so the built server has it), splits them with `splitPassages` and replaces the file's passages. A file that is ready is skipped; one that is not a PDF, has no text or cannot be read is recorded as failed. `extra-material-reader.ts` reads only the app's own `/extra-materials/` files, which the build bundles as the `extra-materials` server asset, and this project's public `course-images` bucket. The [lecturer handler](10-lecturer.md) runs it after a publish and on a retry; `pnpm extra-materials:index` runs it for files published some other way. Work the server does not finish within its function limit leaves the file without a record, shown as not searchable with a retry.

## Used by the Teacher

`turn/production-turn.ts` passes `createSupabasePassageSearch(connection)` as `TurnEnvironment.passageSearch`, for the turn route and the Co-learner worker alike. The Teacher's research (`agents/research.ts`) calls `search` only for a Find. Extra Materials are open to the whole course, so research applies no module scope; Agentic research, when `agenticResearch` is on, is given a search bound to the course, to which it supplies only a query and a limit. A score under the threshold in `research.ts` counts as not found; `pnpm off-eval:find` measures it. The injection run plants a case's `passages` in an in-memory search so an injection can arrive through a retrieved passage.
