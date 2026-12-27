import type { ReactNode } from 'react';
import type { Message } from '@/botapi';
import { presentFields } from '@/botapi/kinds';
import { cn } from '@/lib/cn';
import { Album } from './Album';
import { EntityText } from './EntityText';
import type { BubbleStyle } from './bubbleStyle';
import {
  ChecklistCard,
  ContactCard,
  DiceCard,
  GameCard,
  GiveawayCard,
  GiveawayWinnersCard,
  InvoiceCard,
  LocationCard,
  PaidMediaCard,
  PollCard,
  StoryCard,
  UnknownCard,
  VenueCard,
  WidgetCard,
} from './cards';
import {
  AudioView,
  DocumentView,
  PhotoView,
  StickerView,
  VideoNoteView,
  VideoView,
  VoiceView,
} from './media';
import type { ViewerItem } from './mediaUtils';
import { viewerItemOf } from './messageMedia';
import { RichMessageView } from './rich';

export interface MessageContentProps {
  message: Message;
  style: BubbleStyle;
  /** Visual album members (including `message`), sorted by id; null when the message stands alone. */
  album: readonly Message[] | null;
  /** invisible placeholder that reserves room for the floating time (inline footer) */
  spacer: ReactNode;
  openMedia: (items: ViewerItem[], index: number) => void;
  showJson: () => void;
}

function TextBlock({
  text,
  entities,
  spacer,
  padded,
}: {
  text: string;
  entities?: Message['entities'];
  spacer: ReactNode;
  padded: boolean;
}) {
  return (
    <div className={cn(padded && 'px-2 pt-1 pb-0.5')}>
      <EntityText text={text} entities={entities} />
      {spacer}
    </div>
  );
}

/** The body of one bubble, chosen by which Bot API fields are present (never by a stored type). */
export function MessageContent({
  message,
  style,
  album,
  spacer,
  openMedia,
  showJson,
}: MessageContentProps) {
  const members = album && album.length > 1 ? album : null;
  const captionOwner = members ? (members.find((m) => m.caption?.trim()) ?? message) : message;
  const captionText = captionOwner.caption?.trim() ? captionOwner.caption : null;
  const above = !!captionOwner.show_caption_above_media;
  const padded = style.variant === 'media';

  const caption = captionText ? (
    <TextBlock
      text={captionText}
      entities={captionOwner.caption_entities}
      spacer={above ? null : spacer}
      padded={padded}
    />
  ) : null;
  // under a photo, video or album the media decides the bubble width: the caption wraps inside it
  const captionInMediaWidth =
    caption && padded ? <div className="w-0 min-w-full">{caption}</div> : caption;

  const withCaption = (media: ReactNode) => (
    <>
      {above ? captionInMediaWidth : null}
      {media}
      {above ? null : captionInMediaWidth}
    </>
  );

  const visualItems = (): { items: ViewerItem[]; index: number } => {
    const list = members ?? [message];
    const items: ViewerItem[] = [];
    let index = 0;
    for (const m of list) {
      const it = viewerItemOf(m);
      if (!it) continue;
      if (m.message_id === message.message_id) index = items.length;
      items.push(it);
    }
    return { items, index };
  };

  switch (style.kind) {
    case 'text': {
      if (style.bigEmoji > 0) {
        return (
          <div
            className={cn(
              'leading-tight select-text',
              style.bigEmoji === 1 ? 'text-7xl' : 'text-5xl',
            )}
            role="img"
            aria-label={message.text ?? ''}
          >
            {message.text}
          </div>
        );
      }
      const text = message.text ?? message.caption ?? '';
      const entities = message.text != null ? message.entities : message.caption_entities;
      return <TextBlock text={text} entities={entities} spacer={spacer} padded={false} />;
    }
    case 'photo':
    case 'video':
    case 'live_photo':
    case 'animation': {
      if (members) {
        const { items } = visualItems();
        return withCaption(<Album messages={members} onOpen={(i) => openMedia(items, i)} />);
      }
      const spoiler = !!message.has_media_spoiler;
      const open = () => {
        const { items, index } = visualItems();
        if (items.length) openMedia(items, index);
      };
      let media: ReactNode = null;
      if (style.kind === 'photo')
        media = <PhotoView sizes={message.photo ?? []} spoiler={spoiler} onOpen={open} />;
      else if (style.kind === 'live_photo' && message.live_photo) {
        media = message.live_photo.photo?.length ? (
          <PhotoView
            sizes={message.live_photo.photo}
            spoiler={spoiler}
            badge="LIVE"
            onOpen={open}
          />
        ) : (
          <UnknownCard message={message} fields={presentFields(message)} onJson={showJson} />
        );
      } else if (style.kind === 'video' && message.video)
        media = <VideoView video={message.video} kind="video" spoiler={spoiler} />;
      else if (style.kind === 'animation' && message.animation)
        media = <VideoView video={message.animation} kind="animation" spoiler={spoiler} />;
      return withCaption(media);
    }
    case 'video_note':
      return message.video_note ? <VideoNoteView note={message.video_note} /> : null;
    case 'sticker':
      return message.sticker ? <StickerView sticker={message.sticker} /> : null;
    case 'voice':
      return withCaption(message.voice ? <VoiceView voice={message.voice} /> : null);
    case 'audio':
      return (
        <>
          {members ? (
            members.map((m) => (m.audio ? <AudioView key={m.message_id} audio={m.audio} /> : null))
          ) : message.audio ? (
            <AudioView audio={message.audio} />
          ) : null}
          {caption}
        </>
      );
    case 'document':
      return (
        <>
          {members ? (
            members.map((m) =>
              m.document ? <DocumentView key={m.message_id} doc={m.document} /> : null,
            )
          ) : message.document ? (
            <DocumentView doc={message.document} />
          ) : null}
          {caption}
        </>
      );
    case 'paid_media':
      return withCaption(message.paid_media ? <PaidMediaCard info={message.paid_media} /> : null);
    case 'venue':
      return message.venue ? <VenueCard venue={message.venue} /> : null;
    case 'location':
      return message.location ? <LocationCard location={message.location} /> : null;
    case 'contact':
      return message.contact ? <ContactCard contact={message.contact} /> : null;
    case 'poll':
      return message.poll ? <PollCard poll={message.poll} /> : null;
    case 'dice':
      return message.dice ? <DiceCard dice={message.dice} /> : null;
    case 'checklist':
      return message.checklist ? <ChecklistCard checklist={message.checklist} /> : null;
    case 'story':
      return message.story ? <StoryCard story={message.story} /> : null;
    case 'invoice':
      return message.invoice ? <InvoiceCard invoice={message.invoice} /> : null;
    case 'game':
      return withCaption(message.game ? <GameCard game={message.game} /> : null);
    case 'giveaway':
      return message.giveaway ? <GiveawayCard giveaway={message.giveaway} /> : null;
    case 'giveaway_winners':
      return message.giveaway_winners ? (
        <GiveawayWinnersCard winners={message.giveaway_winners} />
      ) : null;
    case 'rich_message':
      return message.rich_message ? <RichMessageView rich={message.rich_message} /> : null;
    case 'widget':
      return message.widget ? <WidgetCard widget={message.widget} /> : null;
    default:
      return <UnknownCard message={message} fields={presentFields(message)} onJson={showJson} />;
  }
}
