import { act, render } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { plainText, type Message } from '@/botapi';
import { contentKind, FIELD_CLASS, type MessageFieldName } from '@/botapi/kinds';
import { previewOf } from '@/botapi/preview';
import { formatService } from '@/botapi/service';
import spec from '../../../scripts/data/botapi-spec.json';
import { MessageBubble } from './MessageBubble';
import { ServiceChip } from './ServiceChip';
import { MessageEnvContext, type MessageEnv } from './env';

/*
 * Every field of the Bot API `Message`, built straight from the specification: once with only the
 * required sub-fields (and empty lists), once with everything, and once per member of each union
 * type. Nothing may throw, log a React error or print "undefined" where a value is missing.
 */

const media = vi.hoisted(() => ({ status: 'ready' as 'ready' | 'loading' | 'error' | 'missing' }));

vi.mock('@/lib/hooks/useMedia', () => ({
  useMedia: () => ({
    status: media.status,
    url: media.status === 'ready' ? 'blob:test' : null,
    type: media.status === 'ready' ? 'image/jpeg' : null,
    blob: null,
    error: media.status === 'error' ? 'Download failed' : null,
    retry: () => {},
  }),
}));

interface Field {
  name: string;
  types: string[];
  required: boolean;
  description: string;
}
const TYPES = spec.types as unknown as Record<string, { fields?: Field[]; subtypes?: string[] }>;

const STRINGS: Record<string, string> = {
  emoji: '🎲',
  url: 'https://example.com/page',
  first_name: 'Ada',
  last_name: 'Byron',
  username: 'ada',
  title: 'Quarterly plan',
  text: 'hello world',
  question: 'Which day?',
  mime_type: 'application/pdf',
  file_name: 'report.pdf',
  phone_number: '+15550100',
  currency: 'USD',
  amount: '-1500000000',
};
const NUMBERS: Record<string, number> = {
  offset: 0,
  length: 3,
  date: 1_700_000_000,
  duration: 65,
  width: 320,
  height: 240,
  latitude: 51.5,
  longitude: -0.12,
};

interface Opts {
  full: boolean;
  variant: number;
  stack: string[];
}

let widestUnion = 1;

const depthOf = (stack: string[], type: string) => stack.filter((s) => s === type).length;

function constantOf(field: Field): string | null {
  if (field.types[0] !== 'String' || !['type', 'status', 'source'].includes(field.name))
    return null;
  return /["“]([a-z0-9_]+)["”]/.exec(field.description)?.[1] ?? null;
}

function gen(type: string, opts: Opts, name: string): unknown {
  if (type.startsWith('Array of ')) {
    const item = type.slice('Array of '.length);
    if (!opts.full || depthOf(opts.stack, item) >= 2) return [];
    return [gen(item, opts, name)];
  }
  if (type === 'Integer') return NUMBERS[name] ?? 2;
  if (type === 'Float') return NUMBERS[name] ?? 1.5;
  if (type === 'Boolean' || type === 'True') return true;
  if (type === 'String') return STRINGS[name] ?? 'abc';

  const def = TYPES[type];
  if (!def) return {};
  if (def.subtypes?.length) {
    widestUnion = Math.max(widestUnion, def.subtypes.length);
    if (depthOf(opts.stack, type) >= 2) return def.subtypes.includes('String') ? 'abc' : {};
    const sub = def.subtypes[opts.variant % def.subtypes.length]!;
    return gen(sub, { ...opts, stack: [...opts.stack, type] }, name);
  }
  const out: Record<string, unknown> = {};
  const nested = depthOf(opts.stack, type) >= 1 || opts.stack.length > 7;
  for (const f of def.fields ?? []) {
    if (!f.required && (!opts.full || nested)) continue;
    out[f.name] =
      constantOf(f) ?? gen(f.types[0]!, { ...opts, stack: [...opts.stack, type] }, f.name);
  }
  return out;
}

const BASE = {
  message_id: 10,
  date: 1_700_000_000,
  chat: { id: -1001234, type: 'supergroup', title: 'Team' },
  from: { id: 5, is_bot: false, first_name: 'Ada' },
};

const CAPTIONED = new Set([
  'caption',
  'caption_entities',
  'show_caption_above_media',
  'has_media_spoiler',
  'media_group_id',
]);

function messageWith(field: Field, full: boolean, variant: number): Message {
  const value = gen(field.types[0]!, { full, variant, stack: ['Message'] }, field.name);
  // `Array of` at the top level must not be empty, or the field would count as absent
  const top =
    Array.isArray(value) && value.length === 0
      ? [gen(field.types[0]!.slice(9), { full, variant, stack: ['Message'] }, field.name)]
      : value;
  const msg = { ...BASE, [field.name]: top } as unknown as Record<string, unknown>;
  if (CAPTIONED.has(field.name)) {
    msg.photo ??= [{ file_id: 'a', file_unique_id: 'b', width: 320, height: 240 }];
    msg.caption ??= 'a caption';
  }
  const m = msg as unknown as Message;
  if (contentKind(m) === 'unknown') msg.text = 'hello world';
  return m;
}

const env: MessageEnv = {
  chatId: -1001234,
  chatType: 'supergroup',
  isForum: false,
  threadRootId: null,
  myBotIds: new Set(),
  chatBotIds: [],
  bots: new Map(),
  replyCounts: new Map([[10, 2]]),
  canReply: true,
  actions: {
    reply: () => {},
    jumpTo: () => {},
    openThread: () => {},
    openViewer: () => {},
    showJson: () => {},
  },
};

const BROKEN = /undefined|\bNaN\b|\[object |Invalid Date|\bnull\b/;

/** Renders one message and returns what went wrong (null when nothing did). */
function problem(message: Message): string | null {
  const errors: unknown[][] = [];
  const spy = vi.spyOn(console, 'error').mockImplementation((...args) => void errors.push(args));
  const mounted: { view?: ReturnType<typeof render> } = {};
  try {
    const service = contentKind(message) === 'service';
    act(() => {
      mounted.view = render(
        <MessageEnvContext.Provider value={env}>
          {service ? (
            <ServiceChip message={message} chatType="supergroup" onJump={() => {}} />
          ) : (
            <MessageBubble
              message={message}
              album={null}
              first
              outgoing={false}
              showName
              avatar="show"
            />
          )}
        </MessageEnvContext.Provider>,
      );
    });
    const { container } = mounted.view!;
    const labels = [...container.querySelectorAll('[aria-label],[title],[alt]')]
      .map((el) => ['aria-label', 'title', 'alt'].map((a) => el.getAttribute(a) ?? '').join(' '))
      .join(' ');
    const shown = `${container.textContent ?? ''} ${labels}`;
    const bad = BROKEN.exec(shown);
    if (bad) return `prints "${shown.slice(Math.max(0, bad.index - 40), bad.index + 40)}"`;
    const preview = previewOf(message).text;
    if (!preview.trim() || BROKEN.test(preview)) return `preview "${preview}"`;
    if (BROKEN.test(plainText(message))) return `copy text "${plainText(message)}"`;
    if (errors.length) return `console.error: ${errors[0]!.map(String).join(' | ').slice(0, 300)}`;
    return null;
  } catch (err) {
    return `throws ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    mounted.view?.unmount();
    spy.mockRestore();
  }
}

describe('every Bot API message field renders', () => {
  beforeAll(() => {
    // jsdom cannot follow the download link a loaded document clicks
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    // everything counts as on screen, so lazy media goes through its loaded states
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private cb: IntersectionObserverCallback) {}
        observe(target: Element) {
          this.cb(
            [{ isIntersecting: true, target } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver,
          );
        }
        disconnect() {}
      },
    );
  });

  const fields = (TYPES.Message!.fields ?? []).filter(
    (f) => !['message_id', 'date', 'chat'].includes(f.name),
  );

  const run = (status: typeof media.status, pick: (f: Field) => Message[]) => {
    media.status = status;
    const failures = new Map<string, string>();
    for (const field of fields) {
      for (const message of pick(field)) {
        const p = problem(message);
        if (p && !failures.has(field.name)) failures.set(field.name, p);
      }
    }
    expect(Object.fromEntries(failures)).toEqual({});
  };

  it('knows what every content and service field is', () => {
    const decorations = new Set([...CAPTIONED, 'entities', 'text']);
    const wrong: string[] = [];
    for (const field of fields) {
      const cls = FIELD_CLASS[field.name as MessageFieldName];
      if ((cls !== 'content' && cls !== 'service') || decorations.has(field.name)) continue;
      const value = gen(
        field.types[0]!,
        { full: true, variant: 0, stack: ['Message'] },
        field.name,
      );
      const message = { ...BASE, [field.name]: value } as unknown as Message;
      const expected = cls === 'service' ? 'service' : field.name;
      if (contentKind(message) !== expected) wrong.push(`${field.name}: ${contentKind(message)}`);
      else if (cls === 'service' && !formatService(message)) wrong.push(`${field.name}: no text`);
    }
    expect(wrong).toEqual([]);
  });

  it('with only the required values', () => {
    run('loading', (f) => [messageWith(f, false, 0)]);
  });

  it('with every value, for each member of every union', () => {
    run('ready', (f) => {
      widestUnion = 1;
      const first = messageWith(f, true, 0);
      const out = [first];
      for (let v = 1; v < widestUnion; v++) out.push(messageWith(f, true, v));
      return out;
    });
  }, 60_000);

  it('when files are missing or fail to download', () => {
    run('missing', (f) => [messageWith(f, true, 0)]);
    run('error', (f) => [messageWith(f, true, 1)]);
  });
});
