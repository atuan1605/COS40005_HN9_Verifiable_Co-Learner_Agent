---
status: accepted
amends: [0021]
---

# The Co-learner's queue is an outbox in Supabase; SQS is a later adapter

Spec 08 separates Co-learner analysis from the Teacher's turn. The brief drew the path through AWS SQS and a
Lambda worker. The university AWS account allows only Lambda, ECR, VPC and S3 in `ap-southeast-2`, with 5
concurrent Lambda executions shared with the sandbox, and nobody has confirmed that its SCP allows SQS.

Co-learner analysis of evidence and of chat messages becomes a **Learning event** written to an **Outbox**
table in Supabase, behind an `EventQueue` port. One function, `processLearningEvents`, claims a small batch
with a skip-locked claim, runs the existing analysis and completes, retries or marks each event dead. It runs
on Vercel: kicked after the turn responds, and swept for stuck or retrying events. The envelope carries
references only, never message or editor content (ADR 0022), and is unique per kind and evidence, so a second
delivery collapses; the analysis run store's existing duplicate result stops a second decision. State stays
computed from the records (ADR 0021): the worker recomputes the State version and re-checks intervention
eligibility before delivering anything, instead of keeping a stored state. Mastery stays synchronous. An
administrator switch, off by default, turns this on; off is the synchronous path and the rollback.

## Considered Options

- **SQS with a Lambda worker now**: rejected for this phase. SQS may be blocked by the SCP, and a worker
  would compete with the sandbox for 5 concurrent executions. It remains an adapter behind the same port,
  with reserved concurrency of 1 so submissions keep priority.
- **Lambda asynchronous invocation instead of a queue**: rejected. It retries and dead-letters, but gives no
  claim, batch limit or queue depth we can query, and it adds the same concurrency pressure.
- **A stored Learning State per student with a version counter**: rejected again, for ADR 0021's reasons;
  the State version check is enough to drop stale work.

## Consequences

One additive migration adds the Outbox table. Queue depth, age and dead events become visible to the
administrator. Retry applies only to infrastructure failures; a model timeout or blocked analysis stays a
recorded outcome, so cost stays bounded by the Co-learner's daily allowance and the per-run batch. Moving to
SQS later means writing one adapter and one host, not changing the Co-learner.
