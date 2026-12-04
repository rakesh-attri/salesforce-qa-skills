import { expect, type Page } from '@playwright/test';
import { LightningPage } from './LightningPage';

/** Generic Lightning record page: create, open, edit, save, read a field. Extend per object for specifics. */
export class RecordPage extends LightningPage {
  constructor(page: Page, protected readonly objectApiName: string) {
    super(page);
  }

  async openNew(recordTypeId?: string): Promise<void> {
    const query = recordTypeId ? `?recordTypeId=${recordTypeId}` : '';
    await this.goto(`/lightning/o/${this.objectApiName}/new${query}`);
    await expect(this.modal()).toBeVisible();
  }

  async open(recordId: string): Promise<void> {
    await this.goto(`/lightning/r/${this.objectApiName}/${recordId}/view`);
  }

  async edit(): Promise<void> {
    await this.page.getByRole('button', { name: 'Edit', exact: true }).first().click();
    await expect(this.modal()).toBeVisible();
  }

  /**
   * Saves the open modal. Fails fast with the form's error text (validation rule, required field) instead of timing out.
   * Returns the new record ID if Lightning navigated to it, otherwise undefined: saving from a related list or a
   * quick action may stay on the parent record, so find the new record via the API instead (e.g. sf.query by unique name).
   */
  async save(): Promise<string | undefined> {
    const modal = this.modal();
    await modal.getByRole('button', { name: 'Save', exact: true }).click();
    const errors = modal.getByText(/review the errors|Complete this field|We hit a snag/i).first(); // wording varies: confirm
    // Whichever happens first: modal closes (saved) or an error appears (fail now, with the message).
    const outcome = await Promise.race([
      modal.waitFor({ state: 'hidden', timeout: 30_000 }).then(() => 'saved' as const).catch(() => 'timeout' as const),
      errors.waitFor({ state: 'visible', timeout: 30_000 }).then(() => 'error' as const).catch(() => 'timeout' as const),
    ]);
    if (outcome === 'error') throw new Error(`Save failed: ${(await modal.innerText()).slice(0, 500)}`);
    await expect(modal).toBeHidden(); // also covers the 'timeout' case with a clear assertion failure
    await this.waitForIdle();
    const onNewRecord = new RegExp(`/lightning/r/${this.objectApiName}/[a-zA-Z0-9]{15,18}/view`).test(this.page.url());
    return onNewRecord ? this.recordIdFromUrl() : undefined;
  }

  /** Error shown inside the modal after a failed save (validation rule, required field). */
  async expectSaveError(fragment: string | RegExp): Promise<void> {
    await expect(this.modal().getByText(fragment).first()).toBeVisible();
  }

  /**
   * Reads a field's displayed value on the record detail page.
   * Display markup differs between layouts and releases; for persisted values prefer the API (fixtures.ts `sf.get`).
   */
  async fieldText(label: string): Promise<string> {
    const item = this.page.locator('records-record-layout-item').filter({ hasText: label }).first();
    return (await item.innerText()).replace(label, '').trim();
  }
}
