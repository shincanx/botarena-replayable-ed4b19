// Built-in bots. Bot interface: bid(state) -> integer bid | null (pass).
// state = { orderIndex, ordersLeft, size, ceiling, cost, capacityLeft,
//           myScore, history, random } where random() is a seeded stream,
// so every bot is deterministic for a given seed. See the Developer
// screen in the app for how to add your own bot.

function clampBid(state, target) {
  if (state.capacityLeft < state.size) return null;
  const bid = Math.min(state.ceiling, Math.max(state.cost + 1, Math.round(target)));
  return bid > state.cost && bid <= state.ceiling ? bid : null;
}

export const BOTS = [
  {
    id: 'sprint',
    name: 'Sprint',
    version: '1.0',
    color: '#ffb020',
    blurb: 'Bids cost+1 to win volume before capacity runs dry.',
    bid(state) {
      return clampBid(state, state.cost + 1);
    },
  },
  {
    id: 'marge',
    name: 'Marge',
    version: '1.0',
    color: '#ff5d8f',
    blurb: 'Bids for margin: 80% of the ceiling, skips thin orders.',
    bid(state) {
      if (state.ceiling - state.cost < 4) return null;
      return clampBid(state, state.cost + (state.ceiling - state.cost) * 0.8);
    },
  },
  {
    id: 'taktik',
    name: 'Taktik',
    version: '1.0',
    color: '#38e1c6',
    blurb: 'Adapts margin to capacity left vs orders left.',
    bid(state) {
      const pressure = state.capacityLeft / Math.max(1, state.ordersLeft);
      const share = pressure > 1.2 ? 0.35 : pressure > 0.7 ? 0.55 : 0.75;
      return clampBid(state, state.cost + (state.ceiling - state.cost) * share);
    },
  },
  {
    id: 'zufall-fix',
    name: 'Zufall-fix',
    version: '1.0',
    color: '#9d7bff',
    blurb: 'Seeded pseudo-random bid between cost+1 and ceiling.',
    bid(state) {
      if (state.capacityLeft < state.size) return null;
      const span = state.ceiling - state.cost;
      if (span < 1) return null;
      return state.cost + 1 + Math.floor(state.random() * span);
    },
  },
  {
    id: 'sparsam',
    name: 'Sparsam',
    version: '1.0',
    color: '#4da3ff',
    blurb: 'Hoards capacity for small, rich orders; passes the rest.',
    bid(state) {
      const richness = (state.ceiling - state.cost) / state.size;
      if (richness < 2.2 && state.ordersLeft > 6) return null;
      return clampBid(state, state.cost + (state.ceiling - state.cost) * 0.45);
    },
  },
  {
    id: 'spiegel',
    name: 'Spiegel',
    version: '1.0',
    color: '#7ee081',
    blurb: 'Undercuts the opponent\u2019s average revealed bid by one.',
    bid(state) {
      const seen = state.history
        .map((e) => e.bids)
        .flat()
        .filter((b) => Number.isInteger(b));
      if (seen.length === 0) return clampBid(state, state.cost + (state.ceiling - state.cost) * 0.5);
      const avg = seen.reduce((s, b) => s + b, 0) / seen.length;
      return clampBid(state, Math.min(avg - 1, state.cost + (state.ceiling - state.cost) * 0.65));
    },
  },
];

// Version variants for the version-comparison screen: same family,
// tuned parameters, so a developer can A/B a change on identical seeds.
export const BOT_VERSIONS = [
  {
    id: 'taktik-2',
    name: 'Taktik',
    version: '2.0',
    family: 'taktik',
    color: '#38e1c6',
    blurb: 'v2: margin share raised by 0.15 — fewer, richer wins.',
    bid(state) {
      const pressure = state.capacityLeft / Math.max(1, state.ordersLeft);
      const share = pressure > 1.2 ? 0.5 : pressure > 0.7 ? 0.7 : 0.85;
      return clampBid(state, state.cost + (state.ceiling - state.cost) * share);
    },
  },
  {
    id: 'sprint-2',
    name: 'Sprint',
    version: '2.0',
    family: 'sprint',
    color: '#ffb020',
    blurb: 'v2: cost+2, trades a little volume for profit per order.',
    bid(state) {
      return clampBid(state, state.cost + 2);
    },
  },
  {
    id: 'marge-2',
    name: 'Marge',
    version: '2.0',
    family: 'marge',
    color: '#ff5d8f',
    blurb: 'v2: 65% of ceiling, accepts thinner orders.',
    bid(state) {
      if (state.ceiling - state.cost < 3) return null;
      return clampBid(state, state.cost + (state.ceiling - state.cost) * 0.65);
    },
  },
];

export function botById(id) {
  return BOTS.concat(BOT_VERSIONS).find((b) => b.id === id) || BOTS[0];
}

export function botLabel(bot) {
  return `${bot.name} v${bot.version}`;
}
