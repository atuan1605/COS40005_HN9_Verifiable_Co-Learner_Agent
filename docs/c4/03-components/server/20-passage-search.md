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

## Used by the Co-learner

The turn route passes `createLocalPassageSearch()` as `TurnOptions.passageSearch`; the Co-learner's retrieval (`agents/retrieval.ts`) calls `search` for concept questions about the current module. With no corpus ingested every search returns nothing and the Teacher answers as before. The injection run plants a case's `passages` in an in-memory search so an injection can arrive through a retrieved passage.
