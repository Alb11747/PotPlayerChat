import { defineConfig } from '@playwright/test'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { getBrowserTestEnv } from './env'

const repoRoot = resolve(__dirname, '../..')
const { tempRoot, port } = getBrowserTestEnv(repoRoot)

function hasSystemChrome(): boolean {
  if (process.platform === 'win32') {
    const roots = [
      process.env['PROGRAMFILES'],
      process.env['PROGRAMFILES(X86)'],
      process.env['LOCALAPPDATA']
    ].filter((dir): dir is string => Boolean(dir))
    return roots.some((dir) =>
      existsSync(join(dir, 'Google', 'Chrome', 'Application', 'chrome.exe'))
    )
  }
  if (process.platform === 'darwin') {
    return existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
  }
  for (const bin of ['google-chrome', 'google-chrome-stable']) {
    if (spawnSync('which', [bin], { stdio: 'ignore' }).status === 0) return true
  }
  return false
}

const explicitExecutable = process.env['PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH']
const useChromeChannel = !explicitExecutable && hasSystemChrome()

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  fullyParallel: false,
  workers: 1,
  outputDir: resolve(tempRoot, 'results'),
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    viewport: { width: 900, height: 850 },
    screenshot: 'only-on-failure',
    launchOptions: {
      // Keep native scrollbar hit targets available for the mouse-drag regression.
      ignoreDefaultArgs: ['--hide-scrollbars'],
      // Headless Chrome applies scrolls instantly by default. The app animates
      // keyboard and wheel scrolling, which is where scroll corrections show.
      args: ['--enable-smooth-scrolling'],
      ...(explicitExecutable ? { executablePath: explicitExecutable } : {})
    },
    ...(useChromeChannel ? { channel: 'chrome' } : {})
  },
  webServer: {
    timeout: 120000,
    cwd: repoRoot,
    // Measure the production renderer, excluding Svelte dev instrumentation and HMR startup.
    command:
      'pnpm exec vite build --config tests/browser/vite.config.ts && pnpm exec vite preview --config tests/browser/vite.config.ts',
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false
  }
})
