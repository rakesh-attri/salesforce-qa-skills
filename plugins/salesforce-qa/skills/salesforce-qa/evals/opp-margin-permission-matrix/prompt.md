---
tags: [skill-creator]
max_turns: 20
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

We're adding two new fields to Opportunity: Gross_Margin__c (percent) and Discount_Approved__c (checkbox). Sales reps (profile "Sales User" + permission set group "Sales_Core") shouldn't see Gross Margin at all, but they can see Discount Approved as read-only. Sales managers (same profile + PSG "Sales_Manager") can see margin read-only and are the only ones who can tick Discount Approved. Finance (profile "Finance User") needs to read both fields on all opportunities. Opportunity OWD is Private. Can you give me the permission matrix and the test cases for this? We deploy to UAT next week.
