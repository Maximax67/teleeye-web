import type { Message } from '@/botapi';
import { contentKind } from '@/botapi/kinds';
import { cn } from '@/lib/cn';
import { albumRows, ROW_ASPECT } from './albumLayout';
import { PhotoView, VideoView } from './media';

function Cell({ message, onOpen }: { message: Message; onOpen: () => void }) {
  const spoiler = !!message.has_media_spoiler;
  switch (contentKind(message)) {
    case 'photo':
      return <PhotoView sizes={message.photo ?? []} spoiler={spoiler} onOpen={onOpen} fill />;
    case 'video':
      return message.video ? (
        <VideoView
          video={message.video}
          kind="video"
          spoiler={spoiler}
          onOpen={onOpen}
          openOnly
          fill
        />
      ) : null;
    case 'live_photo':
      return message.live_photo?.photo?.length ? (
        <PhotoView
          sizes={message.live_photo.photo}
          spoiler={spoiler}
          badge="LIVE"
          onOpen={onOpen}
          fill
        />
      ) : null;
    default:
      return null;
  }
}

/** Photos and videos sent together (same `media_group_id`) as one mosaic. */
export function Album({
  messages,
  onOpen,
  className,
}: {
  messages: readonly Message[];
  onOpen: (index: number) => void;
  className?: string;
}) {
  const rows = albumRows(messages.length);
  return (
    <div
      className={cn(
        'flex w-[26rem] max-w-full flex-col gap-0.5 overflow-hidden rounded-xl',
        className,
      )}
    >
      {rows.map(({ start, count }) => (
        <div
          key={start}
          className="flex gap-0.5"
          style={{ aspectRatio: ROW_ASPECT[count] ?? '3 / 1' }}
        >
          {messages.slice(start, start + count).map((m, i) => (
            <div key={m.message_id} className="bg-subtle relative min-w-0 flex-1 overflow-hidden">
              <Cell message={m} onOpen={() => onOpen(start + i)} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
