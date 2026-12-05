// Fast local verification for changed files: diff check, Prettier, ESLint, affected typechecks,
// and related Vitest unit tests. Run via `pnpm run check:changed`.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const PRETTIER_EXTS = new Set([
  '.ts',
  '.mts',
  '.cts',
  '.js',
  '.mjs',
  '.cjs',
  '.svelte',
  '.json',
  '.css',
  '.html',
  '.yaml',
  '.yml',
  '.md'
])
const LINT_EXTS = new Set(['.ts', '.mts', '.cts', '.js', '.mjs', '.cjs', '.svelte'])
const NODE_TS_PREFIXES = ['scripts/', 'src/main/', 'src/core/', 'src/utils/', 'src/types/']
const WEB_TS_PREFIXES = ['src/renderer/', 'src/preload/', 'src/core/', 'src/utils/', 'src/types/']
const BROWSER_UI_PREFIXES = ['src/renderer/', 'tests/browser/']

function gitLines(args: string[]): string[] {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' })
  if (result.status !== 0) return []
  return result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}

function resolveBaseRef(): string | null {
  for (const candidate of ['origin/main', 'main']) {
    const check = spawnSync('git', ['rev-parse', '--verify', '--quiet', candidate], {
      cwd: root,
      stdio: 'ignore'
    })
    if (check.status === 0) {
      const mergeBase = gitLines(['merge-base', candidate, 'HEAD'])[0]
      if (mergeBase) return mergeBase
    }
  }
  return null
}

function collectChangedFiles(): string[] {
  const files = new Set<string>()
  const base = resolveBaseRef()
  if (base) {
    for (const file of gitLines(['diff', '--name-only', '--diff-filter=ACMR', base])) {
      files.add(file)
    }
  } else {
    for (const file of gitLines(['diff', '--name-only', '--diff-filter=ACMR', 'HEAD'])) {
      files.add(file)
    }
  }
  for (const file of gitLines(['diff', '--name-only', '--diff-filter=ACMR', '--cached'])) {
    files.add(file)
  }
  for (const file of gitLines(['ls-files', '--others', '--exclude-standard'])) {
    files.add(file)
  }
  return [...files].filter((file) => existsSync(join(root, file))).sort()
}

function runStep(label: string, command: string, args: string[]): void {
  console.log(`\n==> ${label}`)
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32'
  })
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

const changedFiles = collectChangedFiles()
if (changedFiles.length === 0) {
  console.log('No changed files detected.')
  process.exit(0)
}

console.log(`Checking ${changedFiles.length} changed file(s)...`)

// 1. Whitespace and conflict marker check
try {
  execFileSync('git', ['diff', '--check'], { cwd: root, stdio: 'inherit' })
  execFileSync('git', ['diff', '--cached', '--check'], { cwd: root, stdio: 'inherit' })
} catch {
  process.exit(1)
}

// 2. Prettier check on changed supported files
const prettierFiles = changedFiles.filter((file) => PRETTIER_EXTS.has(extname(file)))
if (prettierFiles.length > 0) {
  runStep('Prettier check', 'pnpm', [
    'exec',
    'prettier',
    '--plugin',
    'prettier-plugin-svelte',
    '--check',
    ...prettierFiles
  ])
}

// 3. ESLint on changed JS/TS/Svelte files
const lintFiles = changedFiles.filter((file) => LINT_EXTS.has(extname(file)))
if (lintFiles.length > 0) {
  runStep('ESLint', 'pnpm', ['exec', 'eslint', '--max-warnings=0', ...lintFiles])
}

// 4. Affected TypeScript and Svelte checks
const configChanged = changedFiles.some(
  (file) =>
    file === 'package.json' ||
    file === 'svelte.config.mjs' ||
    file === 'electron.vite.config.ts' ||
    file.startsWith('tsconfig')
)
const needsNodeTypecheck =
  configChanged ||
  changedFiles.some((file) => NODE_TS_PREFIXES.some((prefix) => file.startsWith(prefix)))
const needsWebTypecheck =
  configChanged ||
  changedFiles.some((file) => WEB_TS_PREFIXES.some((prefix) => file.startsWith(prefix)))

if (needsNodeTypecheck) {
  runStep('Typecheck (node)', 'pnpm', ['run', 'typecheck:node'])
}
if (needsWebTypecheck) {
  runStep('Typecheck (web)', 'pnpm', ['run', 'typecheck:web'])
  runStep('Svelte check', 'pnpm', ['run', 'svelte-check'])
}

// 5. Related Vitest unit tests
const srcCodeFiles = changedFiles.filter(
  (file) => file.startsWith('src/') && (file.endsWith('.ts') || file.endsWith('.svelte'))
)
if (srcCodeFiles.length > 0) {
  runStep('Related unit tests', 'pnpm', [
    'exec',
    'vitest',
    'related',
    '--run',
    '--passWithNoTests',
    ...srcCodeFiles
  ])
}

const touchedBrowserUi = changedFiles.some((file) =>
  BROWSER_UI_PREFIXES.some((prefix) => file.startsWith(prefix))
)
if (touchedBrowserUi) {
  console.log(
    '\nNote: renderer or browser-test files changed. Run `pnpm run test:browser` for Playwright coverage.'
  )
}

console.log('\ncheck:changed passed.')
