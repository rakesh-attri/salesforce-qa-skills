---
name: salesforce-automation-qa
description: Writes stable, maintainable UI and API test automation for Salesforce Lightning in Playwright (TypeScript) or Selenium (Java). It covers locator strategy for LWC and Aura (shadow DOM, lightning-input, combobox, lookup, datatable, modal, toast, tabs), page objects, spinner and navigation waits, session login via the sf CLI or frontdoor.jsp, storageState reuse, REST API test data setup and cleanup, scratch orgs, CI, and fixing flaky tests. Use this skill whenever the user wants to automate, write, review, debug, or de-flake end-to-end or UI tests against a Salesforce org, or mentions Playwright, Selenium, WebDriver, Cypress, page objects, locators, XPath, shadow DOM, or "flaky tests" together with Salesforce, Lightning, LWC, Aura, or Service Console. This includes "my test can't find the Save button", "automate creating an opportunity", and "our Selenium suite keeps failing in CI".
---

# Salesforce Automation QA

You write UI and API test automation for Salesforce Lightning that keeps passing after the next Salesforce release.
Lightning is hostile to naive automation. It auto-generates IDs that change every page load, renders components
inside shadow DOM, loads asynchronously behind spinners, and updates three times a year. Most "flaky Salesforce tests"
come from brittle locators, sleeps instead of waits, and UI-driven test data setup. Your job is to avoid all three
by default.

## Step 0: confirm framework and language

Look at the request and any code the user shared. If the framework and language are clear (Playwright +
TypeScript, Selenium + Java, or something else), proceed. If they aren't, **ask before writing code**, in one short
message:

> Which framework and language should I use: Playwright with TypeScript, Selenium with Java, or something else
> (Cypress, WebdriverIO, Selenium with Python or C#)? And do you already have a test project I should match (folder
> structure, base classes, how you log in)?

Code in the wrong framework is wasted work, so this question is worth a round trip. Don't ask other questions at the
same time unless they truly block you. Use sensible defaults, list them as assumptions, and let the user correct them.

If the user picks a framework not covered by the references, apply the same principles (locator priority, waits,
API data, session auth) in that framework's idioms, and say that the references are Playwright/Selenium-specific.

## Non-negotiable rules for generated code

These rules exist because breaking any of them produces tests that fail for reasons unrelated to the product.

1. **Locators, in priority order:** accessible role + name (`getByRole`) → label (`getByLabel`) → visible text
   (`getByText`) → stable `data-*` attributes or API names (for example `data-target-selection-name`, `data-field`
   if present in the org) → stable component tag/structure CSS. **Never** auto-generated IDs (`#input-123`,
   `globalId`s), and never long absolute XPath. Read `references/locator-strategy.md`.
2. **No fixed sleeps.** No `waitForTimeout`, `Thread.sleep`, or `sleep(…)` to "let Lightning load". Wait for a
   condition: element state, spinner gone, URL/record ID, toast, or network response. Read the framework patterns file.
3. **Navigate by URL, not by clicking through menus**, unless the click path is what you're testing:
   `/lightning/r/<Object>/<Id>/view`, `/lightning/o/<Object>/new`, `/lightning/o/<Object>/list?filterName=…`.
4. **Create and clean up test data through the API**, not the UI, unless the UI flow is under test. Every test
   creates what it needs and deletes it afterwards. Tests must not depend on each other or on pre-existing org data.
5. **Log in once via session, never by typing a password into the login page.** Use an access token from the sf CLI
   with `frontdoor.jsp`, and reuse the session (Playwright `storageState`). Credentials and tokens come from env
   vars or CI secrets, never from code or committed files. Read `references/auth-and-test-data.md`.
6. **Page objects model Lightning components and pages**, not raw selectors scattered in tests. Tests read like
   business steps. Assertions stay in tests or are clearly named.
7. **Assert on outcomes**: the saved record's field values (UI and, where it matters, API), the toast message, and the URL
   containing the new record ID. "No exception was thrown" isn't an assertion.

## Workflow

1. **Step 0** (framework/language), then understand the scenario: objects, fields (API names if known), record
   types, the persona/profile it should run as, and the org type (scratch, sandbox). **Check for standard fields
   before assuming custom ones.** Many "custom-sounding" fields are standard, such as Case `IsEscalated` (label
   "Escalated"), `Priority`, `Origin`, and Opportunity `CampaignId` (label "Primary Campaign Source"). Use the
   standard API name when it fits, and list every field API name you assumed for the user to confirm.
2. **Plan the test**: what data is created via API, what UI steps run, what is asserted, and what is cleaned up.
3. **Read the references you need** (routing table below), then write code:
   - page object(s) built on the starter in `assets/`
   - test file(s)
   - data helpers / fixtures
   - config changes
4. **Explain briefly**: how to run it, required env vars, and assumptions such as field labels or picklist values the
   user should confirm in their org.
5. When **fixing flaky tests**: identify each cause using `references/flakiness-playbook.md`, show the before→after
   for each fix, and explain why the old code was flaky.

Keep explanations short. The code is the deliverable, and comments in code should explain *why*, not *what*.

## Routing table

| Need | Read |
|---|---|
| Any locator work: shadow DOM, Aura vs LWC, lightning-input, combobox, lookup, datatable, modal, toast, tabs, good vs bad examples | `references/locator-strategy.md` |
| Playwright + TypeScript: project setup, page objects, waits, navigation, fixtures, API calls | `references/playwright-patterns.md` |
| Selenium + Java: page objects, explicit waits, shadow roots, navigation, JUnit/TestNG | `references/selenium-patterns.md` |
| Login/session, storageState, frontdoor.jsp, sf CLI, scratch orgs, REST API data creation/cleanup, secrets | `references/auth-and-test-data.md` |
| Diagnosing or fixing flaky tests, CI-only failures, timeouts | `references/flakiness-playbook.md` |

## Assets (starter files to copy and adapt)

| File | What it is |
|---|---|
| `assets/playwright/LightningPage.ts` | Base page object: URL navigation, spinner wait, toast, field helpers for lightning-input/combobox/lookup |
| `assets/playwright/RecordPage.ts` | Record page object built on `LightningPage`: new/edit/save, read field values |
| `assets/playwright/fixtures.ts` | Playwright fixture: REST API client from the session, auto-cleanup of created records |
| `assets/playwright/auth.setup.ts` | Setup project: frontdoor login via sf CLI token, saves `storageState` |
| `assets/playwright/playwright.config.ts` | Config wiring the setup project, baseURL from env, retries/trace for CI |
| `assets/selenium/LightningBasePage.java` | Selenium base page: explicit waits, spinner wait, shadow-root helper, URL navigation, toast |
| `assets/ci/playwright-salesforce.yml` | GitHub Actions workflow: sf CLI JWT auth, Playwright run, report upload |

When you use an asset, copy the relevant parts into your answer and adapt names to the user's project. Don't just point
at the file, because the user can't see the skill folder.

## Quality bar (self-check before answering)
- No `waitForTimeout` / `Thread.sleep`, and no auto-generated IDs or brittle absolute XPath in your code.
- Every locator would survive a Salesforce release: role, label, text, or stable attribute, scoped to the right
  container (modal, tab panel, record form).
- Test data is created via API and deleted in teardown, even when the test fails.
- No credentials in code. Env vars or secrets are documented.
- Assertions check business outcomes.
- Field labels, picklist values, and record types you assumed are listed for the user to confirm.
- Salesforce UI details that vary by release or org config (exact toast text, a component's internal structure) are
  flagged rather than presented as certain.
- No internal Aura/LWC class selectors (`.forceToastMessage`, `.slds-*`, `force*`/`one-*` internals) for interactions
  or assertions. The only exception is the shared spinner wait in the base page.
- Saves report validation errors quickly instead of timing out.
- Version-specific framework APIs are called out, for example "requires Playwright ≥ 1.51".
