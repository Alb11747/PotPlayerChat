import { JustLogAPI } from '@/core/chat/justlog'
import { afterEach, describe, expect, it, vi } from 'vitest'

describe('JustLogAPI', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('serializes chat log ranges as RFC 3339 dates', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const api = new JustLogAPI('https://justlog.example')
    await api.getChannelLogs({
      channelStr: 'fobm4ster',
      fromTime: new Date('2023-04-17T22:25:07Z'),
      toTime: new Date('2023-04-17T23:25:07Z')
    })

    expect(fetchMock).toHaveBeenCalledOnce()
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'https://justlog.example/channel/fobm4ster?from=2023-04-17T22%3A25%3A07.000Z&to=2023-04-17T23%3A25%3A07.000Z&raw=true'
    )
  })

  it('attributes deletion notices by the original message ID when the log omits the login', async () => {
    const raw = [
      '@tmi-sent-ts=1710000000000;id=first :maple!maple@maple.tmi.twitch.tv PRIVMSG #fixture :same text',
      '@tmi-sent-ts=1710000000001;id=second :birch!birch@birch.tmi.twitch.tv PRIVMSG #fixture :same text',
      '@tmi-sent-ts=1710000000002;target-msg-id=second :tmi.twitch.tv CLEARMSG #fixture :same text',
      '@tmi-sent-ts=1710000000003;target-msg-id=first;login=willow :tmi.twitch.tv CLEARMSG #fixture :same text',
      '@tmi-sent-ts=1710000000004;target-msg-id=missing :tmi.twitch.tv CLEARMSG #fixture :same text'
    ]
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(raw.toReversed().join('\n'))))

    const api = new JustLogAPI('https://justlog.example')
    const log = await api.getChannelLogs({ channelStr: 'fixture', reverse: true })
    const notices = log?.messages.filter((message) => message.type === 'system')

    expect(notices?.map((notice) => notice.raw)).toEqual(raw.slice(2).toReversed())
    expect(notices?.map((notice) => notice.getSystemText())).toEqual([
      'A message was deleted: "same text"',
      'A message from willow was deleted: "same text"',
      'A message from birch was deleted: "same text"'
    ])
  })
})
