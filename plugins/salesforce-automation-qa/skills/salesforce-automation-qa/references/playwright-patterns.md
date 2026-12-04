# Playwright (TypeScript) Patterns for Lightning

Starter files: `assets/playwright/` (LightningPage.ts, RecordPage.ts, fixtures.ts, auth.setup.ts, playwright.config.ts).

## Contents
1. [Project layout](#1-project-layout)
2. [Config essentials](#2-config-essentials)
3. [Page objects for Lightning](#3-page-objects-for-lightning)
4. [Waiting correctly](#4-waiting-correctly)
5. [Navigation by URL](#5-navigation-by-url)
6. [Fixtures: API client and cleanup](#6-fixtures-api-client-and-cleanup)
7. [A complete test](#7-a-complete-test)
8. [Debugging](#8-debugging)

---

## 1. Project layout

```
tests/
  auth.setup.ts            # logs in once via frontdoor, saves storageState
  opportunity.spec.ts
pages/
  LightningPage.ts         # base: goto, waitForIdle, toast, field helpers
  RecordPage.ts            # generic record page (new / edit / save / read field)
  OpportunityPage.ts       # object-specific extras
support/
  fixtures.ts              # `sf` API client + created-record cleanup
  salesforceApi.ts         # tiny REST helper (optional; can live in fixtures)
playwright.config.ts
.auth/                     # storageState files (gitignored)
```

## 2. Config essentials

```ts
// playwright.config.ts (see assets/playwright/playwright.config.ts)
export default defineConfig({
  testDir: './tests',
  timeout: 90_000,                       // Lightning pages are heavy; per-test timeout, not sleeps
  expect: { timeout: 15_000 },           // web-first assertions retry up to this
  retries: process.env.CI ? 1 : 0,       // a retry is a signal to investigate, not a fix
  use: {
    baseURL: process.env.SF_INSTANCE_URL, // e.g. https://mydomain--uat.sandbox.my.salesforce.com
    viewport: { width: 1600, height: 1000 },  // fixed width keeps action buttons out of overflow menus
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    testIdAttribute: 'data-id',          // if your LWCs use data-id
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    { name: 'chromium', use: { ...devices['Desktop Chrome'], storageState: '.auth/user.json' }, dependencies: ['setup'] },
  ],
});
```

Navigation to the Lightning domain may redirect from `*.my.salesforce.com` to `*.lightning.force.com`. Use the instance
URL as `baseURL` for frontdoor, then let navigation follow redirects. Relative `/lightning/...` paths work after login.

## 3. Page objects for Lightning

Model **pages and reusable Lightning components**, and expose business-level methods:

```ts
export class RecordPage extends LightningPage {
  constructor(page: Page, private objectApiName: string) { super(page); }

  async openNew(recordTypeId?: string) {
    const q = recordTypeId ? `?recordTypeId=${recordTypeId}` : '';
    await this.goto(`/lightning/o/${this.objectApiName}/new${q}`);
    await expect(this.modal()).toBeVisible();
  }

  async open(recordId: string) {
    await this.goto(`/lightning/r/${this.objectApiName}/${recordId}/view`);
  }

  async save(): Promise<string> {
    await this.modal().getByRole('button', { name: 'Save', exact: true }).click();
    await expect(this.modal()).toBeHidden();
    await this.page.waitForURL(new RegExp(`/lightning/r/${this.objectApiName}/[a-zA-Z0-9]{15,18}/view`));
    return this.recordIdFromUrl();
  }
}
```

Guidelines:
- Locators live in page objects. Tests call `opp.fillName('…')`, not `page.getByLabel(…)`.
- Component helpers (`setCombobox(label, value)`, `selectLookup(label, search)`) live in the base class, so every page
  reuses one tested implementation.
- Keep **assertions in tests**. Page objects may contain *waits* that belong to the action, such as "Save closes the modal".
- Return useful values, such as `save()` returning the new record ID for cleanup and API assertions.

## 4. Waiting correctly

Playwright auto-waits for actionability on clicks and fills, and `expect(locator)` retries. Lightning adds its own async
behaviour on top: spinners, deferred component rendering, and client-side navigation. Wait for **conditions**:

| Situation | Wait for |
|---|---|
| Page/record loaded | A heading or field that only exists when loaded: `await expect(page.getByRole('heading', { name: recordName })).toBeVisible()` |
| Spinner | `await expect(page.locator('lightning-spinner, .slds-spinner_container').first()).toBeHidden()`. Implement it once in `waitForIdle()`. Spinners can appear late, so check after the action, not before |
| Save completed | Modal hidden + URL matches the record pattern + (optionally) toast visible |
| Data from the server | `await page.waitForResponse(r => r.url().includes('/aura') && r.ok())` only if no UI signal exists. Aura endpoints are internal, so prefer UI signals |
| Picklist/lookup options | `await expect(page.getByRole('option', { name })).toBeVisible()` before clicking |

Avoid:
- `page.waitForTimeout(…)`, which only makes the test slow and still flaky.
- `waitForLoadState('networkidle')` as the main signal. Lightning keeps background connections open, so it can time out or
  pass too early. Use element/URL conditions instead.
- `{ force: true }` clicks to "fix" interception. Find what's covering the element (spinner, toast, modal) and wait for it.

## 5. Navigation by URL

| Target | Path |
|---|---|
| Record view | `/lightning/r/{Object}/{recordId}/view` |
| Record edit | `/lightning/r/{Object}/{recordId}/edit` |
| New record (record type) | `/lightning/o/{Object}/new?recordTypeId={id}` |
| List view | `/lightning/o/{Object}/list?filterName={ListViewApiName or Id}` |
| Related list | `/lightning/r/{Object}/{recordId}/related/{RelationshipName}/view` |
| Custom tab / app page | `/lightning/n/{TabApiName}` |
| Setup page | `/lightning/setup/{SetupNode}/home` |

After `goto`, wait for a page-specific element. Lightning is a single-page app, and the `load` event isn't "ready".

## 6. Fixtures: API client and cleanup

Use the **same session** as the browser to call the REST API for setup, cleanup, and assertions (see
`auth-and-test-data.md`). The fixture tracks created IDs and deletes them after each test, **even if the test fails**:

```ts
// support/fixtures.ts (abridged; full version in assets/playwright/fixtures.ts)
export const test = base.extend<{ sf: SalesforceApi }>({
  sf: async ({}, use) => {
    const sf = await SalesforceApi.fromEnv();     // instance URL + access token from env / sf CLI
    await use(sf);
    await sf.cleanup();                           // deletes everything created via sf.create() or sf.track()
  },
});
```

Records created **through the UI** (the thing under test) must be registered for cleanup too: `sf.track(newId)`
right after `save()` returns the ID.

**When save doesn't navigate**: from a related list's New button or a quick action, Lightning may stay on the
parent record. `save()` then returns `undefined`. Find the new record via the API using the unique name you typed,
then track it:

```ts
const soql = `SELECT Id, StageName FROM Opportunity WHERE Name = '${oppName}'`;
let rows: Array<{ Id: string; StageName: string }> = [];
await expect.poll(async () => (rows = await sf.query(soql)).length, { timeout: 20_000 }).toBe(1);
sf.track(rows[0].Id, 'Opportunity');
expect(rows[0].StageName).toBe('Qualification');
```

Escape quotes in names you put into SOQL, or use names without quotes. Deleting a parent Account cascades to its
Opportunities, but track the child anyway, so cleanup doesn't depend on that.

**Version notes**: `locator.filter({ visible: true })` (used in the base page's spinner wait) needs Playwright ≥ 1.51.
State such requirements in your answer.

## 7. A complete test

```ts
import { test, expect } from '../support/fixtures';
import { RecordPage } from '../pages/RecordPage';

test('Sales rep creates an opportunity on an account', async ({ page, sf }) => {
  const suffix = Date.now().toString(36);
  const accountName = `ACME Test ${suffix}`;
  const accountId = await sf.create('Account', { Name: accountName });     // API setup

  const opp = new RecordPage(page, 'Opportunity');
  await opp.openNew();
  await opp.fillText('Opportunity Name', `ACME - 100 seats ${suffix}`);
  await opp.selectLookup('Account Name', accountName);
  await opp.setCombobox('Stage', 'Prospecting');
  await opp.fillText('Close Date', '12/31/2027');                          // locale-dependent format: confirm
  const oppId = await opp.save();          // opened via /lightning/o/Opportunity/new, so Lightning navigates to the new record
  if (!oppId) throw new Error('Expected navigation to the new Opportunity');
  sf.track(oppId, 'Opportunity');

  await expect(page.getByText(/was created/)).toBeVisible();              // toast fragment
  const saved = await sf.get('Opportunity', oppId, ['StageName', 'AccountId']);
  expect(saved.StageName).toBe('Prospecting');
  expect(saved.AccountId).toBe(accountId);
});
```

## 8. Debugging

- `npx playwright codegen <url> --load-storage=.auth/user.json` shows the locators Playwright would pick on a logged-in page.
- Use `npx playwright test --debug`, the trace viewer (`npx playwright show-trace`), and `PWDEBUG=1`.
- If a locator matches several elements (strict mode violation), **scope it**. Don't add `.first()` blindly.
