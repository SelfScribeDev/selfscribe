import { defineConfig } from '@playwright/test';

// End-to-end tests in the installed Microsoft Edge (no browser download) against the built
// site served under a subpath, which also proves every URL is relative.
// `pnpm --filter site e2e` builds first; `-- --headed` to watch.
// SITE_PORT (or SELFSCRIBE_SITE_PORT) lets parallel checkouts run their own server (default 5192).
declare const process: { env: Record<string, string | undefined> };
const PORT = Number(process.env.SITE_PORT ?? process.env.SELFSCRIBE_SITE_PORT ?? 5192);
const BASE = '/sub/selfscribe/';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}${BASE}`,
    channel: 'msedge',
    viewport: { width: 1280, height: 800 },
    colorScheme: 'light',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `node scripts/preview.ts --port ${PORT} --base ${BASE}`,
    url: `http://localhost:${PORT}${BASE}`,
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
