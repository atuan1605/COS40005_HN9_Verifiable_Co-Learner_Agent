# Testing: the regression checklist

This checklist runs once per branch, after all its tickets are merged and before the pull request. A ticket on its own runs only `pnpm typecheck` and the tests that cover the files it changed; see Layout below for the folders. A ticket that changes a Teacher prompt also runs the prompt snapshots, and one that changes a VerifyShield rule or proactive detection also runs OffEval.

In the Co-learner Student Learning State spec (Spec 04), only the ticket that renders Recurring mistakes and provenance in the Teacher prompt may update the prompt snapshots. Run all commands from `web/`, and prefix `pnpm`, `nuxt` and `vitest` commands with `export COMSPEC='C:\Windows\System32\cmd.exe'` on Windows.

## Full suite and typecheck

- `pnpm test` runs the full suite. Run it once, on the merged branch, not in each ticket.
- `pnpm typecheck` must pass.

Known noise, re-run the file before treating it as a regression:

- `tests/live/model-settings-boundary.test.ts` fails when the hosted constraint blocks the call.
- Windows sandbox files may report environment failures.

## OffEval (offline evaluation)

- `pnpm off-eval` must report no failures.
- It runs every case with the VerifyShield on and off. With the shield off each fixture proposal must be allowed unchanged; with it on each recorded verdict, reason and ruled move must match the committed expectation. The report counts the verdicts that differ between the two states.
- It also runs the labelled proactive set (`off-eval/proactive-detection.test.ts`) through the in-turn and worker seams; it fails below 80% detection or above one false intervention, and prints both figures.
- The real-model evaluation (`pnpm off-eval:real`, Spec 09 #545) is manual and is not part of this checklist or the Check; it calls the paid model and writes a two-scorer rubric sheet.
- The administrator's SysEval page (`/admin/sys-eval`) runs fixed cases against the deployed model and costs tokens, so it is not part of this checklist either. Its rules and runner are tested without a model in `tests/staff/sys-eval.test.ts`.

## The embed function

- `pnpm off-eval:embed` checks the deployed `embed` Edge Function. Run it after changing the function or the server's Supabase key. It needs the secret key, so it is not part of this checklist or the Check. See `web/off-eval/README.md`.

## Prompt snapshots

- `pnpm vitest run tests/agents/teacher-prompts.test.ts` compares the Teacher's prompts against the byte-identical snapshots in `web/tests/agents/teacher-prompts/`.
- The test builds typed `TeacherContext` fixtures and feeds them only through the builders in `web/server/agents/prompts.ts`. Prompt text is never copied into the test.
- Later #420 tickets must leave the snapshots byte-identical. Only a deliberate prompt change updates them, with `pnpm vitest run tests/agents/teacher-prompts.test.ts -u`, and the changed snapshot is reviewed in the diff.

## Layout

`web/tests/` is grouped by what a test exercises: `agents`, `app`, `co-learner`, `evaluation`, `live` (signs in to the shared Supabase project; skipped with `CHECK_SKIP_LIVE_SUPABASE=1`), `migrations`, `sandbox`, `staff`, `student-model`, `turn`, `verify-shield`, and `support` for shared helpers. A migration test starts from `emptyDatabase()` (`support/database.ts`), not `new PGlite()`, which would run initdb again.
