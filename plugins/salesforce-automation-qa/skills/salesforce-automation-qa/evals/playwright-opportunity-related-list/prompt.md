---
tags: [skill-creator]
max_turns: 20
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

We use Playwright with TypeScript for our Salesforce regression suite. Please write an end-to-end test for this: a sales rep opens an Account record, clicks New in the Opportunities related list, fills Opportunity Name, Close Date, Stage (picklist, choose Qualification), Amount, and picks a Primary Campaign Source (lookup to Campaign), saves, and the new opportunity should show up in the account's Opportunities related list with the right stage. Our sandbox URL is in an env var. Include whatever page objects and helpers you think we need.
