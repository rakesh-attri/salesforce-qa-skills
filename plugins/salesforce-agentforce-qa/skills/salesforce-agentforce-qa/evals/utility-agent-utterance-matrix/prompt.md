---
tags: [skill-creator]
max_turns: 20
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

We built an Agentforce Service Agent for our electricity utility, Voltura Energy, deployed on our website chat. It runs as the agent user. Topics (API names): Billing_Inquiry (actions Verify_Account, Get_Latest_Bill, Explain_Bill_Charges), Outage_Report (actions Verify_Account, Check_Outage_Status, Create_Outage_Case) and Move_Service (actions Verify_Account, Schedule_Move_Out, Schedule_Move_In). A lot of our customers type in Hindi or Hinglish. Go-live is next month - I need the full utterance test matrix and a coverage plan so my team can start testing.
