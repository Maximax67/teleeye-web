import {
  Ban,
  Check,
  CreditCard,
  Gift,
  Hash,
  Image as ImageIcon,
  Info,
  Link as LinkIcon,
  ListChecks,
  Lock,
  LockOpen,
  Pencil,
  Pin,
  Rocket,
  Star,
  Timer,
  UserMinus,
  UserPlus,
  Users,
  Video,
  type LucideIcon,
} from 'lucide-react';
import type { Message } from '@/botapi';
import { formatService, type ServiceIcon } from '@/botapi/service';
import { presentFields } from '@/botapi/kinds';
import type { ChatType } from '@/api';

const ICONS: Record<ServiceIcon, LucideIcon> = {
  users: Users,
  'user-plus': UserPlus,
  'user-minus': UserMinus,
  pencil: Pencil,
  image: ImageIcon,
  pin: Pin,
  timer: Timer,
  topic: Hash,
  lock: Lock,
  unlock: LockOpen,
  video: Video,
  gift: Gift,
  star: Star,
  card: CreditCard,
  rocket: Rocket,
  check: Check,
  list: ListChecks,
  link: LinkIcon,
  info: Info,
  ban: Ban,
};

/** Centered pill for service messages ("Alice joined the group", "Pinned a message", …). */
export function ServiceChip({
  message,
  chatType,
  onJump,
}: {
  message: Message;
  chatType: ChatType | null;
  onJump: (id: number) => void;
}) {
  const info = formatService(message, { chatType });
  const text = info?.text ?? `Service message (${presentFields(message).join(', ') || 'empty'})`;
  const Icon = ICONS[info?.icon ?? 'info'];
  const target = info?.target ?? null;
  const body = (
    <>
      <Icon size={13} className="shrink-0 opacity-80" aria-hidden />
      <span className="min-w-0">{text}</span>
    </>
  );
  const cls =
    'text-ink-muted bg-chip max-w-[min(32rem,92%)] items-center gap-1.5 rounded-full px-3 py-1 text-center text-[0.8125rem] leading-snug backdrop-blur-sm';
  return (
    <div className="flex justify-center px-3 py-0.5" data-service>
      {target ? (
        <button
          type="button"
          onClick={() => onJump(target)}
          className={`${cls} hover:text-ink inline-flex`}
        >
          {body}
        </button>
      ) : (
        <div className={`${cls} inline-flex`}>{body}</div>
      )}
    </div>
  );
}
