import { expect, it, vi } from 'vitest'
import type { Conf } from 'electron-conf/main'
vi.mock('electron', () => ({ default: { ipcMain: { handle: vi.fn() } }, shell: {} }))
import { addUrlClicked, addUrlSeen, initLinks } from './links'
it('does not rewrite the config file for links that are already known', () => {
  const set = vi.fn()
  initLinks({ get: () => null, set, delete: vi.fn() } as unknown as Conf)
  for (let i = 0; i < 5; i++) {
    addUrlSeen('https://example.test/a')
    addUrlClicked('https://example.test/a')
  }
  expect(set).toHaveBeenCalledTimes(2)
})
