import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { getUserByName, saveTTLSetting } = vi.hoisted(() => ({
  getUserByName: vi.fn(),
  saveTTLSetting: vi.fn()
}))

vi.mock('@/utils/config', () => ({
  loadTTLSetting: vi.fn().mockResolvedValue(null),
  saveTTLSetting
}))
vi.mock('@twurple/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@twurple/api')>()),
  ApiClient: class {
    users = { getUserByName }
  }
}))

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  getUserByName.mockReset()
  vi.stubGlobal('window', {
    api: { loadKeys: vi.fn().mockResolvedValue({ twitch: { clientId: 'test-client' } }) }
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'debug').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

// Each case re-imports the Twitch client module graph after resetModules(). That
// cold import alone takes seconds when the whole suite runs in parallel.
describe('Twitch user ID lookup', { timeout: 30000 }, () => {
  it('retries after a transient failure and caches the recovered user ID', async () => {
    getUserByName
      .mockRejectedValueOnce(new Error('Temporary Twitch failure'))
      .mockResolvedValueOnce({ id: '123' })
    const { TwitchUserService } = await import('./twitch-api')

    expect(await TwitchUserService.getUserIdByName('alice')).toBeNull()
    expect(TwitchUserService.userIdCache.has('alice')).toBe(false)
    expect(saveTTLSetting).not.toHaveBeenCalled()
    expect(await TwitchUserService.getUserIdByName('alice')).toBe('123')
    expect(await TwitchUserService.getUserIdByName('alice')).toBe('123')
    expect(getUserByName).toHaveBeenCalledTimes(2)
    expect(saveTTLSetting).toHaveBeenCalledWith(expect.any(Promise), 'cache:twitch-user-id', {
      alice: '123'
    })
  })

  it('caches and persists a successful not-found response', async () => {
    getUserByName.mockResolvedValue(null)
    const { TwitchUserService } = await import('./twitch-api')

    expect(await TwitchUserService.getUserIdByName('missing')).toBeNull()
    expect(await TwitchUserService.getUserIdByName('missing')).toBeNull()
    expect(getUserByName).toHaveBeenCalledTimes(1)
    expect(TwitchUserService.userIdCache.has('missing')).toBe(true)
    expect(saveTTLSetting).toHaveBeenCalledWith(expect.any(Promise), 'cache:twitch-user-id', {
      missing: null
    })
  })
})

describe('Twitch emote loading', { timeout: 30000 }, () => {
  it('does not hand out a channel before every emote provider has loaded', async () => {
    const { Collection, EmoteFetcher } = await import('@mkody/twitch-emoticons')
    type Channels = Map<number | null, { emotes: InstanceType<typeof Collection> }>
    const addEmote = (
      fetcher: InstanceType<typeof EmoteFetcher>,
      id: number | undefined,
      code: string
    ): void => {
      const channels = fetcher.channels as unknown as Channels
      let channel = channels.get(id ?? null)
      if (!channel) channels.set(id ?? null, (channel = { emotes: new Collection() }))
      channel.emotes.set(code, { code, toObject: () => ({ code }) })
    }
    let releaseBttv!: () => void
    const bttv = new Promise<void>((resolve) => (releaseBttv = resolve))
    // The first provider registers the channel; a slower one fills it in later.
    vi.spyOn(EmoteFetcher.prototype, 'fetchTwitchEmotes').mockImplementation(async function (
      this: InstanceType<typeof EmoteFetcher>,
      id?: number
    ) {
      addEmote(this, id, id ? 'ChannelTwitch' : 'GlobalTwitch')
      return new Collection()
    })
    vi.spyOn(EmoteFetcher.prototype, 'fetchBTTVEmotes').mockImplementation(async function (
      this: InstanceType<typeof EmoteFetcher>,
      id?: number
    ) {
      if (id) await bttv
      addEmote(this, id, id ? 'ChannelBttv' : 'GlobalBttv')
      return new Collection()
    })
    vi.spyOn(EmoteFetcher.prototype, 'fetchSevenTVEmotes').mockResolvedValue(new Collection())
    vi.spyOn(EmoteFetcher.prototype, 'fetchFFZEmotes').mockResolvedValue(new Collection())
    const { TwitchEmoteService } = await import('./twitch-api')

    const first = TwitchEmoteService.getEmotes(1)
    await vi.waitFor(() => expect(EmoteFetcher.prototype.fetchBTTVEmotes).toHaveBeenCalledWith(1))
    let secondDone = false
    const second = TwitchEmoteService.getEmotes(1).then((emotes) => {
      secondDone = true
      return emotes
    })
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(secondDone).toBe(false)

    releaseBttv()
    for (const emotes of [await first, await second]) {
      expect([...emotes!.keys()].sort()).toEqual([
        'ChannelBttv',
        'ChannelTwitch',
        'GlobalBttv',
        'GlobalTwitch'
      ])
    }
  })
})
