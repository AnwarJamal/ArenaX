import { Bell, Crosshair, LogOut, ShieldCheck, User, Wallet } from 'lucide-react';
import { useState } from 'react';
import { NotificationItem, PlayerProfile } from '../data/arenaxData';
import { ProfileBadge as ProfileBadgeType } from '../utils/badgeLogic';
import { ProfileBadge } from './ProfileBadge';

interface NavbarProps {
  profile: PlayerProfile | null;
  profileBadge?: ProfileBadgeType | null;
  googleEmail?: string | null;
  demoBalanceCredits?: number | null;
  notifications: NotificationItem[];
  brandName?: string;
  onMarkAllRead: () => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onSignOut: () => void;
  onNavigateAdmin: () => void;
}

export function Navbar({
  profile,
  profileBadge,
  googleEmail,
  demoBalanceCredits,
  notifications,
  brandName = 'ARENAX',
  onMarkAllRead,
  onOpenAuth,
  onSignOut,
  onNavigateAdmin,
}: NavbarProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const unreadCount = notifications.filter((n) => n.unread).length;

  const isDefaultBrand = brandName.trim().toUpperCase() === 'ARENAX';
  const isSignedIn = Boolean(profile || googleEmail);
  const displayLabel = profile?.ign || (googleEmail ? 'Complete Profile' : 'Sign In');
  const activeBadge = profileBadge ?? profile?.badge ?? null;

  return (
    <header className="sticky top-0 z-50 bg-surface-container-lowest/90 backdrop-blur-md border-b-2 border-magenta/60">
      {/* Desktop Header */}
      <div className="hidden md:flex max-w-[1280px] mx-auto px-gutter-lg h-16 items-center justify-between gap-6">
        <a
          href="#top"
          className="inline-flex items-center gap-gutter-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt rounded shrink-0 group"
        >
          <span className="w-9 h-9 rounded bg-primary-container border-2 border-volt flex items-center justify-center shadow-[3px_3px_0_0] shadow-volt group-hover:-rotate-6 transition-transform duration-150">
            <Crosshair className="w-5 h-5 text-on-primary-container" aria-hidden="true" />
          </span>
          <span className="font-headline text-title-lg text-on-surface tracking-tight whitespace-nowrap shrink-0">
            {isDefaultBrand ? (
              <>
                ARENA<span className="text-volt">X</span>
              </>
            ) : (
              brandName
            )}
          </span>
        </a>

        <nav aria-label="Primary navigation" className="flex items-center gap-4 lg:gap-6">
          <a
            href="#tournaments"
            className="font-label text-label-lg text-on-surface-variant hover:text-volt transition-colors duration-150 whitespace-nowrap shrink-0"
          >
            Tournaments
          </a>
          <a
            href="#leaderboard"
            className="font-label text-label-lg text-on-surface-variant hover:text-tertiary transition-colors duration-150 whitespace-nowrap shrink-0"
          >
            Leaderboard
          </a>
          <a
            href="#my-matches"
            className="font-label text-label-lg text-on-surface-variant hover:text-magenta transition-colors duration-150 whitespace-nowrap shrink-0"
          >
            Matches
          </a>
          <a
            href="#wallet"
            className="font-label text-label-lg text-on-surface-variant hover:text-tertiary transition-colors duration-150 whitespace-nowrap shrink-0"
          >
            {isSignedIn && typeof demoBalanceCredits === 'number'
              ? `Wallet (${demoBalanceCredits.toLocaleString('en-IN')} Credits)`
              : 'Wallet'}
          </a>
          <a
            href="#payments"
            className="font-label text-label-lg text-on-surface-variant hover:text-volt transition-colors duration-150 whitespace-nowrap shrink-0"
          >
            Payments
          </a>
          <a
            href="#profile"
            className="font-label text-label-lg text-on-surface-variant hover:text-volt transition-colors duration-150 whitespace-nowrap shrink-0"
          >
            Profile
          </a>
        </nav>

        <div className="flex items-center gap-gutter-sm shrink-0">
          <button
            type="button"
            onClick={onNavigateAdmin}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-surface-container border border-tertiary/70 text-tertiary hover:border-volt hover:text-volt transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="font-label text-label-md">Admin</span>
          </button>

          {isSignedIn ? (
            <div className="flex items-center gap-gutter-sm ml-1.5">
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                title={googleEmail ? `Google Verified (${googleEmail}) · 1 Device Bound` : undefined}
                className="relative inline-flex items-center gap-gutter-sm px-gutter-md py-2 rounded bg-surface-container border-2 border-volt text-on-surface shadow-[3px_3px_0_0] shadow-magenta hover:-translate-x-0.5 hover:-translate-y-0.5 transition-transform whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ProfileBadge
                  badge={activeBadge}
                  corner
                  size="xs"
                  cornerClassName="-top-2.5 -left-2"
                />
                <User className="w-4 h-4 text-volt" aria-hidden="true" />
                <span className="font-label text-label-lg">{displayLabel}</span>
              </button>
              <button
                type="button"
                onClick={onSignOut}
                aria-label="Sign out"
                title="Sign out"
                className="inline-flex items-center justify-center w-10 h-10 rounded text-on-surface-variant hover:text-error hover:bg-surface-container transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2 rounded text-on-surface-variant hover:text-tertiary hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span className="font-label text-label-lg">Google Login</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('signup')}
                className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta hover:-translate-x-0.5 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary transition-transform duration-150 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span className="font-label text-label-lg">Sign Up</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Mobile Header */}
      <div className="flex md:hidden px-gutter-md h-14 items-center justify-between gap-gutter-sm relative">
        <a
          href="#top"
          className="inline-flex items-center gap-gutter-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt rounded shrink-0"
        >
          <span className="w-8 h-8 rounded bg-primary-container border-2 border-volt flex items-center justify-center shadow-[2px_2px_0_0] shadow-volt">
            <Crosshair className="w-4 h-4 text-on-primary-container" aria-hidden="true" />
          </span>
          <span className="font-headline text-title-lg text-on-surface whitespace-nowrap shrink-0">
            {isDefaultBrand ? (
              <>
                ARENA<span className="text-volt">X</span>
              </>
            ) : (
              brandName
            )}
          </span>
        </a>

        <div className="flex items-center gap-gutter-xs shrink-0">
          <a
            href="#wallet"
            aria-label="Open ArenaX Wallet"
            className="inline-flex items-center justify-center w-10 h-10 rounded bg-surface-container border-2 border-volt text-volt hover:bg-volt hover:text-on-volt transition-colors cursor-pointer"
          >
            <Wallet className="w-5 h-5" aria-hidden="true" />
          </a>

          <button
            type="button"
            aria-label="Open Admin Console"
            onClick={onNavigateAdmin}
            className="inline-flex items-center justify-center w-10 h-10 rounded bg-surface-container border-2 border-primary-container text-tertiary hover:border-volt cursor-pointer"
          >
            <ShieldCheck className="w-5 h-5" aria-hidden="true" />
          </button>

          <button
            type="button"
            aria-label="Notifications"
            aria-expanded={notifOpen}
            onClick={() => setNotifOpen((prev) => !prev)}
            className="relative inline-flex items-center justify-center w-10 h-10 rounded bg-surface-container border-2 border-tertiary text-on-surface hover:border-volt cursor-pointer"
          >
            <Bell className="w-5 h-5 text-tertiary" aria-hidden="true" />
            {unreadCount > 0 && (
              <span
                aria-label={`${unreadCount} unread alerts`}
                className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-magenta border border-background"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => onOpenAuth('login')}
            className="relative inline-flex items-center justify-center px-3 py-2 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[2px_2px_0_0] shadow-magenta whitespace-nowrap shrink-0 cursor-pointer ml-1"
          >
            {isSignedIn && (
              <ProfileBadge
                badge={activeBadge}
                corner
                size="xs"
                cornerClassName="-top-2 -left-1.5"
              />
            )}
            <span className="font-label text-label-md">
              {displayLabel}
            </span>
          </button>
        </div>

        {/* Mobile Notification Popover */}
        {notifOpen && (
          <div className="absolute right-4 top-16 w-[calc(100vw-2rem)] max-w-sm rounded-md bg-surface-container border-2 border-tertiary shadow-[4px_4px_0_0] shadow-primary-container p-gutter-md z-50 flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-outline-variant/40 pb-2">
              <span className="font-headline text-title-md text-on-surface">Match Alerts</span>
              <button
                type="button"
                onClick={() => {
                  onMarkAllRead();
                  setNotifOpen(false);
                }}
                className="font-label text-label-md text-tertiary hover:underline cursor-pointer"
              >
                Mark all read
              </button>
            </div>
            <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
              {notifications.map((item) => (
                <div
                  key={item.id}
                  className={`p-2.5 rounded border ${
                    item.unread
                      ? 'bg-surface-container-high border-primary-container/60'
                      : 'bg-surface-container-low border-outline-variant/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-label text-label-md text-on-surface">{item.title}</span>
                    <span className="font-mono text-mono-sm text-outline shrink-0">{item.timeAgo}</span>
                  </div>
                  <p className="font-body text-body-md text-on-surface-variant mt-0.5">{item.detail}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
