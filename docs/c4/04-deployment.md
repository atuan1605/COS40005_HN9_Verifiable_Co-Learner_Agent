# C4 Deployment

> [C4 index](README.md) / Deployment (supplementary)

The public site is the Vercel project `cos40005-hn9-verifiable-co-learner-agent`
(`cos40005-hn9-verifiable-co-learner.vercel.app`). Vercel builds the Nuxt app on each push to `main`.
Its functions run in Sydney (`syd1`, set in `web/vercel.json`), next to the Supabase project
`itqerroaegphqacmivhv` in Sydney (`ap-southeast-2`).
The deployed server checks a submission by invoking the sandbox Lambda function in the same region.
A developer machine with no function name still runs the same image locally.

## Developer machine

`NUXT_SANDBOX_FUNCTION` is blank, so this server runs the `colearner-sandbox` image with Docker.
That is the image the account owner pushes to the registry. Colours: blue is code in this repo,
brown is an external service, teal is a database.

```mermaid
flowchart TB
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef ext fill:#8a5a00,stroke:#5c3c00,color:#ffffff
  classDef db fill:#0f766e,stroke:#0a4f4a,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  subgraph dev["Developer machine (Windows, localhost)"]
    direction LR
    subgraph browser["Web browser (Chrome)"]
      direction TB
      spa["<b>Web app</b><br/>Vue 3, CodeMirror"]:::comp
      pyodide["<b>Python runner</b><br/>Pyodide, Web Worker"]:::comp
    end
    subgraph node["Node.js process: pnpm dev, port 3000"]
      server["<b>Turn and admin server</b><br/>Nuxt Nitro dev server"]:::comp
    end
    sandbox["<b>Sandbox</b><br/>colearner-sandbox image<br/>docker run, no network"]:::comp
  end

  subgraph supa["Supabase in Sydney: itqerroaegphqacmivhv"]
    direction TB
    auth["<b>Supabase Auth</b>"]:::ext
    db[("<b>Postgres database</b><br/>RLS")]:::db
  end

  subgraph llmhost["LLM provider: api.deepseek.com by default"]
    llm["<b>Chat completion API</b><br/>OpenAI-compatible"]:::ext
  end

  subgraph cdnhost["jsDelivr: cdn.jsdelivr.net"]
    cdn["<b>Pyodide files</b><br/>Static files"]:::ext
  end

  spa -->|"Loads pages, calls /turn<br/>HTTP localhost:3000"| server
  spa -->|"Posts code and tests<br/>postMessage"| pyodide
  spa -->|"Signs in and out, HTTPS"| auth
  pyodide -->|"Downloads the runtime, HTTPS"| cdn
  server -->|"Verifies the session, HTTPS"| auth
  server -->|"Reads and appends records<br/>supabase-js, secret key"| db
  server -->|"Requests moves and text, HTTPS"| llm
  server -->|"docker run: code and tests in,<br/>the report out"| sandbox

  style dev fill:none,stroke:#8b949e,stroke-dasharray:5 4
  style browser fill:none,stroke:#8b949e,stroke-dasharray:5 4
  style node fill:none,stroke:#8b949e,stroke-dasharray:5 4
  style supa fill:none,stroke:#8b949e,stroke-dasharray:5 4
  style llmhost fill:none,stroke:#8b949e,stroke-dasharray:5 4
  style cdnhost fill:none,stroke:#8b949e,stroke-dasharray:5 4
```

## Evidence for each node

| Node | Evidence in the repo |
|---|---|
| Developer machine, `pnpm dev` on port 3000 | `web/README.md` ("pnpm dev"); Nuxt's default port is 3000 |
| Supabase cloud project | `web/.env.example` points `NUXT_PUBLIC_SUPABASE_URL` at `https://itqerroaegphqacmivhv.supabase.co`; `web/README.md` names that Sydney project; `.mcp.json` points at the same project |
| LLM provider | `nuxt.config.ts` default `modelBaseUrl: https://api.deepseek.com`; the administrator can change the model on `/admin`. In production a saved address other than `https://api.deepseek.com` is refused |
| jsDelivr | `web/app/python/browser-worker.mjs` |
| Sandbox image | `sandbox/Dockerfile`, started by `web/server/sandbox/container.ts` as `colearner-sandbox` (`NUXT_SANDBOX_IMAGE` overrides the name). Build it with `docker build -t colearner-sandbox sandbox` |

## GitHub Actions

Two workflows live in `.github/workflows/`. Neither deploys the server. Vercel deploys the Nuxt app when `main` changes.

| Workflow | When | What it runs | Credentials |
|---|---|---|---|
| `check.yml` | every pull request, and every push to `main` | In `web/`: `pnpm typecheck`, and `pnpm test` with `CHECK_SKIP_LIVE_SUPABASE=1`. In `extra/AI/`: the model server's HTTP and evaluation tests (`python -m unittest discover -s extra/AI/tests`). Also `supabase db push --dry-run` against project ref `itqerroaegphqacmivhv`, which does not write | `SUPABASE_ACCESS_TOKEN` for the dry-run only |
| `schema-push.yml` | every push to `main`, queued, not cancelled mid-run | `supabase db push` for project ref `itqerroaegphqacmivhv` (Sydney), without `--include-seed`, then `supabase functions deploy embed`, so the Edge Function never runs ahead of its tables. The CLI opens a temporary login role from the access token | `SUPABASE_ACCESS_TOKEN` |

`check.yml` skips the Vitest files that sign in to the shared project (`*boundary*.test.ts` and `conversation-storage.test.ts`). Those still run from `pnpm test` on a machine that has `web/.env`. A red Check does not block a merge until someone with admin marks the `typecheck`, `test`, and `migrations` jobs as required status checks. See ADR 0007. The Vitest migration files replay SQL in PGlite from an empty database. The dry-run is the check against the migration history of the shared project.

## Not part of the current setup

- **Local Supabase stack.** `supabase/config.toml` records the local Auth rules: sign-up off, email confirmation on, an email change confirmed by both addresses, anonymous sign-in off, and manual linking off. No code or env file points the running app at this stack.

## Serving the public URL

These steps are still pending. The account owner does them; no change in the repository does:

1. Confirm the Vercel project's function region is Sydney (`web/vercel.json` sets `syd1`) and that its root
   directory is `web`, so the file is read.
2. Apply the sandbox in `infra/sandbox`, and give the Vercel project its function name and access key.
3. In Supabase Auth, add the public URL to Site URL and Redirect URLs.

## Deployed: the sandbox in Sydney

The Vercel project in Sydney runs the Nuxt server against the Sydney Supabase project. `createSubmissionSandbox` invokes the Lambda function
when `NUXT_SANDBOX_FUNCTION` is set (`web/.env.example`; Nuxt reads it as `sandboxFunction`)
and uses the payload as the sandbox result. The function runs the image in `sandbox/`, in private
subnets with no outbound route. Lambda runs it as an unprivileged user, so the image's chroot
jail applies under Docker and not here; the student process is denied new sockets, and the
handler removes AWS credential values from the report it returns. Its role can write its own log group (kept for seven days) and
the network interfaces Lambda needs to place it there. The server's access key is the IAM user
`colearner-server`, which can only invoke that function. At most five submissions run at once;
the sixth is told to try again in a moment and records no evidence. Terraform in `infra/sandbox`
describes this, with state in an S3 bucket in Sydney (`infra/terraform-state`) and a budget
alert at $50 a month. The account owner applies the plan. The registry keeps immutable tags, one
per commit, and the function's image URI names that commit. The server secrets
(`NUXT_SUPABASE_SECRET_KEY`, `NUXT_MODEL_API_KEY`, the sandbox access key) are environment
variables of the Vercel project, not files in the repo.

```mermaid
flowchart LR
  classDef comp fill:#1f6fd0,stroke:#164f96,color:#ffffff
  classDef ext fill:#8a5a00,stroke:#5c3c00,color:#ffffff
  classDef db fill:#0f766e,stroke:#0a4f4a,color:#ffffff
  linkStyle default stroke:#8b949e,stroke-width:1.5px

  subgraph host["Vercel in Sydney (syd1): cos40005-hn9-verifiable-co-learner-agent"]
    server["<b>Turn and admin server</b><br/>Nuxt"]:::comp
  end

  subgraph data["Supabase ap-southeast-2 (Sydney)"]
    db[("<b>Postgres</b><br/>itqerroaegphqacmivhv")]:::db
    embed["<b>Embed function</b><br/>Edge Function, gte-small"]:::comp
  end

  subgraph sydney["AWS ap-southeast-2 (Sydney)"]
    direction TB
    registry["<b>Registry</b><br/>colearner-sandbox image"]:::ext
    sandbox["<b>Sandbox</b><br/>Lambda colearner-sandbox<br/>private subnets, no outbound route"]:::ext
    queue["<b>Learning event queue</b><br/>SQS colearner-learning-events<br/>dead-letter queue after 3 receives"]:::ext
    worker["<b>Co-learner worker</b><br/>Lambda colearner-worker<br/>outside the VPC"]:::comp
  end

  server -->|"Reads and appends records"| db
  server -->|"Passages and queries to vectors"| embed
  server -->|"InvokeFunction: code and tests in,<br/>the report out"| sandbox
  registry -->|"Image"| sandbox
  server -->|"SendMessage: a Learning event,<br/>references only"| queue
  queue -->|"Event source mapping: batch 5,<br/>at most 5 at once, partial failures"| worker
  worker -->|"Reads records, writes<br/>runs and decisions"| db

  style host fill:none,stroke:#8b949e,stroke-dasharray:5 4
  style data fill:none,stroke:#8b949e,stroke-dasharray:5 4
  style sydney fill:none,stroke:#8b949e,stroke-dasharray:5 4
```

| Node | Evidence in the repo |
|---|---|
| Vercel project | Vercel project `cos40005-hn9-verifiable-co-learner-agent`, production host `cos40005-hn9-verifiable-co-learner.vercel.app`, functions in `syd1` (`web/vercel.json`) |
| Sydney database | `web/.env.example` project `itqerroaegphqacmivhv` |
| Embed function | `supabase/functions/embed`, deployed by `.github/workflows/schema-push.yml` |
| Sandbox function in Sydney | `infra/sandbox` (`ap-southeast-2`, `colearner-sandbox`), `web/server/sandbox/lambda.ts`, `web/nuxt.config.ts` (`sandboxFunction`, `sandboxRegion`) |
| Registry | `infra/sandbox` `aws_ecr_repository.sandbox`, image built from `sandbox/Dockerfile` |

## Open questions that remain

- Whether Supabase stays as the managed cloud service or moves to AWS-hosted Postgres and auth.
  Moving off Supabase would change `web/server/storage/*`, `web/shared/student-id.ts`, the sign-in page
  and the RLS-based migrations, so it is a larger change than moving the server.
- Whether Pyodide stays on the public CDN or is self-hosted (matters for restricted networks).

## Deployed: the Learning event queue and the Co-learner worker

ADR 0025. `infra/sandbox/colearner-worker.tf` adds an SQS standard queue
`colearner-learning-events` (visibility timeout six times the worker's 60 seconds) with a
redrive policy to `colearner-learning-events-dead` after three receives, and the
`colearner-worker` Lambda (Node.js 22, outside the VPC) with an event source mapping of batch
size 5, maximum concurrency 5 and `ReportBatchItemFailures`. The worker's role may receive,
delete and change visibility on the queue and write its own log group. The server's IAM user
`colearner-server` gains `sqs:SendMessage` on this queue only. The worker bundle comes from
`pnpm build:worker` in `web/` (`.output/colearner-worker.zip`) and is created on the apply that
sets `worker_zip`; the Supabase secret key and the model provider key are Lambda environment
variables from sensitive Terraform variables. The Vercel project reads the queue from
`NUXT_LEARNING_EVENT_QUEUE_URL` and the dead-letter queue from
`NUXT_LEARNING_EVENT_DEAD_LETTER_QUEUE_URL` and `NUXT_LEARNING_EVENT_DEAD_LETTER_QUEUE_ARN`.
The worker reads the administrator's saved VerifyShield switch; `verify_shield` (`VERIFY_SHIELD`, on by default) is what it
records when none is saved, and should equal the server's `NUXT_VERIFY_SHIELD`.
Nothing is sent until an administrator turns the Asynchronous Co-learner switch on.

The server user may also read both queues' attributes, run a message move task from the
dead-letter queue (`sqs:StartMessageMoveTask`, `sqs:ReceiveMessage`, `sqs:DeleteMessage` on that
queue only) and read CloudWatch metrics (`cloudwatch:GetMetricData`, which takes no resource), so
the admin page shows depth, oldest age and dead events and can redrive them. The CloudWatch alarm
`colearner-learning-events-oldest-age` fires when `ApproximateAgeOfOldestMessage` passes 15
minutes and emails `budget_alert_email` through the SNS topic `colearner-learning-events-alarm`
(the address confirms the subscription once).
