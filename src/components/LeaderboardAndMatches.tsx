import { Check, Copy, KeyRound, Lock, ShieldCheck, Trophy } from 'lucide-react';
import { useState } from 'react';
import { LEADERBOARD_ENTRIES, LeaderboardEntry, RegisteredMatch } from '../data/arenaxData';

interface LeaderboardAndMatchesProps {
  registeredMatches: RegisteredMatch[];
  leaderboardEntries?: LeaderboardEntry[];
  onLeaveMatch: (tournamentId: string) => void;
  onBrowseTournaments: () => void;
}

export function LeaderboardAndMatches({
  registeredMatches,
  leaderboardEntries = LEADERBOARD_ENTRIES,
  onLeaveMatch,
  onBrowseTournaments,
}: LeaderboardAndMatchesProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const filteredLeaderboard = leaderboardEntries;

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard API fallback ignored if restricted
    }
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  return (
    <>
      {/* Season 04 Leaderboard */}
      <section
        id="leaderboard"
        className="max-w-[1280px] w-full mx-auto px-gutter-md md:px-gutter-lg flex flex-col gap-gutter-lg scroll-mt-20"
      >
        <div className="flex flex-wrap items-end justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex items-center gap-2">
              <span className="-rotate-2 inline-flex px-2.5 py-0.5 rounded bg-magenta text-on-magenta font-label text-label-md border border-on-magenta shadow-[2px_2px_0_0] shadow-volt">
                RANKED S4
              </span>
            </div>
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
              Season 04 Leaderboard
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              Top verified Free Fire MAX squads ranked by official Season 04 points.
            </p>
          </div>

          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded bg-surface-container-low border-2 border-primary-container/60 shadow-[3px_3px_0_0] shadow-tertiary">
            <span className="font-label text-label-md text-volt">FREE FIRE MAX CIRCUIT</span>
          </div>
        </div>

        {filteredLeaderboard.length === 0 ? (
          <div className="p-gutter-xl rounded-md bg-surface-container border-2 border-tertiary/70 shadow-[5px_5px_0_0] shadow-primary-container flex flex-col items-center text-center gap-gutter-sm">
            <Trophy className="w-8 h-8 text-tertiary" aria-hidden="true" />
            <h3 className="font-headline text-title-lg text-on-surface">No Ranked Squads Yet</h3>
            <p className="font-body text-body-md text-on-surface-variant max-w-md">
              Verified Free Fire MAX squad standings will appear automatically after the first official match scores are published.
            </p>
          </div>
        ) : (
          <div className="rounded-md bg-surface-container border-2 border-tertiary/70 shadow-[5px_5px_0_0] shadow-primary-container overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b-2 border-outline-variant/50 bg-surface-container-low">
                    <th className="py-3.5 px-4 font-label text-label-md text-tertiary">RANK</th>
                    <th className="py-3.5 px-4 font-label text-label-md text-tertiary">SQUAD / CAPTAIN</th>
                    <th className="py-3.5 px-4 font-label text-label-md text-tertiary">TITLE</th>
                    <th className="py-3.5 px-4 font-label text-label-md text-tertiary text-right">MATCHES</th>
                    <th className="py-3.5 px-4 font-label text-label-md text-tertiary text-right">WIN RATE</th>
                    <th className="py-3.5 px-4 font-label text-label-md text-tertiary text-right">POINTS</th>
                    <th className="py-3.5 px-4 font-label text-label-md text-tertiary text-right">EARNINGS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/30">
                  {filteredLeaderboard.map((row, idx) => (
                    <tr
                      key={row.squad}
                      className="hover:bg-surface-container-high/70 transition-colors"
                    >
                      <td className="py-3.5 px-4 font-mono text-mono-md tabular-nums">
                        <span
                          className={`inline-flex items-center justify-center w-8 h-8 rounded font-bold border ${
                            idx === 0
                              ? 'bg-volt text-on-volt border-on-volt shadow-[2px_2px_0_0] shadow-magenta'
                              : idx === 1
                              ? 'bg-tertiary text-on-tertiary border-on-tertiary shadow-[2px_2px_0_0] shadow-primary-container'
                              : idx === 2
                              ? 'bg-magenta text-on-magenta border-on-magenta shadow-[2px_2px_0_0] shadow-volt'
                              : 'bg-surface-container-high text-on-surface-variant border-outline-variant/40'
                          }`}
                        >
                          #{row.rank}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col">
                          <span className="font-title text-title-md text-on-surface">{row.squad}</span>
                          <span className="font-mono text-mono-sm text-outline">Capt: {row.captain}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-label text-label-md text-tertiary whitespace-nowrap">
                        {row.gameName}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-mono-md text-on-surface-variant text-right tabular-nums">
                        {row.matches}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-mono-md text-success text-right tabular-nums">
                        {row.winRate}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-mono-md text-volt font-semibold text-right tabular-nums">
                        {row.points.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-mono-md text-secondary font-semibold text-right tabular-nums">
                        {row.earnings}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* My Matches & Room Credentials */}
      <section
        id="my-matches"
        className="max-w-[1280px] w-full mx-auto px-gutter-md md:px-gutter-lg flex flex-col gap-gutter-lg scroll-mt-20"
      >
        <div className="flex flex-wrap items-end justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex items-center gap-2">
              <span className="rotate-1 inline-flex px-2.5 py-0.5 rounded bg-tertiary text-on-tertiary font-label text-label-md border border-on-tertiary shadow-[2px_2px_0_0] shadow-primary-container">
                LOBBY VAULT
              </span>
            </div>
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
              My Matches &amp; Lobby Keys
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              Instant Room IDs, passcodes, and squad check-in status for your registered brackets.
            </p>
          </div>
          <span className="font-mono text-mono-sm text-volt tabular-nums">
            {registeredMatches.length} {registeredMatches.length === 1 ? 'ACTIVE SLOT' : 'ACTIVE SLOTS'}
          </span>
        </div>

        {registeredMatches.length === 0 ? (
          <div className="p-gutter-xl rounded-md bg-surface-container border-2 border-primary-container shadow-[5px_5px_0_0] shadow-tertiary flex flex-col items-center text-center gap-gutter-md">
            <div className="w-14 h-14 rounded-md bg-primary-container border-2 border-volt shadow-[3px_3px_0_0] shadow-volt flex items-center justify-center -rotate-3">
              <Trophy className="w-7 h-7 text-on-primary-container" aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-1 max-w-md">
              <h3 className="font-headline text-title-lg text-on-surface">No Active Tournament Slots</h3>
              <p className="font-body text-body-md text-on-surface-variant">
                Join any featured bracket or upcoming scrim above to lock your squad slot and receive Room ID credentials here.
              </p>
            </div>
            <button
              type="button"
              onClick={onBrowseTournaments}
              className="px-gutter-lg py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[4px_4px_0_0] shadow-magenta hover:-translate-x-0.5 hover:-translate-y-0.5 transition-transform font-label text-label-lg cursor-pointer"
            >
              Browse Open Brackets
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            {registeredMatches.map((match) => (
              <article
                key={match.tournamentId}
                className="p-gutter-lg rounded-md bg-surface-container border-2 border-volt shadow-[5px_5px_0_0] shadow-magenta flex flex-col gap-gutter-md justify-between"
              >
                <div className="flex flex-col gap-gutter-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-label text-label-md text-tertiary">{match.gameLabel}</span>
                      {match.matchStatus && (
                        <span
                          className={`px-2 py-0.5 rounded font-mono text-[11px] uppercase border ${
                            match.matchStatus === 'live'
                              ? 'bg-magenta/15 border-magenta/50 text-magenta'
                              : match.matchStatus === 'cancelled'
                              ? 'bg-error/15 border-error/50 text-error'
                              : match.matchStatus === 'postponed'
                              ? 'bg-warning/15 border-warning/50 text-warning'
                              : 'bg-surface-container-high border-outline-variant text-on-surface-variant'
                          }`}
                        >
                          {match.matchStatus}
                        </span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 font-label text-label-md text-success">
                      <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                      {match.checkedIn ? 'SLOT CONFIRMED' : 'PENDING CHECK-IN'}
                    </span>
                  </div>
                  <h3 className="font-headline text-title-lg text-on-surface">{match.title}</h3>
                  <p className="font-mono text-mono-sm text-on-surface-variant">
                    {match.roundName ? `${match.roundName} · ` : ''}Squad: {match.squadName} · Capt:{' '}
                    {match.captainIgn} · {match.scheduleLabel}
                  </p>
                </div>

                {match.roomUnlocked && match.roomId ? (
                  <div className="p-gutter-md rounded bg-surface-container-low border border-outline-variant/50 flex flex-wrap items-center justify-between gap-gutter-sm">
                    <div className="flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-secondary" aria-hidden="true" />
                      <div className="flex flex-col">
                        <span className="font-label text-label-md text-outline">ROOM ID / PASSCODE</span>
                        <span className="font-mono text-mono-md text-on-surface tabular-nums">
                          {match.roomId} · {match.passcode}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(`Room: ${match.roomId} | Pass: ${match.passcode}`, match.tournamentId)
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-container-high border border-outline-variant hover:border-tertiary font-label text-label-md text-on-surface cursor-pointer"
                    >
                      {copiedKey === match.tournamentId ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-success" aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-tertiary" aria-hidden="true" />
                          Copy Keys
                        </>
                      )}
                    </button>
                  </div>
                ) : (
                  <div className="p-gutter-md rounded bg-surface-container-low border border-outline-variant/50 flex items-center gap-2.5">
                    <Lock className="w-4 h-4 text-warning shrink-0" aria-hidden="true" />
                    <div className="flex flex-col">
                      <span className="font-label text-label-md text-warning">
                        ROOM CREDENTIALS LOCKED
                      </span>
                      <span className="font-body text-xs text-on-surface-variant">
                        {match.roomLockReason ||
                          'Room ID and password will appear here once published and within the scheduled release window.'}
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between pt-1">
                  <span className="font-mono text-mono-sm text-outline">
                    Joined {match.joinedAt}
                  </span>
                  <button
                    type="button"
                    onClick={() => onLeaveMatch(match.tournamentId)}
                    className="font-label text-label-md text-error hover:underline cursor-pointer"
                  >
                    Withdraw Slot
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
