---
tags: [skill-creator]
max_turns: 20
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Found a nasty one in our full-copy sandbox (Salesforce CPQ). Customer Globex has an active contract with 20 "Analytics Pro" subscriptions at $90 net per unit (list was $100 with a 10% discount schedule tier). Last month we raised the list price of Analytics Pro to $120. Today our rep amended Globex's contract to add 5 more licenses, and in the quote line editor ALL 25 licenses now show $108 net. Contract runs 1 Jan - 31 Dec this year and the amendment start date is 1 Jul. Can you write this up as a proper bug for the dev team and give me the regression tests I should run once they fix it?
