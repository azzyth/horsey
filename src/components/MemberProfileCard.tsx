import { Ban, Check, Flame, MessageSquare, Settings, UserMinus, UserPlus, X } from 'lucide-react';
import type { CommunityServer, MemberProfile, RelationshipRecord } from '../types';
import { MemberAvatar, PRESENCE_META } from './MemberAvatar';
import { AntiLarpMeterList } from './AntiLarpMeterList';

interface MemberProfileCardProps {
  member: MemberProfile;
  currentUserId?: string | null;
  currentUserProfile?: MemberProfile | null;
  servers: CommunityServer[];
  relationship?: RelationshipRecord | null;
  onStartDm?: (uid: string) => void;
  onFriendRequest?: (uid: string) => void;
  onRelationshipAction?: (pairId: string, targetUid: string, action: 'accept' | 'decline' | 'remove' | 'block' | 'unblock') => void;
  onOpenSettings?: () => void;
  onClose?: () => void;
  actionError?: string | null;
  busy?: boolean;
}

const VERIFIED_SET = new Set(['newcomer', 'verified', 'core']);

export function MemberProfileCard({
  member,
  currentUserId,
  currentUserProfile,
  servers,
  relationship,
  onStartDm,
  onFriendRequest,
  onRelationshipAction,
  onOpenSettings,
  onClose,
  actionError,
  busy = false,
}: MemberProfileCardProps) {
  const isSelf = Boolean(currentUserId && member.uid === currentUserId);
  const isDemo = member.uid.startsWith('demo-');
  const banner = member.bannerHex || '#6AD9C5';
  const presence = member.presence || 'online';
  const presenceMeta = PRESENCE_META[presence] || PRESENCE_META.online;

  const verifiedCategories = servers.filter((s) =>
    VERIFIED_SET.has(member.verifiedMajors?.[s.id] || '')
  );

  const mutualCategories =
    !isSelf && currentUserProfile
      ? verifiedCategories.filter((s) =>
          VERIFIED_SET.has(currentUserProfile.verifiedMajors?.[s.id] || '')
        )
      : [];

  const relStatus = relationship?.status || 'none';
  const isIncomingPending =
    relStatus === 'pending' && relationship?.targetId === currentUserId;
  const isOutgoingPending =
    relStatus === 'pending' && relationship?.requesterId === currentUserId;
  const isBlockedByMe =
    relStatus === 'blocked' && relationship?.blockedBy === currentUserId;

  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#121816]/95">
      {/* Accent Banner */}
      <div
        className="relative h-20 w-full"
        style={{
          background: `linear-gradient(135deg, ${banner}55 0%, ${banner}1c 58%, rgba(17,22,20,0.92) 100%)`,
        }}
      >
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="absolute top-2.5 right-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/45 text-[var(--color-cream)] transition hover:bg-black/70"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Avatar + Identity */}
      <div className="px-4 pb-4">
        <div className="-mt-9 flex items-end justify-between gap-2">
          <div className="rounded-full bg-[#121816] p-1">
            <MemberAvatar
              avatarMode={member.avatarMode}
              avatarKey={member.avatarKey}
              photoURL={member.photoURL}
              presence={presence}
              showPresence
              size={60}
              label={member.displayName}
            />
          </div>

          {member.showStreak !== false && member.streakDays > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#EAB668]/30 bg-[#EAB668]/12 px-2.5 py-1 font-pixel text-[10px] text-[#EAB668]">
              <Flame className="h-3 w-3" />
              {member.streakDays}d streak
            </span>
          )}
        </div>

        <div className="mt-2.5">
          <h3 className="truncate text-base font-semibold text-[var(--color-cream)]">
            {member.displayName}
          </h3>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--color-sage-muted)]">
            {member.handle && <span className="font-pixel text-[11px]">@{member.handle}</span>}
            <span className="inline-flex items-center gap-1 text-[11px]">
              <span className={`h-1.5 w-1.5 rounded-full ${presenceMeta.dotClass}`} />
              {presenceMeta.label}
            </span>
          </div>
          {member.customStatus && (
            <p className="mt-2 rounded-xl border border-white/8 bg-white/[0.03] px-2.5 py-1.5 text-xs text-[var(--color-cream)]/90">
              {member.customStatus}
            </p>
          )}
          {member.bio && (
            <p className="mt-2 text-xs leading-relaxed text-[var(--color-sage-muted)]">
              {member.bio}
            </p>
          )}
        </div>

        {/* Verified Categories */}
        {verifiedCategories.length > 0 && (
          <div className="mt-3 border-t border-white/10 pt-3">
            <div className="mb-1.5 flex items-center justify-between text-[11px] text-[var(--color-sage-dim)]">
              <span>Verified in</span>
              {mutualCategories.length > 0 && (
                <span className="font-pixel text-[10px] text-[var(--color-verified)]">
                  {mutualCategories.length} shared
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {verifiedCategories.map((srv) => (
                <span
                  key={srv.id}
                  className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 font-pixel text-[10px] text-[var(--color-cream)]"
                >
                  {srv.shortName}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Per-Niche Anti-LARP Meter */}
        <div className="mt-3 border-t border-white/10 pt-3">
          <AntiLarpMeterList
            meters={member.nicheMeters}
            pinnedNiches={member.pinnedNiches}
            maxVisible={4}
            compact
          />
        </div>

        {actionError && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-[var(--color-flagged)]/35 bg-[var(--color-flagged)]/10 px-2.5 py-1.5 text-[11px] text-[var(--color-flagged)]"
          >
            {actionError}
          </div>
        )}

        {/* Actions */}
        <div className="mt-3.5 flex flex-wrap gap-2 border-t border-white/10 pt-3">
          {isSelf ? (
            onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="horsey-ease inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-2 text-xs font-medium text-[var(--color-cream)] transition hover:border-[var(--color-verified)]/50 hover:text-[var(--color-verified)]"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>Customize profile &amp; settings</span>
              </button>
            )
          ) : isDemo ? (
            <p className="text-[11px] text-[var(--color-sage-dim)]">
              Sample community profile showing how per-niche Anti-LARP Meters appear to other members.
            </p>
          ) : (
            <>
              {relStatus !== 'blocked' && onStartDm && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onStartDm(member.uid)}
                  className="horsey-ease inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--color-verified)] px-3 py-2 text-xs font-semibold text-[#0F1513] transition hover:brightness-105 disabled:opacity-50"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>Message</span>
                </button>
              )}

              {relStatus === 'none' && onFriendRequest && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onFriendRequest(member.uid)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-2 text-xs font-medium text-[var(--color-cream)] transition hover:border-[var(--color-verified)]/50 disabled:opacity-50"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Add Friend</span>
                </button>
              )}

              {isIncomingPending && relationship && onRelationshipAction && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onRelationshipAction(relationship.pairId, member.uid, 'accept')}
                  className="inline-flex items-center justify-center gap-1 rounded-full bg-[var(--color-verified)]/20 px-3 py-2 text-xs font-medium text-[var(--color-verified)] ring-1 ring-[var(--color-verified)]/35"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Accept</span>
                </button>
              )}

              {isOutgoingPending && relationship && onRelationshipAction && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onRelationshipAction(relationship.pairId, member.uid, 'decline')}
                  className="inline-flex items-center justify-center gap-1 rounded-full border border-white/12 px-3 py-2 text-xs text-[var(--color-sage-muted)] hover:text-[var(--color-cream)]"
                >
                  Cancel request
                </button>
              )}

              {relStatus === 'accepted' && relationship && onRelationshipAction && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onRelationshipAction(relationship.pairId, member.uid, 'remove')}
                  title="Remove friend"
                  className="inline-flex items-center justify-center gap-1 rounded-full border border-white/12 px-3 py-2 text-xs text-[var(--color-sage-muted)] hover:border-[var(--color-flagged)]/40 hover:text-[var(--color-flagged)]"
                >
                  <UserMinus className="h-3.5 w-3.5" />
                </button>
              )}

              {isBlockedByMe && relationship && onRelationshipAction ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onRelationshipAction(relationship.pairId, member.uid, 'unblock')}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-white/15 px-3 py-2 text-xs text-[var(--color-cream)] hover:border-[var(--color-verified)]/40"
                >
                  Unblock account
                </button>
              ) : (
                relStatus !== 'blocked' &&
                onRelationshipAction && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onRelationshipAction(relationship?.pairId || '', member.uid, 'block')}
                    title="Block user"
                    aria-label="Block user"
                    className="inline-flex items-center justify-center rounded-full border border-white/12 px-2.5 py-2 text-xs text-[var(--color-sage-dim)] transition hover:border-[var(--color-flagged)]/40 hover:text-[var(--color-flagged)]"
                  >
                    <Ban className="h-3.5 w-3.5" />
                  </button>
                )
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
