import { defineConfig, devices } from '@playwright/test';

// baseURL: the org's instance URL (My Domain). Lightning may redirect to *.lightning.force.com; that's fine.
const baseURL = process.env.SF_INSTANCE_URL;

export default defineConfig({
  testDir: './tests',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : undefined, // keep modest: API limits + shared org
  retries: process.env.CI ? 1 : 0, // a retry that passes is still a flake to investigate
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }], ['junit', { outputFile: 'results/junit.xml' }]] : 'list',
  use: {
    baseURL,
    viewport: { width: 1600, height: 1000 }, // deterministic layout: fewer overflow menus
    locale: 'en-US', // match the test user's locale; dates/numbers depend on it
    timezoneId: 'America/Los_Angeles',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    testIdAttribute: 'data-id', // if your LWCs expose data-id
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 1000 }, storageState: '.auth/user.json' },
      dependencies: ['setup'],
    },
  ],
});
