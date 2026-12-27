---
'@mastra/core': patch
---

Reject duplicate step IDs within the same `.parallel()` block in `Workflow.parallel()` and `Workflow.commit()`. Previously, passing two steps with the same `id` (or the same step instance twice) into `.parallel()` caused both branches to write to the same `stepResults[stepId]` key, silently dropping one branch's output and misrouting suspend/resume labels.
