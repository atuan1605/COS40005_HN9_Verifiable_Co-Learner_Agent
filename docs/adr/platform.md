# Platform, deployment and data

## 0007. Schema push applies migrations to the shared project on main

A push to `main` runs `supabase db push` against the Sydney Supabase project the app uses, `itqerroaegphqacmivhv`, and does not run the seed. There is no staging project. The database students use is the one that receives the migration. A failed push leaves `main` ahead of that database. The Check dry-runs that same push on every pull request and does not write. Both jobs use one Supabase access token, stored as a GitHub Actions secret. The CLI uses that token to open a temporary login role, so the database password is not stored in GitHub.

Both jobs rotate the password of the same temporary role when opening a connection. The Check migrations job and Schema push share a GitHub Actions concurrency group with queueing enabled. Each job waits for the previous one to finish before connecting to the shared Supabase project.

### Considered Options

- **Apply migrations by hand**: rejected. A SQL file can land on `main` and never reach the project the app uses.
- **Push during the pull request**: rejected. An unmerged branch would change the live schema. The pull request dry-runs instead.
- **Include the seed on every push**: rejected. The seed recreates the demo accounts.

### Consequences

The access token has to exist as the `SUPABASE_ACCESS_TOKEN` GitHub Actions secret before the job can succeed. It is not the publishable key, the secret key, or the model key in `web/.env`.

## 0010. Submissions are verified in an isolated AWS Lambda sandbox, and only its result is evidence

*status: accepted; supersedes: 0002*

ADR 0002 let the server trust the test counts the student's browser reported, so anyone calling the turn endpoint directly could master modules they had not passed. Now every submission's code is run again, with the exercise's tests, in a sandbox on AWS Lambda, and only that result is written to the evidence ledger. Runs stay in the browser under Pyodide: they produce no evidence and endanger only the student's own machine.

The sandbox is a Lambda function built from a container image holding CPython and nothing else the student may use. The security boundary is what the code can reach, not which imports it writes: the function has an IAM role that can write only its own logs and manage the network interfaces Lambda needs to place it in the private subnets (nothing that reaches student data or any other AWS service), sits in private subnets with no NAT so it has no network, and runs each submission in a fresh child process with an empty environment, limits on CPU time, memory, file size and new processes, its own temporary folder deleted afterwards, and any process left over killed before it replies. Limits per submission: 10 seconds for all tests, 512 MB, 64 KB of output, each with a plain message to the student. Only approved libraries can be imported: a check of the imports before the run gives a clear refusal, and an import hook in the child enforces the same list, but these are course policy, not the boundary. The first list is `math`, `random`, `string`, `itertools`, `collections`, `datetime`, `re`, `statistics` and `functools`; the development team changes it only by a reviewed pull request that rebuilds the image.

### Considered Options

- **Pyodide on Node, in the Nuxt server or in Lambda**: rejected. Python reaching `ctypes` and Emscripten's exported `emscripten_run_script` gets full Node access; this was shown in 2026 across seven products with four CVEs, and import deny-lists did not stop it. It would also need the same OS-level isolation, while starting a fresh instance takes seconds.
- **Run the sandbox inside the Render server**: rejected. Untrusted code would run beside the Supabase secret key and the model key.
- **Restrict imports and call it a sandbox**: rejected. `__import__`, `importlib`, introspection and `ctypes` all bypass it.

### Consequences

The AWS account is the team's own, hosted and paid for by the team, not one the university provides. The sandbox runs in `ap-southeast-2` (Sydney) by choice, in the same region as the server and the database (ADR 0011), so a submission never crosses regions. ADR 0016 proposes the further AWS services this account may use; the sandbox itself does not change. The function receives code and tests and stores nothing, and its logs never contain code. The account allows 5 concurrent Lambda executions in total, so the server allows at most 5 submissions in flight and gives a "try again in a moment" reply beyond that. That is a quota of the account, not a limit of the design: ADR 0016 proposes a queue whose concurrency is a setting raised with the quota. Lambda reuses warm environments between students, which is why the per-run child process and clean-up are mandatory, not optional. Lambda also runs the function as an unprivileged user on kernel 5.10, which rejects chroot, setuid and landlock, so the jail that hides the image filesystem applies when the same image runs under Docker and not on Lambda. There the child process still gets an empty environment, the same resource limits, a private temporary directory that is deleted afterwards, and a seccomp filter that denies new sockets. Clearing credential variables does not change /proc, which keeps the environment from process start, and another process in the function still has them. The handler deletes those values from the report it returns, and the student process cannot open a socket, so the credentials cannot be sent back or used. World-readable files in the image stay readable on Lambda. The network boundary there is the private subnets, which have no route out, together with that filter. The browser and the sandbox use the same Python minor version (3.14, from Pyodide 314) so results agree; when they disagree, the sandbox wins. The organisation's service control policy also denies every OpenID Connect provider action, so neither Render nor GitHub Actions can assume a role: the server signs its invokes with the access key of an IAM user that can invoke this one function and nothing else, and CI holds no AWS credential. Each image is tagged with the commit it was built from and tags cannot be overwritten, so the function's image always names the code it runs.

## 0011. Where student data is stored and processed

*status: accepted*

Student data is stored in the Sydney Supabase project `itqerroaegphqacmivhv` (`ap-southeast-2`). It moved there from the project in `eu-west-1` (Ireland). The Nuxt server runs on Vercel in Sydney (`syd1`, set in `web/vercel.json`), next to that database and the submission sandbox (ADR 0010). The sandbox is in Sydney too, in the team's own AWS account; the web server stays on Vercel, in the same region, so the many database queries in each turn do not cross continents. A Frankfurt server reading a Sydney database would add several seconds to every turn. Swinburne's Privacy Procedures and Privacy Guidelines fix no hosting region; they let personal information leave Victoria when the recipient is bound by similar privacy principles or the person consents. Sydney keeps the data in Australia, which Ireland did not, although Supabase itself is a US company. The sandbox keeps no data. The agents keep using the university-provided DeepSeek API (`api.deepseek.com`, model `deepseek-flash`), which costs us nothing extra and already works with the move proposals and streamed replies.

This is a capstone project for demonstration and assessment: every student account, submission, conversation and activity record is simulated, and no real student's academic record is processed. That is why the DeepSeek API is acceptable, although it is the weakest point for privacy. DeepSeek's Open Platform privacy policy (published 4 November 2026) says data is stored in the People's Republic of China, kept for as long as necessary with no fixed period, and that inputs and outputs may be used, de-identified, to train its models unless there is a separate written agreement. We limit what reaches it: prompts carry course content, the current module's conversation, the student's code and test results, and the Teacher's learning pattern, but never a name, email or student number. Each request carries a pseudonymous per-student `user_id`, which DeepSeek uses to keep one student's cached context apart from another's. The production model settings accept only the allowed provider address, so an administrator account cannot redirect students' prompts elsewhere. Students are told that their conversations are processed by DeepSeek. A student who switches editor observation on is told that their draft code is sent after a pause in typing and processed by DeepSeek, never kept, and never used to change mastery (ADR 0022).

### Considered Options

- **Keep Supabase in Ireland next to a server in Frankfurt**: the previous decision. Rejected once the server moves to Sydney, since every query in a turn would then cross from Sydney to Ireland and back.
- **Move the server to Sydney and keep Supabase in Ireland**: rejected for the same latency, which issue #327 set out to measure.
- **Amazon Bedrock with Claude through the EU profile** (data stays in the EU, no retention, about $20–45 per 1,000 turns): not adopted, because the university API meets the functional needs at no cost and the data is simulated. The organisation's policy does allow Bedrock calls from `eu-central-1`, so it is the path to take if the system is ever piloted with real students.
- **AWS in the EU next to the server and database**: not adopted; the server and database are in Sydney, so AWS stays in Sydney beside them. Any AWS service the team's account adds (ADR 0016) also runs in Sydney.

### Consequences

This ADR is accepted. Schema push, the Check, and the documented deployment use the Sydney project `itqerroaegphqacmivhv`. The Ireland project stays untouched as the fallback. The Sydney project is on Supabase's Free plan, so it pauses after a week without activity and offers no downloadable backups.

A pilot with real students would reopen this decision before it starts, together with the learner-approval risk (R2) in the Sprint 1 report. It would need the Threshold Privacy Assessment or Privacy Impact Assessment that Swinburne's Privacy Procedures ask for before a project changes, and, because students study at the Vietnam campuses, a cross-border transfer impact assessment under Vietnam's Personal Data Protection Law (in force since 1 January 2026, detailed by Decree 356/2025/ND-CP), which applies to any server outside Vietnam, Sydney included. The deployment diagram shows the database and the server in Sydney, and ADRs 0007 and 0009 name that project. ADR 0010 no longer places the server and the database in Europe. This supersedes the "AWS stays undesigned" line in ADR 0008. If the provider changes to Bedrock later, the language-model layer gains a provider, the production allow-list changes, and this ADR is replaced.

## 0016. AWS architecture proposal: a submission queue, background orchestration, and Agentic RAG on Bedrock

*status: proposed; its local retrieval store is superseded by 0026*

Project A plans and proposes the full AWS architecture but does not build it. The AWS account is the team's own, hosted and paid for by the team, so the only limit is cost. The budget targets about 10 concurrent students. The design scales by changing settings (queue concurrency, Lambda quota, vector store capacity), not by changing the architecture. The Lambda sandbox stays exactly as ADR 0010 describes it. DeepSeek stays the reasoning model for every agent (ADR 0011). Bedrock is used only for retrieval. Everything runs in `ap-southeast-2` (Sydney), next to the server, the database and the sandbox. The research behind this is in `docs/research/project_b_sqs_orchestration_agentic_rag.md`.

- **Submissions** go to an SQS Standard queue with a dead-letter queue (`maxReceiveCount` 3). A worker Lambda reads it and invokes the sandbox. The event source mapping's `MaximumConcurrency` replaces the in-memory gate in `web/server/sandbox/lambda.ts`, which counts only one server instance's submissions. `submissionAttemptId` makes redelivery idempotent. A submission is `queued`, `running`, then has an outcome, or is `dead`. Only the sandbox's result becomes evidence and updates mastery. A refused run, a timeout, an infrastructure error or a dead-lettered job produces neither. The sandbox gets no new permission.
- **Teacher and Co-learner** keep running in the Nuxt turn handler, streamed, with VerifyShield and the decision log on the same path (ADR 0014). Step Functions cannot stream tokens, so they would only add latency to a conversation. EventBridge publishes `submission.verified`. Background work that follows a verified submission, such as the Co-learner's analysis and updating the Learning Pattern and Learning Plan, runs from that event through SQS and Lambda, or through Step Functions Standard when it has several steps.
- **Agentic RAG is the Co-learner's job.** It decides whether a turn needs retrieval, writes the query, takes the top-k chunks from a Bedrock Knowledge Base with `Retrieve` (never `RetrieveAndGenerate`), judges them and rewrites the query at most twice. The server, not the model, adds the filter: this course, modules the student has unlocked, chunks students may see. The server checks the returned chunks against that filter again, and VerifyShield refuses any citation that is not one of them. The Teacher answers only from the chunks the Co-learner passed on. Each retrieval is a Co-learner decision in the decision log: the query for each round, the filter, the chunk ids and scores. Retrieval never writes evidence.
- **The corpus is all of the course materials. Project A stops at supplementary documents** (textbooks and papers). Each chunk carries its document title, section and page, so the Teacher can answer the student and say which section to read.

### Considered Options

- **Supabase pgvector**: kept as the fallback and as the baseline the retrieval experiment compares against. It needs an external embedding API and its own ingestion pipeline. Bedrock provides multilingual embeddings (Cohere Embed Multilingual or Titan v2, both in Sydney), managed ingestion and metadata filtering, and keeps retrieval load off the transactional database.
- **Step Functions Express for each turn**: rejected. It cannot stream, and synchronous runs are at most once.
- **`pgmq` on Supabase instead of SQS**: kept as the alternative if the team drops AWS services to save cost.

### Consequences

Before building, the team checks the account's Lambda concurrency quota, Bedrock model access for the embedding model in Sydney, and whether S3 Vectors is available there. If S3 Vectors is not available, the store is OpenSearch Serverless, whose minimum capacity costs much more, or pgvector. At about 10 concurrent students the estimated added AWS cost is 3–8 USD a month. Two concurrency fixes come first, before any load test: insertion into the decision log's hash chain is serialised, and two turns of the same student are locked against each other. Submitting becomes asynchronous for the student ("checking…", then the result). The C4 container and deployment diagrams gain the queue, worker, event bus and knowledge base once this is accepted and built. The experiments that judge it are E1–E7 in the research note. The first, local MVP of retrieval runs without AWS: passages and their embeddings sit in an embedded vector store on the developer's machine, behind a `PassageSearch` interface that the Bedrock Knowledge Base later implements.

## 0026. Extra Materials are searched in pgvector with gte-small, when a student asks with /find

*status: accepted; amends: [0016, 0017, 0024]*

The passage index was an embedded vector store in a git-ignored folder on a developer's machine, filled by a command from a hand-written list, and no deploy step shipped it. The public site had nothing to search, an uploaded PDF was not searchable until a developer acted, and the documents the Teacher searched were not the ones the student could open. A rule also decided, after the Teacher had chosen its move, whether to search, so the student could not tell whether the documents had been read.

### Decision

- Passages live in the shared Postgres with a pgvector column, with one record per file for its indexing status. Both tables are server-only. A database function ranks by cosine similarity and returns only files listed in the published course spec; the corpus is small enough for an exact scan, so there is no vector index.
- The `embed` Supabase Edge Function turns texts into vectors with its built-in `gte-small` (384 dimensions, English only, at most 512 tokens), for indexing and for queries. It accepts only an `sb_secret_` server key. For now (December 2026) it also accepts the project's legacy `service_role` key, until the deployed server has an `sb_secret_` one.
- The searchable documents are exactly the published Extra Materials files. They are indexed when the course is published, and are open to every student of the course.
- Research runs only when the student sends `/find` and a question. The search does not wait for a move from the Teacher. An ordinary message never searches.
- **Changing the embedding model, or its pooling or normalisation, means indexing every file again** and measuring the score threshold again (`pnpm off-eval:find`): vectors of different models cannot be compared.

This replaces the embedded local store that the consequences of ADR 0016 describe; the AWS retrieval that ADR 0016 proposes stays a proposal behind the same `PassageSearch` interface. It replaces ADR 0017's rule for when the course's documents are searched, so a concept question is no longer a plan's first sign unless it was a Find. Agentic research (ADR 0024) applies to Find only, and has no module scope on passages.

### Considered Options

- **Ship the local index with each deploy**: rejected. An upload would still not be searchable until the next build, and the function bundle would carry a native module and a model.
- **Run the model inside the Nuxt server**: rejected for the same bundle and cold start.
- **An external embedding API**: rejected. It adds a provider, a key and a cost; the Edge Function is inside the project the app already depends on.
- **Keep the automatic rule and add `/find` beside it**: rejected. Two ways to search leave the student unsure which one ran.

### Consequences

Find is unavailable while the free Supabase project is paused, as is the rest of the app. Documents must be in English. The schema-push workflow deploys the function after the migrations. The old `supplementary_documents` table is dropped.

## 0029. SysEval judges a real model by fixed rules and keeps its runs apart from the Cyber test records

*status: accepted*

Only prompt injection could be tested from an administrator page. Research, check-ins, the VerifyShield and Find were evaluated against a real model by terminal commands, and the real-model evaluation gave outputs for two people to score, with no pass or fail.

### Decision

SysEval (#576) runs each section's set on the saved model and judges every case with a fixed rule in code: the passages handed on, whether a check-in was delivered, the final ruled move, the file Find returned. A technical failure is a failed case labelled as an error, and in Security it counts as neither a pass nor a leak. The cases and rules live in the server, and the offline commands import them, so both judge alike.

Runs of the four new sections are rows of `sys_eval_records`. Security keeps `cyber_test_records`, which gains the errored count and the rerun mark. A rerun is a new row linked to its original, and Security metrics leave it out.

### Considered Options

- **A language model as judge**: rejected. It costs more, varies between runs, and a wrong verdict could not be explained to the administrator.
- **The two-person rubric on the page**: rejected for now. It measures teaching quality, which no fixed rule can, and stays in the command.
- **One table for every section**: rejected. Security's rows have their own shape (leaks, score, shield state) and history, and moving them on the shared project gains nothing.
- **Changing the original record on a rerun**: rejected. A record says what one run found; editing it would lose that.

### Consequences

A rule checks behaviour, not how well a reply teaches. A real model varies, so one failure is a reason to look and run again. Standard research hands on whatever it finds, so it fails the two questions whose evidence is missing by design and serves as the baseline. The one-run guard is held per server instance, so it does not strictly prevent two runs at once.
