import type { Message } from '@/botapi';

// ---- auth -------------------------------------------------------------------------------------
export type UserRole = 'user' | 'admin' | 'god';

export interface User {
  id: number;
  email: string;
  username: string;
  is_banned: boolean;
  email_verified: boolean;
  role: UserRole;
}

export interface Tokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  refresh_expires_in: number;
}

export interface Session {
  id: number;
  name?: string | null;
  created_at: string;
  updated_at: string;
  is_current: boolean;
}

// ---- bots -------------------------------------------------------------------------------------
export type UserBotRole = 'owner' | 'viewer';

export interface Bot {
  id: number;
  first_name: string;
  last_name?: string | null;
  username: string;
  can_join_groups?: boolean;
  can_read_all_group_messages?: boolean;
  supports_inline_queries?: boolean;
  can_connect_to_business?: boolean;
  has_main_web_app?: boolean;
  role?: UserBotRole | null;
}

/** A person the bot is shared with (`GET /telegram/bots/{id}/users`). */
export interface BotMember {
  id: number;
  username: string;
  is_banned: boolean;
  bot_role: UserBotRole;
}

export interface BotMembers {
  users: BotMember[];
  limit: number;
}

export interface WebhookInfo {
  url: string | null;
  has_custom_certificate?: boolean;
  pending_update_count?: number;
  last_error_date?: number | null;
  last_error_message?: string | null;
  last_synchronization_error_date?: number | null;
  max_connections?: number | null;
  allowed_updates?: string[] | null;
}

export interface WebhookRequest {
  url?: string | null;
  max_connections?: number | null;
  allowed_updates?: string[] | null;
  drop_pending_updates?: boolean | null;
  secret_token?: string | null;
}

// ---- chats & threads (docs/API_CONTRACT.md) -----------------------------------------------------
export type ChatType = 'private' | 'group' | 'supergroup' | 'channel';

export interface ReadPointer {
  message_thread_id: number;
  message_id: number;
}

export interface ChatDto {
  id: number;
  type: ChatType;
  title?: string | null;
  username?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  is_forum?: boolean | null;
  is_direct_messages?: boolean | null;
  last_message?: Message | null;
  read_messages?: ReadPointer[] | null;
  unread_count?: number | null;
  bot_ids?: number[] | null;
  can_send?: boolean | null;
  send_bot_ids?: number[] | null;
  /** unix seconds when the user pinned the chat; null = not pinned */
  pinned_at?: number | null;
  is_archived?: boolean | null;
}

export interface ChatsPage {
  items: ChatDto[];
  total: number;
  page: number;
  size: number;
  pages: number;
}

export interface ChatsSync {
  server_time: number;
  items: ChatDto[];
  truncated: boolean;
}

export interface UnreadChat {
  chat_id: number;
  unread_count: number;
  is_archived: boolean;
}

/** Every chat with unread messages, for badges on lists that are only partly loaded. */
export interface ChatsSummary {
  unread: UnreadChat[];
  archived_count: number;
}

export interface ChatPreferencesBody {
  pinned?: boolean;
  archived?: boolean;
}

export interface FolderDto {
  id: number;
  name: string;
  chat_ids: number[];
}

export interface FoldersResponse {
  folders: FolderDto[];
  max_folders: number;
  max_chats: number;
}

export type NameSource = 'edited' | 'created' | 'reply' | 'default' | null;

export interface ThreadDto {
  thread_id: number;
  kind: 'topic' | 'reply';
  is_general: boolean;
  name?: string | null;
  name_source?: NameSource;
  icon_color?: number | null;
  icon_custom_emoji_id?: string | null;
  is_closed?: boolean;
  is_hidden?: boolean;
  last_message?: Message | null;
  root_message?: Message | null;
  message_count: number;
  unread_count: number;
}

export interface ThreadsResponse {
  is_forum: boolean;
  items: ThreadDto[];
}

export interface MessagesPage {
  items: Message[];
  has_more_older: boolean;
  has_more_newer: boolean;
}

export interface MessagesQuery {
  bots?: readonly number[];
  /** Forum topic id, or the root message id of a reply thread in a non-forum chat. */
  message_thread_id?: number | null;
  limit?: number;
  before_id?: number;
  after_id?: number;
  around_id?: number;
}

export interface SendMessageBody {
  text: string;
  bot_id?: number | null;
  reply_to_message_id?: number | null;
  message_thread_id?: number | null;
  parse_mode?: 'HTML' | 'MarkdownV2' | null;
  disable_notification?: boolean;
  disable_link_preview?: boolean;
}

export interface MarkReadBody {
  message_thread_id?: number;
  message_id?: number;
}

export interface MarkReadResult {
  message_thread_id: number;
  message_id: number;
  thread_unread_count: number;
  chat_unread_count: number;
}
