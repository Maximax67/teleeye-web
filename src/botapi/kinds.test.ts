import { describe, expect, it } from 'vitest';
import spec from '../../scripts/data/botapi-spec.json';
import type { MessageLike } from './index';
import { MESSAGE_ENTITY_TYPES, MESSAGE_FIELD_NAMES } from './index';
import {
  albumKind,
  contentKind,
  FIELD_CLASS,
  has,
  presentFields,
  serviceFields,
  type ContentKind,
} from './kinds';
import { previewOf } from './preview';
import { formatService, SERVICE_FIELDS } from './service';

const base = { message_id: 1, date: 1 };
const user = { id: 5, is_bot: false, first_name: 'Ann' };
const photoSize = { file_unique_id: 'p', width: 90, height: 60 };

describe('Bot API coverage', () => {
  it('every Message field of the spec is classified, and nothing else is', () => {
    const specFields = (
      spec as unknown as { types: { Message: { fields: { name: string }[] } } }
    ).types.Message.fields.map((f) => f.name);
    expect(new Set(MESSAGE_FIELD_NAMES)).toEqual(new Set(specFields));
    expect(new Set(Object.keys(FIELD_CLASS))).toEqual(new Set(specFields));
  });

  it('every MessageEntity type of the spec is known to the generator', () => {
    const typeField = (
      spec as unknown as {
        types: { MessageEntity: { fields: { name: string; description: string }[] } };
      }
    ).types.MessageEntity.fields.find((f) => f.name === 'type');
    const fromSpec = [...(typeField?.description ?? '').matchAll(/["“]([a-z_]+)["”]/g)].map(
      (m) => m[1],
    );
    expect(new Set(MESSAGE_ENTITY_TYPES)).toEqual(new Set(fromSpec));
  });

  it('formats every service field', () => {
    const sample: Record<string, unknown> = {
      new_chat_members: [user],
      left_chat_member: user,
      new_chat_title: 'Title',
      new_chat_photo: [photoSize],
      delete_chat_photo: true,
      group_chat_created: true,
      supergroup_chat_created: true,
      channel_chat_created: true,
      migrate_to_chat_id: -100,
      migrate_from_chat_id: -1,
      connected_website: 'example.com',
    };
    expect(SERVICE_FIELDS.length).toBeGreaterThan(40);
    for (const field of SERVICE_FIELDS) {
      const m = { ...base, from: user, [field]: sample[field] ?? {} } as unknown as MessageLike;
      expect(serviceFields(m), field).toContain(field);
      expect(contentKind(m), field).toBe('service');
      const info = formatService(m);
      expect(info?.field, field).toBe(field);
      expect(info?.text.length, field).toBeGreaterThan(3);
      expect(previewOf(m).text, field).toBe(info?.text);
    }
  });
});

describe('contentKind', () => {
  const cases: [ContentKind, Record<string, unknown>][] = [
    ['text', { text: 'hi' }],
    ['text', { caption: 'only a caption' }],
    ['photo', { photo: [photoSize] }],
    [
      'live_photo',
      { photo: [photoSize], live_photo: { file_unique_id: 'l', width: 1, height: 1, duration: 2 } },
    ],
    ['video', { video: { file_unique_id: 'v', width: 1, height: 1, duration: 3 } }],
    [
      'animation',
      {
        animation: { file_unique_id: 'a', width: 1, height: 1, duration: 1 },
        document: { file_unique_id: 'a' },
      },
    ],
    ['audio', { audio: { file_unique_id: 'a', duration: 3 } }],
    ['voice', { voice: { file_unique_id: 'v', duration: 3 } }],
    ['video_note', { video_note: { file_unique_id: 'v', length: 240, duration: 3 } }],
    ['document', { document: { file_unique_id: 'd' } }],
    [
      'sticker',
      {
        sticker: {
          file_unique_id: 's',
          type: 'regular',
          width: 1,
          height: 1,
          is_animated: false,
          is_video: false,
        },
      },
    ],
    ['paid_media', { paid_media: { star_count: 5, paid_media: [] } }],
    [
      'venue',
      {
        venue: { location: { latitude: 1, longitude: 2 }, title: 'T', address: 'A' },
        location: { latitude: 1, longitude: 2 },
      },
    ],
    ['location', { location: { latitude: 1, longitude: 2 } }],
    ['contact', { contact: { phone_number: '+1', first_name: 'A' } }],
    [
      'poll',
      {
        poll: {
          id: '1',
          question: 'q',
          options: [],
          total_voter_count: 0,
          is_closed: false,
          is_anonymous: true,
          type: 'regular',
          allows_multiple_answers: false,
        },
      },
    ],
    ['dice', { dice: { emoji: '🎲', value: 3 } }],
    ['checklist', { checklist: { title: 't', tasks: [] } }],
    ['story', { story: { chat: { id: 1, type: 'channel' }, id: 2 } }],
    [
      'invoice',
      {
        invoice: {
          title: 't',
          description: 'd',
          start_parameter: 's',
          currency: 'USD',
          total_amount: 100,
        },
      },
    ],
    ['game', { game: { title: 'g', description: 'd', photo: [photoSize] } }],
    ['giveaway', { giveaway: { chats: [], winners_selection_date: 1, winner_count: 1 } }],
    [
      'giveaway_winners',
      {
        giveaway_winners: {
          chat: { id: 1, type: 'channel' },
          giveaway_message_id: 1,
          winners_selection_date: 1,
          winner_count: 1,
          winners: [],
        },
      },
    ],
    ['rich_message', { rich_message: { blocks: [] } }],
    ['widget', { widget: { html: '<b>x</b>' } }],
    ['service', { forum_topic_closed: {} }],
    ['unknown', {}],
  ];
  it.each(cases)('%s', (kind, fields) => {
    const m = { ...base, ...fields } as unknown as MessageLike;
    expect(contentKind(m)).toBe(kind);
    expect(previewOf(m).text.length).toBeGreaterThan(0);
  });

  it('treats null / false / empty values as absent but keeps empty service objects', () => {
    const m = {
      ...base,
      text: null,
      photo: [],
      caption: '',
      forum_topic_closed: {},
    } as unknown as MessageLike;
    expect(has(m, 'text')).toBe(false);
    expect(has(m, 'photo')).toBe(false);
    expect(has(m, 'forum_topic_closed')).toBe(true);
  });

  it('lists fields for the fallback card and groups albums', () => {
    const m = {
      ...base,
      message_thread_id: 3,
      widget: null,
      effect_id: 'x',
      via_bot: user,
    } as unknown as MessageLike;
    expect(presentFields(m)).toEqual(['via_bot']);
    expect(
      albumKind({ ...base, media_group_id: 'g', photo: [photoSize] } as unknown as MessageLike),
    ).toBe('visual');
    expect(
      albumKind({
        ...base,
        media_group_id: 'g',
        document: { file_unique_id: 'd' },
      } as unknown as MessageLike),
    ).toBe('document');
    expect(albumKind({ ...base, photo: [photoSize] } as unknown as MessageLike)).toBeNull();
  });
});
