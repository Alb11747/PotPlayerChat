import { expect, it, vi } from 'vitest'
import { convertRawIrcMessagesToTwitchMessages as parse } from './twitch-msg'
const good = '@id=a;tmi-sent-ts=1000 :alice!alice@alice PRIVMSG #channel :hello'
it.each([
  ['truncated line', good.slice(0, 40)],
  ['notice without a timestamp', '@msg-id=slow_off :tmi.twitch.tv NOTICE #channel :off'],
  ['no channel', ':tmi.twitch.tv RECONNECT']
])('keeps the day when it contains a %s', (_name, bad) => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  expect(parse(`${good}\n${bad}`).map((m) => m.getId())).toEqual(['a'])
})
