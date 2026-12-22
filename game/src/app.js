import {
  runDuel, explainOrder, exportDuelLogJson, importDuelLogJson,
  verifyDeterminism, START_CAPACITY,
} from './engine.js';
import { BOTS, BOT_VERSIONS, botById, botLabel } from './bots.js';

const app = document.getElementById('app');
const params = new URLSearchParams(location.search);

const state = {
  screen: 'arena',
  botAId: 'taktik',
  botBId: 'zufall-fix',
  seed: 42,
  log: null,
  playing: 0,
  step: 0, // orders revealed in current playing
  timer: null,
  compareFamily: 'taktik',
  importedLog: null,
};

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function currentLog() {
  if (!state.log) state.log = runDuel(botById(state.botAId), botById(state.botBId), state.seed);
  return state.log;
}

function botOptions(selectedId) {
  return BOTS.map(
    (b) => `<option value="${b.id}" ${b.id === selectedId ? 'selected' : ''}>${esc(botLabel(b))}</option>`,
  ).join('');
}

function hashBanner(log) {
  return `<div class="hash-banner">
    <div><small>SEED</small><span class="seed">${log.seed}</span></div>
    <div style="text-align:center;color:var(--muted);font-size:14px">
      ${esc(log.botA.name)} v${esc(log.botA.version)} vs ${esc(log.botB.name)} v${esc(log.botB.version)}<br>
      totals <b style="color:var(--text)">${log.totals[log.botA.id]} : ${log.totals[log.botB.id]}</b>
      ${log.winnerId ? `· winner <b style="color:var(--good)">${esc(log.winnerId === log.botA.id ? log.botA.name : log.botB.name)}</b>` : '· draw'}
    </div>
    <div style="text-align:right"><small>DUEL-LOG HASH</small><span class="hash">${log.hash}</span></div>
  </div>`;
}

function botCard(bot, seat, event, revealed) {
  const bid = revealed && event ? event.bids[seat] : null;
  const valid = revealed && event ? event.valid[seat] : false;
  const capacity = event ? event.capacityAfter[seat] : START_CAPACITY;
  const score = event ? event.scoreAfter[seat] : 0;
  const isWinner = revealed && event && event.winnerSeat === seat;
  return `<section class="bot-card ${isWinner ? 'winner' : ''}">
    <div class="bot-head"><span class="bot-name" style="color:${bot.color}">${esc(botLabel(bot))}</span>
    <span class="seat-tag">SEAT ${seat === 0 ? 'A · TIE PRIORITY' : 'B'}</span></div>
    <p class="bot-blurb">${esc(bot.blurb)}</p>
    <div class="bid-label">SEALED BID ${revealed ? (valid ? '· VALID' : '· NOT VALID') : '· HIDDEN'}</div>
    <div class="bid-big" style="color:${revealed && !valid ? 'var(--bad)' : bot.color}">${revealed ? (bid === null ? 'PASS' : bid) : '•••'}</div>
    <div class="meter"><div class="meter-row"><span>Capacity left</span><b>${capacity} / ${START_CAPACITY}</b></div>
    <div class="bar"><div style="width:${(capacity / START_CAPACITY) * 100}%;background:${bot.color}"></div></div></div>
    <div class="meter-row" style="margin-top:12px"><span>Running score (this playing)</span>
    <span class="score-big">${score}</span></div>
    ${isWinner ? `<div class="verdict">★ Wins this order · +${event.profit} profit</div>` : '<div class="verdict"></div>'}
  </section>`;
}

function orderStrip(playing, step) {
  return `<div class="strip">${playing.events.map((e, i) => {
    const cls = i === step - 1 ? 'now' : i < step ? (e.winnerSeat === 0 ? 'done-a' : e.winnerSeat === 1 ? 'done-b' : 'done-none') : '';
    return `<span class="${cls}">${i + 1}</span>`;
  }).join('')}</div>`;
}

function duelStage(log, playingIndex, step) {
  const playing = log.playings[playingIndex];
  const seatBots = [botById(playing.seatAId), botById(playing.seatBId)];
  const event = step > 0 ? playing.events[step - 1] : null;
  const order = log.orders[Math.min(step, 29)];
  const shownOrder = event || order;
  return `
  <div class="stage">
    ${botCard(seatBots[0], 0, event, step > 0)}
    <section class="order-card">
      <div class="order-no">PLAYING ${playingIndex + 1} OF 2 ${playingIndex === 1 ? '· SEATS SWAPPED' : ''}</div>
      <div class="order-no">ORDER ${Math.max(1, step)} / 30</div>
      <div class="order-size">${shownOrder.size} <span style="font-size:22px;color:var(--muted)">units</span></div>
      <div class="order-meta">price ceiling <b>${shownOrder.ceiling}</b> pts<br>
      cost 3 × ${shownOrder.size} = <b>${shownOrder.cost}</b> pts<br>
      valid bid: <b>${shownOrder.cost + 1}–${shownOrder.ceiling}</b></div>
      <div class="verdict">${step === 0 ? 'Press play or step →' : event.winnerSeat < 0 ? 'No valid bid — nobody wins' : `${esc(seatBots[event.winnerSeat].name)} takes it`}</div>
    </section>
    ${botCard(seatBots[1], 1, event, step > 0)}
  </div>
  ${orderStrip(playing, step)}
  ${event ? `<div class="why"><b>Why:</b> ${esc(explainOrder(event, seatBots.map((b) => b.name)))}</div>` : ''}`;
}

function stopTimer() {
  if (state.timer) { clearInterval(state.timer); state.timer = null; }
}

function renderArena() {
  const log = currentLog();
  app.innerHTML = `
    ${hashBanner(log)}
    <div class="controls">
      <label>Bot A <select id="botA">${botOptions(state.botAId)}</select></label>
      <label>Bot B <select id="botB">${botOptions(state.botBId)}</select></label>
      <label>Seed <input id="seed" type="number" value="${state.seed}" style="width:110px"></label>
      <button class="btn primary" id="newDuel">New duel</button>
      <button class="btn" id="playBtn">${state.timer ? '⏸ Pause' : '▶ Play'}</button>
      <button class="btn" id="backBtn">← Step back</button>
      <button class="btn" id="fwdBtn">Step forward →</button>
      <button class="btn" id="swapBtn">Playing ${state.playing + 1}/2 · switch</button>
      <span class="status ok" id="detStatus"></span>
    </div>
    ${duelStage(log, state.playing, state.step)}`;
  const rerun = () => { stopTimer(); state.log = null; state.step = 0; state.playing = 0; render(); };
  document.getElementById('botA').onchange = (e) => { state.botAId = e.target.value; rerun(); };
  document.getElementById('botB').onchange = (e) => { state.botBId = e.target.value; rerun(); };
  document.getElementById('newDuel').onclick = () => {
    state.seed = Number(document.getElementById('seed').value) >>> 0; rerun();
  };
  document.getElementById('fwdBtn').onclick = () => { stopTimer(); state.step = Math.min(30, state.step + 1); render(); };
  document.getElementById('backBtn').onclick = () => { stopTimer(); state.step = Math.max(0, state.step - 1); render(); };
  document.getElementById('swapBtn').onclick = () => { stopTimer(); state.playing = 1 - state.playing; render(); };
  document.getElementById('playBtn').onclick = () => {
    if (state.timer) { stopTimer(); render(); return; }
    state.timer = setInterval(() => {
      if (state.step >= 30) {
        if (state.playing === 0) { state.playing = 1; state.step = 0; }
        else { stopTimer(); }
      } else state.step += 1;
      render();
    }, 650);
    render();
  };
  const check = verifyDeterminism(botById(state.botAId), botById(state.botBId), state.seed, log.hash);
  document.getElementById('detStatus').textContent =
    check.matches ? `✓ determinism re-run matches hash ${check.hash}` : '✗ hash mismatch!';
}

function renderReplay() {
  const log = state.importedLog || currentLog();
  const playingIndex = state.playing;
  app.innerHTML = `
    ${hashBanner(log)}
    <div class="controls">
      <label>Replay seed <input id="rSeed" type="number" value="${log.seed}" style="width:110px"></label>
      <label>Bot A <select id="rBotA">${botOptions(log.botA.id)}</select></label>
      <label>Bot B <select id="rBotB">${botOptions(log.botB.id)}</select></label>
      <button class="btn primary" id="rOpen">Open replay from seed</button>
      <button class="btn" id="rSwap">Playing ${playingIndex + 1}/2 · switch</button>
      <span class="status ok">Same seed + same bots ⇒ same log, hash ${log.hash}</span>
    </div>
    <div class="controls">
      <button class="btn" id="rBack">← Prev order</button>
      <input type="range" id="rScrub" min="0" max="30" value="${state.step}">
      <button class="btn" id="rFwd">Next order →</button>
      <b>Order ${state.step} / 30</b>
    </div>
    ${duelStage(log, playingIndex, state.step)}`;
  document.getElementById('rOpen').onclick = () => {
    state.seed = Number(document.getElementById('rSeed').value) >>> 0;
    state.botAId = document.getElementById('rBotA').value;
    state.botBId = document.getElementById('rBotB').value;
    state.importedLog = null; state.log = null; state.step = 0; state.playing = 0; render();
  };
  document.getElementById('rSwap').onclick = () => { state.playing = 1 - state.playing; render(); };
  document.getElementById('rScrub').oninput = (e) => { state.step = Number(e.target.value); render(); };
  document.getElementById('rFwd').onclick = () => { state.step = Math.min(30, state.step + 1); render(); };
  document.getElementById('rBack').onclick = () => { state.step = Math.max(0, state.step - 1); render(); };
}

export function computeLeaderboard(seeds = [11, 42, 137]) {
  const rows = BOTS.map((bot) => ({
    bot, wins: 0, draws: 0, losses: 0, points: 0, scoreSum: 0, duels: 0,
  }));
  const byId = Object.fromEntries(rows.map((r) => [r.bot.id, r]));
  for (const a of BOTS) {
    for (const b of BOTS) {
      if (a.id === b.id) continue;
      for (const seed of seeds) {
        const log = runDuel(a, b, seed);
        const ra = byId[a.id]; const rb = byId[b.id];
        ra.duels += 1; rb.duels += 1;
        ra.scoreSum += log.totals[a.id]; rb.scoreSum += log.totals[b.id];
        if (log.winnerId === a.id) { ra.wins += 1; rb.losses += 1; ra.points += 3; }
        else if (log.winnerId === b.id) { rb.wins += 1; ra.losses += 1; rb.points += 3; }
        else { ra.draws += 1; rb.draws += 1; ra.points += 1; rb.points += 1; }
      }
    }
  }
  rows.sort((x, y) => y.points - x.points || y.scoreSum - x.scoreSum);
  return rows;
}

function renderLeaderboard() {
  const rows = computeLeaderboard();
  app.innerHTML = `
    <div class="panel">
      <h2>Leaderboard — round-robin, every pair in both seat orders</h2>
      <p>6 built-in bots · each ordered pair duels on seeds 11, 42, 137 (each duel = 30 orders played
      twice, seats swapped) · league points 3 per win, 1 per draw · average score per duel.</p>
      <table style="margin-top:12px">
        <tr><th>#</th><th>Bot</th><th>Style</th><th>W</th><th>D</th><th>L</th><th>League pts</th><th>Avg score</th></tr>
        ${rows.map((r, i) => `<tr class="${i === 0 ? 'champion' : ''}">
          <td>${i + 1}</td>
          <td><span class="dot" style="background:${r.bot.color}"></span><b>${esc(botLabel(r.bot))}</b></td>
          <td style="text-align:left;color:var(--muted)">${esc(r.bot.blurb)}</td>
          <td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td>
          <td><b>${r.points}</b></td><td>${(r.scoreSum / r.duels).toFixed(1)}</td></tr>`).join('')}
      </table>
    </div>
    <div class="dev-strip"><span>Every row is computed live by the duel engine — no hard-coded results.</span>
    <span>Reproduce: seeds <code>11 · 42 · 137</code></span></div>`;
}

function compareVersions(family) {
  const v1 = botById(family);
  const v2 = BOT_VERSIONS.find((b) => b.family === family);
  const opponents = BOTS.filter((b) => b.id !== family).slice(0, 3);
  const seeds = [7, 42, 99];
  const perOpponent = [];
  const changed = [];
  let totalX = 0; let totalY = 0; let winsX = 0; let winsY = 0;
  for (const opp of opponents) {
    let xScore = 0; let yScore = 0;
    for (const seed of seeds) {
      const logX = runDuel(v1, opp, seed);
      const logY = runDuel(v2, opp, seed);
      xScore += logX.totals[v1.id]; yScore += logY.totals[v2.id];
      if (logX.winnerId === v1.id) winsX += 1;
      if (logY.winnerId === v2.id) winsY += 1;
      for (let p = 0; p < 2; p++) {
        for (let i = 0; i < 30; i++) {
          const ex = logX.playings[p].events[i];
          const ey = logY.playings[p].events[i];
          const seatX = p === 0 ? 0 : 1;
          const keyX = ex.winnerId === v1.id ? 'version' : ex.winnerId;
          const keyY = ey.winnerId === v2.id ? 'version' : ey.winnerId;
          if (keyX !== keyY) {
            changed.push({
              opp: opp.name, seed, playing: p + 1, order: i + 1,
              xBid: ex.bids[seatX], yBid: ey.bids[seatX],
              xWon: ex.winnerId === v1.id, yWon: ey.winnerId === v2.id,
            });
          }
        }
      }
    }
    totalX += xScore; totalY += yScore;
    perOpponent.push({ opp, xScore, yScore });
  }
  return { v1, v2, opponents, seeds, perOpponent, changed, totalX, totalY, winsX, winsY };
}

function renderCompare() {
  const c = compareVersions(state.compareFamily);
  const delta = c.totalY - c.totalX;
  app.innerHTML = `
    <div class="controls">
      <label>Bot family <select id="family">
        ${BOT_VERSIONS.map((b) => `<option value="${b.family}" ${b.family === state.compareFamily ? 'selected' : ''}>${esc(b.name)} v1.0 → v2.0</option>`).join('')}
      </select></label>
      <span style="color:var(--muted)">Same 3 opponents (${c.opponents.map((o) => esc(o.name)).join(', ')}) · same seeds ${c.seeds.join(', ')} · identical order sequences</span>
    </div>
    <div class="grid3">
      <section class="bot-card"><div class="bot-name" style="color:${c.v1.color}">${esc(botLabel(c.v1))}</div>
        <p class="bot-blurb">${esc(c.v1.blurb)}</p>
        <div class="bid-label">TOTAL SCORE · ${c.winsX} DUEL WINS</div><div class="bid-big">${c.totalX}</div></section>
      <section class="order-card"><div class="order-no">VERSION DELTA (v2 − v1)</div>
        <div class="order-size ${delta >= 0 ? 'delta-pos' : 'delta-neg'}">${delta >= 0 ? '+' : ''}${delta}</div>
        <div class="order-meta">${c.changed.length} orders changed<br>across ${c.opponents.length * c.seeds.length} duels</div></section>
      <section class="bot-card"><div class="bot-name" style="color:${c.v2.color}">${esc(botLabel(c.v2))}</div>
        <p class="bot-blurb">${esc(c.v2.blurb)}</p>
        <div class="bid-label">TOTAL SCORE · ${c.winsY} DUEL WINS</div><div class="bid-big">${c.totalY}</div></section>
    </div>
    <div class="grid2" style="margin-top:16px">
      <section class="panel"><h2>Per opponent (3 seeds each)</h2>
        <table><tr><th>Opponent</th><th>v1.0</th><th>v2.0</th><th>Δ</th></tr>
        ${c.perOpponent.map((r) => `<tr><td><span class="dot" style="background:${r.opp.color}"></span>${esc(r.opp.name)}</td>
          <td>${r.xScore}</td><td>${r.yScore}</td>
          <td class="${r.yScore - r.xScore >= 0 ? 'delta-pos' : 'delta-neg'}">${r.yScore - r.xScore >= 0 ? '+' : ''}${r.yScore - r.xScore}</td></tr>`).join('')}
        </table></section>
      <section class="panel"><h2>Orders where the result changed (${c.changed.length})</h2>
        <div class="changed">${c.changed.slice(0, 40).map((d) => `<div>
          vs <b>${esc(d.opp)}</b> · seed ${d.seed} · playing ${d.playing} · order ${d.order}:
          v1 bid <b>${d.xBid ?? 'PASS'}</b> ${d.xWon ? '(won)' : ''} → v2 bid <b>${d.yBid ?? 'PASS'}</b> ${d.yWon ? '(won)' : ''}
        </div>`).join('') || '<div>No order changed.</div>'}</div></section>
    </div>
    <div class="dev-strip"><span><b style="color:var(--text)">Developer:</b> a bot is <code>bid(state) → integer | null</code> ·
      export / import the full duel log as JSON on the Developer tab.</span>
      <button class="btn" id="goDev">Open developer page →</button></div>`;
  document.getElementById('family').onchange = (e) => { state.compareFamily = e.target.value; render(); };
  document.getElementById('goDev').onclick = () => switchScreen('developer');
}

function renderDeveloper() {
  const log = currentLog();
  app.innerHTML = `
    <div class="grid2">
      <section class="panel"><h2>Bot interface</h2>
        <p>A bot is a JavaScript object with a <b>bid(state)</b> function. It sees only the visible
        state — order size, ceiling, its own capacity and score, past revealed orders, and a seeded
        random stream — and returns one hidden integer bid, or <b>null</b> to pass.</p>
        <pre>// game/src/bots.js — add your bot to BOTS
{
  id: 'my-bot', name: 'MyBot', version: '1.0',
  color: '#ffffff', blurb: 'What it does.',
  bid(state) {
    // state: { orderIndex, ordersLeft, size,
    //   ceiling, cost, capacityLeft, myScore,
    //   history, random }
    if (state.capacityLeft &lt; state.size) return null;
    return state.cost + 2; // must be &gt; cost, ≤ ceiling
  },
}</pre>
        <p style="margin-top:10px">Engine: <code>runDuel(botA, botB, seed)</code> in
        <code>game/src/engine.js</code> — same seed + same bots always produce the same log and hash.</p>
      </section>
      <section class="panel"><h2>Duel log — export / import JSON</h2>
        <p>Current duel: seed <b>${log.seed}</b> · hash <b>${log.hash}</b> ·
        ${esc(log.botA.name)} ${log.totals[log.botA.id]} : ${log.totals[log.botB.id]} ${esc(log.botB.name)}</p>
        <textarea id="logText" spellcheck="false">${esc(exportDuelLogJson(log))}</textarea>
        <div class="controls" style="margin:12px 0 0">
          <button class="btn primary" id="exportBtn">Export log (.json)</button>
          <button class="btn" id="importBtn">Import + verify hash</button>
          <button class="btn" id="detBtn">Run determinism check ×5</button>
        </div>
        <p class="status" id="devStatus"></p>
      </section>
    </div>`;
  const status = document.getElementById('devStatus');
  document.getElementById('exportBtn').onclick = () => {
    const blob = new Blob([exportDuelLogJson(currentLog())], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `botarena-duel-seed${log.seed}-${log.hash}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    status.className = 'status ok';
    status.textContent = `Exported botarena-duel-seed${log.seed}-${log.hash}.json`;
  };
  document.getElementById('importBtn').onclick = () => {
    try {
      const imported = importDuelLogJson(document.getElementById('logText').value);
      state.importedLog = imported; state.step = 30; state.playing = 0;
      status.className = 'status ok';
      status.textContent = `Imported ✓ hash ${imported.hash} verified — open the Replay tab to step through it.`;
    } catch (err) {
      status.className = 'status err';
      status.textContent = `Import failed: ${err.message}`;
    }
  };
  document.getElementById('detBtn').onclick = () => {
    const hashes = new Set();
    for (let i = 0; i < 5; i++) hashes.add(runDuel(botById(state.botAId), botById(state.botBId), state.seed).hash);
    status.className = 'status ok';
    status.textContent = hashes.size === 1
      ? `Determinism ✓ 5 runs, one hash: ${[...hashes][0]}`
      : `Determinism ✗ ${hashes.size} different hashes!`;
  };
}

function switchScreen(screen) {
  stopTimer();
  state.screen = screen;
  document.querySelectorAll('#tabs button').forEach((b) =>
    b.classList.toggle('active', b.dataset.screen === screen));
  render();
}

function render() {
  if (state.screen === 'arena') renderArena();
  else if (state.screen === 'replay') renderReplay();
  else if (state.screen === 'leaderboard') renderLeaderboard();
  else if (state.screen === 'compare') renderCompare();
  else renderDeveloper();
}

document.querySelectorAll('#tabs button').forEach((b) => {
  b.onclick = () => switchScreen(b.dataset.screen);
});

// Screenshot / deep-link presets: ?shot=arena|replay|leaderboard|compare|developer
const shot = params.get('shot');
if (shot === 'arena') { state.step = 16; state.playing = 0; switchScreen('arena'); }
else if (shot === 'replay') { state.step = 13; state.playing = 1; switchScreen('replay'); }
else if (shot === 'leaderboard') switchScreen('leaderboard');
else if (shot === 'compare') switchScreen('compare');
else if (shot === 'developer') switchScreen('developer');
else render();
