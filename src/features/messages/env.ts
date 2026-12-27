import { createContext, useContext } from 'react';
import type { Bot, ChatType } from '@/api';
import type { Message } from '@/botapi';
import type { ViewerItem } from './mediaUtils';

export interface MessageActions {
  reply: (m: Message) => void;
  jumpTo: (messageId: number) => void;
  openThread: (rootId: number) => void;
  openViewer: (items: ViewerItem[], index: number) => void;
  showJson: (m: Message) => void;
}

/** What a message needs to know about the conversation it is rendered in (kept out of the props). */
export interface MessageEnv {
  chatId: number;
  chatType: ChatType | null;
  isForum: boolean;
  /** Root message of the reply thread on screen; replies to it need no quote there. */
  threadRootId: number | null;
  myBotIds: ReadonlySet<number>;
  chatBotIds: readonly number[];
  bots: ReadonlyMap<number, Bot>;
  replyCounts: ReadonlyMap<number, number>;
  canReply: boolean;
  actions: MessageActions;
}

export const MessageEnvContext = createContext<MessageEnv | null>(null);

export function useMessageEnv(): MessageEnv {
  const env = useContext(MessageEnvContext);
  if (!env) throw new Error('MessageEnvContext is missing');
  return env;
}
