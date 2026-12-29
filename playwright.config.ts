import { defineConfig } from 'playwright/test'

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/build.ts',
  fullyParallel: true,
  workers: 2,
  retries: 0,
  timeout: 20000,
  reporter: 'list',
  outputDir: '.web-quality/results',
  use: {
    baseURL: 'http://daed.test',
    serviceWorkers: 'block',
    actionTimeout: 6000,
    contextOptions: { reducedMotion: 'reduce' },
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
  ],
})
