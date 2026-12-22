// BotArena duel engine: sealed-bid delivery orders, fully deterministic.
// Rules: 30 orders (size 1-5, ceiling 8-28), each bot starts a playing with
// 24 capacity, cost is 3 points per unit, a valid bid is an integer above
// cost and at most the ceiling with enough capacity left, the lowest valid
// bid wins (seat A wins ties), the winner spends capacity and earns
// bid - cost. Every order sequence is played twice with seats swapped;
// the higher total wins the duel, equal totals draw.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_PRIORITY = 'Seat A wins equal bids';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function nextRandom() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(text) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

export function generateOrders(seed) {
  const rand = mulberry32(seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    orders.push({
      index: i,
      size: 1 + Math.floor(rand() * 5),
      ceiling: 8 + Math.floor(rand() * 21),
    });
  }
  return orders;
}

export function orderCost(order) {
  return COST_PER_UNIT * order.size;
}

export function isValidBid(bid, order, capacityLeft) {
  return (
    Number.isInteger(bid) &&
    bid > orderCost(order) &&
    bid <= order.ceiling &&
    capacityLeft >= order.size
  );
}

function botRandomStream(seed, botId, playingIndex) {
  const mixed = (seed ^ parseInt(hashString(botId).slice(0, 8), 16) ^ (playingIndex * 0x9e3779b9)) >>> 0;
  return mulberry32(mixed);
}

// One playing of the 30 orders: seatA and seatB are bot objects
// { id, name, bid(state) }. Returns events plus final score/capacity.
export function runPlaying(seed, orders, seatA, seatB, playingIndex) {
  const seats = [seatA, seatB];
  const capacity = [START_CAPACITY, START_CAPACITY];
  const score = [0, 0];
  const random = seats.map((bot) => botRandomStream(seed, bot.id, playingIndex));
  const events = [];
  for (const order of orders) {
    const bids = seats.map((bot, seat) =>
      bot.bid({
        orderIndex: order.index,
        ordersLeft: ORDERS_PER_DUEL - order.index,
        size: order.size,
        ceiling: order.ceiling,
        cost: orderCost(order),
        capacityLeft: capacity[seat],
        myScore: score[seat],
        history: events.slice(),
        random: random[seat],
      }),
    );
    const valid = bids.map((bid, seat) => isValidBid(bid, order, capacity[seat]));
    let winnerSeat = -1;
    if (valid[0] && valid[1]) winnerSeat = bids[0] <= bids[1] ? 0 : 1;
    else if (valid[0]) winnerSeat = 0;
    else if (valid[1]) winnerSeat = 1;
    let profit = 0;
    if (winnerSeat >= 0) {
      profit = bids[winnerSeat] - orderCost(order);
      capacity[winnerSeat] -= order.size;
      score[winnerSeat] += profit;
    }
    events.push({
      orderIndex: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: orderCost(order),
      bids: bids.map((bid) => (Number.isInteger(bid) ? bid : null)),
      valid,
      winnerSeat,
      winnerId: winnerSeat >= 0 ? seats[winnerSeat].id : null,
      profit,
      capacityAfter: capacity.slice(),
      scoreAfter: score.slice(),
    });
  }
  return {
    playingIndex,
    seatAId: seatA.id,
    seatBId: seatB.id,
    events,
    finalScore: score.slice(),
    finalCapacity: capacity.slice(),
  };
}

export function canonicalLogJson(log) {
  const { hash, ...rest } = log;
  return JSON.stringify(rest);
}

export function duelLogHash(log) {
  return hashString(canonicalLogJson(log)).slice(0, 12);
}

// Full duel: same order sequence twice, seats swapped in playing 2.
export function runDuel(botA, botB, seed) {
  const cleanSeed = seed >>> 0;
  const orders = generateOrders(cleanSeed);
  const playings = [
    runPlaying(cleanSeed, orders, botA, botB, 0),
    runPlaying(cleanSeed, orders, botB, botA, 1),
  ];
  const totals = {
    [botA.id]: playings[0].finalScore[0] + playings[1].finalScore[1],
    [botB.id]: playings[0].finalScore[1] + playings[1].finalScore[0],
  };
  const winnerId =
    totals[botA.id] === totals[botB.id] ? null : totals[botA.id] > totals[botB.id] ? botA.id : botB.id;
  const log = {
    format: 'botarena-duel-log/v1',
    seed: cleanSeed,
    botA: { id: botA.id, name: botA.name, version: botA.version },
    botB: { id: botB.id, name: botB.name, version: botB.version },
    tiePriority: TIE_PRIORITY,
    orders,
    playings,
    totals,
    winnerId,
  };
  log.hash = duelLogHash(log);
  return log;
}

export function explainOrder(event, seatNames) {
  const [a, b] = seatNames;
  if (event.winnerSeat < 0) {
    return `No valid bid (cost ${event.cost}, ceiling ${event.ceiling}) — order goes to nobody.`;
  }
  const winner = event.winnerSeat === 0 ? a : b;
  const loser = event.winnerSeat === 0 ? b : a;
  const winBid = event.bids[event.winnerSeat];
  const loseBid = event.bids[1 - event.winnerSeat];
  if (!event.valid[1 - event.winnerSeat]) {
    return `${winner} wins at ${winBid}: ${loser} ${loseBid === null ? 'passed' : `bid ${loseBid} (invalid)`}. Profit ${winBid} − cost ${event.cost} = ${event.profit}.`;
  }
  if (winBid === loseBid) {
    return `Equal bids at ${winBid}: ${winner} wins on seat priority (${TIE_PRIORITY.toLowerCase()}). Profit ${event.profit}.`;
  }
  return `${winner} wins: lowest valid bid ${winBid} beats ${loseBid}. Profit ${winBid} − cost ${event.cost} = ${event.profit}.`;
}

export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLogJson(text) {
  const log = JSON.parse(text);
  if (log.format !== 'botarena-duel-log/v1') throw new Error('Not a botarena-duel-log/v1 file.');
  if (!Array.isArray(log.orders) || log.orders.length !== ORDERS_PER_DUEL) {
    throw new Error('Log must hold exactly 30 orders.');
  }
  if (!Array.isArray(log.playings) || log.playings.length !== 2) {
    throw new Error('Log must hold two playings (seats swapped).');
  }
  const recomputed = duelLogHash(log);
  if (recomputed !== log.hash) {
    throw new Error(`Hash mismatch: file says ${log.hash}, recomputed ${recomputed}.`);
  }
  return log;
}

// Re-run the duel from seed + bots and confirm the log is identical.
export function verifyDeterminism(botA, botB, seed, expectedHash) {
  const again = runDuel(botA, botB, seed);
  return { hash: again.hash, matches: again.hash === expectedHash };
}
