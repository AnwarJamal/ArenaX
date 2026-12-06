import {
  Activity,
  BarChart3,
  Bell,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Crosshair,
  ExternalLink,
  Flag,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Swords,
  Trophy,
  UserCheck,
  Users,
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
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'tournaments', label: 'Tournaments', icon: Trophy },
  { id: 'matches', label: 'Matches', icon: Swords },
  { id: 'players', label: 'Players', icon: UserCheck },
  { id: 'teams', label: 'Teams', icon: Users },
  { id: 'leaderboards', label: 'Leaderboards', icon: BarChart3 },
  { id: 'transactions', label: 'Payments', icon: CreditCard },
  { id: 'reports', label: 'Reports', icon: Flag },
  { id: 'announcements', label: 'Announcements', icon: Bell },
  { id: 'website', label: 'Website Management', icon: Globe },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'audit_logs', label: 'Audit Logs', icon: Activity },
];

export function AdminLayout({
  user,
  activeSection,
  openReportsCount,
  pendingPaymentsCount,
  onSelectSection,
  onNavigatePublic,
  onLogout,
  children,
}: AdminLayoutProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const allowedItems = NAV_ITEMS.filter((item) => canAccessSection(user.role, item.id));
  const activeItem = NAV_ITEMS.find((i) => i.id === activeSection) || NAV_ITEMS[0];

  const renderSidebarContent = (isMobile: boolean) => (
    <div className="flex flex-col h-full justify-between bg-surface-container-lowest border-r border-primary-container/50">
      <div>
        {/* Brand Header */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-outline-variant/40">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <span className="w-9 h-9 rounded bg-primary-container border-2 border-volt flex items-center justify-center shrink-0">
              <Crosshair className="w-5 h-5 text-volt" aria-hidden="true" />
            </span>
            {(!collapsed || isMobile) && (
              <div className="flex flex-col leading-tight">
                <span className="font-headline text-title-md text-on-surface whitespace-nowrap">
                  ARENA<span className="text-volt">X</span>
                </span>
                <span className="font-mono text-[10px] text-tertiary">ADMIN CONSOLE</span>
              </div>
            )}
          </div>
          {isMobile ? (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close sidebar"
              className="p-1.5 rounded text-on-surface-variant hover:text-on-surface cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="p-1.5 rounded bg-surface-container text-on-surface-variant hover:text-volt cursor-pointer"
            >
              {collapsed ? (
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        {/* Navigation Links */}
        <nav aria-label="Admin sidebar navigation" className="p-2.5 flex flex-col gap-1">
          {allowedItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            const badgeCount =
              item.id === 'reports'
                ? openReportsCount
                : item.id === 'transactions'
                ? pendingPaymentsCount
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
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-primary-container text-on-primary-container border border-volt/80'
                    : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${active ? 'text-volt' : 'text-tertiary'}`}
                    aria-hidden="true"
                  />
                  {(!collapsed || isMobile) && (
                    <span className="font-label text-label-md truncate">{item.label}</span>
                  )}
                </span>
                {(!collapsed || isMobile) && badgeCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-magenta text-on-magenta font-mono text-[10px] font-bold tabular-nums">
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Logout Footer */}
      <div className="p-3 border-t border-outline-variant/40">
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded bg-surface-container border border-error/50 text-error hover:bg-error/10 font-label text-label-md cursor-pointer"
        >
          <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
          {(!collapsed || isMobile) && <span>Logout</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background text-on-background flex">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-200 ${
          collapsed ? 'w-[76px]' : 'w-[260px]'
        }`}
      >
        <div className="sticky top-0 h-screen overflow-y-auto">{renderSidebarContent(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="w-72 max-w-[85vw] h-full overflow-y-auto shadow-2xl">
            {renderSidebarContent(true)}
          </div>
          <button
            type="button"
            aria-label="Dismiss navigation"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-black/70"
          />
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract */}
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 bg-surface-container-lowest/95 backdrop-blur-md border-b border-primary-container/50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open admin sidebar"
              className="lg:hidden p-2 rounded bg-surface-container border border-outline-variant text-on-surface cursor-pointer"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <span className="hidden sm:inline font-mono text-mono-sm text-outline">
                ArenaX Admin /
              </span>
              <h1 className="font-headline text-title-lg text-on-surface truncate">
                {activeItem.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-surface-container border border-tertiary/50 font-mono text-mono-sm text-tertiary whitespace-nowrap">
              <ShieldCheck className="w-3.5 h-3.5 text-success" aria-hidden="true" />
              {getRoleLabel(user.role)} · 2FA
            </span>

            <button
              type="button"
              onClick={onNavigatePublic}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-container border border-volt/70 text-volt hover:bg-volt hover:text-on-volt font-label text-label-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Public Site</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
