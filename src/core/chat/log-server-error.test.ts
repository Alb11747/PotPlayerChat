import { expect, it, vi } from 'vitest'
import { ChatService } from './twitch-chat'
import type { WindowApi } from '@/types/preload'
import type { HWND } from '@/types/globals'
vi.mock('./twitch-api', () => ({ TwitchUserService: { userIdCache: new Map() } }))
it('reports an unreachable log server as an error', async () => {
  vi.stubGlobal('window', { performance })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
  const state = { state: 'idle' as const, errorMessage: '' }
  const chat = new ChatService({} as WindowApi, state, {
    chat: { justlogUrl: 'https://logs.example.test', chatMessageLimit: 100 }
  })
  const startTime = Date.parse('2026-09-25T12:00:00Z')
  await chat.updateVideoInfo(
    {
      channel: 'channel',
      startTime,
      endTime: startTime + 3600000,
      hwnd: 1 as unknown as HWND,
      pid: 1,
      title: 'x'
    },
    0
  )
  expect(state.state).toBe('error')
  expect(state.errorMessage).toContain('Failed to fetch')
})
