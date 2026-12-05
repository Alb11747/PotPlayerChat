<script lang="ts">
  import Chat from '@/renderer/src/components/Chat.svelte'
  import { ChatService } from '@/core/chat/twitch-chat'
  import {
    TwitchChatMessage,
    TwitchSystemMessage,
    type TwitchMessage
  } from '@/core/chat/twitch-msg'
  import { settings, settingsReady, applyAppearance } from '@/renderer/src/state/settings.svelte'
  import { onMount } from 'svelte'

  const references = new URLSearchParams(location.search).has('references')
  const messages: TwitchMessage[] = Array.from(
    { length: 200 },
    (_, i) =>
      new TwitchChatMessage(
        '',
        references && i === 197
          ? { 'reply-parent-msg-id': 'main-0', 'reply-thread-parent-msg-id': 'main-1' }
          : references && i === 196
            ? { 'reply-parent-msg-id': 'missing' }
            : {},
        `main-${i}`,
        1700000000000 + i * 1000,
        'fixture',
        'viewer',
        `Message ${i} ${i % 7 === 0 ? `https://fixture.test/${i}` : 'ordinary text '.repeat(i % 5)}`
      )
  )
  if (references) {
    messages[198] = new TwitchSystemMessage(
      '',
      { login: 'viewer', 'target-msg-id': 'main-1' },
      messages[198]!.timestamp,
      'CLEARMSG',
      'fixture',
      'Removed fixture message'
    )
  }
  ChatService.prototype.updateVideoInfo = async function () {
    if (references) this.currentChatData = messages
    return true
  }
  let holdNextRead = false
  window.fixtureHoldMessages = () => {
    holdNextRead = true
  }
  ChatService.prototype.getMessagesForTime = async () => {
    if (holdNextRead) {
      holdNextRead = false
      await new Promise<void>((resolve) => {
        window.fixtureReleaseMessages = resolve
      })
      // A source-invalidated service request returns no rows.
      return []
    }
    return references ? messages.slice(100) : [...messages]
  }
  onMount(() => {
    void settingsReady.then(() => {
      settings.interface.enableInlineImagePreviews = true
      window.fixtureDisplay = (layout, timestamps) => {
        settings.interface.layout = layout
        settings.interface.showTimestamps = timestamps
        applyAppearance()
      }
      window.fixtureReady = true
    })
  })
</script>

<Chat />
