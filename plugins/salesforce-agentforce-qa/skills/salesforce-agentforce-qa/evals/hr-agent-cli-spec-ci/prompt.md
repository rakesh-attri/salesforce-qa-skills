---
tags: [skill-creator]
max_turns: 20
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

I'm setting up CI for our internal HR employee agent in Agentforce (API name HR_Helper, version 2). Topics: PTO_Balance (Apex action Get_PTO_Balance), Submit_PTO_Request (Flow action Create_PTO_Request) and Benefits_FAQ (standard knowledge answer action, API name Answer_Questions_with_Knowledge). Employees should only see their own PTO balance, managers can see their direct reports' balances. Can you write me a YAML test spec with around 10 good test cases for the sf CLI, plus the exact commands to create and run it from GitHub Actions with JUnit output?
