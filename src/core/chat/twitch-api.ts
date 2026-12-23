import { loadTTLSetting, saveTTLSetting } from '@/utils/config'
import { logTime } from '@/utils/debug'
import {
  Channel,
  Collection,
  EmoteFetcher,
  type Emote,
  type EmoteObject
} from '@mkody/twitch-emoticons'
import {
  ApiClient,
  HelixChatBadgeSet,
  HelixChatBadgeVersion,
  HelixCheermoteList
} from '@twurple/api'
import { type TwitchApiCallFetchOptions } from '@twurple/api-call'
import type {
  CheermoteDisplayInfo,
  CheermoteFormat,
  CheermoteScale
} from '@twurple/api/lib/endpoints/bits/CheermoteDisplayInfo'
import type { HelixCheermoteData } from '@twurple/api/lib/interfaces/endpoints/bits.external'
import type { HelixChatBadgeVersionData } from '@twurple/api/lib/interfaces/endpoints/chat.external'
import {
  AppTokenAuthProvider,
  type AccessTokenMaybeWithUserId,
  type AccessTokenWithUserId,
  type AuthProvider
} from '@twurple/auth'
import { getRawData } from '@twurple/common'
import AsyncLock from 'async-lock'
import { Conf } from 'electron-conf/renderer'
import { CheerEmote } from './twitch-emotes'
import { normalizeTwitchUserProfile, type TwitchUserProfile } from './twitch-user-profile'

export type { TwitchUserProfile } from './twitch-user-profile'

class NoAuthProvider implements AuthProvider {
  constructor(public clientId: string) {}

  authorizationType?: string | undefined
  getCurrentScopesForUser(): string[] {
    return []
  }
  getAccessTokenForUser(): Promise<AccessTokenWithUserId | null> {
    return Promise.resolve(null)
  }
  getAnyAccessToken(): Promise<AccessTokenMaybeWithUserId> {
    return Promise.resolve({
      accessToken: '',
      refreshToken: '',
      scope: [],
      expiresIn: 0,
      obtainmentTimestamp: 0
    })
  }
}

const apiPromise = (async () => {
  const keys = await window.api.loadKeys()
  if (!keys.twitch) {
    console.warn('Twitch keys not found, API client will not work')
    return null
  }
  return new ApiClient({
    authProvider: keys.twitch.clientSecret
      ? new AppTokenAuthProvider(keys.twitch.clientId, keys.twitch.clientSecret)
      : new NoAuthProvider(keys.twitch.clientId),
    fetchOptions: {
      headers: {
        'Client-ID': keys.twitch.clientId
      }
    } as RequestInit as unknown as TwitchApiCallFetchOptions
  })
})()

export let setConfig: (config: Conf) => void
const configPromise = new Promise<Conf>((resolve) => {
  setConfig = resolve
})

/* eslint-disable @typescript-eslint/no-namespace */

const ttl = 24 * 60 * 60 * 1000

export namespace TwitchUserService {
  export const userIdCache = new Map<string, string | null>()
  export const userProfileCache = new Map<string, TwitchUserProfile | null>()

  const userIdConfigKey = 'cache:twitch-user-id'
  const userProfileConfigKey = 'cache:twitch-user-profile'
  type UserIdCacheValue = Record<string, string | null>
  type UserProfileCacheValue = Record<string, TwitchUserProfile | null>
  const loadUserIdCachePromise = loadTTLSetting<UserIdCacheValue>(
    configPromise,
    userIdConfigKey,
    ttl
  ).then((data) => {
    try {
      if (data) for (const [key, value] of Object.entries(data)) userIdCache.set(key, value)
    } catch (error) {
      console.error('Failed to load user ID cache:', error, data)
    }
  })
  const loadUserProfileCachePromise = loadTTLSetting<UserProfileCacheValue>(
    configPromise,
    userProfileConfigKey,
    ttl
  ).then((data) => {
    try {
      if (data) for (const [key, value] of Object.entries(data)) userProfileCache.set(key, value)
    } catch (error) {
      console.error('Failed to load Twitch user profile cache:', error, data)
    }
  })

  /**
   * Get a Twitch user ID from a username
   */
  export async function getUserIdByName(username: string): Promise<string | null> {
    if (userIdCache.has(username)) return userIdCache.get(username) ?? null
    return await lock.acquire(`userid:${username}`, async () => {
      await loadUserIdCachePromise
      if (userIdCache.has(username)) return userIdCache.get(username) ?? null

      const api = await apiPromise
      if (!api) return null

      try {
        const user = await logTime(`Fetching Twitch user ID for username: ${username}`, () =>
          api.users.getUserByName(username)
        )
        const userId = user?.id ?? null
        userIdCache.set(username, userId)
        saveUserIdCache()

        return userId
      } catch (error) {
        console.warn(`Failed to fetch Twitch user ID for ${username}:`, error)
        return null
      }
    })
  }

  /**
   * Get the public profile fields available without Twitch user authentication.
   */
  export async function getUserProfileByName(username: string): Promise<TwitchUserProfile | null> {
    const normalizedUsername = username.toLowerCase()
    await loadUserProfileCachePromise
    if (userProfileCache.has(normalizedUsername))
      return userProfileCache.get(normalizedUsername) ?? null

    return await lock.acquire(`userprofile:${normalizedUsername}`, async () => {
      if (userProfileCache.has(normalizedUsername))
        return userProfileCache.get(normalizedUsername) ?? null

      const api = await apiPromise
      if (!api) return null

      try {
        const user = await logTime(`Fetching Twitch user profile: ${username}`, () =>
          api.users.getUserByName(username)
        )
        const profile = user ? normalizeTwitchUserProfile(user) : null
        userProfileCache.set(normalizedUsername, profile)
        if (profile) {
          userProfileCache.set(profile.login.toLowerCase(), profile)
          userIdCache.set(username, profile.id)
          userIdCache.set(profile.login, profile.id)
          saveUserIdCache()
        }
        saveUserProfileCache()
        return profile
      } catch (error) {
        console.warn(`Failed to fetch Twitch user profile for ${username}:`, error)
        return null
      }
    })
  }

  export function clear(persist: boolean = true): void {
    userIdCache.clear()
    userProfileCache.clear()
    if (persist) {
      saveUserIdCache()
      saveUserProfileCache()
    }
  }

  function saveUserIdCache(): void {
    saveTTLSetting<UserIdCacheValue>(
      configPromise,
      userIdConfigKey,
      Object.fromEntries(userIdCache.entries())
    )
  }

  function saveUserProfileCache(): void {
    saveTTLSetting<UserProfileCacheValue>(
      configPromise,
      userProfileConfigKey,
      Object.fromEntries(userProfileCache.entries())
    )
  }
}

const lock = new AsyncLock()

/**
 * Service for fetching and parsing Twitch, BTTV, FFZ, and 7TV emotes, with per-channel caching.
 */
export namespace TwitchEmoteService {
  export const emoteType: 'webp' | 'avif' = 'webp'

  let fetcher: EmoteFetcher | null = null
  const fetcherPromise = (async () => {
    const api = await apiPromise
    if (!api) return null
    fetcher = new EmoteFetcher(undefined, undefined, { apiClient: api })
    return fetcher
  })()

  type CacheValue = EmoteObject[]
  type ChannelKey = number | null

  const GLOBAL_CHANNEL_KEY = null
  const channelKey = (channelId?: number | null): ChannelKey =>
    channelId === undefined || channelId === null ? GLOBAL_CHANNEL_KEY : channelId
  const channelMap = (currentFetcher: EmoteFetcher): Map<ChannelKey, Channel> =>
    currentFetcher.channels as unknown as Map<ChannelKey, Channel>
  const getChannel = (
    currentFetcher: EmoteFetcher,
    channelId?: number | null
  ): Channel | undefined => channelMap(currentFetcher).get(channelKey(channelId))
  const hasChannel = (currentFetcher: EmoteFetcher, channelId?: number | null): boolean =>
    channelMap(currentFetcher).has(channelKey(channelId))
  const setChannel = (
    currentFetcher: EmoteFetcher,
    channelId: number | null,
    channel: Channel
  ): void => {
    channelMap(currentFetcher).set(channelKey(channelId), channel)
  }
  const deleteChannel = (currentFetcher: EmoteFetcher, channelId: number | null): void => {
    channelMap(currentFetcher).delete(channelKey(channelId))
  }
  const createChannel = (currentFetcher: EmoteFetcher, channelId: number | null): Channel =>
    new Channel(currentFetcher, (channelId ?? null) as unknown as number)
  // The fetcher registers a channel as soon as its first provider responds, so an existing
  // channel can still be missing other providers' emotes (and merged globals). Callers would
  // keep that partial collection, which is then filled in place where cached parses cannot
  // see it. Only report a channel once its whole load has finished.
  const loaded = new Set<ChannelKey>()
  // Sets missing a provider stay usable for this session but must not be saved for a day.
  const incomplete = new Set<ChannelKey>()
  const noteProviderFailure = (channelId: number | null, error: unknown): void => {
    // Axios and Twurple report the HTTP status differently.
    const { response, statusCode } = error as {
      response?: { status?: number }
      statusCode?: number
    }
    const status = response?.status ?? statusCode
    // Other statuses would only repeat: 404 means no account with that provider, and Twitch
    // answers 401 to installs that use the built-in client ID without a secret.
    if (status === undefined || status === 429 || status >= 500)
      incomplete.add(channelKey(channelId))
  }
  const isLoaded = (currentFetcher: EmoteFetcher, channelId?: number | null): boolean =>
    loaded.has(channelKey(channelId)) && hasChannel(currentFetcher, channelId)
  const emoteToObject = (emote: Emote): EmoteObject =>
    (emote as unknown as { toObject: () => EmoteObject }).toObject()

  /**
   * Fetches all emotes (Twitch, BTTV, FFZ, 7TV) for a channel and caches them.
   * Uses async-lock to prevent duplicate fetches for the same channel.
   * @param channelId Twitch user/channel ID (number or string). Use undefined for global emotes.
   */
  export async function fetchAllEmotes(channelId?: number): Promise<void> {
    const fetcher = await fetcherPromise
    if (!fetcher) return

    if (isLoaded(fetcher, channelId)) return

    await lock.acquire(String(channelId ?? 'global'), async () => {
      if (isLoaded(fetcher, channelId)) return

      // Load cached emotes
      const cachedEmotesObjects = await loadTTLSetting<CacheValue>(
        configPromise,
        getCacheKey(channelId ?? null),
        ttl
      )
      if (cachedEmotesObjects) {
        try {
          await lock.acquire(`emotes-${channelId}`, () => {
            if (isLoaded(fetcher, channelId)) return
            const cachedEmotes = fetcher.fromObject(cachedEmotesObjects)
            for (const [i, emote] of cachedEmotesObjects.entries())
              if ('zeroWidth' in emote && emote.zeroWidth)
                (cachedEmotes[i] as unknown as Record<string, unknown>)['zeroWidth'] =
                  emote.zeroWidth

            const channel = getChannel(fetcher, channelId)
            if (channel) {
              for (const emote of cachedEmotes)
                if (!channel.emotes.get(emote.code)) channel.emotes.set(emote.code, emote)
            } else {
              const channel = createChannel(fetcher, channelId ?? null)
              for (const emote of cachedEmotes) channel.emotes.set(emote.code, emote)
              setChannel(fetcher, channelId ?? null, channel)
            }
            loaded.add(channelKey(channelId))
          })
        } catch (error) {
          console.error('Failed to load emote cache:', error, cachedEmotesObjects)
        }
        if (isLoaded(fetcher, channelId)) return
      }

      let loadGlobalEmotesPromise: Promise<unknown> | undefined = undefined
      let loadChannelEmotesPromise: Promise<unknown> | undefined = undefined

      if (!isLoaded(fetcher, null)) {
        loadGlobalEmotesPromise = lock.acquire('global-emotes', async () => {
          if (isLoaded(fetcher, null)) return
          try {
            await logTime('Fetching global emotes', () =>
              Promise.all([
                fetcher.fetchTwitchEmotes(undefined).catch((error) => {
                  console.warn(`Failed to fetch Twitch emotes for global:`, error)
                  noteProviderFailure(null, error)
                }),
                fetcher.fetchBTTVEmotes(undefined).catch((error) => {
                  console.warn(`Failed to fetch BTTV emotes for global:`, error)
                  noteProviderFailure(null, error)
                }),
                fetcher
                  .fetchSevenTVEmotes(undefined, TwitchEmoteService.emoteType)
                  .catch((error) => {
                    console.warn(`Failed to fetch 7TV emotes for global:`, error)
                    noteProviderFailure(null, error)
                  }),
                fetcher.fetchFFZEmotes(undefined).catch((error) => {
                  console.warn(`Failed to fetch FFZ emotes for global:`, error)
                  noteProviderFailure(null, error)
                })
              ])
            )
          } catch (error) {
            console.error('Failed to fetch global emotes:', error)
            setChannel(fetcher, null, createChannel(fetcher, null))
          }
          loaded.add(GLOBAL_CHANNEL_KEY)
          saveCache(null)
        })
      }

      if (channelId !== undefined) {
        if (isLoaded(fetcher, channelId)) return
        loadChannelEmotesPromise = lock.acquire(`emotes-${channelId}`, async () => {
          if (isLoaded(fetcher, channelId)) return
          try {
            await logTime(`Fetching channel emotes for channel ${channelId}`, () =>
              Promise.all([
                fetcher.fetchTwitchEmotes(channelId).catch((error) => {
                  console.warn(`Failed to fetch Twitch emotes for channel ${channelId}:`, error)
                  noteProviderFailure(channelId, error)
                }),
                fetcher.fetchBTTVEmotes(channelId).catch((error) => {
                  console.warn(`Failed to fetch BTTV emotes for channel ${channelId}:`, error)
                  noteProviderFailure(channelId, error)
                }),
                fetcher
                  .fetchSevenTVEmotes(channelId, TwitchEmoteService.emoteType)
                  .catch((error) => {
                    console.warn(`Failed to fetch 7TV emotes for channel ${channelId}:`, error)
                    noteProviderFailure(channelId, error)
                  }),
                fetcher.fetchFFZEmotes(channelId).catch((error) => {
                  console.warn(`Failed to fetch FFZ emotes for channel ${channelId}:`, error)
                  noteProviderFailure(channelId, error)
                })
              ])
            )
          } catch (error) {
            console.error(`Failed to fetch emotes for channel ${channelId}:`, error)
            setChannel(fetcher, channelId, createChannel(fetcher, channelId))
          }

          if (loadGlobalEmotesPromise) await loadGlobalEmotesPromise

          if (channelId !== undefined) {
            const globalEmotes = getChannel(fetcher, null)?.emotes
            const emotes = getChannel(fetcher, channelId)?.emotes
            if (globalEmotes && emotes) {
              // Merge global emotes into channel emotes
              for (const [name, emote] of globalEmotes) {
                if (!emotes.has(name)) emotes.set(name, emote)
              }
            }
          }

          loaded.add(channelKey(channelId))
          saveCache(channelId)
        })
      }

      if (loadGlobalEmotesPromise) await loadGlobalEmotesPromise
      if (loadChannelEmotesPromise) await loadChannelEmotesPromise
    })
  }

  export async function getEmotes(channelId?: number): Promise<Collection<string, Emote> | null> {
    await fetchAllEmotes(channelId)
    if (!fetcher) return null
    const channel = getChannel(fetcher, channelId ?? null)
    if (!channel) return null
    return channel.emotes
  }

  export function clear(channelId?: number, persist: boolean = true): void {
    if (channelId) {
      if (fetcher) {
        deleteChannel(fetcher, channelId)
        deleteChannel(fetcher, null)
      }
      loaded.delete(channelKey(channelId))
      loaded.delete(GLOBAL_CHANNEL_KEY)
      incomplete.delete(channelKey(channelId))
      incomplete.delete(GLOBAL_CHANNEL_KEY)
    } else {
      fetcher?.channels.clear()
      loaded.clear()
      incomplete.clear()
    }
    if (persist) saveCache(channelId ?? null)
  }

  function getCacheKey(channelId: number | null): string {
    return `cache:twitch-emotes-${channelId ?? 'global'}`
  }

  async function saveCache(channelId: number | null): Promise<void> {
    if (!fetcher) return
    // Channel sets include the global emotes.
    if (incomplete.has(channelKey(channelId)) || incomplete.has(GLOBAL_CHANNEL_KEY)) return
    const emotes = getChannel(fetcher, channelId)?.emotes
    const emotesObjects = emotes
      ? Array.from(emotes.values().map((emote) => emoteToObject(emote)))
      : undefined
    saveTTLSetting<CacheValue | undefined>(configPromise, getCacheKey(channelId), emotesObjects)
  }
}

export namespace TwitchBadgeService {
  export const channelBadgeCache = new Map<
    string | null,
    Map<string, Map<string, HelixChatBadgeVersion>> | undefined
  >()

  const configKey = 'cache:twitch-badges'
  type CacheValue = Record<string, Record<string, Record<string, HelixChatBadgeVersionData>>>
  const loadCachePromise = loadTTLSetting<CacheValue>(configPromise, configKey, ttl).then(
    (data) => {
      if (!data) return
      try {
        for (const [key, value] of Object.entries(data)) {
          const map = new Map<string, Map<string, HelixChatBadgeVersion>>()
          for (const [key2, value2] of Object.entries(value)) {
            const map2 = new Map<string, HelixChatBadgeVersion>()
            for (const [key3, value3] of Object.entries(value2))
              map2.set(key3, new HelixChatBadgeVersion(value3))
            map.set(key2, map2)
          }
          channelBadgeCache.set(key || null, map)
        }
      } catch (error) {
        console.error('Failed to load badge cache:', error, data)
      }
    }
  )

  export async function fetchChannelBadges(channelId: string): Promise<void> {
    await loadCachePromise
    if (channelBadgeCache.has(channelId)) return

    const api = await apiPromise
    if (!api) return

    return lock.acquire(`badges:channel:${channelId}`, async () => {
      if (channelBadgeCache.has(channelId)) return
      try {
        const badges = await logTime(`Fetching channel badges for channel ID '${channelId}'`, () =>
          api.chat.getChannelBadges(channelId)
        )
        processAndCacheChannelBadges(channelId, badges)
        saveCache()
      } catch (error) {
        console.error(`Failed to fetch badges for channel ${channelId}:`, error)
        channelBadgeCache.set(channelId, undefined)
      }
    })
  }

  function processAndCacheChannelBadges(channelId: string, badges: HelixChatBadgeSet[]): void {
    const channelCache = new Map<string, Map<string, HelixChatBadgeVersion>>()

    for (const badge of badges) {
      const versions = new Map<string, HelixChatBadgeVersion>()
      for (const version of badge.versions) versions.set(version.id, version)
      channelCache.set(badge.id, versions)
    }

    channelBadgeCache.set(channelId, channelCache)
  }

  export async function fetchGlobalBadges(): Promise<void> {
    await loadCachePromise
    if (channelBadgeCache.has(null)) return

    const api = await apiPromise
    if (!api) return

    return lock.acquire('badges:global', async () => {
      if (channelBadgeCache.has(null)) return
      const globalBadgeCache = new Map<string, Map<string, HelixChatBadgeVersion>>()

      try {
        const badges = await logTime('Fetching global badges', () => api.chat.getGlobalBadges())
        for (const badge of badges) {
          const versions = new Map<string, HelixChatBadgeVersion>()
          for (const version of badge.versions) versions.set(version.id, version)
          globalBadgeCache.set(badge.id, versions)
        }
        channelBadgeCache.set(null, globalBadgeCache)
        saveCache()
      } catch (error) {
        console.error('Failed to fetch global badges:', error)
        channelBadgeCache.set(null, undefined)
      }
    })
  }

  export async function getBadgeInfo(
    badgeId: string,
    version: string,
    channelId?: string
  ): Promise<HelixChatBadgeVersion | undefined> {
    // Check channel badges first
    if (channelId) {
      await fetchChannelBadges(channelId)
      const channelBadges = channelBadgeCache.get(channelId)
      if (channelBadges) {
        const badgeSet = channelBadges.get(badgeId)
        if (badgeSet) {
          const badge = badgeSet.get(version)
          if (badge) return badge
        }
      }
    }

    // Fall back to global badges
    await fetchGlobalBadges()
    const globalBadgeSet = channelBadgeCache.get(null)?.get(badgeId)
    if (globalBadgeSet) return globalBadgeSet.get(version)

    return undefined
  }

  export function clear(channelId?: string, persist: boolean = true): void {
    if (channelId) {
      channelBadgeCache.delete(channelId)
      channelBadgeCache.delete(null)
    } else {
      channelBadgeCache.clear()
    }
    if (persist) saveCache()
  }

  function saveCache(): void {
    const data: CacheValue = {}
    for (const [key, value] of channelBadgeCache.entries()) {
      // Undefined marks a failed request for this session only.
      if (!value) continue
      const subData: Record<string, Record<string, HelixChatBadgeVersionData>> = {}
      for (const [key2, value2] of value.entries()) {
        const subData2: Record<string, HelixChatBadgeVersionData> = {}
        for (const [key3, value3] of value2.entries()) subData2[key3] = getRawData(value3)
        subData[key2] = subData2
      }
      data[key || ''] = subData
    }
    saveTTLSetting<CacheValue>(configPromise, configKey, data)
  }
}

export namespace TwitchCheerEmoteService {
  export const emoteScales: CheermoteScale[] = ['1', '2', '4']

  export const channelCheerEmotesCache = new Map<string | null, HelixCheermoteList | undefined>()

  const configKey = 'cache:twitch-cheer-emotes'
  type CacheValue = Record<string, Record<string, HelixCheermoteData> | undefined>
  const loadCachePromise = loadTTLSetting<CacheValue>(configPromise, configKey, ttl).then(
    (data) => {
      try {
        if (!data) return
        for (const [key, value] of Object.entries(data)) {
          // @ts-ignore HelixCheermoteList has incorrect type
          const cheerEmotes = new HelixCheermoteList(Array.from(Object.values(value)))
          channelCheerEmotesCache.set(key, cheerEmotes)
        }
      } catch (error) {
        console.error('Failed to load cheer emote cache:', error, data)
        channelCheerEmotesCache.set(null, undefined)
      }
    }
  )

  export async function fetchCheerEmotes(channelId?: string): Promise<void> {
    await loadCachePromise
    if (channelCheerEmotesCache.has(channelId ?? null)) return

    const api = await apiPromise
    if (!api) return

    const lockKey = channelId ? `cheer-emotes:channel:${channelId}` : 'cheer-emotes:global'
    await lock.acquire(lockKey, async () => {
      if (channelCheerEmotesCache.has(channelId ?? null)) return

      try {
        const fetchLabel = channelId
          ? `Fetching cheer emotes for channel '${channelId}'`
          : 'Fetching global cheer emotes'
        const cheerEmotes = await logTime(fetchLabel, () => api.bits.getCheermotes(channelId))

        if (channelId) {
          channelCheerEmotesCache.set(channelId, cheerEmotes)
        } else {
          channelCheerEmotesCache.set(null, cheerEmotes)
        }
        saveCache()
      } catch (error) {
        console.error(
          `Failed to fetch cheerEmotes${channelId ? ` for channel ${channelId}` : ''}:`,
          error
        )
      }
    })
  }

  export async function getCheerEmoteInfo(
    name: string,
    bits: number,
    channelId?: string,
    format: Omit<CheermoteFormat, 'scale'> = {
      background: 'dark',
      state: 'animated'
    }
  ): Promise<CheerEmote | undefined> {
    await fetchCheerEmotes(channelId)

    const channelCheerEmotes = channelId ? channelCheerEmotesCache.get(channelId) : undefined
    if (channelCheerEmotes && channelCheerEmotes.getPossibleNames().includes(name.toLowerCase())) {
      const cheerEmotes: Record<string, CheermoteDisplayInfo> = {}
      for (const scale of TwitchCheerEmoteService.emoteScales)
        cheerEmotes[scale] = channelCheerEmotes.getCheermoteDisplayInfo(name, bits, {
          ...format,
          scale
        })
      if (Object.keys(cheerEmotes).length > 0)
        return new CheerEmote(cheerEmotes, `${name}${bits}`, bits)
    }
    const globalCheerEmotes = channelCheerEmotesCache.get(null)
    if (globalCheerEmotes && globalCheerEmotes.getPossibleNames().includes(name.toLowerCase())) {
      const cheerEmotes: Record<string, CheermoteDisplayInfo> = {}
      for (const scale of TwitchCheerEmoteService.emoteScales)
        cheerEmotes[scale] = globalCheerEmotes.getCheermoteDisplayInfo(name, bits, {
          ...format,
          scale
        })
      if (Object.keys(cheerEmotes).length > 0)
        return new CheerEmote(cheerEmotes, `${name}${bits}`, bits)
    }

    return undefined
  }

  export function clear(channelId?: string, persist: boolean = true): void {
    if (channelId) {
      channelCheerEmotesCache.delete(channelId)
      channelCheerEmotesCache.delete(null)
    } else {
      channelCheerEmotesCache.clear()
    }
    if (persist) saveCache()
  }

  function saveCache(): void {
    saveTTLSetting<CacheValue>(
      configPromise,
      configKey,
      Object.fromEntries(
        channelCheerEmotesCache
          .entries()
          .map(([key, value]) => [key, value ? getRawData(value) : undefined])
      )
    )
  }
}

export function clearAll(
  userId?: number | string,
  {
    userIds = false,
    emotes = true,
    badges = true,
    cheerEmotes = true,
    persist = true
  }: {
    userIds?: boolean
    emotes?: boolean
    badges?: boolean
    cheerEmotes?: boolean
    persist?: boolean
  } = {}
): void {
  if (typeof userId === 'string') userId = parseInt(userId)
  if (userIds) TwitchUserService.clear(persist)
  if (emotes) TwitchEmoteService.clear(userId, persist)
  if (badges) TwitchBadgeService.clear(userId?.toString(), persist)
  if (cheerEmotes) TwitchCheerEmoteService.clear(userId?.toString(), persist)
}
