import { describe, expect, it } from 'vitest';
import type { MessageLike } from '@/botapi';
import {
  effectiveTopic,
  foldTopicMeta,
  isTopicPseudoReply,
  topicDisplayName,
  type TopicMeta,
} from './topics';

const m = (over: Partial<MessageLike> & { message_id: number }): MessageLike =>
  ({ date: 1, ...over }) as MessageLike;

const created = (id: number, name: string, color = 7322096): MessageLike =>
  m({
    message_id: id,
    message_thread_id: id,
    is_topic_message: true,
    forum_topic_created: { name, icon_color: color },
  });

describe('effectiveTopic', () => {
  it('uses the thread only for real topic messages', () => {
    expect(
      effectiveTopic(m({ message_id: 1, is_topic_message: true, message_thread_id: 13 })),
    ).toBe(13);
    expect(
      effectiveTopic(m({ message_id: 1, is_topic_message: true, message_thread_id: null })),
    ).toBe(1);
    // a non-topic reply carries the replied message id in message_thread_id: it is General
    expect(
      effectiveTopic(m({ message_id: 1, is_topic_message: false, message_thread_id: 555 })),
    ).toBe(1);
    expect(effectiveTopic(m({ message_id: 1 }))).toBe(1);
  });
});

describe('isTopicPseudoReply', () => {
  const creation = {
    message_id: 13,
    date: 1,
    chat: { id: 1, type: 'supergroup' },
    forum_topic_created: { name: 'Releases', icon_color: 1 },
  } as const;

  it('hides the quote of the topic creation message', () => {
    expect(
      isTopicPseudoReply(
        m({
          message_id: 20,
          is_topic_message: true,
          message_thread_id: 13,
          reply_to_message: { ...creation },
        }),
      ),
    ).toBe(true);
  });

  it('also when the embedded message lost its service payload but is the thread root', () => {
    expect(
      isTopicPseudoReply(
        m({
          message_id: 20,
          is_topic_message: true,
          message_thread_id: 13,
          reply_to_message: { message_id: 13, date: 1, chat: { id: 1, type: 'supergroup' } },
        }),
      ),
    ).toBe(true);
  });

  it('keeps real replies', () => {
    expect(
      isTopicPseudoReply(
        m({
          message_id: 20,
          is_topic_message: true,
          message_thread_id: 13,
          reply_to_message: {
            message_id: 17,
            date: 1,
            chat: { id: 1, type: 'supergroup' },
            text: 'hello',
          },
        }),
      ),
    ).toBe(false);
    expect(isTopicPseudoReply(m({ message_id: 3 }))).toBe(false);
  });
});

describe('foldTopicMeta', () => {
  const fold = (msgs: MessageLike[]) => foldTopicMeta(new Map<number, TopicMeta>(), msgs);

  it('source 2: the creation message names its topic', () => {
    const meta = fold([created(13, 'Releases')]);
    expect(meta.get(13)?.name).toBe('Releases');
    expect(meta.get(13)?.iconColor).toBe(7322096);
  });

  it('source 3: a plain message names a topic whose creation was never seen', () => {
    const meta = fold([
      m({
        message_id: 40,
        is_topic_message: true,
        message_thread_id: 31,
        text: 'hi',
        reply_to_message: {
          message_id: 31,
          date: 1,
          chat: { id: 1, type: 'supergroup' },
          forum_topic_created: { name: 'Design', icon_color: 9367192 },
        },
      }),
    ]);
    expect(meta.get(31)?.name).toBe('Design');
    expect(meta.get(31)?.iconColor).toBe(9367192);
  });

  it('source 1 beats 2 beats 3; the newest edit wins', () => {
    const embedded = m({
      message_id: 50,
      is_topic_message: true,
      message_thread_id: 13,
      reply_to_message: {
        message_id: 13,
        date: 1,
        chat: { id: 1, type: 'supergroup' },
        forum_topic_created: { name: 'Old embedded', icon_color: 1 },
      },
    });
    const edit = (id: number, name: string) =>
      m({
        message_id: id,
        is_topic_message: true,
        message_thread_id: 13,
        forum_topic_edited: { name },
      });
    expect(fold([embedded, created(13, 'Created')]).get(13)?.name).toBe('Created');
    expect(fold([created(13, 'Created'), edit(60, 'Edited 1'), embedded]).get(13)?.name).toBe(
      'Edited 1',
    );
    // order of arrival must not matter
    expect(
      fold([edit(70, 'Edited 2'), edit(60, 'Edited 1'), created(13, 'Created')]).get(13)?.name,
    ).toBe('Edited 2');
    expect(fold([edit(60, 'Edited 1'), edit(70, 'Edited 2')]).get(13)?.name).toBe('Edited 2');
  });

  it('tracks closed/reopened by the newest service message', () => {
    const closed = m({
      message_id: 10,
      is_topic_message: true,
      message_thread_id: 13,
      forum_topic_closed: {},
    });
    const reopened = m({
      message_id: 12,
      is_topic_message: true,
      message_thread_id: 13,
      forum_topic_reopened: {},
    });
    expect(fold([closed]).get(13)?.closed).toBe(true);
    expect(fold([reopened, closed]).get(13)?.closed).toBe(false);
    expect(fold([closed, reopened]).get(13)?.closed).toBe(false);
  });

  it('tracks the hidden General topic', () => {
    const hidden = m({ message_id: 5, general_forum_topic_hidden: {} });
    expect(fold([hidden]).get(1)?.hidden).toBe(true);
  });
});

describe('topicDisplayName', () => {
  it('server name > derived name > General / Topic N', () => {
    const derived = { name: 'Derived' } as TopicMeta;
    expect(topicDisplayName(13, 'Server', derived)).toBe('Server');
    expect(topicDisplayName(13, null, derived)).toBe('Derived');
    expect(topicDisplayName(13, ' ', undefined)).toBe('Topic 13');
    expect(topicDisplayName(1, null, undefined)).toBe('General');
  });
});
