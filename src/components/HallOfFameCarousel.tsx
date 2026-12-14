import {
  AlertTriangle,
  Award,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Trophy,
} from 'lucide-react';
import { KeyboardEvent, TouchEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchCompletedTournamentsFromFirestore } from '../firebase';
import {
  clampCarouselIndex,
  filterHallOfFameEntries,
  getMaxCarouselStartIndex,
  HallOfFameEntry,
  HallOfFameFormatFilter,
  mergeHallOfFameSources,
  stepCarouselIndex,
} from '../utils/hallOfFameLogic';
import { ProfileBadge } from './ProfileBadge';
import { ResilientImage } from './ResilientImage';

interface HallOfFameCarouselProps {
  refreshSignal?: number;
  onInspectWinner: (entry: HallOfFameEntry) => void;
  onBrowseTournaments: () => void;
}

const FORMAT_FILTERS: { id: HallOfFameFormatFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'Squad', label: 'Squad' },
  { id: 'Duo', label: 'Duo' },
  { id: 'Solo', label: 'Solo' },
  { id: '5v5', label: '5v5' },
];

export function HallOfFameCarousel({
  refreshSignal = 0,
  onInspectWinner,
  onBrowseTournaments,
}: HallOfFameCarouselProps) {
  const [entries, setEntries] = useState<HallOfFameEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [formatFilter, setFormatFilter] = useState<HallOfFameFormatFilter>('all');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [visibleCount, setVisibleCount] = useState<number>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 768 ? 2 : 1
  );

  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    const updateViewport = () => {
      setVisibleCount(window.innerWidth >= 768 ? 2 : 1);
    };
    updateViewport();
    window.addEventListener('resize', updateViewport);
    return () => window.removeEventListener('resize', updateViewport);
  }, []);

  const fetchWinners = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [serverRes, firestoreEntries] = await Promise.all([
        fetch('/api/public/hall-of-fame'),
        fetchCompletedTournamentsFromFirestore().catch(() => [] as HallOfFameEntry[]),
      ]);

      if (!serverRes.ok) {
        throw new Error('Unable to load completed tournament winners.');
      }

      const data = (await serverRes.json()) as { entries?: HallOfFameEntry[] };
      const serverEntries = Array.isArray(data.entries) ? data.entries : [];
      const merged = mergeHallOfFameSources(serverEntries, firestoreEntries);
      setEntries(merged);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Network error fetching Hall of Fame winners.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchWinners();
  }, [fetchWinners, refreshSignal]);

  const filteredEntries = useMemo(
    () => filterHallOfFameEntries(entries, formatFilter),
    [entries, formatFilter]
  );

  const effectiveVisibleCount =
    filteredEntries.length <= 1 ? 1 : visibleCount;
  const maxStartIndex = getMaxCarouselStartIndex(
    filteredEntries.length,
    effectiveVisibleCount
  );

  useEffect(() => {
    setCurrentIndex((prev) =>
      clampCarouselIndex(prev, filteredEntries.length, effectiveVisibleCount)
    );
  }, [filteredEntries.length, effectiveVisibleCount]);

  const handlePrev = () => {
    setCurrentIndex((prev) =>
      stepCarouselIndex(prev, -1, filteredEntries.length, effectiveVisibleCount)
    );
  };

  const handleNext = () => {
    setCurrentIndex((prev) =>
      stepCarouselIndex(prev, 1, filteredEntries.length, effectiveVisibleCount)
    );
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      handlePrev();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      handleNext();
    }
  };

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const diff = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(diff) < 40) return;
    if (diff > 0) handlePrev();
    else handleNext();
  };

  const translatePercent =
    filteredEntries.length <= 1
      ? 0
      : currentIndex * (100 / effectiveVisibleCount);

  return (
    <section
      id="hall-of-fame"
      aria-labelledby="hall-of-fame-heading"
      className="max-w-[1280px] w-full mx-auto px-gutter-md md:px-gutter-lg flex flex-col gap-gutter-lg scroll-mt-20"
    >
      {/* Header + Filter & Carousel Controls */}
      <div className="flex flex-wrap items-end justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex items-center gap-2">
            <span className="-rotate-1 inline-flex px-2.5 py-0.5 rounded bg-volt text-on-volt font-label text-label-md border border-on-volt shadow-[2px_2px_0_0] shadow-magenta">
              CHAMPIONS ARCHIVE
            </span>
          </div>
          <h2
            id="hall-of-fame-heading"
            className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface text-balance"
          >
            Hall of Fame
          </h2>
          <p className="font-body text-body-md text-on-surface-variant max-w-prose">
            Verified past champions and match-winning squads crowned across completed Free Fire MAX tournaments.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Filter Hall of Fame by format"
            className="inline-flex items-center p-1 rounded bg-surface-container border border-outline-variant/60"
          >
            {FORMAT_FILTERS.map((f) => {
              const active = formatFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setFormatFilter(f.id);
                    setCurrentIndex(0);
                  }}
                  className={`px-3 py-1.5 rounded font-label text-label-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-volt text-on-volt'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void fetchWinners()}
              disabled={loading}
              aria-label="Refresh Hall of Fame"
              className="inline-flex items-center justify-center w-10 h-10 rounded bg-surface-container border border-outline-variant/60 text-on-surface-variant hover:border-tertiary hover:text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-4 h-4 ${loading ? 'animate-spin text-tertiary' : ''}`}
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              onClick={handlePrev}
              disabled={maxStartIndex === 0}
              aria-label="Previous champion"
              className="inline-flex items-center justify-center w-10 h-10 rounded bg-surface-container border-2 border-tertiary/70 text-tertiary hover:border-volt hover:text-volt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-5 h-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleNext}
              disabled={maxStartIndex === 0}
              aria-label="Next champion"
              className="inline-flex items-center justify-center w-10 h-10 rounded bg-surface-container border-2 border-tertiary/70 text-tertiary hover:border-volt hover:text-volt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronRight className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Loading State */}
      {loading && entries.length === 0 ? (
        <div
          aria-live="polite"
          className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md"
        >
          {[0, 1].map((skeleton) => (
            <div
              key={skeleton}
              className="rounded-md bg-surface-container border-2 border-outline-variant/40 overflow-hidden animate-pulse"
            >
              <div className="h-44 bg-surface-container-high" />
              <div className="p-gutter-lg flex flex-col gap-3">
                <div className="h-5 w-2/3 rounded bg-surface-container-high" />
                <div className="h-4 w-1/2 rounded bg-surface-container-high" />
                <div className="h-14 rounded bg-surface-container-high" />
              </div>
            </div>
          ))}
        </div>
      ) : errorMsg && entries.length === 0 ? (
        /* Error State */
        <div
          role="alert"
          className="p-gutter-xl rounded-md bg-surface-container border-2 border-error shadow-[5px_5px_0_0] shadow-primary-container flex flex-col items-center text-center gap-gutter-md"
        >
          <AlertTriangle className="w-8 h-8 text-error" aria-hidden="true" />
          <div className="flex flex-col gap-1 max-w-md">
            <h3 className="font-headline text-title-lg text-on-surface">
              Unable to Load Hall of Fame
            </h3>
            <p className="font-body text-body-md text-on-surface-variant">{errorMsg}</p>
          </div>
          <button
            type="button"
            onClick={() => void fetchWinners()}
            className="px-gutter-lg py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta font-label text-label-lg cursor-pointer"
          >
            Retry Fetch
          </button>
        </div>
      ) : filteredEntries.length === 0 ? (
        /* Empty State */
        <div
          data-testid="hall-of-fame-empty"
          className="p-gutter-xl rounded-md bg-surface-container border-2 border-volt/70 shadow-[5px_5px_0_0] shadow-magenta flex flex-col items-center text-center gap-gutter-md"
        >
          <div className="w-14 h-14 rounded-md bg-primary-container border-2 border-volt shadow-[3px_3px_0_0] shadow-volt flex items-center justify-center -rotate-3">
            <Trophy className="w-7 h-7 text-on-primary-container" aria-hidden="true" />
          </div>
          <div className="flex flex-col gap-1 max-w-md">
            <h3 className="font-headline text-title-lg text-on-surface">
              {entries.length === 0
                ? 'No Crowned Champions Yet'
                : `No ${formatFilter} Champions Archived`}
            </h3>
            <p className="font-body text-body-md text-on-surface-variant">
              {entries.length === 0
                ? 'Completed Free Fire MAX tournaments and their verified champions will appear here automatically once final results are published.'
                : 'Switch the format filter back to All or explore live brackets currently underway.'}
            </p>
          </div>
          {entries.length === 0 ? (
            <button
              type="button"
              onClick={onBrowseTournaments}
              className="px-gutter-lg py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[4px_4px_0_0] shadow-magenta hover:-translate-x-0.5 hover:-translate-y-0.5 transition-transform font-label text-label-lg cursor-pointer"
            >
              Explore Active Brackets
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setFormatFilter('all');
                setCurrentIndex(0);
              }}
              className="px-gutter-lg py-2.5 rounded bg-surface-container-high border-2 border-tertiary text-tertiary hover:border-volt hover:text-volt font-label text-label-lg cursor-pointer"
            >
              Show All Formats
            </button>
          )}
        </div>
      ) : (
        /* Carousel Track */
        <div
          role="region"
          aria-roledescription="carousel"
          aria-label="Hall of Fame Past Winners"
          tabIndex={0}
          onKeyDown={handleKeyDown}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          data-testid="hall-of-fame-carousel"
          className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt rounded-md"
        >
          <div className="overflow-hidden -mx-2 pt-1 pb-2.5">
            <div
              data-testid="hall-of-fame-track"
              className="flex transition-transform duration-300 ease-out"
              style={{ transform: `translate3d(-${translatePercent}%, 0, 0)` }}
            >
              {filteredEntries.map((entry, idx) => {
                const isSingle = filteredEntries.length === 1;
                return (
                  <div
                    key={entry.id}
                    data-testid="hall-of-fame-slide"
                    className={`shrink-0 px-2 ${
                      isSingle ? 'w-full' : 'w-full md:w-1/2'
                    }`}
                  >
                    <article
                      className={`h-full rounded-md bg-surface-container border-2 border-volt shadow-[5px_5px_0_0] shadow-magenta overflow-hidden flex flex-col ${
                        isSingle ? 'md:grid md:grid-cols-12' : ''
                      }`}
                    >
                      {/* Visual Proof / Banner */}
                      <div
                        className={`relative overflow-hidden ${
                          isSingle ? 'md:col-span-5 h-52 md:h-full' : 'h-44 sm:h-48'
                        }`}
                      >
                        <ResilientImage
                          src={entry.resultScreenshotUrl || entry.bannerUrl}
                          alt={`${entry.tournamentTitle} champion showcase`}
                          fallbackLabel={entry.tournamentTitle}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-surface-container via-surface-container/35 to-transparent" />
                        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                          <span className="px-2.5 py-1 rounded bg-volt text-on-volt border border-on-volt font-mono text-mono-sm font-bold tabular-nums">
                            CHAMPION #{String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="px-2.5 py-1 rounded bg-surface-container-lowest/90 border border-tertiary/60 font-mono text-mono-sm text-tertiary tabular-nums">
                            {entry.scheduleLabel}
                          </span>
                        </div>
                        <div className="absolute bottom-3 left-3 right-3">
                          <p className="font-mono text-mono-sm text-on-surface-variant truncate">
                            {entry.gameLabel} · {entry.mapOrFormat}
                          </p>
                        </div>
                      </div>

                      {/* Champion Details & Quantitative Stats */}
                      <div
                        className={`p-gutter-lg flex flex-col justify-between gap-gutter-md flex-1 ${
                          isSingle ? 'md:col-span-7' : ''
                        }`}
                      >
                        <div className="flex flex-col gap-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="relative pt-2 min-w-0 flex-1">
                              {entry.championBadge && (
                                <ProfileBadge
                                  badge={entry.championBadge}
                                  corner
                                  size="xs"
                                  cornerClassName="-top-1.5 left-0"
                                />
                              )}
                              <div className="flex items-center gap-2.5 mt-1">
                                <span className="w-10 h-10 rounded bg-primary-container border-2 border-volt flex items-center justify-center shrink-0">
                                  <Trophy className="w-5 h-5 text-on-primary-container" aria-hidden="true" />
                                </span>
                                <div className="min-w-0">
                                  <h3 className="font-headline text-title-lg text-volt truncate">
                                    {entry.championSquad}
                                  </h3>
                                  <p className="font-body text-body-md text-on-surface truncate">
                                    {entry.tournamentTitle}
                                  </p>
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-on-surface-variant font-mono">
                            <span>
                              Capt: {entry.championCaptain || entry.championSquad}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{entry.format}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {entry.participantsCount} Squads
                            </span>
                          </div>

                          <div className="grid grid-cols-3 gap-2 py-2.5 border-y border-outline-variant/40">
                            <div className="flex flex-col">
                              <span className="font-label text-[11px] text-outline">
                                TOTAL PTS
                              </span>
                              <span className="font-mono text-title-md text-volt font-bold tabular-nums">
                                {entry.totalPts}
                              </span>
                            </div>
                            <div className="flex flex-col">
                              <span className="font-label text-[11px] text-outline">
                                ELIMS
                              </span>
                              <span className="font-mono text-title-md text-tertiary font-bold tabular-nums">
                                {entry.kills}
                              </span>
                            </div>
                            <div className="flex flex-col">
                              <span className="font-label text-[11px] text-outline">
                                PLACE PTS
                              </span>
                              <span className="font-mono text-title-md text-on-surface font-bold tabular-nums">
                                {entry.placementPts}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <div className="flex items-center gap-1.5 text-xs text-on-surface-variant min-w-0">
                            <Award className="w-4 h-4 text-magenta shrink-0" aria-hidden="true" />
                            <span className="truncate font-mono">
                              {entry.runnerUpSquad
                                ? `2nd: ${entry.runnerUpSquad} (${entry.runnerUpPts ?? 0} pts)`
                                : entry.sponsorReward}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => onInspectWinner(entry)}
                            className="px-3.5 py-2 rounded bg-surface-container-high border-2 border-tertiary text-tertiary hover:border-volt hover:text-volt font-label text-label-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            View Standings
                          </button>
                        </div>
                      </div>
                    </article>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Pagination Dots & Slide Counter */}
          {maxStartIndex > 0 && (
            <div className="flex items-center justify-between gap-4 pt-3">
              <div className="flex items-center gap-2" role="tablist" aria-label="Carousel slides">
                {Array.from({ length: maxStartIndex + 1 }).map((_, dotIdx) => {
                  const active = currentIndex === dotIdx;
                  return (
                    <button
                      key={dotIdx}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      aria-label={`Go to slide ${dotIdx + 1}`}
                      onClick={() => setCurrentIndex(dotIdx)}
                      className={`h-2.5 rounded-full transition-all cursor-pointer ${
                        active
                          ? 'w-8 bg-volt'
                          : 'w-2.5 bg-outline-variant hover:bg-tertiary'
                      }`}
                    />
                  );
                })}
              </div>

              <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                {currentIndex + 1} / {maxStartIndex + 1}
              </span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
