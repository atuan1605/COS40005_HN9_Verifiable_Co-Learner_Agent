---
status: accepted
amends: [0011, 0014]
---

# Editor snapshots are opt-in and never stored

Spec 05 lets the Co-learner see a student's work while they code, not only when they submit, run, answer
or send a message. The student's draft is sent to the server as an **Editor snapshot** after five seconds
without typing, at most once every thirty seconds per exercise, and only when its hash differs from the last
one sent and from the exercise's starter code. No keystroke is ever sent.

Collection is off until the student switches editor observation on in their profile, after a notice that
their draft code will be analysed by DeepSeek. The server refuses snapshots from a student who has it off.
Switching it on or off is recorded in the Activity log.

The server keeps no snapshot code. It records an `editor_snapshot` activity event holding the exercise, the
time and the code hash, refuses a hash it has already seen, and analyses the code in memory through the same
path as a message with code in it (ADR 0014): the VerifyShield analysis check, the five-second deadline and
the Co-learner's own allowance (ADR 0021). Accepted observations become provisional Mistake records whose
evidence is the activity event; staff following that link see that the code was not kept. A snapshot is
never evidence: it never counts as a verified failure and never changes mastery. The Teacher sees snapshot
findings only through the existing Learning context fields, worded as possibilities, and no proactive
message is sent (Spec 06).

## Considered Options

- **On by default, behind an updated notice**, as ADR 0011 does for conversations: rejected. Unsubmitted
  code is the most sensitive thing the system would send to DeepSeek, which keeps data in China and may
  train on it, and a draft is something the student has not chosen to show anyone.
- **Keep snapshot code for a short time** so staff can open the evidence: rejected for phase 1. It would need
  a retention job and break the promise that drafts stay on the device unless analysed.
- **A server-side queue, debounce and priority for verified events**: rejected for phase 1. Verified events
  already run on their own synchronous path; asynchronous processing belongs to Spec 08.

## Consequences

One additive migration adds the profile setting and the `editor_snapshot` event kind. A server flag turns
snapshot ingestion off, so rollback is a configuration change. The ADR 0011 notice now names draft code for
students who opt in. The Co-learner run log, filtered by the `snapshot` source, measures how often snapshots
reach the model. The Activity log still holds no drafts: only the hash is stored.
