import { BadgeCheck, Clock, Crown, ShieldCheck } from 'lucide-react';
import { getBadgeMeta, ProfileBadge as ProfileBadgeType } from '../utils/badgeLogic';

interface ProfileBadgeProps {
  badge?: ProfileBadgeType | null;
  corner?: boolean;
  cornerClassName?: string;
  size?: 'xs' | 'sm' | 'md';
  showUnverified?: boolean;
  className?: string;
}

export function ProfileBadge({
  badge,
  corner = false,
  cornerClassName = '-top-2.5 -left-2',
  size = 'sm',
  showUnverified = false,
  className = '',
}: ProfileBadgeProps) {
  if (!badge && !showUnverified) {
    return null;
  }

  const meta = getBadgeMeta(badge);

  const Icon =
    badge === 'owner'
      ? Crown
      : badge === 'staff'
      ? ShieldCheck
      : badge === 'user'
      ? BadgeCheck
      : Clock;

  const toneClasses =
    badge === 'owner'
      ? 'bg-volt text-on-volt border-on-volt shadow-[2px_2px_0_0] shadow-magenta'
      : badge === 'staff'
      ? 'bg-tertiary text-on-tertiary border-on-tertiary shadow-[2px_2px_0_0] shadow-primary-container'
      : badge === 'user'
      ? 'bg-primary-container text-on-primary-container border-on-primary-container shadow-[2px_2px_0_0] shadow-tertiary'
      : 'bg-surface-container-high text-on-surface-variant border-outline-variant';

  const sizeClasses =
    size === 'xs'
      ? 'px-1.5 py-0.5 text-[9px] gap-1 border'
      : size === 'md'
      ? 'px-2.5 py-1 text-[11px] gap-1.5 border-2'
      : 'px-2 py-0.5 text-[10px] gap-1 border-2';

  const iconClasses =
    size === 'xs' ? 'w-2.5 h-2.5 shrink-0' : size === 'md' ? 'w-3.5 h-3.5 shrink-0' : 'w-3 h-3 shrink-0';

  return (
    <span
      data-testid={corner ? 'profile-corner-badge' : 'profile-badge'}
      data-badge={badge || 'unverified'}
      title={meta.title}
      aria-label={meta.title}
      className={`${
        corner ? `absolute ${cornerClassName} z-20` : 'inline-flex'
      } inline-flex items-center rounded font-label font-bold tracking-wider uppercase leading-none whitespace-nowrap select-none ${toneClasses} ${sizeClasses} ${className}`}
    >
      <Icon className={iconClasses} aria-hidden="true" />
      <span>{meta.shortLabel}</span>
    </span>
  );
}
