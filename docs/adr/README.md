# Architecture decision records

The records are grouped by topic. Each keeps its own number, so "ADR 0008" in code and docs still names one record.

- [Teacher and VerifyShield](teacher-and-verify-shield.md): 0001, 0003, 0023, 0024
- [Co-learner](co-learner.md): 0014, 0017, 0020, 0021, 0022, 0025, 0028
- [Evidence, mastery and mistakes](learning-record.md): 0002, 0005, 0008, 0012, 0015, 0018, 0019
- [Course content and staff access](course-and-staff.md): 0004, 0006, 0009, 0013, 0027, 0030
- [Platform, deployment and data](platform.md): 0007, 0010, 0011, 0016, 0026, 0029

A new decision takes the next number and goes at the end of the topic file it belongs to, with a row added below. Start a new topic file only when none fits.

| ADR | Decision |
| --- | --- |
| [0001](teacher-and-verify-shield.md#0001-scope-is-labelled-by-the-teacher-agent-and-ruled-on-by-the-verifyshield) | Scope is labelled by the teacher agent and ruled on by the VerifyShield |
| [0002](learning-record.md#0002-evidence-is-the-submissions-reported-test-results) | Evidence is the submission's reported test results |
| [0003](teacher-and-verify-shield.md#0003-role-is-ruled-on-by-the-verifyshield-not-by-the-proposal-schema) | Role is ruled on by the VerifyShield, not by the proposal schema |
| [0004](course-and-staff.md#0004-course-content-lives-in-the-database-put-there-by-importing-a-course-spec) | Course content lives in the database, put there by importing a course spec |
| [0005](learning-record.md#0005-unlocks-are-recorded-once-mastered-is-computed-against-the-current-threshold) | Unlocks are recorded once; mastered is computed against the current threshold |
| [0006](course-and-staff.md#0006-a-lecturer-edits-a-course-draft-that-is-published-whole) | A lecturer edits a course draft that is published whole |
| [0007](platform.md#0007-schema-push-applies-migrations-to-the-shared-project-on-main) | Schema push applies migrations to the shared project on main |
| [0008](learning-record.md#0008-mastery-is-stored-and-recomputed-whenever-anything-it-depends-on-changes) | Mastery is stored, and recomputed whenever anything it depends on changes |
| [0009](course-and-staff.md#0009-lecturers-and-administrators-may-review-a-students-code-conversations-and-activity) | Lecturers and administrators may review a student's code, conversations and activity |
| [0010](platform.md#0010-submissions-are-verified-in-an-isolated-aws-lambda-sandbox-and-only-its-result-is-evidence) | Submissions are verified in an isolated AWS Lambda sandbox, and only its result is evidence |
| [0011](platform.md#0011-where-student-data-is-stored-and-processed) | Where student data is stored and processed |
| [0012](learning-record.md#0012-the-study-suggestion-is-chosen-by-fixed-rules-over-the-activity-log-not-by-the-language-model) | The study suggestion is chosen by fixed rules over the activity log, not by the language model |
| [0013](course-and-staff.md#0013-the-owning-lecturer-sees-each-enrolled-students-mastery-and-course-progress) | The owning lecturer sees each enrolled student's mastery and Course progress |
| [0014](co-learner.md#0014-the-co-learner-diagnoses-and-the-teacher-teaches) | The Co-learner diagnoses and the Teacher teaches |
| [0015](learning-record.md#0015-a-mistake-is-a-mistake-and-the-misconception-library-is-retired) | A mistake is a mistake, and the misconception library is retired |
| [0016](platform.md#0016-aws-architecture-proposal-a-submission-queue-background-orchestration-and-agentic-rag-on-bedrock) | AWS architecture proposal: a submission queue, background orchestration, and Agentic RAG on Bedrock |
| [0017](co-learner.md#0017-the-co-learner-gathers-and-analyses-for-the-teacher-and-a-plan-starts-on-a-sign) | The Co-learner gathers and analyses for the Teacher, and a plan starts on a sign |
| [0018](learning-record.md#0018-a-mistake-never-lowers-mastery) | A mistake never lowers mastery |
| [0019](learning-record.md#0019-a-wrong-quiz-answer-can-be-retried-and-the-retry-counts-for-mastery) | A wrong quiz answer can be retried, and the retry counts for mastery |
| [0020](co-learner.md#0020-the-co-learner-owns-student-intelligence-and-the-teacher-owns-research) | The Co-learner owns student intelligence and the Teacher owns research |
| [0021](co-learner.md#0021-the-co-learners-state-is-computed-from-the-records-and-runs-on-its-own-allowance) | The Co-learner's state is computed from the records and runs on its own allowance |
| [0022](co-learner.md#0022-editor-snapshots-are-opt-in-and-never-stored) | Editor snapshots are opt-in and never stored |
| [0023](teacher-and-verify-shield.md#0023-the-teachers-reply-is-checked-whole-before-release) | The Teacher's reply is checked whole before release |
| [0024](teacher-and-verify-shield.md#0024-agentic-research-is-bounded-and-hands-on-only-assessed-evidence) | Agentic research is bounded and hands on only assessed evidence |
| [0025](co-learner.md#0025-co-learner-analysis-runs-from-an-sqs-queue-on-a-lambda-worker) | Co-learner analysis runs from an SQS queue on a Lambda worker |
| [0026](platform.md#0026-extra-materials-are-searched-in-pgvector-with-gte-small-when-a-student-asks-with-find) | Extra Materials are searched in pgvector with gte-small, when a student asks with /find |
| [0027](course-and-staff.md#0027-the-interviewer-asks-and-describes-and-never-judges) | The Interviewer asks and describes, and never judges |
| [0028](co-learner.md#0028-the-teacher-plans-a-day-not-a-module) | The Teacher plans a day, not a module |
| [0029](platform.md#0029-syseval-judges-a-real-model-by-fixed-rules-and-keeps-its-runs-apart-from-the-cyber-test-records) | SysEval judges a real model by fixed rules and keeps its runs apart from the Cyber test records |
| [0030](course-and-staff.md#0030-the-assistant-proposes-to-the-lecturer-and-only-fixed-checks-can-stop-a-publish) | The Assistant proposes to the lecturer, and only fixed checks can stop a publish |
