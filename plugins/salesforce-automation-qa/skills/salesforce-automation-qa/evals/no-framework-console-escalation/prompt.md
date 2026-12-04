---
tags: [skill-creator]
max_turns: 20
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Can you automate our Case escalation flow in the Service Console? An agent opens a case from the Tier 1 queue list view, changes Priority to High, clicks our custom Escalate button (it's an LWC), and then we need to check that the Escalated checkbox gets ticked by a record-triggered flow and the case moves to the Tier 2 queue.
