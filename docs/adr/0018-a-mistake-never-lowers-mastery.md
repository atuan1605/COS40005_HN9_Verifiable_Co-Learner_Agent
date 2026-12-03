---
status: accepted
---

# A mistake never lowers mastery

Under plain Bayesian Knowledge Tracing a wrong quiz answer or a failed submission lowers the module's mastery. A student who has just passed three exercises and then misses one question drops from 0.958 to 0.763, below the threshold, and sees their progress go backwards for a mistake made while learning. The roadmap reads that as being set back, which discourages trying.

The estimate now keeps the BKT update but never moves down: after each observation mastery is the larger of the old value and the BKT result. A correct answer still raises it as before. A mistake can only hold it where it is, or raise it slightly through the learning step when that outweighs the evidence.

## Considered Options

- **Keep plain BKT**: rejected for the reason above.
- **Skip wrong answers entirely**: rejected. The learning step after a mistake is part of the model, and a mistake still counts as a weak-spot signal in the learning pattern.
- **Lower slip and guess instead**: rejected. It shrinks the drop but does not remove it.

## Consequences

Mastery is monotonic per module, so `everMastered` and the current mastered state agree unless the lecturer raises the threshold or the parameters change. Mistakes still feed the learning pattern (weak spots, plan triggers) and the Co-learner, which is where they now count. Stored mastery must be recomputed with `scripts/recalculate-mastery.ts` for the new numbers to show for existing students.
