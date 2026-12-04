import { test as setup, expect } from '@playwright/test';
import { getSession } from '../support/fixtures';

const STATE = process.env.SF_STORAGE_STATE ?? '.auth/user.json';

/** Logs in once via frontdoor.jsp with an sf CLI access token and saves the session for all tests. */
setup('authenticate', async ({ page }) => {
  const { instanceUrl, accessToken } = getSession();
  const retURL = encodeURIComponent('/lightning/page/home');
  // The URL contains a session id: never log it.
  await page.goto(`${instanceUrl}/secur/frontdoor.jsp?sid=${accessToken}&retURL=${retURL}`);
  // Wait for a Lightning-only element, not the load event. Label may differ by language: confirm in your org.
  await expect(page.getByRole('button', { name: /App Launcher/ })).toBeVisible({ timeout: 60_000 });
  await page.context().storageState({ path: STATE });
});
