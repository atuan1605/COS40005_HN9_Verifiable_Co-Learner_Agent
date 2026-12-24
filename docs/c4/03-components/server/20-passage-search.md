# Passage search

The Passage search component indexes supplementary documents by course. Its public entry point is `web/server/passage-search/index.ts`. The `PassageSearch` interface replaces a document's passages with `indexDocument(document, passages)` and returns the top passages with `search(courseId, query, limit)`. A passage carries its stable id, document id and title, section, text, and PDF page number when applicable. Search adds a cosine similarity score.

| Responsibility | Implementation |
|---|---|
| Read documents | PDF.js extracts text and one-based pages. PDF bookmarks or larger visible headings provide section labels, with the document title as the fallback. Markdown headings define sections. Plain text uses the document title. |
| Prepare passages | The multilingual-e5-small tokenizer splits long sections into windows of 500 tokens, overlapping by 50. Section and page boundaries are retained. |
| Embed | Transformers.js runs multilingual-e5-small locally in CPU mode with mean pooling and normalized vectors. Ingest downloads the model into the local model cache. Search opens that cache in offline mode. |
| Store and search | LanceDB stores vectors in the local data folder. One merge transaction replaces a document within its course. A course filter runs before nearest-neighbor search. An absent corpus returns no results. |
| Record ingest results | The command upserts `public.supplementary_documents` in Supabase by course and document id. The row holds the title, authors, status and passage count. Only the server role can read and write it. |
| Start without a corpus | A development startup plugin warns when the local index is absent. Model loading is deferred until ingest or search. |

The in-memory implementation of `PassageSearch` supports downstream tests without model downloads or filesystem access. The local ingest command and server share the same data directory. See the [project README](../../../../README.md#prepare-supplementary-documents) for the command and layout.

## Indexing on publish

`createSupabasePassageSearch` and `createMemoryPassageSearch` are also an `ExtraMaterialIndex`: `files(courseId)` lists each file's status and `recordFailure(document, reason)` keeps why a file has no passages. `index-extra-materials.ts` reads a published file, takes its sections and pages with `readSections` (from bytes; the PDF.js worker runs in the same thread, so the built server has it), splits them with `splitPassages` and replaces the file's passages. A file that is ready is skipped; one that is not a PDF, has no text or cannot be read is recorded as failed. `extra-material-reader.ts` reads only the app's own `/extra-materials/` files, which the build bundles as the `extra-materials` server asset, and this project's public `course-images` bucket. The [lecturer handler](10-lecturer.md) runs it after a publish and on a retry; `pnpm extra-materials:index` runs it for files published some other way. Work the server does not finish within its function limit leaves the file without a record, shown as not searchable with a retry.

## Authorized research

`createAuthorizedPassageSearch(store, scope)` binds the course and a copied list of unlocked module ids on the
server. Research can supply only a query and result limit. Both adapters apply the optional access scope before
ranking/top-k, and the bound capability checks returned rows again so an older adapter cannot expose unauthorized
content. An explicit `access` classification supplies one module id and a `studentVisible` boolean for each passage;
the trusted document manifest supplies the default for all passages in that file. Missing, restricted or locked
classifications grant no access. The capability does not expose indexing or another student's records.

The local index stores `accessModuleId` and `studentVisible` beside the existing vectors. Re-ingestion adds missing
columns with deny-by-default values before replacing that document. An older index with no access columns returns
no authorized results and remains readable through legacy course-only search. Authorization does not download a
new model, duplicate the store, change passage ids or change the Supabase metadata schema. Mixed-access documents
must be split/classified by their owner; the extractor never infers permission from document text. Issue #507 added
this capability; the turn now uses it for bounded agentic research only when server configuration
`agenticResearch` is `on`, `true` or `1` (off by default), and turning the flag off restores standard research.

`authorized-passage-search.test.ts` exercises both adapters, legacy-index evolution, reclassification and scope
isolation. `rag-ingest.test.ts` checks that manifest access reaches the indexed passages.

## Used by the Teacher

`turn/production-turn.ts` passes `createLocalPassageSearch()` as `TurnEnvironment.passageSearch`; the Teacher's research (`agents/research.ts`) calls `search` for concept questions about the current module, and passes it through the authorized scope when agentic research is enabled. With no corpus ingested every search returns nothing and the Teacher answers as before. The injection run plants a case's `passages` in an in-memory search so an injection can arrive through a retrieved passage.
