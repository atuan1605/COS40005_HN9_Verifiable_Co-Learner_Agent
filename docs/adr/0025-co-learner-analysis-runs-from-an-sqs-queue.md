---
status: accepted
amends: [0021]
---

# Co-learner analysis runs from an SQS queue on a Lambda worker

Spec 08 separates Co-learner analysis from the Teacher's turn. The project runs on the team's own AWS account
in `ap-southeast-2`, where the sandbox already lives (`infra/sandbox`), so the queue and the worker use AWS
directly rather than a stand-in.

Co-learner analysis of evidence and of chat messages becomes a **Learning event**: the Nuxt server (Vercel
`syd1`) sends it to an SQS standard queue through an `EventQueue` port, using the existing server IAM user,
whose policy gains `sqs:SendMessage` on that queue only. A `colearner-worker` Lambda in Terraform beside the
sandbox consumes it through an event source mapping with partial batch responses. Its handler calls one
function, `processLearningEvents`, which runs the existing Co-learner analysis; the same function is what tests
and the benchmark drive. After three receives a message moves to a dead-letter queue, which the administrator
can inspect and redrive. The envelope carries references only, never message or editor content (ADR 0022).

SQS delivers at least once and does not keep order, so correctness does not rest on it: the analysis run
store's existing duplicate result stops a second run and decision per evidence, and State stays computed from
the records (ADR 0021). The worker recomputes the State version and re-checks intervention eligibility before
delivering anything. Mastery stays synchronous. Cost is bounded by the Co-learner's daily allowance per
student and by the event source mapping's maximum concurrency. An administrator switch, off by default, turns
the queue on; off is the synchronous path and the rollback.

## Considered Options

- **An outbox table in Supabase with a Vercel worker**: rejected. It rebuilds visibility timeouts, retries
  and dead letters that SQS provides, and ties throughput to the web host.
- **SQS FIFO**: rejected. Its deduplication lasts only five minutes and per-group ordering limits throughput;
  idempotency and the State version already cover duplicates and order.
- **Lambda asynchronous invocation without a queue**: rejected. It gives no queue depth or age to watch and no
  redrive the administrator controls.
- **A stored Learning State per student**: rejected again, for ADR 0021's reasons.

## Consequences

Terraform gains the queue, the dead-letter queue, the worker function, its role and alarms on queue age. The
worker is bundled from the server's Co-learner code and needs the Supabase and model provider secrets as
Lambda environment variables. Queue depth, oldest age and dead events are read from SQS for the admin page.
The server still uses a long-lived access key for AWS; replacing it with Vercel OIDC is separate work.
