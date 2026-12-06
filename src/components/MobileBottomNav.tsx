import { BarChart2, Home, Swords, Trophy, User } from 'lucide-react';

export type MobileNavTab = 'home' | 'events' | 'ranks' | 'matches' | 'profile';

interface MobileBottomNavProps {
  activeTab: MobileNavTab;
  onSelectTab: (tab: MobileNavTab) => void;
}

export function MobileBottomNav({ activeTab, onSelectTab }: MobileBottomNavProps) {
  const items: { id: MobileNavTab; label: string; href: string; icon: typeof Home }[] = [
    { id: 'home', label: 'Home', href: '#top', icon: Home },
    { id: 'events', label: 'Events', href: '#tournaments', icon: Trophy },
    { id: 'ranks', label: 'Ranks', href: '#leaderboard', icon: BarChart2 },
    { id: 'matches', label: 'Matches', href: '#my-matches', icon: Swords },
    { id: 'profile', label: 'Profile', href: '#profile', icon: User },
  ];

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-surface-container-lowest/95 backdrop-blur-md border-t-2 border-primary-container/70"
    >
      <div className="grid grid-cols-5 h-16 items-center">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center gap-1 h-full transition-colors cursor-pointer ${
                isActive ? 'text-volt' : 'text-on-surface-variant hover:text-tertiary'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="font-label text-label-md whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
