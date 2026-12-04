# Authentication and Test Data

## Contents
1. [Why session-based login](#1-why-session-based-login)
2. [Getting a session with the sf CLI](#2-getting-a-session-with-the-sf-cli)
3. [frontdoor.jsp login](#3-frontdoorjsp-login)
4. [Playwright storageState reuse](#4-playwright-storagestate-reuse)
5. [Testing as different personas](#5-testing-as-different-personas)
6. [Secrets: never hardcode](#6-secrets-never-hardcode)
7. [Creating and cleaning data via REST](#7-creating-and-cleaning-data-via-rest)
8. [Scratch orgs for E2E](#8-scratch-orgs-for-e2e)

---

## 1. Why session-based login

Typing a username and password into the login page is slow, and it triggers MFA, identity verification emails, login
IP restrictions, and "remember this browser" prompts, any of which breaks automation. Instead, authenticate the
**sf CLI** (or another OAuth client) non-interactively, take its **access token**, and open the org through
`frontdoor.jsp`. One login per run (or per persona), reused by every test.

## 2. Getting a session with the sf CLI

```bash
# CI: JWT bearer flow (connected app / external client app with a certificate; user pre-authorized)
sf org login jwt --client-id "$SF_CLIENT_ID" --jwt-key-file server.key \
  --username "$SF_USERNAME" --instance-url "$SF_LOGIN_URL" --alias e2e

# Alternative: a stored SFDX auth URL (keep it in a secret)
sf org login sfdx-url --sfdx-url-file auth-url.txt --alias e2e

# Read instance URL + access token for the tests (JSON; never echo it to logs)
sf org display --target-org e2e --json      # result.instanceUrl, result.accessToken, result.apiVersion

# Or get a ready-made frontdoor URL (contains a session: treat as a secret)
sf org open --target-org e2e --url-only --path /lightning/page/home
```

`$SF_LOGIN_URL` is `https://login.salesforce.com`, `https://test.salesforce.com` (sandboxes), or the My Domain login
URL. Locally, developers can use `sf org login web` once, then the same `sf org display` step.

Read the token from the CLI's JSON in code (for example `execSync('sf org display --target-org e2e --json')` in Node,
or `ProcessBuilder` in Java), or export it into env vars in CI with masking. Access tokens expire, so fetch a fresh one
per run.

## 3. frontdoor.jsp login

```
{instanceUrl}/secur/frontdoor.jsp?sid={accessToken}&retURL={url-encoded path, e.g. /lightning/page/home}
```

- Open this URL in the browser, then wait for a Lightning element (for example the app launcher button or a page
  heading), not just the load event.
- Lightning may redirect to the `*.lightning.force.com` domain, so follow redirects.
- Don't log the full URL: it contains the session ID.

## 4. Playwright storageState reuse

```ts
// tests/auth.setup.ts (see assets/playwright/auth.setup.ts)
setup('authenticate', async ({ page }) => {
  const { instanceUrl, accessToken } = getSession();          // from sf CLI JSON or env
  await page.goto(`${instanceUrl}/secur/frontdoor.jsp?sid=${accessToken}&retURL=${encodeURIComponent('/lightning/page/home')}`);
  await expect(page.getByRole('button', { name: 'App Launcher' })).toBeVisible();   // label: confirm in your org
  await page.context().storageState({ path: '.auth/user.json' });
});
```

Reference it from the config (`storageState: '.auth/user.json'` with `dependencies: ['setup']`). Add `.auth/` to
`.gitignore`, because the file holds session cookies. Regenerate it every CI run. Don't commit it or cache it across runs.

## 5. Testing as different personas

Testing as System Administrator hides permission bugs. For each persona:
- **Scratch orgs**: create users with `sf org create user --definition-file config/rep-user-def.json --target-org e2e`
  (profile + permission sets in the def file). The CLI can then display sessions for those users.
- **Sandboxes**: pre-create integration test users per persona, and authorize each with JWT (the connected app must be
  pre-authorized for their profile or permission set).
- Keep one storageState per persona (`.auth/rep.json`, `.auth/manager.json`) and select it per test or project.

## 6. Secrets: never hardcode

- Credentials, client IDs, private keys, auth URLs, and tokens live in **environment variables / CI secrets**, never in
  code, config files, test data, or screenshots.
- For JWT, store the private key as a secret and write it to a temp file at runtime. Delete it after the run.
- Fail fast with a clear message when a required env var is missing:

```ts
function requiredEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var ${name}. See README for test setup.`);
  return v;
}
```

- Mask tokens in logs. Turn off Playwright trace/video for steps that print tokens, and never put the frontdoor URL
  in a test title or `console.log`.

## 7. Creating and cleaning data via REST

Use the REST API with the same session for **setup, cleanup, and assertions**. It's fast, deterministic, and keeps UI
tests focused on the flow under test.

```
POST   {instanceUrl}/services/data/v{apiVersion}/sobjects/{Object}            body: { "Name": "ACME Test 7f3a" }  → { id }
GET    {instanceUrl}/services/data/v{apiVersion}/sobjects/{Object}/{id}?fields=StageName,AccountId
PATCH  {instanceUrl}/services/data/v{apiVersion}/sobjects/{Object}/{id}       body: { "StageName": "Closed Won" }
DELETE {instanceUrl}/services/data/v{apiVersion}/composite/sobjects?ids={id1},{id2}&allOrNone=false
GET    {instanceUrl}/services/data/v{apiVersion}/query?q={url-encoded SOQL}
Header: Authorization: Bearer {accessToken}
```

- Use the org's API version (`sf org display` returns `apiVersion`). Don't hardcode an old version.
- The composite delete accepts many IDs per call (up to 200). **Delete children before parents** where cascade
  doesn't apply, or reverse the creation order.
- **Unique names**: add a run-specific suffix (`Date.now().toString(36)`), so parallel runs and lookups never collide,
  and so a cleanup sweep can find leftovers (`WHERE Name LIKE 'ACME Test %' AND CreatedDate < YESTERDAY`).
- **Always clean up in teardown** (fixture teardown / `@AfterEach`), and register records created through the UI too.
  Add a nightly sweep job for leftovers from crashed runs.
- Validation rules, required fields, duplicate rules, and flows apply to API inserts too. Build test data that satisfies
  them, or the setup fails in confusing ways.
- For bulk or related data sets, `sf data import tree --plan data/plan.json --target-org e2e` loads JSON trees in scratch
  orgs and sandboxes.

## 8. Scratch orgs for E2E

```bash
sf org create scratch --definition-file config/project-scratch-def.json --alias e2e \
  --duration-days 1 --target-dev-hub DevHub --wait 15
sf project deploy start --target-org e2e
sf org assign permset --name Sales_Core --target-org e2e
sf data import tree --plan data/plan.json --target-org e2e
# … run tests …
sf org delete scratch --target-org e2e --no-prompt
```

- Scratch orgs give each pipeline run a clean, known org. They're ideal for PR checks. Sandboxes suit regression on
  realistic configuration and data.
- Scratch org creation takes minutes and counts against Dev Hub limits. Reuse one scratch org per pipeline run, not
  per test.
- Features and settings come from the scratch definition file. Missing features (for example Person Accounts or
  Knowledge) cause UI differences. Mirror production settings as closely as possible.
