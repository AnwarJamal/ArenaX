import { Pause, Play, Radio, ShieldAlert, Trophy, Tv } from 'lucide-react';
import { useState } from 'react';
import { TickerBroadcastItem, TickerEventType } from '../utils/tickerLogic';

interface LiveMatchTickerProps {
  items: TickerBroadcastItem[];
  streamConnected?: boolean;
  onSelectItem: (item: TickerBroadcastItem) => void;
}

function getTagAccentClass(type: TickerEventType): string {
  switch (type) {
    case 'lobby_code':
      return 'text-tertiary';
    case 'winner_declared':
      return 'text-volt';
    case 'match_live':
      return 'text-magenta';
    case 'announcement':
      return 'text-warning';
    default:
      return 'text-primary';
  }
}

function renderCategoryIcon(type: TickerEventType) {
  switch (type) {
    case 'winner_declared':
      return <Trophy className="w-3.5 h-3.5 text-volt shrink-0" aria-hidden="true" />;
    case 'lobby_code':
      return <Tv className="w-3.5 h-3.5 text-tertiary shrink-0" aria-hidden="true" />;
    case 'announcement':
      return <ShieldAlert className="w-3.5 h-3.5 text-warning shrink-0" aria-hidden="true" />;
    default:
      return <Radio className="w-3.5 h-3.5 text-magenta shrink-0" aria-hidden="true" />;
  }
}

export function LiveMatchTicker({
  items,
  streamConnected = false,
  onSelectItem,
}: LiveMatchTickerProps) {
  const [paused, setPaused] = useState(false);

  const durationSeconds = Math.max(24, items.length * 7);

  const renderTrackItems = (duplicate: boolean) => (
    <div
      aria-hidden={duplicate ? true : undefined}
      className="flex items-center shrink-0"
    >
      {items.map((item, idx) => (
        <div
          key={`${duplicate ? 'dup' : 'main'}-${item.id}-${idx}`}
          className="inline-flex items-center shrink-0"
        >
          <button
            type="button"
            tabIndex={duplicate ? -1 : 0}
            onClick={() => onSelectItem(item)}
            className="inline-flex items-center gap-2 px-4 min-h-10 py-2 text-left hover:bg-surface-container/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {renderCategoryIcon(item.type)}
            <span
              className={`font-mono text-[11px] font-bold tracking-wider ${getTagAccentClass(
                item.type
              )}`}
            >
              {item.tag}
            </span>
            <span className="text-outline-variant text-xs" aria-hidden="true">
              ·
            </span>
            <span className="font-body text-xs sm:text-[13px] font-semibold text-on-surface tabular-nums">
              {item.message}
            </span>
          </button>
          <span
            aria-hidden="true"
            className="text-outline-variant/60 font-mono text-xs select-none px-1"
          >
            /
          </span>
        </div>
      ))}
    </div>
  );

  return (
    <section
      aria-label="Live match updates ticker"
      data-testid="live-match-ticker"
      data-stream-connected={streamConnected ? 'true' : 'false'}
      className="w-full bg-surface-container-low border-b border-primary-container/50 overflow-hidden"
    >
      <div className="max-w-[1280px] mx-auto min-h-10 flex items-stretch">
        {/* Broadcast Anchor Label */}
        <div className="inline-flex items-center gap-2 px-3 sm:px-4 py-2 bg-surface-container border-r border-outline-variant/40 shrink-0">
          <Radio className="w-3.5 h-3.5 text-volt shrink-0" aria-hidden="true" />
          <span className="font-label text-[11px] tracking-wider text-volt whitespace-nowrap">
            LIVE FEED
          </span>
        </div>

        {/* Scrolling Broadcast Track */}
        {items.length > 0 ? (
          <div className="arenax-ticker-viewport relative flex-1 min-w-0 overflow-hidden flex items-center">
            <div
              data-testid="ticker-track"
              data-paused={paused ? 'true' : 'false'}
              style={{ ['--ticker-duration' as string]: `${durationSeconds}s` }}
              className="arenax-ticker-track"
            >
              {renderTrackItems(false)}
              {renderTrackItems(true)}
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-4 bg-gradient-to-r from-surface-container-low to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-surface-container-low to-transparent"
            />
          </div>
        ) : (
          <div className="flex-1 min-w-0 px-4 py-2 flex items-center">
            <span className="font-body text-xs text-on-surface-variant truncate">
              Waiting for live Free Fire MAX match updates and lobby announcements.
            </span>
          </div>
        )}

        {/* Pause / Resume Control */}
        <button
          type="button"
          aria-pressed={paused}
          aria-label={paused ? 'Resume live match ticker' : 'Pause live match ticker'}
          onClick={() => setPaused((prev) => !prev)}
          className="inline-flex items-center justify-center gap-1.5 min-w-10 min-h-10 px-3 sm:px-3.5 py-2 border-l border-outline-variant/40 bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-volt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {paused ? (
            <>
              <Play className="w-3.5 h-3.5 text-volt shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline font-label text-[11px] text-volt">Resume</span>
            </>
          ) : (
            <>
              <Pause className="w-3.5 h-3.5 text-tertiary shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline font-label text-[11px]">Pause</span>
            </>
          )}
        </button>
      </div>
    </section>
  );
}
