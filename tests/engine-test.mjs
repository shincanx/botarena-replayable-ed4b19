// Engine tests: rules fidelity + determinism. Run: node tests/engine-test.mjs
import {
  runDuel, generateOrders, isValidBid, orderCost, exportDuelLogJson,
  importDuelLogJson, verifyDeterminism,
} from '../game/src/engine.js';
import { BOTS, botById } from '../game/src/bots.js';

let passed = 0;
function check(name, cond) {
  if (!cond) { console.error('FAIL', name); process.exitCode = 1; }
  else { passed += 1; console.log('ok', name); }
}

const orders = generateOrders(42);
check('exactly 30 orders', orders.length === 30);
check('sizes 1-5', orders.every((o) => o.size >= 1 && o.size <= 5));
check('ceilings 8-28', orders.every((o) => o.ceiling >= 8 && o.ceiling <= 28));
check('same seed same orders', JSON.stringify(generateOrders(42)) === JSON.stringify(orders));
check('different seed different orders', JSON.stringify(generateOrders(43)) !== JSON.stringify(orders));

check('bid at cost invalid', !isValidBid(orderCost(orders[0]), orders[0], 24));
check('bid above ceiling invalid', !isValidBid(orders[0].ceiling + 1, orders[0], 24));
check('bid without capacity invalid', !isValidBid(orders[0].cost ?? orderCost(orders[0]) + 1, orders[0], 0));
check('valid bid accepted', isValidBid(orderCost(orders[0]) + 1, orders[0], 24) || orders[0].ceiling <= orderCost(orders[0]));

for (const a of BOTS) {
  for (const b of BOTS) {
    if (a.id === b.id) continue;
    const log = runDuel(a, b, 42);
    if (log.playings.length !== 2) check(`two playings ${a.id}/${b.id}`, false);
    if (log.playings[0].seatAId !== a.id || log.playings[1].seatAId !== b.id) {
      check(`seats swapped ${a.id}/${b.id}`, false);
    }
    for (const playing of log.playings) {
      let cap = [24, 24]; let score = [0, 0];
      for (const e of playing.events) {
        if (e.winnerSeat >= 0) {
          if (!(e.bids[e.winnerSeat] > e.cost && e.bids[e.winnerSeat] <= e.ceiling)) {
            check(`winner bid valid ${a.id}/${b.id} order ${e.orderIndex}`, false);
          }
          if (e.valid[1 - e.winnerSeat] && e.bids[e.winnerSeat] > e.bids[1 - e.winnerSeat]) {
            check(`lowest valid wins ${a.id}/${b.id} order ${e.orderIndex}`, false);
          }
          if (e.profit !== e.bids[e.winnerSeat] - e.cost) check('profit = bid - cost', false);
          cap[e.winnerSeat] -= e.size; score[e.winnerSeat] += e.profit;
        }
        if (JSON.stringify(e.capacityAfter) !== JSON.stringify(cap)) check('capacity tracking', false);
        if (JSON.stringify(e.scoreAfter) !== JSON.stringify(score)) check('score tracking', false);
        if (cap[0] < 0 || cap[1] < 0) check('capacity never negative', false);
      }
    }
    const totalA = log.playings[0].finalScore[0] + log.playings[1].finalScore[1];
    if (log.totals[a.id] !== totalA) check('totals sum both playings', false);
  }
}
check('all 30 ordered pairs obey rules, seats swapped, totals consistent', process.exitCode !== 1);

const log1 = runDuel(botById('sprint'), botById('taktik'), 42);
const log2 = runDuel(botById('sprint'), botById('taktik'), 42);
check('determinism: same seed+bots same hash', log1.hash === log2.hash);
check('determinism: identical log JSON', JSON.stringify(log1) === JSON.stringify(log2));
check('verifyDeterminism matches', verifyDeterminism(botById('sprint'), botById('taktik'), 42, log1.hash).matches);
check('hash is 12 hex chars', /^[0-9a-f]{12}$/.test(log1.hash));

const roundTrip = importDuelLogJson(exportDuelLogJson(log1));
check('export/import round-trip hash', roundTrip.hash === log1.hash);
let tamperCaught = false;
try {
  const tampered = JSON.parse(exportDuelLogJson(log1));
  tampered.totals.sprint += 1;
  importDuelLogJson(JSON.stringify(tampered));
} catch { tamperCaught = true; }
check('tampered log rejected by hash', tamperCaught);

const noBid = runDuel(
  { id: 'pass-a', name: 'PassA', version: '1.0', bid: () => null },
  { id: 'pass-b', name: 'PassB', version: '1.0', bid: () => null },
  7,
);
check('no valid bid: nobody wins, draw 0:0',
  noBid.winnerId === null && noBid.totals['pass-a'] === 0 &&
  noBid.playings.every((p) => p.events.every((e) => e.winnerSeat === -1)));

const tie = runDuel(
  { id: 'tie-a', name: 'TieA', version: '1.0', bid: (s) => (s.ceiling > s.cost ? s.cost + 1 : null) },
  { id: 'tie-b', name: 'TieB', version: '1.0', bid: (s) => (s.ceiling > s.cost ? s.cost + 1 : null) },
  7,
);
check('equal bids: seat A wins every tied order (both valid)',
  tie.playings.every((p) => p.events.every(
    (e) => !(e.valid[0] && e.valid[1] && e.bids[0] === e.bids[1]) || e.winnerSeat === 0,
  )) && tie.playings.some((p) => p.events.some((e) => e.valid[0] && e.valid[1])));

console.log(`\n${passed} checks passed${process.exitCode ? ' (with failures above)' : ''}`);
