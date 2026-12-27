import { useState, type ReactNode } from 'react';
import {
  BarChart3,
  Braces,
  CheckSquare,
  CreditCard,
  Gift,
  Lock,
  MapPin,
  Phone,
  Puzzle,
  Square,
  Star,
  Trophy,
  User,
  BookOpen,
  Gamepad2,
  HelpCircle,
} from 'lucide-react';
import type {
  Checklist,
  Contact,
  Dice,
  Game,
  Giveaway,
  GiveawayWinners,
  Invoice,
  Location,
  Message,
  PaidMediaInfo,
  PaidMediaPhoto,
  Poll,
  Story,
  Venue,
  Widget,
} from '@/botapi';
import { fullName, chatLabel, userLabel } from '@/botapi/names';
import { cn } from '@/lib/cn';
import { formatDuration, formatFullDateTime, formatMoney, plural } from '@/lib/format';
import { safeHref } from '@/lib/url';
import { Button } from '@/ui/Button';
import { EntityText } from './EntityText';
import { PhotoView } from './media';

function CardRow({
  icon,
  title,
  children,
  tone = 'accent',
}: {
  icon: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  tone?: 'accent' | 'muted';
}) {
  return (
    <div className="flex min-w-56 items-center gap-3 py-1">
      <span
        className={cn(
          'grid size-11 shrink-0 place-items-center rounded-full',
          tone === 'accent' ? 'bg-accent text-accent-ink' : 'bg-subtle text-ink-muted',
        )}
      >
        {icon}
      </span>
      <div className="min-w-0">
        <div className="truncate font-medium">{title}</div>
        {children ? <div className="text-ink-muted text-sm">{children}</div> : null}
      </div>
    </div>
  );
}

function osmLink(lat: number, lon: number): string | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return safeHref(`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`);
}

function MapLink({ lat, lon }: { lat: number; lon: number }) {
  const href = osmLink(lat, lon);
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      className="text-accent text-sm font-medium"
    >
      Open in OpenStreetMap
    </a>
  );
}

export function LocationCard({
  location,
  title,
  address,
}: {
  location: Location;
  title?: string;
  address?: string;
}) {
  const live = location.live_period;
  return (
    <div className="min-w-60 py-1">
      <CardRow icon={<MapPin size={22} />} title={title ?? (live ? 'Live location' : 'Location')}>
        {address ?? `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`}
      </CardRow>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 pl-14">
        <MapLink lat={location.latitude} lon={location.longitude} />
        {live ? (
          <span className="text-ink-subtle text-xs">
            updates for {formatDuration(live)} (not live here)
          </span>
        ) : null}
        {location.horizontal_accuracy ? (
          <span className="text-ink-subtle text-xs">
            ±{Math.round(location.horizontal_accuracy)} m
          </span>
        ) : null}
      </div>
    </div>
  );
}

export function VenueCard({ venue }: { venue: Venue }) {
  return <LocationCard location={venue.location} title={venue.title} address={venue.address} />;
}

export function ContactCard({ contact }: { contact: Contact }) {
  const tel = safeHref(`tel:${contact.phone_number.replace(/[^\d+]/g, '')}`);
  return (
    <CardRow icon={<User size={22} />} title={fullName(contact) || 'Contact'}>
      {tel ? (
        <a
          href={tel}
          onClick={(e) => e.stopPropagation()}
          className="text-accent inline-flex items-center gap-1"
        >
          <Phone size={13} /> {contact.phone_number}
        </a>
      ) : (
        contact.phone_number
      )}
      {contact.user_id ? (
        <span className="text-ink-subtle ml-2 text-xs">id {contact.user_id}</span>
      ) : null}
    </CardRow>
  );
}

export function DiceCard({ dice }: { dice: Dice }) {
  return (
    <div className="flex items-center gap-3 py-1">
      <span className="text-6xl leading-none" role="img" aria-label={`${dice.emoji} dice`}>
        {dice.emoji}
      </span>
      <span className="text-ink-muted text-sm">
        Result: <b className="text-ink text-lg tabular-nums">{dice.value}</b>
      </span>
    </div>
  );
}

export function PollCard({ poll }: { poll: Poll }) {
  const total = poll.total_voter_count || 0;
  const correct = new Set(poll.correct_option_ids ?? []);
  const quiz = poll.type === 'quiz';
  const flags = [
    quiz ? 'Quiz' : 'Poll',
    poll.is_anonymous ? 'anonymous' : 'public',
    poll.allows_multiple_answers ? 'multiple answers' : null,
    poll.is_closed ? 'closed' : null,
  ].filter(Boolean);
  return (
    <div className="min-w-64 py-1">
      <div className="text-ink-subtle mb-1 flex items-center gap-1.5 text-xs">
        <BarChart3 size={14} />
        {flags.join(' · ')}
      </div>
      <div className="mb-2 font-semibold">
        <EntityText text={poll.question} entities={poll.question_entities} />
      </div>
      {poll.description ? (
        <div className="text-ink-muted mb-2 text-sm">
          <EntityText text={poll.description} entities={poll.description_entities} />
        </div>
      ) : null}
      <ul className="flex flex-col gap-2">
        {poll.options.map((o, i) => {
          const pct = total > 0 ? Math.round((o.voter_count / total) * 100) : 0;
          const isCorrect = correct.has(i);
          return (
            <li key={o.persistent_id || i} className="text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0">
                  {isCorrect ? <span aria-label="Correct answer">✅ </span> : null}
                  <EntityText text={o.text} entities={o.text_entities} />
                </span>
                <span className="text-ink-muted shrink-0 tabular-nums">
                  {o.voter_count} · {pct}%
                </span>
              </div>
              <div
                className="bg-ink/10 mt-1 h-1.5 overflow-hidden rounded-full"
                role="presentation"
              >
                <div
                  className={cn('h-full rounded-full', isCorrect ? 'bg-success' : 'bg-accent')}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <div className="text-ink-subtle mt-2 text-xs">
        {plural(total, 'vote')} · counts are as of when the message was received
      </div>
      {poll.explanation ? (
        <div className="bg-ink/6 mt-2 rounded-lg px-2.5 py-1.5 text-sm">
          <b>Explanation: </b>
          <EntityText text={poll.explanation} entities={poll.explanation_entities} />
        </div>
      ) : null}
    </div>
  );
}

export function ChecklistCard({ checklist }: { checklist: Checklist }) {
  return (
    <div className="min-w-56 py-1">
      <div className="mb-1.5 font-semibold">
        <EntityText text={checklist.title} entities={checklist.title_entities} />
      </div>
      <ul className="flex flex-col gap-1">
        {checklist.tasks.map((t) => {
          const done = !!(t.completed_by_user || t.completed_by_chat || t.completion_date);
          return (
            <li key={t.id} className="flex items-start gap-2 text-sm">
              {done ? (
                <CheckSquare size={17} className="text-success mt-0.5 shrink-0" aria-label="Done" />
              ) : (
                <Square
                  size={17}
                  className="text-ink-subtle mt-0.5 shrink-0"
                  aria-label="Not done"
                />
              )}
              <span className={cn('min-w-0', done && 'text-ink-muted line-through')}>
                <EntityText text={t.text} entities={t.text_entities} />
                {t.completed_by_user ? (
                  <span className="text-ink-subtle ml-1.5 text-xs no-underline">
                    {userLabel(t.completed_by_user)}
                  </span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function PaidMediaCard({ info }: { info: PaidMediaInfo }) {
  const items = info.paid_media ?? [];
  const photo = items.find((i): i is PaidMediaPhoto => i.type === 'photo');
  return (
    <div className="min-w-56 py-1">
      {photo ? (
        <PhotoView sizes={photo.photo} maxW={320} maxH={320} />
      ) : (
        <div className="bg-subtle text-ink-muted grid h-36 place-items-center rounded-xl">
          <div className="flex flex-col items-center gap-1">
            <Lock size={26} />
            <span className="text-sm font-medium">Paid media</span>
          </div>
        </div>
      )}
      <div className="text-ink-muted mt-1.5 flex items-center gap-1.5 text-sm">
        <Star size={15} className="text-warning" fill="currentColor" />
        {info.star_count} ★ · {plural(items.length, 'item')}
      </div>
    </div>
  );
}

export function StoryCard({ story }: { story: Story }) {
  return (
    <CardRow icon={<BookOpen size={22} />} title="Story" tone="muted">
      from {chatLabel(story.chat)} · #{story.id}
    </CardRow>
  );
}

export function InvoiceCard({ invoice }: { invoice: Invoice }) {
  return (
    <div className="min-w-56 py-1">
      <CardRow icon={<CreditCard size={22} />} title={invoice.title}>
        {formatMoney(invoice.total_amount, invoice.currency)}
      </CardRow>
      {invoice.description ? <p className="msg-text mt-1 text-sm">{invoice.description}</p> : null}
    </div>
  );
}

export function GameCard({ game }: { game: Game }) {
  return (
    <div className="min-w-56 py-1">
      {game.photo?.length ? <PhotoView sizes={game.photo} maxW={320} maxH={240} /> : null}
      <CardRow icon={<Gamepad2 size={22} />} title={game.title}>
        {game.description}
      </CardRow>
      {game.text ? (
        <div className="mt-1 text-sm">
          <EntityText text={game.text} entities={game.text_entities} />
        </div>
      ) : null}
    </div>
  );
}

export function GiveawayCard({ giveaway }: { giveaway: Giveaway }) {
  const prize = [
    giveaway.prize_star_count ? `${giveaway.prize_star_count} ★` : null,
    giveaway.premium_subscription_month_count
      ? `${plural(giveaway.premium_subscription_month_count, 'month')} of Premium`
      : null,
    giveaway.prize_description,
  ].filter(Boolean);
  return (
    <div className="min-w-60 py-1">
      <CardRow icon={<Gift size={22} />} title="Giveaway">
        {plural(giveaway.winner_count, 'winner')} · ends{' '}
        {formatFullDateTime(giveaway.winners_selection_date)}
      </CardRow>
      {prize.length ? <p className="mt-1 pl-14 text-sm">Prize: {prize.join(' · ')}</p> : null}
      {giveaway.chats?.length ? (
        <p className="text-ink-muted mt-1 pl-14 text-xs">
          Participate: {giveaway.chats.map(chatLabel).join(', ')}
        </p>
      ) : null}
    </div>
  );
}

export function GiveawayWinnersCard({ winners }: { winners: GiveawayWinners }) {
  return (
    <div className="min-w-60 py-1">
      <CardRow icon={<Trophy size={22} />} title="Giveaway winners">
        {plural(winners.winner_count, 'winner')} · {chatLabel(winners.chat)}
      </CardRow>
      {winners.winners?.length ? (
        <p className="msg-text mt-1 pl-14 text-sm">{winners.winners.map(userLabel).join(', ')}</p>
      ) : null}
      {winners.unclaimed_prize_count ? (
        <p className="text-ink-muted mt-1 pl-14 text-xs">
          {plural(winners.unclaimed_prize_count, 'prize')} unclaimed
        </p>
      ) : null}
    </div>
  );
}

/** Widgets are HTML supplied by a bot. They are never rendered, only shown as inert text. */
export function WidgetCard({ widget }: { widget: Widget }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-w-56 py-1">
      <CardRow icon={<Puzzle size={22} />} title="HTML widget" tone="muted">
        {widget.width && widget.height ? `${widget.width}×${widget.height} · ` : ''}not displayed in
        this client
      </CardRow>
      <Button size="sm" variant="ghost" className="mt-1" onClick={() => setOpen((o) => !o)}>
        {open ? 'Hide source' : 'Show source'}
      </Button>
      {open ? (
        <pre className="bg-ink/6 mt-1 max-h-60 overflow-auto rounded-lg p-2 text-xs whitespace-pre-wrap">
          {widget.html}
        </pre>
      ) : null}
    </div>
  );
}

export function UnknownCard({
  message,
  fields,
  onJson,
}: {
  message: Message;
  fields: string[];
  onJson: () => void;
}) {
  return (
    <div className="min-w-56 py-1">
      <CardRow icon={<HelpCircle size={22} />} title="Unsupported message" tone="muted">
        This client does not know how to show it yet
      </CardRow>
      <p className="text-ink-subtle mt-1 pl-14 text-xs">
        Fields: {fields.length ? fields.join(', ') : 'none'} · id {message.message_id}
      </p>
      <Button
        size="sm"
        variant="ghost"
        className="mt-1 ml-12"
        icon={<Braces size={14} />}
        onClick={onJson}
      >
        View JSON
      </Button>
    </div>
  );
}
