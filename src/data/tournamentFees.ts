export interface TournamentFeeInfo {
  id: string;
  title: string;
  gameLabel: string;
  scheduleLabel: string;
  entryFeeInr: number;
  entryLabel: string;
  serviceScope: string;
}

export const TOURNAMENT_FEES: Record<string, TournamentFeeInfo> = {
  'arenax-pro-invitational-s4': {
    id: 'arenax-pro-invitational-s4',
    title: 'ArenaX Free Fire Pro Invitational S4',
    gameLabel: 'FEATURED MAJOR · FREE FIRE MAX SQUAD',
    scheduleLabel: 'Dec 01 · 21:30 IST',
    entryFeeInr: 499,
    entryLabel: '₹499 / Squad',
    serviceScope: 'Dedicated anti-cheat marshal, custom Free Fire room & broadcast slot',
  },
  'apex-clash-series-s4': {
    id: 'apex-clash-series-s4',
    title: 'Apex Clash Series S4',
    gameLabel: 'FREE FIRE MAX · SQUAD',
    scheduleLabel: 'Dec 01 · 20:00 IST',
    entryFeeInr: 0,
    entryLabel: 'Free Entry (₹0)',
    serviceScope: 'Community sponsored open bracket · No registration fee',
  },
  'cyber-surge-spike-cup': {
    id: 'cyber-surge-spike-cup',
    title: 'Bermuda Surge Squad Cup',
    gameLabel: 'FREE FIRE MAX · SQUAD',
    scheduleLabel: 'Dec 01 · 18:30 IST',
    entryFeeInr: 299,
    entryLabel: '₹299 / Squad',
    serviceScope: 'Custom Free Fire room card, handheld check & marshal verification',
  },
  'blackout-strike-duo-open': {
    id: 'blackout-strike-duo-open',
    title: 'Purgatory Strike Duo Open',
    gameLabel: 'FREE FIRE MAX · DUO',
    scheduleLabel: 'Dec 02 · 21:00 IST',
    entryFeeInr: 149,
    entryLabel: '₹149 / Duo',
    serviceScope: 'Hosted Purgatory duo lobby & anti-cheat review',
  },
  'erangel-night-scrim-19': {
    id: 'erangel-night-scrim-19',
    title: 'Bermuda Night Scrim #19',
    gameLabel: 'FREE FIRE MAX · SQUAD',
    scheduleLabel: 'Live Now',
    entryFeeInr: 0,
    entryLabel: 'Free Entry (₹0)',
    serviceScope: 'Community scrim lobby',
  },
  'kalahari-solo-showdown': {
    id: 'kalahari-solo-showdown',
    title: 'Kalahari Solo Showdown',
    gameLabel: 'FREE FIRE MAX · SOLO',
    scheduleLabel: 'Live Now',
    entryFeeInr: 0,
    entryLabel: 'Free Entry (₹0)',
    serviceScope: 'Community solo lobby',
  },
  'shipment-hardpoint-rush': {
    id: 'shipment-hardpoint-rush',
    title: 'NexTerra Clash Squad #12',
    gameLabel: 'FREE FIRE MAX · CLASH SQUAD',
    scheduleLabel: 'Live Now',
    entryFeeInr: 0,
    entryLabel: 'Free Entry (₹0)',
    serviceScope: 'Community Clash Squad lobby',
  },
  'sanhok-rush-duo-cup': {
    id: 'sanhok-rush-duo-cup',
    title: 'Purgatory Rush Duo Cup',
    gameLabel: 'FREE FIRE MAX · DUO · FREE ENTRY',
    scheduleLabel: 'Dec 03, 19:00 IST',
    entryFeeInr: 0,
    entryLabel: 'Free Entry (₹0)',
    serviceScope: 'Open community duo bracket · No registration fee',
  },
  'ascent-tactical-qualifier': {
    id: 'ascent-tactical-qualifier',
    title: 'Bermuda Tactical Qualifier',
    gameLabel: 'FREE FIRE MAX · SQUAD',
    scheduleLabel: 'Dec 05, 20:30 IST',
    entryFeeInr: 199,
    entryLabel: '₹199 / Squad',
    serviceScope: 'Qualifier room hosting & live bracket administration',
  },
};
