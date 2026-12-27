import type { MessageLike } from '@/botapi';
import { contentKind } from '@/botapi/kinds';
import { oneLine } from '@/lib/text';
import { pickSize, sortSizes, type ViewerItem } from './mediaUtils';

/** The full-screen viewer item for a photo / video / GIF / live photo message, or null for anything else. */
export function viewerItemOf(m: MessageLike): ViewerItem | null {
  const caption = oneLine(m.caption, 400) || null;
  switch (contentKind(m)) {
    case 'photo': {
      const sizes = sortSizes(m.photo ?? []);
      const biggest = sizes[sizes.length - 1];
      const shown = pickSize(sizes, 640);
      if (!biggest || !shown) return null;
      return {
        kind: 'photo',
        uniqueId: shown.file_unique_id,
        fullId: biggest.file_unique_id,
        width: biggest.width,
        height: biggest.height,
        size: biggest.file_size,
        caption,
      };
    }
    case 'video': {
      const v = m.video;
      if (!v) return null;
      return {
        kind: 'video',
        uniqueId: v.file_unique_id,
        width: v.width,
        height: v.height,
        mime: v.mime_type,
        size: v.file_size,
        caption,
      };
    }
    case 'animation': {
      const a = m.animation;
      if (!a) return null;
      return {
        kind: 'animation',
        uniqueId: a.file_unique_id,
        width: a.width,
        height: a.height,
        mime: a.mime_type,
        size: a.file_size,
        caption,
      };
    }
    case 'live_photo': {
      const l = m.live_photo;
      if (!l) return null;
      return {
        kind: 'video',
        uniqueId: l.file_unique_id,
        width: l.width,
        height: l.height,
        mime: l.mime_type,
        size: l.file_size,
        caption,
      };
    }
    default:
      return null;
  }
}
