import { test as base, expect } from '@playwright/test';
import { execSync } from 'node:child_process';

export interface SalesforceSession {
  instanceUrl: string;
  accessToken: string;
  apiVersion: string;
}

/**
 * Session from env (CI) or from the sf CLI (local / CI after `sf org login jwt`).
 * Env: SF_INSTANCE_URL + SF_ACCESS_TOKEN + SF_API_VERSION, or SF_TARGET_ORG (alias/username known to the sf CLI).
 * Never log the returned token.
 */
export function getSession(): SalesforceSession {
  const { SF_INSTANCE_URL, SF_ACCESS_TOKEN, SF_API_VERSION, SF_TARGET_ORG } = process.env;
  if (SF_INSTANCE_URL && SF_ACCESS_TOKEN && SF_API_VERSION) {
    return { instanceUrl: SF_INSTANCE_URL, accessToken: SF_ACCESS_TOKEN, apiVersion: SF_API_VERSION };
  }
  if (!SF_TARGET_ORG) {
    throw new Error('Set SF_TARGET_ORG (sf CLI alias) or SF_INSTANCE_URL + SF_ACCESS_TOKEN + SF_API_VERSION.');
  }
  const out = execSync(`sf org display --target-org ${SF_TARGET_ORG} --json`, { stdio: ['ignore', 'pipe', 'ignore'] });
  const r = JSON.parse(out.toString()).result;
  return { instanceUrl: r.instanceUrl, accessToken: r.accessToken, apiVersion: r.apiVersion };
}

/** Minimal REST client for test setup, assertions and cleanup. */
export class SalesforceApi {
  private created: Array<{ object: string; id: string }> = [];

  constructor(private readonly s: SalesforceSession) {}

  static fromEnv(): SalesforceApi {
    return new SalesforceApi(getSession());
  }

  private url(path: string): string {
    return `${this.s.instanceUrl}/services/data/v${this.s.apiVersion}${path}`;
  }

  private async call(method: string, path: string, body?: unknown): Promise<any> {
    const res = await fetch(this.url(path), {
      method,
      headers: { Authorization: `Bearer ${this.s.accessToken}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text}`);
    return text ? JSON.parse(text) : undefined;
  }

  /** Creates a record and registers it for cleanup. */
  async create(object: string, fields: Record<string, unknown>): Promise<string> {
    const { id } = await this.call('POST', `/sobjects/${object}`, fields);
    this.track(id, object);
    return id;
  }

  /** Register a record created another way (e.g. through the UI under test) for cleanup. */
  track(id: string, object = 'unknown'): void {
    this.created.push({ object, id });
  }

  async get(object: string, id: string, fields: string[]): Promise<Record<string, any>> {
    return this.call('GET', `/sobjects/${object}/${id}?fields=${fields.join(',')}`);
  }

  async query<T = Record<string, any>>(soql: string): Promise<T[]> {
    const r = await this.call('GET', `/query?q=${encodeURIComponent(soql)}`);
    return r.records as T[];
  }

  /** Deletes tracked records newest-first (children before parents), 200 IDs per call. */
  async cleanup(): Promise<void> {
    const ids = this.created.map((c) => c.id).reverse();
    this.created = [];
    for (let i = 0; i < ids.length; i += 200) {
      const batch = ids.slice(i, i + 200);
      const results: Array<{ id: string; success: boolean; errors: unknown[] }> = await this.call(
        'DELETE',
        `/composite/sobjects?ids=${batch.join(',')}&allOrNone=false`,
      );
      const failed = results.filter((r) => !r.success);
      if (failed.length) console.warn(`Cleanup: ${failed.length} record(s) not deleted`, failed);
    }
  }
}

/** `sf` fixture: API client sharing the org session; cleans up after every test, pass or fail. */
export const test = base.extend<{ sf: SalesforceApi }>({
  sf: async ({}, use) => {
    const sf = SalesforceApi.fromEnv();
    await use(sf);
    await sf.cleanup();
  },
});

export { expect };

/** Unique, searchable suffix for test data names (parallel-safe, sweepable). */
export const uniqueSuffix = (): string => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
