// Runs before `pnpm install`, so only Node built-ins are available.
import * as NodeChildProcess from 'node:child_process'
import * as NodeFS from 'node:fs'
import * as NodePath from 'node:path'

const LOCAL_FILES = [NodePath.join('resources', 'twitch-keys.json')]

const worktree = NodePath.dirname(import.meta.dirname)

// T3 Code runs worktree setup in the background, so agents can start before it finishes.
// `setup-running` holds this PID until setup ends with `setup-done` or `setup-failed`,
// letting agents wait instead of racing it with their own `pnpm install`.
const markerDir = NodePath.join(worktree, '.t3')
const runningMarker = NodePath.join(markerDir, 'setup-running')
const doneMarker = NodePath.join(markerDir, 'setup-done')
const failedMarker = NodePath.join(markerDir, 'setup-failed')

NodeFS.rmSync(doneMarker, { force: true })
NodeFS.rmSync(failedMarker, { force: true })
NodeFS.mkdirSync(markerDir, { recursive: true })
NodeFS.writeFileSync(runningMarker, `${process.pid}\n`)

let failureDetail = ''
process.on('uncaughtExceptionMonitor', (error) => {
  failureDetail = error instanceof Error ? (error.stack ?? error.message) : String(error)
})
process.on('exit', (code) => {
  if (code === 0) {
    NodeFS.writeFileSync(doneMarker, '')
  } else {
    NodeFS.writeFileSync(failedMarker, `Setup exited with code ${code}.\n${failureDetail}\n`)
  }
  NodeFS.rmSync(runningMarker, { force: true })
})

// A cancelled setup must still leave a marker, or agents would wait forever.
let cancelSignal: NodeJS.Signals | undefined
let activeInstall: NodeChildProcess.ChildProcess | undefined
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
  process.on(signal, () => {
    cancelSignal = signal
    if (activeInstall) activeInstall.kill(signal)
    else process.exit(1)
  })
}

const projectRoot = process.env['T3CODE_PROJECT_ROOT']
if (!projectRoot) {
  throw new Error('T3CODE_PROJECT_ROOT is not set. Run this through the t3.json setup action.')
}

// Use the shell for Windows pnpm shims. COREPACK_ENABLE_DOWNLOAD_PROMPT=0 avoids hanging
// non-interactive runs when Corepack needs to fetch the pinned pnpm version.
const install = NodeChildProcess.spawn('pnpm install --frozen-lockfile', {
  cwd: worktree,
  shell: true,
  env: {
    ...process.env,
    COREPACK_ENABLE_DOWNLOAD_PROMPT: '0'
  },
  stdio: ['ignore', 'pipe', 'pipe']
})
activeInstall = install

let installOutput = ''
for (const [source, target] of [
  [install.stdout, process.stdout],
  [install.stderr, process.stderr]
] as const) {
  source.setEncoding('utf8')
  source.on('data', (chunk: string) => {
    target.write(chunk)
    installOutput = (installOutput + chunk).slice(-8_000)
  })
}

const installStatus = await new Promise<number | null>((resolve) => install.on('close', resolve))
activeInstall = undefined
if (installStatus !== 0 || cancelSignal) {
  failureDetail = cancelSignal
    ? `Cancelled by ${cancelSignal}.`
    : installOutput.trimEnd().split('\n').slice(-30).join('\n')
  process.exit(installStatus || 1)
}

// pnpm cannot clone or hardlink across filesystems, so a store on another
// device silently turns every worktree install into a full copy.
const modulesMetaPath = NodePath.join(worktree, 'node_modules', '.modules.yaml')
if (NodeFS.existsSync(modulesMetaPath)) {
  try {
    const parsed = JSON.parse(NodeFS.readFileSync(modulesMetaPath, 'utf8')) as {
      storeDir?: unknown
    }
    const storeDir = parsed.storeDir
    if (
      typeof storeDir === 'string' &&
      NodeFS.existsSync(storeDir) &&
      NodeFS.statSync(storeDir).dev !== NodeFS.statSync(NodePath.join(worktree, 'node_modules')).dev
    ) {
      process.stderr.write(
        [
          '',
          'WARNING: the pnpm store is on a different filesystem than this worktree.',
          `  store:    ${storeDir}`,
          `  worktree: ${worktree}`,
          'pnpm cannot hardlink or clone across filesystems, so it copied every package into node_modules.',
          'Fix: put the store on the worktree filesystem, for example:',
          `  pnpm config set store-dir ${JSON.stringify(NodePath.join(NodePath.dirname(worktree), '.pnpm-store'))} --global`,
          '',
          ''
        ].join('\n')
      )
    }
  } catch {
    // Older/non-JSON .modules.yaml formats do not block setup.
  }
}

// Link local-only files (such as Twitch keys) from the main checkout; replace only symlinks
// so real files always survive. Fall back to copying on Windows without symlink privileges.
for (const file of LOCAL_FILES) {
  const source = NodePath.join(projectRoot, file)
  const sourceStat = NodeFS.lstatSync(source, { throwIfNoEntry: false })
  if (!sourceStat) continue
  if (!sourceStat.isFile()) {
    process.stderr.write(`Skipping ${file}: ${source} is not a regular file.\n`)
    continue
  }
  const target = NodePath.join(worktree, file)
  const existing = NodeFS.lstatSync(target, { throwIfNoEntry: false })
  if (existing && !existing.isSymbolicLink()) continue
  if (existing) NodeFS.rmSync(target)
  NodeFS.mkdirSync(NodePath.dirname(target), { recursive: true })
  try {
    NodeFS.symlinkSync(source, target)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EPERM') {
      NodeFS.copyFileSync(source, target)
    } else {
      throw error
    }
  }
}
