import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { MessageEntity } from '@/botapi';
import { EntityText } from './EntityText';

const e = (type: MessageEntity['type'], offset: number, length: number, extra = {}) => ({
  type,
  offset,
  length,
  ...extra,
});

describe('EntityText', () => {
  it('never puts a link inside a link', () => {
    const { container } = render(
      <EntityText
        text="ask @ada today"
        entities={[
          e('text_link', 0, 14, { url: 'https://example.com' }),
          e('mention', 4, 4),
          e('expandable_blockquote', 9, 5),
        ]}
      />,
    );
    expect(container.querySelectorAll('a')).toHaveLength(1);
    expect(container.querySelector('a button, a a')).toBeNull();
    expect(container.textContent).toBe('ask @ada today');
  });
});
