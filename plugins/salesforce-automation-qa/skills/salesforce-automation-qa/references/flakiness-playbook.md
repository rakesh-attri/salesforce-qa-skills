# Flakiness Playbook for Salesforce UI Tests

Use this file to diagnose a flaky or CI-only failure. For each failure: identify the cause from the table, apply the
fix, then prove it by running the test 10–20 times (`npx playwright test --repeat-each=20`, or a loop / JUnit
`@RepeatedTest`). A retry that passes doesn't fix flakiness. It hides it.

## Causes and fixes

| # | Symptom | Likely cause | Fix |
|---|---|---|---|
| 1 | "Element not found" on one run, fine on the next | Auto-generated ID (`#input-123`) or index-based locator | Role/label/text/`data-*` locator scoped to its container (`locator-strategy.md`) |
| 2 | Works locally, times out in CI | Fixed `sleep` sized for a fast laptop. CI is slower | Replace sleeps with condition waits: spinner hidden, URL pattern, element visible |
| 3 | Click lands on the wrong thing, or "element click intercepted" | Spinner, toast, or modal backdrop covering the target | Wait for the blocker to disappear (`waitForIdle`). Close or await toasts. Never force-click |
| 4 | `StaleElementReferenceException` (Selenium) | Lightning re-rendered the component after you cached the element | Keep `By` locators and re-find. Wait for re-render to finish. No PageFactory proxies held across actions |
| 5 | Strict mode violation / matched 2 elements (Playwright) | Same label in a hidden console tab, the highlights panel, or the modal and the page | Scope to the active modal / tab panel / record form |
| 6 | Picklist or lookup selects nothing or the wrong value | Typed before options loaded, pressed Enter early, ambiguous search term | Wait for the specific `option` to be visible, then click it. Use unique test-data names |
| 7 | Save "succeeds" but the assertion fails | Assertion ran before the save round trip finished | Wait for modal hidden + record URL + toast, then assert. Assert via API for the persisted value |
| 8 | Test fails only when run with others | Shared data, or order dependency (test B relies on A's record) | Each test creates its own data via API with a unique suffix, and cleans up in teardown |
| 9 | Fails after a Salesforce release | Locator depended on internal markup (classes, tag nesting, shadow structure) | Move to accessible locators. Centralize component helpers in base page objects. Run the suite on the preview sandbox before each release |
| 10 | Action button missing | Viewport width pushed it into "Show more actions" | Fix the viewport size in config. The page object handles the overflow menu |
| 11 | Login fails intermittently | UI login with MFA/verification, or an expired stored session | Session-based login via sf CLI + frontdoor each run. Regenerate storageState per run |
| 12 | Date/number fields wrong in CI | Different locale/time zone between local and CI user or browser | Set the test user's locale/time zone explicitly. Set the browser `locale`/`timezoneId`. Build dates in the expected format |
| 13 | Random failures on record creation | Validation, duplicate, or assignment rules, or flows racing with test data | Build valid data. Make names unique. Wait for flow-updated fields with polling assertions (via API) instead of reading immediately |
| 14 | Console tests leak state | Workspace tabs stay open between tests | Close tabs in teardown, or start each test from a fresh context or storageState |
| 15 | Parallel runs collide | Same records/users edited by several workers | Unique data per worker. Separate users per worker for user-level settings. Limit workers against API limits |
| 17 | Lookup can't find a record the test just created via API | Search indexing lag for brand-new records | Retry the search (re-type) until the option appears, with a bounded timeout (`selectLookup` in the base page) |
| 18 | Test waits forever for the new record's URL | Saving from a related list or quick action stays on the parent record | Don't assume navigation. Find the new record via API by its unique name, then assert and track it for cleanup |
| 19 | Save hangs until timeout | A validation error or required field kept the modal open | Race "modal hidden" against "error visible", and fail immediately with the error text |
| 20 | Picklist picks a value from the wrong field | Option searched page-wide while another dropdown is open | Scope options to the combobox's own listbox (`aria-controls`, read at runtime) |
| 16 | Toast assertion flaky | Toast disappears quickly, or text differs | Assert on a stable fragment immediately after the action. Make record state the primary assertion |

## Diagnosing workflow

1. **Get evidence**: Playwright trace (`trace: 'retain-on-failure'`), screenshots, video, and console/network logs.
   For Selenium, take a screenshot and page source on failure, plus browser logs.
2. **Find the first divergence**: in the trace, compare a failing run with a passing run step by step.
3. **Classify** using the table above. Often several causes combine (sleep + generated ID).
4. **Fix the cause, not the symptom**. No added sleeps, retries, or `force: true`.
5. **Prove it**: repeat 10–20×, locally with CI-like throttling (`--workers=1`, headless) and in CI.

## Before / after examples

```ts
// BEFORE (flaky): sleep + generated ID + Enter in lookup
await page.waitForTimeout(5000);
await page.locator('#input-312').fill('ACME');
await page.keyboard.press('Enter');
await page.click('text=Save');
// AFTER
const modal = page.getByRole('dialog', { name: /New Opportunity/ });
await modal.getByRole('combobox', { name: 'Account Name' }).fill(accountName);   // unique test name
await page.getByRole('option', { name: new RegExp(accountName) }).click();
await modal.getByRole('button', { name: 'Save', exact: true }).click();
await expect(modal).toBeHidden();
```

```java
// BEFORE (flaky)
Thread.sleep(8000);
driver.findElement(By.xpath("/html/body/div[4]/div[1]/section/div/div[2]/div/button[2]")).click();
// AFTER
waitForSpinnersGone();
WebElement modal = visible(By.cssSelector("[role='dialog']"));
modal.findElement(By.xpath(".//button[normalize-space()='Save']")).click();
wait.until(ExpectedConditions.invisibilityOfElementLocated(By.cssSelector("[role='dialog']")));
```

## Prevent it

- Use a lint/grep CI step that rejects `waitForTimeout`, `Thread.sleep`, and `#input-\d+`-style selectors in test code.
- Quarantine known-flaky tests with an owner and a deadline instead of letting them erode trust in the suite.
- Track the flaky rate per test over time, from CI JUnit/HTML reports.
