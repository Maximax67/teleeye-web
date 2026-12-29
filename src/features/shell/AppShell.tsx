import { useCallback, useEffect } from 'react';
import { MessagesSquare } from 'lucide-react';
import { chatHref, goBack, navigate, useRoute, type Route, type ThreadRef } from '@/lib/router';
import { useLayoutMode, useViewportVars, type LayoutMode } from '@/lib/hooks';
import { GENERAL_TOPIC_ID } from '@/lib/topics';
import { useChats } from '@/stores/chats';
import { useChatsLive } from '@/stores/live';
import { useOrganizer } from '@/stores/organizer';
import { clampSidebar, useSettings } from '@/stores/settings';
import { ChatList } from '../chats/ChatList';
import { ConversationView } from '../conversation/ConversationView';
import { TopicList } from '../topics/TopicList';
import { ConnectionBanner } from './ConnectionBanner';
import { Resizer } from './Resizer';
import { lastTopicOf, rememberTopic } from './lastTopic';
import { useShortcuts } from './useShortcuts';

const PANEL_WIDTH = 400;
const TABLET_SIDEBAR = 330;

function EmptyMain() {
  return (
    <div className="wallpaper grid min-w-0 flex-1 place-items-center p-6">
      <div className="bg-chip text-ink-muted shadow-soft flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium backdrop-blur-sm">
        <MessagesSquare size={16} /> Select a chat to start reading
      </div>
    </div>
  );
}

type ChatRoute = Extract<Route, { name: 'chat' }>;

/**
 * Maps the route to panes for the current layout (phone: one pane, tablet: list + main,
 * desktop: list + topics + conversation + thread panel).
 */
function ChatPanes({ route, layout }: { route: ChatRoute; layout: LayoutMode }) {
  const chat = useChats((s) => s.byId[route.chatId]);
  const isForum = !!chat?.is_forum;
  const thread = route.thread;

  useEffect(() => {
    if (!chat)
      void useChats
        .getState()
        .fetchChat(route.chatId)
        .catch(() => undefined);
  }, [chat, route.chatId]);

  // remember the open topic; on desktop a bare forum URL reopens it (General by default)
  useEffect(() => {
    if (isForum && thread?.kind === 'topic') rememberTopic(route.chatId, thread.id);
  }, [isForum, thread, route.chatId]);
  useEffect(() => {
    if (layout === 'desktop' && isForum && !thread) {
      navigate(
        chatHref(route.chatId, {
          kind: 'topic',
          id: lastTopicOf(route.chatId) ?? GENERAL_TOPIC_ID,
        }),
        { replace: true },
      );
    }
  }, [layout, isForum, thread, route.chatId]);

  const toChat = useCallback(() => goBack(chatHref(route.chatId)), [route.chatId]);
  const toHome = useCallback(() => goBack('#/'), []);
  const closePanel = useCallback(
    () => navigate(chatHref(route.chatId), { replace: true }),
    [route.chatId],
  );

  // forum topic list: its own screen on phone / tablet, a column on desktop
  if (isForum && chat) {
    const selected: ThreadRef | null = thread && thread.kind !== 'reply' ? thread : null;
    if (!thread || thread.kind === 'reply') {
      if (layout === 'desktop') return <EmptyMain />; // redirect to the last topic is on its way
      return (
        <TopicList
          chat={chat}
          selected={null}
          variant="page"
          onBack={layout === 'phone' ? toHome : undefined}
          className="min-w-0 flex-1"
        />
      );
    }
    return (
      <>
        {layout === 'desktop' ? (
          <TopicList
            chat={chat}
            selected={selected}
            variant="column"
            className="w-[300px] shrink-0"
          />
        ) : null}
        <div className="flex min-w-0 flex-1">
          <ConversationView
            chatId={route.chatId}
            thread={thread}
            focus={route.focus}
            variant="main"
            onBack={layout === 'desktop' ? undefined : toChat}
          />
        </div>
      </>
    );
  }

  // non-forum chats: reply threads open beside the chat on desktop, instead of it elsewhere
  if (thread?.kind === 'reply') {
    if (layout === 'desktop') {
      return (
        <>
          <div className="flex min-w-0 flex-1">
            <ConversationView chatId={route.chatId} thread={null} focus={null} variant="main" />
          </div>
          <div className="border-line flex shrink-0 border-l" style={{ width: PANEL_WIDTH }}>
            <ConversationView
              chatId={route.chatId}
              thread={thread}
              focus={route.focus}
              variant="panel"
              onClose={closePanel}
            />
          </div>
        </>
      );
    }
    return (
      <div className="flex min-w-0 flex-1">
        <ConversationView
          chatId={route.chatId}
          thread={thread}
          focus={route.focus}
          variant="main"
          onBack={toChat}
        />
      </div>
    );
  }
  return (
    <div className="flex min-w-0 flex-1">
      <ConversationView
        chatId={route.chatId}
        thread={thread}
        focus={route.focus}
        variant="main"
        onBack={layout === 'phone' ? toHome : undefined}
      />
    </div>
  );
}

/** The signed-in app: chat list + whatever the route shows next to it. */
export function AppShell() {
  const route = useRoute();
  const layout = useLayoutMode();
  const sidebarWidth = useSettings((s) => s.sidebarWidth);
  useViewportVars();
  useChatsLive(true);

  const chatId = route.name === 'chat' ? route.chatId : null;
  const hasThread = route.name === 'chat' && route.thread?.kind === 'reply';
  const closePanel = useCallback(() => {
    if (chatId != null) navigate(chatHref(chatId), { replace: true });
  }, [chatId]);
  const leave = useCallback(() => navigate('#/'), []);
  useShortcuts({ chatId, panelOpen: hasThread && layout === 'desktop', closePanel, leave });

  // on a phone the route says which list is shown; wider screens keep the archive beside a chat
  useEffect(() => {
    if (route.name === 'archive') useOrganizer.getState().setScreen('archive');
    else if (route.name === 'home' && layout === 'phone') {
      useOrganizer.getState().setScreen('main');
    }
  }, [route.name, layout]);

  // phone: one pane at a time. The list is shown on the home and archive routes only.
  const listVisible =
    layout !== 'phone' ||
    route.name === 'home' ||
    route.name === 'archive' ||
    route.name === 'notfound';
  const width =
    layout === 'desktop' ? sidebarWidth : layout === 'tablet' ? TABLET_SIDEBAR : undefined;

  return (
    <div className="bg-canvas text-ink flex h-full min-h-0 w-full flex-col overflow-hidden">
      <ConnectionBanner />
      <div className="flex min-h-0 flex-1">
        {listVisible ? (
          <aside
            className={
              layout === 'phone' ? 'flex min-w-0 flex-1' : 'border-line flex shrink-0 border-r'
            }
            style={width ? { width } : undefined}
          >
            <ChatList selectedChatId={chatId} className="w-full" />
          </aside>
        ) : null}
        {layout === 'desktop' && listVisible ? (
          <Resizer
            width={sidebarWidth}
            onChange={(w) => useSettings.getState().update({ sidebarWidth: clampSidebar(w) })}
          />
        ) : null}
        {route.name === 'chat' ? (
          <ChatPanes route={route} layout={layout} />
        ) : layout !== 'phone' ? (
          <EmptyMain />
        ) : null}
      </div>
    </div>
  );
}
