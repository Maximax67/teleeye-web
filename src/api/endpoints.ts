import type { Message } from '@/botapi';
import type { HttpClient } from './http';
import type {
  Bot,
  BotMember,
  BotMembers,
  ChatDto,
  ChatPreferencesBody,
  ChatsPage,
  ChatsSummary,
  ChatsSync,
  FolderDto,
  FoldersResponse,
  MarkReadBody,
  MarkReadResult,
  MessagesPage,
  MessagesQuery,
  SendMessageBody,
  Session,
  ThreadsResponse,
  Tokens,
  User,
  UserBotRole,
  WebhookInfo,
  WebhookRequest,
} from './types';

interface Signal {
  signal?: AbortSignal;
}

export interface ListChatsQuery extends Signal {
  page?: number;
  size?: number;
  bots?: readonly number[];
  chatTypes?: readonly string[];
  search?: string;
  /** true: only archived chats; false: leave them out; omitted: everything */
  archived?: boolean;
  folderId?: number;
}

/** Every call the UI makes. Stores receive this object, so tests can swap in a fake. */
export function createApi(http: HttpClient) {
  const t = '/telegram';
  return {
    http,

    async health(baseUrl: string, signal?: AbortSignal): Promise<boolean> {
      try {
        const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/health`, {
          signal: signal ?? AbortSignal.timeout(6000),
          credentials: 'omit',
        });
        return res.ok;
      } catch {
        return false;
      }
    },

    auth: {
      login(identifier: string, password: string): Promise<Tokens> {
        const body = identifier.includes('@')
          ? { email: identifier, password }
          : { username: identifier, password };
        return http.json<Tokens>('/auth/login', { method: 'POST', body, auth: false });
      },
      register(email: string, username: string, password: string): Promise<Tokens> {
        return http.json<Tokens>('/auth/register', {
          method: 'POST',
          body: { email, username, password },
          auth: false,
        });
      },
      me(signal?: AbortSignal): Promise<User> {
        return http.json<User>('/auth/me', { signal });
      },
      logout: () => http.none('/auth/logout', { method: 'POST' }),
      logoutAll: () => http.none('/auth/logout_all', { method: 'POST' }),
      forgotPassword: (email: string) =>
        http.none('/auth/password/forgot', { method: 'POST', body: { email }, auth: false }),
      resetPassword: (email: string, otp: string, newPassword: string) =>
        http.none('/auth/password/reset', {
          method: 'POST',
          body: { email, otp, new_password: newPassword },
          auth: false,
        }),
      changePassword: (email: string, oldPassword: string, newPassword: string) =>
        http.none('/auth/password/change', {
          method: 'POST',
          body: { email, old_password: oldPassword, new_password: newPassword },
        }),
      sendEmailConfirmation: () => http.none('/auth/email/send-confirmation', { method: 'POST' }),
      verifyEmail: (otp: string, userId: number) =>
        http.none('/auth/email/verify', {
          method: 'POST',
          body: { otp, user_id: userId },
          auth: false,
        }),
      changeEmail: (newEmail: string) =>
        http.none('/auth/email/change', { method: 'POST', body: { new_email: newEmail } }),
      sessions: (signal?: AbortSignal) =>
        http.json<{ sessions: Session[] }>('/auth/sessions', { signal }),
      revokeSession: (id: number) => http.none(`/auth/sessions/${id}`, { method: 'DELETE' }),
    },

    bots: {
      list: (signal?: AbortSignal) => http.json<{ bots: Bot[] }>(`${t}/bots`, { signal }),
      add: (token: string) => http.json<Bot>(`${t}/bots`, { method: 'POST', body: { token } }),
      remove: (id: number) => http.none(`${t}/bots/${id}`, { method: 'DELETE' }),
      members: (id: number, signal?: AbortSignal) =>
        http.json<BotMembers>(`${t}/bots/${id}/users`, { signal }),
      /** Shares the bot, or changes the role of someone it is already shared with. */
      setMember: (id: number, who: { email: string } | { username: string }, role: UserBotRole) =>
        http.json<BotMember>(`${t}/bots/${id}/users`, { method: 'PUT', body: { ...who, role } }),
      removeMember: (id: number, userId: number) =>
        http.none(`${t}/bots/${id}/users/${userId}`, { method: 'DELETE' }),
      getWebhook: (id: number) => http.json<WebhookInfo>(`${t}/bots/${id}/webhook`),
      setWebhook: (id: number, body: WebhookRequest) =>
        http.json<{ detail: string }>(`${t}/bots/${id}/webhook`, { method: 'PUT', body }),
      deleteWebhook: (id: number, dropPending = true) =>
        http.none(`${t}/bots/${id}/webhook`, {
          method: 'DELETE',
          query: { drop_pending_updates: dropPending },
        }),
    },

    chats: {
      list(q: ListChatsQuery = {}): Promise<ChatsPage> {
        return http.json<ChatsPage>(`${t}/chats`, {
          signal: q.signal,
          query: {
            page: q.page,
            size: q.size,
            bots: q.bots,
            chat_types: q.chatTypes,
            search: q.search?.trim() || undefined,
            archived: q.archived,
            folder_id: q.folderId,
          },
        });
      },
      sync(since: number | null, bots: readonly number[] | undefined, signal?: AbortSignal) {
        return http.json<ChatsSync>(`${t}/chats/sync`, {
          signal,
          query: { since, bots },
        });
      },
      get(chatId: number, bots?: readonly number[], signal?: AbortSignal): Promise<ChatDto> {
        return http.json<ChatDto>(`${t}/chats/${chatId}`, { signal, query: { bots } });
      },
      messages(chatId: number, q: MessagesQuery = {}, signal?: AbortSignal): Promise<MessagesPage> {
        return http.json<MessagesPage>(`${t}/chats/${chatId}/messages`, {
          signal,
          query: {
            bots: q.bots,
            message_thread_id: q.message_thread_id,
            limit: q.limit,
            before_id: q.before_id,
            after_id: q.after_id,
            around_id: q.around_id,
          },
        });
      },
      message(
        chatId: number,
        messageId: number,
        bots?: readonly number[],
        signal?: AbortSignal,
      ): Promise<Message> {
        return http.json<Message>(`${t}/chats/${chatId}/messages/${messageId}`, {
          signal,
          query: { bots },
        });
      },
      send(chatId: number, body: SendMessageBody, signal?: AbortSignal): Promise<Message> {
        return http.json<Message>(`${t}/chats/${chatId}/messages`, {
          method: 'POST',
          body,
          signal,
          timeoutMs: 45_000,
        });
      },
      markRead(chatId: number, body: MarkReadBody, signal?: AbortSignal): Promise<MarkReadResult> {
        return http.json<MarkReadResult>(`${t}/chats/${chatId}/messages/read`, {
          method: 'PUT',
          body,
          signal,
        });
      },
      summary(bots?: readonly number[], signal?: AbortSignal): Promise<ChatsSummary> {
        return http.json<ChatsSummary>(`${t}/chats/summary`, { signal, query: { bots } });
      },
      /** Reads everything in the given chats (every topic of a forum). */
      markManyRead(chatIds: readonly number[], bots?: readonly number[]) {
        return http.json<{ items: ChatDto[] }>(`${t}/chats/mark-read`, {
          method: 'POST',
          body: { chat_ids: chatIds },
          query: { bots },
        });
      },
      setPreferences(chatId: number, body: ChatPreferencesBody, bots?: readonly number[]) {
        return http.json<ChatDto>(`${t}/chats/${chatId}/preferences`, {
          method: 'PATCH',
          body,
          query: { bots },
        });
      },
      threads(
        chatId: number,
        bots?: readonly number[],
        signal?: AbortSignal,
      ): Promise<ThreadsResponse> {
        return http.json<ThreadsResponse>(`${t}/chats/${chatId}/threads`, {
          signal,
          query: { bots },
        });
      },
    },

    folders: {
      list: (signal?: AbortSignal) => http.json<FoldersResponse>(`${t}/folders`, { signal }),
      create: (name: string, chatIds: readonly number[]) =>
        http.json<FolderDto>(`${t}/folders`, {
          method: 'POST',
          body: { name, chat_ids: chatIds },
        }),
      update: (id: number, body: { name?: string; chat_ids?: readonly number[] }) =>
        http.json<FolderDto>(`${t}/folders/${id}`, { method: 'PATCH', body }),
      remove: (id: number) => http.none(`${t}/folders/${id}`, { method: 'DELETE' }),
      addChat: (id: number, chatId: number) =>
        http.json<FolderDto>(`${t}/folders/${id}/chats/${chatId}`, { method: 'PUT' }),
      removeChat: (id: number, chatId: number) =>
        http.json<FolderDto>(`${t}/folders/${id}/chats/${chatId}`, { method: 'DELETE' }),
      reorder: (ids: readonly number[]) =>
        http.json<FoldersResponse>(`${t}/folders/order`, { method: 'PUT', body: { ids } }),
    },

    files: {
      file(
        uniqueId: string,
        opts: { botId?: number; typeHint?: string; signal?: AbortSignal } = {},
      ) {
        return http.blob(`${t}/files/${encodeURIComponent(uniqueId)}`, {
          query: { bot_id: opts.botId },
          signal: opts.signal,
          typeHint: opts.typeHint,
          timeoutMs: 120_000,
        });
      },
      userAvatar(userId: number, signal?: AbortSignal) {
        return http.blob(`${t}/users/${userId}/avatar`, { signal, typeHint: 'image/jpeg' });
      },
      chatAvatar(chatId: number, botId?: number, signal?: AbortSignal) {
        return http.blob(`${t}/chats/${chatId}/avatar`, {
          signal,
          query: { bot_id: botId },
          typeHint: 'image/jpeg',
        });
      },
    },
  };
}

export type Api = ReturnType<typeof createApi>;
