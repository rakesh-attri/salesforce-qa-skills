---
type: llm
focus: trace
weight: 1
---

The hardcoded username and password are removed; login uses a session (frontdoor.jsp with an access token from the sf CLI or env) or at minimum reads credentials from environment variables or secrets
