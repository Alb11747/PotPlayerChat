import { beforeEach, expect, it, vi } from 'vitest'
const { save, channelBadges, globalBadges } = vi.hoisted(() => ({
  save: vi.fn(),
  channelBadges: vi.fn(),
  globalBadges: vi.fn()
}))
vi.mock('@/utils/config', () => ({
  loadTTLSetting: vi.fn().mockResolvedValue(null),
  saveTTLSetting: save
}))
vi.mock('@twurple/api', async (o) => ({
  ...(await o<typeof import('@twurple/api')>()),
  ApiClient: class {
    chat = { getChannelBadges: channelBadges, getGlobalBadges: globalBadges }
  }
}))
beforeEach(() => {
  vi.resetModules()
  save.mockReset()
  vi.stubGlobal('window', {
    api: { loadKeys: vi.fn().mockResolvedValue({ twitch: { clientId: 'x' } }) }
  })
  for (const k of ['warn', 'debug', 'error'] as const)
    vi.spyOn(console, k).mockImplementation(() => {})
})
it('does not save a failed channel badge lookup', async () => {
  channelBadges.mockRejectedValue(new Error('temporary'))
  globalBadges.mockResolvedValue([])
  const { TwitchBadgeService } = await import('./twitch-api')
  await TwitchBadgeService.getBadgeInfo('subscriber', '1', '123')
  expect(save.mock.calls.at(-1)?.[2]).not.toHaveProperty('123')
}, 30000)
it.each([
  ['a timeout', new Error('timeout'), false],
  ['a server error', { response: { status: 503 } }, false],
  ['no provider account', { response: { status: 404 } }, true],
  ['no Twitch secret', { statusCode: 401 }, true]
])(
  'saves an emote set after %s only when retrying cannot help',
  async (_name, error, saved) => {
    const { Collection, EmoteFetcher } = await import('@mkody/twitch-emoticons')
    const ok = async function (
      this: { channels: Map<number | null, { emotes: Map<string, unknown> }> },
      id?: number
    ): Promise<InstanceType<typeof Collection>> {
      const c = this.channels
      if (!c.get(id ?? null)) c.set(id ?? null, { emotes: new Collection<string, unknown>() })
      c.get(id ?? null)!.emotes.set('A', { code: 'A', toObject: () => ({ code: 'A' }) })
      return new Collection()
    }
    for (const n of ['fetchTwitchEmotes', 'fetchBTTVEmotes', 'fetchFFZEmotes'] as const)
      vi.spyOn(EmoteFetcher.prototype, n).mockImplementation(ok as never)
    vi.spyOn(EmoteFetcher.prototype, 'fetchSevenTVEmotes').mockRejectedValue(error)
    const { TwitchEmoteService } = await import('./twitch-api')
    await TwitchEmoteService.getEmotes(1)
    expect(save.mock.calls.some((c) => c[1] === 'cache:twitch-emotes-1')).toBe(saved)
  },
  30000
)
