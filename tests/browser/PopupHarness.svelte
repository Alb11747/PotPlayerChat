<script lang="ts">
  import Search from '@/renderer/src/components/Search.svelte'
  import UserWindow from '@/renderer/src/components/UserWindow.svelte'
  import { ChatService } from '@/core/chat/twitch-chat'
  import { TwitchChatMessage } from '@/core/chat/twitch-msg'
  import type { SearchContext } from '@/renderer/src/core/search-window'
  import type { UserWindowContext } from '@/renderer/src/core/user-window'
  import type { HWND } from '@/types/globals'
  import { onMount } from 'svelte'

  const start = 1700000000000
  const count = Number(new URLSearchParams(location.search).get('count') ?? 1000)
  const focusedIndex = Math.floor(count * 0.6)
  const idScenario = new URLSearchParams(location.search).get('userId')
  const contrast = new URLSearchParams(location.search).has('contrast')
  const color = new URLSearchParams(location.search).has('red') ? '#ff0000' : '#000080'
  let showSearch = $state(count <= 1000)
  const messages = Array.from(
    { length: count },
    (_, i) =>
      new TwitchChatMessage(
        '',
        contrast ? { color, ...(i === focusedIndex ? { 'first-msg': '1' } : {}) } : {},
        `popup-${i}`,
        start + i * 1000,
        'fixture',
        'viewer',
        contrast
          ? `\u0001ACTION Message ${i} waves @viewer\u0001`
          : `Message ${i} ${i % 2 ? 'odd' : 'even'} ${'ordinary text '.repeat(i % 5)} ${i % 7 === 0 ? 'FixtureBase' : ''}`
      )
  )
  // Main-window history, complete or with a gap in the middle, with messages that mention another colored user.
  const loaded = new URLSearchParams(location.search).get('loaded')
  if (loaded) {
    messages.forEach((message, i) => {
      if (i % 2 === 0) message.message = `Message ${i} @friend`
      else {
        message.username = 'friend'
        message.tags['color'] = i < 500 ? '#ff8080' : '#80ff80'
      }
    })
  }
  if (new URLSearchParams(location.search).has('reference')) {
    messages[focusedIndex]!.tags['reply-parent-msg-id'] = `popup-${focusedIndex - 1}`
  }
  if (idScenario && idScenario !== 'missing') {
    messages[idScenario === 'late' ? 0 : focusedIndex - 1]!.tags['user-id'] = '123456'
  }
  const history = new Promise<void>((resolve) => {
    window.resolveFixtureHistory = resolve
  })
  ChatService.prototype.updateVideoInfo = async function (info) {
    this.currentPotPlayerInfo = info
    return true
  }
  window.fixtureFullHistoryCalls = 0
  ChatService.prototype.getMessagesBetweenTimes = async function () {
    window.fixtureFullHistoryCalls!++
    await history
    this.updateMessageData(messages)
    return messages
  }
  const context: SearchContext & UserWindowContext = {
    username: 'viewer',
    clickedMessage: idScenario
      ? new TwitchChatMessage(
          '',
          { 'user-id': '999999' },
          'mention',
          start,
          'fixture',
          'other',
          '@viewer'
        )
      : messages[focusedIndex]!,
    focusedMessage: messages[focusedIndex]!,
    timestampOffset:
      Number(new URLSearchParams(location.search).get('globalOffset') ?? 0) +
      Number(new URLSearchParams(location.search).get('sessionOffset') ?? 0),
    potplayerInfo: {
      hwnd: {} as HWND,
      pid: 1,
      title: 'Fixture recording',
      channel: 'fixture',
      startTime: start
    },
    initialMessages: idScenario
      ? [messages[focusedIndex - 1]!]
      : messages.slice(focusedIndex - 100, focusedIndex + 100),
    loadedMessages:
      loaded === 'partial'
        ? [...messages.slice(0, 100), ...messages.slice(400)]
        : loaded || count > 1000
          ? messages
          : [],
    loadedRangeComplete: loaded === 'full',
    searchRange: { startTime: start, endTime: start + (count - 1) * 1000 },
    focusMessage: (message) => {
      window.fixtureUrl = message.getId()
    },
    onUsernameClick: (info) => {
      window.fixtureUsername = info.username
    },
    searchUsername: (username) => {
      window.fixtureUsername = username
    }
  }
  onMount(() => {
    window.fixtureShowSearch = () => {
      showSearch = true
    }
    window.fixtureReady = true
  })
</script>

<div style="height:800px;width:600px;margin:auto">
  {#if new URLSearchParams(location.search).get('popup') === 'search'}
    {#if showSearch}<Search {context} />{/if}
  {:else}
    <UserWindow {context} />
  {/if}
</div>
