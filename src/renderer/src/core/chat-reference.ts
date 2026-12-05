import type { TwitchChatMessage, TwitchMessage } from '@/core/chat/twitch-msg'

export const REPLY_REFERENCE_SYMBOL = '↪'

export function chatReferenceId(message: TwitchMessage): string | undefined {
  if (message.type === 'chat') return message.replyParentMsgId || message.replyThreadParentMsgId
  if (message.command === 'CLEARMSG') return message.tags['target-msg-id'] || undefined
  return undefined
}

export function findReferencedMessage(
  id: string,
  ...sources: (readonly TwitchMessage[])[]
): TwitchChatMessage | undefined {
  for (const messages of sources) {
    const target = messages.find(
      (message): message is TwitchChatMessage => message.type === 'chat' && message.id === id
    )
    if (target) return target
  }
  return undefined
}
