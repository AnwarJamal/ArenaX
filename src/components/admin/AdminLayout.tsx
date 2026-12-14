import {
  Bell,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Swords,
  Trophy,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { ReactNode, useState } from 'react';
import { canAccessSection, getRoleLabel } from '../../utils/adminLogic';
import { AdminSection, AdminSessionUser } from '../../utils/adminTypes';

interface AdminLayoutProps {
  user: AdminSessionUser;
  activeSection: AdminSection;
  openReportsCount: number;
  pendingPaymentsCount: number;
  pendingApprovalsCount?: number;
  onSelectSection: (section: AdminSection) => void;
  onNavigatePublic: () => void;
  onLogout: () => void;
  children: ReactNode;
}

const NAV_ITEMS: {
  id: AdminSection;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'tournaments', label: 'Tournaments', icon: Trophy },
  { id: 'players_teams', label: 'Players & Teams', icon: Users },
  { id: 'matches', label: 'Match Management', icon: Swords },
  { id: 'leaderboards', label: 'Results & Leaderboard', icon: Trophy },
  { id: 'announcements', label: 'Notifications', icon: Bell },
  { id: 'transactions', label: 'Payments & Requests', icon: Wallet },
  { id: 'settings', label: 'Settings', icon: Settings },
];

function resolveHighlightedNav(section: AdminSection): AdminSection {
  if (section === 'players' || section === 'teams') return 'players_teams';
  if (section === 'transactions') return 'transactions';
  if (
    section === 'reports' ||
    section === 'website' ||
    section === 'audit_logs'
  ) {
    return 'settings';
  }
  return section;
}

function resolvePageTitle(section: AdminSection): string {
  switch (section) {
    case 'overview':
      return 'Dashboard';
    case 'tournaments':
      return 'Tournaments';
    case 'players_teams':
    case 'players':
    case 'teams':
      return 'Players & Teams';
    case 'matches':
      return 'Match Management';
    case 'leaderboards':
      return 'Results & Leaderboard';
    case 'announcements':
      return 'Notifications';
    case 'transactions':
      return 'Payments & Requests';
    case 'reports':
      return 'Settings · Player Reports';
    case 'website':
      return 'Settings · Website CMS';
    case 'audit_logs':
      return 'Settings · Audit Logs';
    case 'settings':
      return 'Settings';
  }
}

export function AdminLayout({
  user,
  activeSection,
  openReportsCount,
  pendingPaymentsCount,
  pendingApprovalsCount = 0,
  onSelectSection,
  onNavigatePublic,
  onLogout,
  children,
}: AdminLayoutProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const allowedItems = NAV_ITEMS.filter((item) => {
    if (item.id === 'settings') {
      return (
        canAccessSection(user.role, 'settings') ||
        canAccessSection(user.role, 'reports') ||
        canAccessSection(user.role, 'website') ||
        canAccessSection(user.role, 'audit_logs')
      );
    }
    return canAccessSection(user.role, item.id);
  });

  const highlightedNav = resolveHighlightedNav(activeSection);
  const pageTitle = resolvePageTitle(activeSection);
  const settingsBadgeCount = openReportsCount;

  const renderSidebarContent = (isMobile: boolean) => (
    <div className="flex flex-col h-full justify-between bg-surface-container-lowest border-r border-outline-variant/60">
      <div>
        {/* Brand Header */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-outline-variant/60">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <span className="w-8 h-8 rounded-md bg-volt/15 border border-volt/60 flex items-center justify-center shrink-0">
              <Crosshair className="w-4 h-4 text-volt" aria-hidden="true" />
            </span>
            {(!collapsed || isMobile) && (
              <div className="flex flex-col leading-tight">
                <span className="font-headline text-base text-on-surface tracking-tight whitespace-nowrap">
                  ARENA<span className="text-volt">X</span>
                </span>
                <span className="font-mono text-[10px] text-tertiary tracking-wider">
                  ESPORTS ADMIN
                </span>
              </div>
            )}
          </div>
          {isMobile ? (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close sidebar"
              className="p-1.5 rounded text-outline hover:text-on-surface cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="p-1.5 rounded bg-surface-container-low text-outline hover:text-volt cursor-pointer"
            >
              {collapsed ? (
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        {/* Sidebar Navigation */}
        <nav aria-label="Admin sidebar navigation" className="p-2.5 flex flex-col gap-1">
          {allowedItems.map((item) => {
            const Icon = item.icon;
            const active = highlightedNav === item.id;
            const badgeCount =
              item.id === 'players_teams'
                ? pendingApprovalsCount
                : item.id === 'transactions'
                ? pendingPaymentsCount
                : item.id === 'settings'
                ? settingsBadgeCount
                : 0;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  setMobileMenuOpen(false);
                }}
                title={collapsed && !isMobile ? item.label : undefined}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-md text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-volt/12 text-volt border border-volt/50'
                    : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${active ? 'text-volt' : 'text-tertiary'}`}
                    aria-hidden="true"
                  />
                  {(!collapsed || isMobile) && (
                    <span className="font-medium text-sm truncate">{item.label}</span>
                  )}
                </span>
                {(!collapsed || isMobile) && badgeCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-tertiary/20 border border-tertiary/40 text-tertiary font-mono text-[10px] font-semibold tabular-nums">
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Signed-in User & Logout Footer */}
      <div className="p-3 border-t border-outline-variant/60 flex flex-col gap-2">
        {(!collapsed || isMobile) && (
          <div className="px-2 py-1.5 rounded bg-surface-container-low border border-outline-variant/60">
            <p className="text-xs font-medium text-on-surface truncate">{user.name}</p>
            <p className="font-mono text-[10px] text-tertiary truncate">
              {getRoleLabel(user.role)}
            </p>
          </div>
        )}
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-surface-container-low border border-error/40 text-error hover:bg-error/10 text-xs font-semibold cursor-pointer"
        >
          <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
          {(!collapsed || isMobile) && <span>Logout</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background text-on-surface flex">
      {/* Desktop Compact Collapsible Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-150 ${
          collapsed ? 'w-[72px]' : 'w-[240px]'
        }`}
      >
        <div className="sticky top-0 h-screen overflow-y-auto">{renderSidebarContent(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="w-72 max-w-[85vw] h-full overflow-y-auto">
            {renderSidebarContent(true)}
          </div>
          <button
            type="button"
            aria-label="Dismiss navigation"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-[#1C1512]/55"
          />
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 bg-surface-container-lowest/95 backdrop-blur-md border-b border-outline-variant/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open admin sidebar"
              className="lg:hidden p-2 rounded-md bg-surface-container-low border border-outline-variant text-on-surface cursor-pointer"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <span className="hidden sm:inline font-mono text-xs text-outline">
                ArenaX /
              </span>
              <h1 className="font-headline text-lg sm:text-xl text-on-surface truncate">
                {pageTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-surface-container-low border border-outline-variant/60 font-mono text-xs text-tertiary whitespace-nowrap">
              <ShieldCheck className="w-3.5 h-3.5 text-volt" aria-hidden="true" />
              {getRoleLabel(user.role)}
            </span>

            <button
              type="button"
              onClick={onNavigatePublic}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-surface-container-low border border-volt/50 text-volt hover:bg-volt hover:text-on-volt text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Public Site</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1400px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
