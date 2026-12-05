import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'

// Scope temp directories and preview port per checkout so parallel worktrees do not collide.
export function getBrowserTestEnv(repoRoot: string): {
  tempRoot: string
  port: number
} {
  const hash = createHash('sha1').update(resolve(repoRoot)).digest('hex').slice(0, 8)
  const overridePort = Number(process.env['POTPLAYERCHAT_BROWSER_PORT'])
  const port =
    Number.isInteger(overridePort) && overridePort > 0
      ? overridePort
      : 5200 + (parseInt(hash.slice(0, 4), 16) % 2000)
  return {
    tempRoot: resolve(tmpdir(), `potplayerchat-browser-${hash}`),
    port
  }
}
