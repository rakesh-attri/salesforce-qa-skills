import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Base page object for Salesforce Lightning.
 * Holds the component helpers every page reuses, so locator strategy lives in one place.
 * Labels passed in are the field labels shown to the test user (confirm them in your org/language).
 */
export class LightningPage {
  constructor(protected readonly page: Page) {}

  /** Navigate by URL (relative to baseURL) and wait until Lightning has settled. */
  async goto(path: string): Promise<void> {
    await this.page.goto(path);
    await this.waitForIdle();
  }

  /**
   * Waits for Lightning spinners to disappear. Spinners can appear late, so call this after actions too.
   * Requires Playwright >= 1.51 (locator.filter({ visible })). On older versions use:
   *   await expect(this.page.locator('lightning-spinner:visible, .slds-spinner_container:visible')).toHaveCount(0)
   */
  async waitForIdle(timeout = 30_000): Promise<void> {
    const spinner = this.page.locator('lightning-spinner, .slds-spinner_container');
    // Only wait if one is (or becomes) visible; don't fail when no spinner ever shows.
    await expect(spinner.filter({ visible: true })).toHaveCount(0, { timeout });
  }

  /** The active modal dialog (record create/edit, confirmations). */
  modal(name?: string | RegExp): Locator {
    return name ? this.page.getByRole('dialog', { name }) : this.page.getByRole('dialog');
  }

  /** Scope for field interactions: the open modal if any, otherwise the page. */
  protected async formScope(): Promise<Locator | Page> {
    const dialog = this.modal();
    return (await dialog.count()) > 0 && (await dialog.first().isVisible()) ? dialog.first() : this.page;
  }

  async fillText(label: string, value: string): Promise<void> {
    const scope = await this.formScope();
    const input = scope.getByLabel(label, { exact: true });
    await input.fill(value);
    await expect(input).toHaveValue(value);
  }

  async setCheckbox(label: string, checked: boolean): Promise<void> {
    const scope = await this.formScope();
    await scope.getByRole('checkbox', { name: label }).setChecked(checked);
  }

  /**
   * Combobox by field label. Newer releases may append the current value to the accessible name
   * ("Stage, --None--"), so match the label as a prefix rather than exactly.
   */
  protected combobox(scope: Locator | Page, label: string): Locator {
    return scope.getByRole('combobox', { name: new RegExp(`^${escapeRegExp(label)}(\\b|,|$)`) }).first();
  }

  /** The listbox this combobox controls (aria-controls is read live at runtime, never hardcoded). */
  protected async listboxFor(combobox: Locator): Promise<Locator> {
    const id = await combobox.getAttribute('aria-controls');
    return id ? this.page.locator(`[id="${id}"]`) : this.page.getByRole('listbox').last();
  }

  /** lightning-combobox / picklist: open, wait for the option in *its* listbox, select, verify. */
  async setCombobox(label: string, value: string): Promise<void> {
    const scope = await this.formScope();
    const combobox = this.combobox(scope, label);
    await combobox.click();
    const option = (await this.listboxFor(combobox)).getByRole('option', { name: value, exact: true });
    await expect(option).toBeVisible();
    await option.click();
    await expect(combobox).toContainText(value);
  }

  /**
   * Lookup / record picker: type a unique search term, wait for the matching result, pick it, verify the selection.
   * Records created seconds ago (via API) may not be searchable yet, so the search is retried until the option appears.
   */
  async selectLookup(label: string, recordName: string, timeout = 30_000): Promise<void> {
    const scope = await this.formScope();
    const search = this.combobox(scope, label);
    const optionName = new RegExp(escapeRegExp(recordName));
    await expect(async () => {
      await search.fill('');
      await search.fill(recordName);
      const listbox = await this.listboxFor(search);
      await expect(listbox.getByRole('option', { name: optionName }).first()).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout });
    await (await this.listboxFor(search)).getByRole('option', { name: optionName }).first().click();
    await expect(scope.getByText(recordName, { exact: false }).first()).toBeVisible(); // selected pill/value
  }

  /** Toast assertion on a stable fragment; exact wording varies by release/language. */
  async expectToast(fragment: string | RegExp): Promise<void> {
    await expect(this.page.getByText(fragment).first()).toBeVisible();
  }

  /** Record ID from a Lightning record URL (/lightning/r/<Object>/<Id>/view). */
  recordIdFromUrl(): string {
    const match = this.page.url().match(/\/lightning\/r\/[^/]+\/([a-zA-Z0-9]{15,18})\//);
    if (!match) throw new Error(`Not on a record page: ${this.page.url()}`);
    return match[1];
  }
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
