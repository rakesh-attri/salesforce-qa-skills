# Locator Strategy for Salesforce Lightning

## Contents
1. [Priority order and why](#1-priority-order-and-why)
2. [Shadow DOM, LWC and Aura](#2-shadow-dom-lwc-and-aura)
3. [Scoping: find the container first](#3-scoping-find-the-container-first)
4. [Component recipes (good vs bad)](#4-component-recipes-good-vs-bad)
5. [What never to use](#5-what-never-to-use)
6. [When nothing accessible exists](#6-when-nothing-accessible-exists)

---

## 1. Priority order and why

| Priority | Locator | Why |
|---|---|---|
| 1 | **Role + accessible name**: `getByRole('button', { name: 'Save' })` | Lightning base components ship with accessibility semantics. This is what users and screen readers see, and it survives markup changes |
| 2 | **Label**: `getByLabel('Opportunity Name')` | lightning-input and record form fields associate labels with inputs |
| 3 | **Visible text**: `getByText('Closed Won', { exact: true })` | Good for options, tabs, toasts, and headings. Scope it, because text repeats |
| 4 | **Stable attributes**: `data-*` attributes your team adds to custom LWCs (`data-id="submit-claim"`), field API names exposed in the DOM where present (for example `[data-target-selection-name="sfdc:RecordField.Opportunity.StageName"]` on record pages; confirm it exists in your org and release), `name` attributes on custom inputs | Survive label translations and copy changes. You control `data-*` in your own LWCs |
| 5 | **Stable structural CSS**: component tag names scoped to a container (`lightning-datatable`, `records-record-layout-item`) | Last resort. Tag names change less than classes, but they're internal and can change between releases |

Labels and text depend on the user's language. If the suite runs in several languages, prefer `data-*` attributes and
API-name-based attributes, or parameterize labels.

## 2. Shadow DOM, LWC and Aura

- **LWC** components use shadow DOM. Lightning Experience has historically used LWC's *synthetic* shadow
  (a polyfill), and Salesforce has been moving components toward *native* shadow DOM. **Which one a component uses can
  vary by component and release**, so write locators that work either way. Don't depend on piercing tricks that
  only work with one.
- **Aura** components (older Lightning pages, many standard record page parts, Service Console chrome) don't use
  shadow DOM. Their markup relies on generated IDs and classes. Prefer role, label, and text here too.
- **Playwright** CSS and role/text/label locators **pierce open shadow roots automatically**. XPath does **not**
  pierce shadow roots, which is one more reason to avoid XPath.
- **Selenium (Java)**: `driver.findElement` doesn't enter a native shadow root. Use `getShadowRoot()` (Selenium 4+)
  on the host element, then search inside it with **CSS selectors only**. XPath isn't supported inside a shadow root
  in Chromium-based drivers. Chain host → shadow root → element for nested components. Under synthetic shadow, some
  elements may be reachable without `getShadowRoot()`. Don't rely on that, and wrap shadow traversal in a helper so you
  can change it in one place.

```java
// Selenium 4: element inside a native shadow root of a custom LWC
WebElement host = driver.findElement(By.cssSelector("c-claim-form"));
SearchContext root = host.getShadowRoot();
WebElement submit = root.findElement(By.cssSelector("lightning-button[data-id='submit'] button"));
```

## 3. Scoping: find the container first

Lightning pages often render **the same label twice**: the record page and a modal, a hidden tab in the console, or
the highlights panel and the details tab. Always scope locators to the active container:

```ts
const modal = page.getByRole('dialog', { name: /New Opportunity/ });
await modal.getByLabel('Opportunity Name').fill('ACME - 100 seats');
await modal.getByRole('button', { name: 'Save', exact: true }).click();
```

In the Service Console, scope to the active workspace tab panel. Hidden tabs keep their DOM, so an unscoped locator
can match an invisible duplicate.

## 4. Component recipes (good vs bad)

The DOM details below describe typical current behaviour. Verify against your org with Playwright's codegen / inspector
or browser devtools, because markup changes between releases.

### lightning-input (text, number, date, checkbox)

```ts
// GOOD
await form.getByLabel('Amount').fill('50000');
await form.getByRole('checkbox', { name: 'Private' }).check();
// BAD
await page.locator('#input-217').fill('50000');                       // generated ID changes each load
await page.locator('//div[3]/div/div[2]/input').fill('50000');        // absolute XPath, breaks on layout change
```

Date inputs: fill the text input in the format the user's locale expects, or use the field's API via data setup when
the date isn't what's under test.

### lightning-combobox / picklist

Renders a button with `role="combobox"` labelled by the field label, and a listbox of `role="option"` items.

```ts
// GOOD
await form.getByRole('combobox', { name: 'Stage' }).click();
await page.getByRole('option', { name: 'Prospecting', exact: true }).click();
await expect(form.getByRole('combobox', { name: 'Stage' })).toHaveText(/Prospecting/);
// BAD
await page.locator('lightning-base-combobox-item:nth-child(3)').click();   // position changes when values are added
await page.selectOption('select', 'Prospecting');                          // it's not a native <select>
```

Scope the options to **this** combobox's listbox: read its `aria-controls` attribute at runtime and search inside
that element. A page-wide `getByRole('option')` can match another open dropdown. The combobox's accessible name may
include the current value in newer releases ("Stage, --None--"), so match the label as a prefix, for example
`{ name: /^Stage\b/ }`, rather than exactly.

Selenium: click the combobox found via its label (XPath over `label` text is acceptable here when CSS can't express it, or
use `aria-label`), then click `[role='option'][data-value='Prospecting']` if `data-value` is present, or the option by text.

### Lookup (record picker)

Typically a combobox/search input. Type, wait for the result option, then pick it. Never press Enter blindly.

```ts
// GOOD
const lookup = form.getByRole('combobox', { name: 'Account Name' });
await lookup.fill('ACME Test');
await page.getByRole('option', { name: /ACME Test/ }).first().click();
await expect(form.getByText('ACME Test')).toBeVisible();      // pill/selected value shown
// BAD
await lookup.fill('ACME Test'); await page.keyboard.press('Enter');      // races the search results
```

Give lookup targets **unique names** created by your test data, such as `ACME Test 7f3a`, so search results are
unambiguous.

### lightning-datatable / list views

Renders a grid (`role="grid"`) with `row`, `rowheader`, and `gridcell` roles. The row header is often the record name link.

```ts
// GOOD
const table = page.getByRole('grid');
const row = table.getByRole('row').filter({ hasText: 'ACME Test 7f3a' });
await expect(row.getByRole('gridcell').filter({ hasText: 'Prospecting' })).toBeVisible();
await row.getByRole('button', { name: /Show actions/ }).click();
await page.getByRole('menuitem', { name: 'Edit' }).click();
// BAD
await page.locator('tr:nth-child(2) td:nth-child(4)').click();    // order depends on sort and data
```

Datatables may virtualize long lists. Filter or search to bring the row into view rather than scrolling by pixel.

### Modal

```ts
const modal = page.getByRole('dialog');                 // add { name: /New Case/ } when several can exist
await expect(modal).toBeVisible();
// …interact inside modal…
await modal.getByRole('button', { name: 'Save', exact: true }).click();
await expect(modal).toBeHidden();
```

Note `exact: true`. Record modals often have both "Save" and "Save & New".

### Toast

Toasts are transient and announced to assistive technology. Assert quickly and loosely:

```ts
await expect(page.getByText(/was (created|saved)/)).toBeVisible();   // match the meaningful part
```

Exact toast wording (`Opportunity "X" was created.`) and its role/container can change by release and language.
Match on a stable fragment, and prefer asserting the **record state** (URL contains the new ID, field values) as the
primary check. Don't make the test depend on clicking the toast's link.

### Tabs (record page tabs, console tabs)

```ts
await page.getByRole('tab', { name: 'Related' }).click();
await expect(page.getByRole('tab', { name: 'Related' })).toHaveAttribute('aria-selected', 'true');
```

In the console, workspace and subtabs are also tabs. Scope to the correct tablist. Closing tabs between tests avoids
duplicates.

### Buttons and actions

Record page actions can overflow into a "Show more actions" menu depending on screen width:

```ts
const action = page.getByRole('button', { name: 'Clone', exact: true });
if (!(await action.isVisible())) {
  await page.getByRole('button', { name: /Show more actions/ }).click();
  await page.getByRole('menuitem', { name: 'Clone' }).click();
} else {
  await action.click();
}
```

Better: fix the viewport size in config, so the layout is deterministic.

## 5. What never to use

| Never | Why | Use instead |
|---|---|---|
| Auto-generated IDs (`#input-123`, `#combobox-button-45`, Aura `globalId`s like `12:1;a`) | Regenerated on every render | Role, label, `data-*` |
| Absolute XPath (`/html/body/div[4]/…`) | Breaks on any layout change, and can't enter shadow roots | Scoped role/label |
| SLDS utility classes alone (`.slds-button`, `.slds-truncate`) | Shared by hundreds of elements, and change with design updates | Role + name |
| `nth-child` / index for data rows or options | Order depends on data and sort | Filter by text |
| Text without scope in the console | Matches hidden tabs | Scope to the active tab panel or modal |

## 6. When nothing accessible exists

For custom LWCs you own, **add `data-id` (or `data-testid`) attributes** and ask the team to keep them stable. That's
cheaper than any locator workaround. In Playwright, `page.getByTestId()` uses `data-testid` by default, and you can set
`testIdAttribute` in config to use `data-id`. For managed-package or standard components without accessible names,
use the most stable attribute available, wrap it in one page-object method, and comment why.
