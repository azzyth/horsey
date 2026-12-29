import type { AvatarMode, PresenceStatus } from '../types';
import { AsciiEmojiSprite } from './AsciiEmojiSprite';

export const PRESENCE_META: Record<
  PresenceStatus,
  { label: string; dotClass: string }
> = {
  online: { label: 'Online', dotClass: 'bg-[#6AD9C5]' },
  idle: { label: 'Idle', dotClass: 'bg-[#EAB668]' },
  dnd: { label: 'Do Not Disturb', dotClass: 'bg-[#F28B7D]' },
  invisible: { label: 'Invisible', dotClass: 'bg-[#66736D]' },
};

interface MemberAvatarProps {
  avatarMode?: AvatarMode;
  avatarKey?: string;
  photoURL?: string;
  legacyAvatar?: string;
  presence?: PresenceStatus;
  showPresence?: boolean;
  size?: number;
  label?: string;
  className?: string;
}

export function MemberAvatar({
  avatarMode,
  avatarKey,
  photoURL,
  legacyAvatar,
  presence = 'online',
  showPresence = false,
  size = 36,
  label = 'Member avatar',
  className = '',
}: MemberAvatarProps) {
  let mode: AvatarMode = avatarMode || 'sprite';
  let key = avatarKey || 'horse';
  let imgUrl = photoURL || '';

  if (!avatarMode && legacyAvatar) {
    if (legacyAvatar.startsWith('http')) {
      mode = 'google';
      imgUrl = legacyAvatar;
    } else if (legacyAvatar.startsWith('sprite:')) {
      mode = 'sprite';
      key = legacyAvatar.slice(7) || 'horse';
    } else {
      mode = 'emoji';
      key = legacyAvatar;
    }
  }

  const dotSize = size >= 48 ? 'h-3.5 w-3.5 border-2' : 'h-2.5 w-2.5 border-[1.5px]';
  const spriteSize = Math.max(20, Math.round(size * 0.78));
  const meta = PRESENCE_META[presence] || PRESENCE_META.online;

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full border border-white/12 bg-[#161f1c] ${className}`}
      style={{ width: size, height: size }}
    >
      <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full">
        {mode === 'google' && imgUrl ? (
          <img
            src={imgUrl}
            alt={label}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
        ) : mode === 'emoji' ? (
          <AsciiEmojiSprite
            iconKey="custom"
            emoji={key}
            size={spriteSize}
            label={label}
          />
        ) : (
          <AsciiEmojiSprite
            iconKey={key}
            size={spriteSize}
            label={label}
          />
        )}
      </div>
      {showPresence && (
        <span
          title={meta.label}
          aria-label={meta.label}
          className={`absolute -right-0.5 -bottom-0.5 rounded-full border-[#121816] ${dotSize} ${meta.dotClass}`}
        />
      )}
    </div>
  );
}
