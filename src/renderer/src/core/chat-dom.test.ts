import { convertRawIrcMessagesToTwitchMessages, TwitchChatMessage } from '@/core/chat/twitch-msg'
import { isActionMessage, parseFullMessage, stripActionMessage } from '@/renderer/src/core/chat-dom'
import { describe, expect, it } from 'vitest'

function createChatMessage(message: string, displayName = 'DisplayName'): TwitchChatMessage {
  return new TwitchChatMessage(
    `raw:${message}`,
    { 'display-name': displayName, id: `id-${message}`, 'tmi-sent-ts': '1710000000000' },
    `id-${message}`,
    1_710_000_000_000,
    'channel',
    'username',
    message
  )
}

describe('chat-dom parser', () => {
  it('escapes a formatted sender name before rendering it as HTML', () => {
    const msg = createChatMessage('hello', '<Cozy&Bytes>')
    const [prefix] = parseFullMessage(msg, { debug: false })
    expect(prefix).toBe('&lt;Cozy&amp;Bytes&gt; (username)')
  })

  it('detects and strips ACTION payloads', () => {
    const action = '\u0001ACTION waves\u0001'
    expect(isActionMessage(action)).toBe(true)
    expect(stripActionMessage(action)).toBe('waves')
  })

  it('extracts URL segments', () => {
    const msg = createChatMessage('visit https://example.com now')
    const [, segments] = parseFullMessage(msg, {
      enableEmotes: false,
      enableMentions: false,
      debug: false
    })

    expect(segments?.some((s) => s.type === 'url' && s.url === 'https://example.com')).toBe(true)
  })

  it('extracts mention segments', () => {
    const msg = createChatMessage('hello @alice')
    const [, segments] = parseFullMessage(msg, {
      enableEmotes: false,
      enableUrls: false,
      debug: false
    })

    expect(segments?.some((s) => s.type === 'mention' && s.username === 'alice')).toBe(true)
  })

  it('preserves the username link when a search match crosses into the notice text', () => {
    const [message] = convertRawIrcMessagesToTwitchMessages(
      '@ban-duration=3600;tmi-sent-ts=1710000000000 :tmi.twitch.tv CLEARCHAT #channel :fixture_viewer'
    )
    const [prefix, segments] = parseFullMessage(message!, { searchQuery: 'wer has' })

    expect(prefix).toBe('')
    expect(segments?.[0]).toMatchObject({
      type: 'mention',
      username: 'fixture_viewer',
      escaped: 'fixture_vie<mark>wer</mark>'
    })
    expect(
      segments
        ?.slice(1)
        .map((segment) => segment.escaped)
        .join('')
    ).toBe('<mark> has</mark> been timed out for 1 hour')
  })

  it.each([
    ['emote-only', 'This room is now in <mark>emote-only</mark> mode.'],
    ['mode.', 'This room is now in emote-only <mark>mode.</mark>']
  ])('highlights %j in the right place of a notice without a message', (query, expected) => {
    const [message] = convertRawIrcMessagesToTwitchMessages(
      '@msg-id=emote_only_on;tmi-sent-ts=1710000000000 :tmi.twitch.tv NOTICE #channel :x'
    )
    const [prefix, segments] = parseFullMessage(message!, { searchQuery: query })

    expect(prefix).toBe(expected)
    expect(segments).toBeUndefined()
  })

  it('highlights a chat name in the right place', () => {
    const [prefix] = parseFullMessage(createChatMessage('hello'), { searchQuery: 'user' })

    expect(prefix).toBe('DisplayName (<mark>user</mark>name)')
  })

  it('highlights query matches', () => {
    const msg = createChatMessage('this should match')
    const [prefix, segments] = parseFullMessage(msg, {
      enableEmotes: false,
      enableUrls: false,
      enableMentions: false,
      searchQuery: 'match',
      debug: false
    })

    const escaped = `${prefix} ${segments?.map((s) => s.escaped).join(' ') ?? ''}`
    expect(escaped).toContain('<mark>')
    expect(escaped).toContain('</mark>')
  })
})
