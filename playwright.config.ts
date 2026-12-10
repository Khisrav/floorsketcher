import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/**
 * Browser choice: @playwright/test 1.65 expects Chromium build 1255, but this machine only has build 1234
 * in ~/.cache/ms-playwright (and downloading browsers is not allowed). The CDP protocol is compatible, so we
 * point Playwright at the installed chrome-headless-shell 1234 (falling back to chromium-1234, then system
 * Chrome via channel 'chrome'). Override with E2E_CHROMIUM=/path/to/chrome.
 */
const cache = process.env.PLAYWRIGHT_BROWSERS_PATH || join(homedir(), '.cache', 'ms-playwright')
const candidates = [
  process.env.E2E_CHROMIUM,
  join(cache, 'chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell'),
  join(cache, 'chromium-1234/chrome-linux64/chrome'),
].filter((p): p is string => !!p && existsSync(p))
const executablePath = candidates[0]

const PORT = 4179

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  outputDir: './test-results',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 5_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1440, height: 900 },
    serviceWorkers: 'block',
    acceptDownloads: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...(executablePath ? { launchOptions: { executablePath } } : { channel: 'chrome' }),
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  // Production snapshot in its own dir so concurrent source edits / HMR cannot disturb the run.
  webServer: {
    command: `npx vite build --outDir .e2e-dist --emptyOutDir && npx vite preview --outDir .e2e-dist --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 240_000,
    stdout: 'pipe',
  },
})
