import { useEffect, useMemo, useState, useRef } from 'react';
import { Lock, SearchX } from 'lucide-react';
import type { Message } from '@/botapi';
import { chatHref, navigate, type ThreadRef } from '@/lib/router';
import { makeScope, messageKey, scopeKey, type Scope } from '@/lib/scope';
import { GENERAL_TOPIC_ID } from '@/lib/topics';
import { useBots } from '@/stores/bots';
import { unreadOf, useChats } from '@/stores/chats';
import { useConversationLive, useThreadsLive } from '@/stores/live';
import { useMessages } from '@/stores/messages';
import { useSettings } from '@/stores/settings';
import { useReplyCounts, useTopicView } from '@/stores/threads';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/EmptyState';
import { Skeleton, Spinner } from '@/ui/Spinner';
import { MessageEnvContext, type MessageActions, type MessageEnv } from '../messages/env';
import { MediaViewer } from '../messages/MediaViewer';
import type { ViewerItem } from '../messages/mediaUtils';
import { MessageInfoDialog } from '../messages/MessageInfo';
import { viewerItemOf } from '../messages/messageMedia';
import { ChatInfoDialog } from './ChatInfo';
import { Composer } from './Composer';
import { ConversationHeader } from './ConversationHeader';
import { MessageList } from './MessageList';

export interface ConversationViewProps {
  chatId: number;
  thread: ThreadRef | null;
  /** message to open on (`?m=`) */
  focus: number | null;
  variant: 'main' | 'panel';
  /** phone: back to the list */
  onBack?: () => void;
  /** panel: close */
  onClose?: () => void;
}

/** Viewer items for every photo, video and GIF in the loaded window, oldest first. */
function loadedGallery(scope: Scope): ViewerItem[] {
  const { windows, cache } = useMessages.getState();
  const items: ViewerItem[] = [];
  for (const id of windows[scopeKey(scope)]?.ids ?? []) {
    const message = cache[messageKey(scope.chatId, id)];
    const item = message && !message.has_media_spoiler ? viewerItemOf(message) : null;
    if (item) items.push(item);
  }
  return items;
}

function Placeholder({
  variant,
  onBack,
}: {
  variant: ConversationViewProps['variant'];
  onBack?: () => void;
}) {
  return (
    <div className="bg-canvas flex h-full min-h-0 flex-1 flex-col" aria-busy="true">
      <div className="border-line pt-safe flex min-h-14 items-center gap-3 border-b px-3">
        {onBack ? (
          <Button variant="ghost" size="sm" onClick={onBack}>
            Back
          </Button>
        ) : null}
        <Skeleton className="size-10 rounded-full" />
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-3.5 w-40" />
          <Skeleton className="h-3 w-24" />
        </div>
      </div>
      <div className="wallpaper grid flex-1 place-items-center">
        {variant ? <Spinner size={28} className="text-ink-subtle" /> : null}
      </div>
    </div>
  );
}

/** One conversation: header, message list, composer, and the dialogs that belong to them. */
export function ConversationView(props: ConversationViewProps) {
  const { chatId, thread } = props;
  const chat = useChats((s) => s.byId[chatId]);
  const missing = useChats((s) => s.missing[chatId]);

  useEffect(() => {
    if (!chat)
      void useChats
        .getState()
        .fetchChat(chatId)
        .catch(() => undefined);
  }, [chat, chatId]);

  if (!chat) {
    if (missing !== undefined) {
      return (
        <div className="bg-canvas flex h-full flex-1 flex-col">
          <EmptyState
            icon={<SearchX size={26} />}
            title="Chat not found"
            action={
              props.onBack || props.onClose ? (
                <Button onClick={props.onBack ?? props.onClose}>Go back</Button>
              ) : (
                <Button onClick={() => navigate('#/')}>Open chat list</Button>
              )
            }
          >
            This chat does not exist, none of your bots is in it, or you have no access. If you
            filtered by bot, check the filter in the chat list.
          </EmptyState>
        </div>
      );
    }
    return <Placeholder variant={props.variant} onBack={props.onBack} />;
  }
  const t = thread ? `${thread.kind}:${'id' in thread ? thread.id : 'all'}` : '-';
  return <Inner key={`${chatId}|${t}`} {...props} chat={chat} />;
}

function Inner({
  chat,
  thread,
  focus,
  variant,
  onBack,
  onClose,
}: ConversationViewProps & {
  chat: NonNullable<ReturnType<typeof useChats.getState>['byId'][number]>;
}) {
  // primitives, so a re-parsed route with the same content does not rebuild the scope and everything under it
  const threadKind = thread?.kind ?? null;
  const threadId = thread && 'id' in thread ? thread.id : 0;
  const scope = useMemo(
    () =>
      makeScope(
        chat.id,
        threadKind === 'all'
          ? { kind: 'all' }
          : threadKind
            ? { kind: threadKind, id: threadId }
            : null,
      ),
    [chat.id, threadKind, threadId],
  );
  const key = scopeKey(scope);
  const isForum = !!chat.is_forum;
  const topicId = scope.thread?.kind === 'topic' ? scope.thread.id : null;
  const topic = useTopicView(isForum ? chat.id : null, topicId);
  const botsList = useBots((s) => s.bots);
  const bots = useMemo(() => new Map(botsList.map((b) => [b.id, b])), [botsList]);
  const myBotIds = useMemo(() => new Set(botsList.map((b) => b.id)), [botsList]);

  // threads: topics of a forum (names, unread) and reply counts of other group chats
  const wantsThreads = isForum || chat.type !== 'private';
  useThreadsLive(chat.id, wantsThreads);
  useConversationLive(scope);
  const replyCounts = useReplyCounts(!isForum && chat.type !== 'private' ? chat.id : null);

  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [viewer, setViewer] = useState<{ items: ViewerItem[]; index: number } | null>(null);
  const [info, setInfo] = useState<Message | null>(null);
  const [chatInfo, setChatInfo] = useState(false);

  // Open the conversation (and jump to `?m=`). The focus parameter is consumed so a reload starts
  // clean; dropping it must not open the conversation a second time, which would abort the jump.
  const openedKey = useRef<string | null>(null);
  useEffect(() => {
    if (focus == null && openedKey.current === key) return;
    openedKey.current = key;
    void useMessages.getState().open(scope, { focus });
    if (focus != null) navigate(chatHref(chat.id, thread, null), { replace: true });
    // `scope`/`thread` are derived from `key`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, focus]);

  const actions = useMemo<MessageActions>(
    () => ({
      reply: (m) => setReplyTo(m),
      jumpTo: (id) => void useMessages.getState().jumpTo(scope, id),
      openThread: (rootId) => navigate(chatHref(chat.id, { kind: 'reply', id: rootId })),
      // swiping in the viewer walks through every photo and video loaded for this conversation
      openViewer: (items, index) => {
        const gallery = loadedGallery(scope);
        const at = gallery.findIndex((g) => g.uniqueId === items[index]?.uniqueId);
        setViewer(at >= 0 ? { items: gallery, index: at } : { items, index });
      },
      showJson: (m) => setInfo(m),
    }),
    [scope, chat.id],
  );

  const readOnly = useSettings((s) => s.readOnly);
  const canReply = !readOnly && chat.can_send !== false && (chat.send_bot_ids?.length ?? 0) > 0;
  const env = useMemo<MessageEnv>(
    () => ({
      chatId: chat.id,
      chatType: chat.type,
      isForum,
      threadRootId: threadKind === 'reply' ? threadId : null,
      myBotIds,
      chatBotIds: chat.bot_ids ?? [],
      bots,
      replyCounts,
      canReply,
      actions,
    }),
    [
      chat.id,
      chat.type,
      isForum,
      threadKind,
      threadId,
      myBotIds,
      chat.bot_ids,
      bots,
      replyCounts,
      canReply,
      actions,
    ],
  );

  const unread = topicId != null ? (topic?.unread ?? 0) : scope.thread ? 0 : unreadOf(chat);
  const allTopics = isForum && thread?.kind === 'all';
  let heading: string | null = null;
  if (allTopics) heading = 'All messages';
  else if (topicId != null)
    heading = topic?.name ?? (topicId === GENERAL_TOPIC_ID ? 'General' : `Topic ${topicId}`);
  else if (scope.thread?.kind === 'reply') heading = 'Thread';

  return (
    <MessageEnvContext.Provider value={env}>
      <section
        className="bg-canvas flex h-full min-h-0 min-w-0 flex-1 flex-col"
        aria-label={heading ?? 'Conversation'}
      >
        <ConversationHeader
          chat={chat}
          heading={heading}
          variant={variant}
          onBack={onBack}
          onClose={onClose}
          onInfo={() => setChatInfo(true)}
        />
        {topic?.closed ? (
          <div className="bg-warning/12 text-ink-muted flex items-center justify-center gap-2 px-3 py-1.5 text-xs">
            <Lock size={13} /> This topic is closed
          </div>
        ) : null}
        <MessageList
          scope={scope}
          chat={chat}
          unread={unread}
          labelTopics={allTopics}
          onJumpToMessage={actions.jumpTo}
        />
        {readOnly ? (
          // safe mode: nothing to type into; keep the list clear of the home indicator
          <div className="pb-safe shrink-0" />
        ) : (
          <Composer
            key={key}
            scope={scope}
            chat={chat}
            bots={bots}
            replyTo={replyTo}
            onCancelReply={() => setReplyTo(null)}
            onSent={() => void useMessages.getState().jumpToLatest(scope)}
            autoFocus={variant === 'main'}
          />
        )}
      </section>
      {viewer ? (
        <MediaViewer
          items={viewer.items}
          index={viewer.index}
          onIndex={(i) => setViewer((v) => (v ? { ...v, index: i } : v))}
          onClose={() => setViewer(null)}
        />
      ) : null}
      <MessageInfoDialog message={info} bots={bots} onClose={() => setInfo(null)} />
      {chatInfo ? (
        <ChatInfoDialog chat={chat} bots={bots} onClose={() => setChatInfo(false)} />
      ) : null}
    </MessageEnvContext.Provider>
  );
}
