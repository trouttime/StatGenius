// "Why is the Lions offense sucking?", "what's wrong with the defense today", "why is Goff struggling", "how good has Gibbs been":
// open questions answered by measuring. A game is measured against the team's (or player's) own season; a season against the league.
// Every sentence comes from a number computed here; the biggest gaps lead.
import { teamName } from './describe.js';

const WHY = /\b(why|how come|(biggest|main|greatest|real) (weakness|weaknesses|strength|strengths|problem|problems|issue|flaw|concern|edge)|what s wrong|whats wrong|what wrong|what is wrong|how (good|bad|well|effective|efficient|dangerous) (is|are|has|have|was|were)|what s going on|whats going on|what happened|explain|analy[sz]e|diagnos\w*|break( it)? down|how (is|are|has|have|s) ?.{0,30} (doing|playing|looking|been|performing)|struggl\w*|suck\w*|so bad|so good|bad|terrible|awful|dominat\w*|on fire|cooking|rolling|working|clicking|problem|issues?|stalling|stalled|can t (move|stop|run|pass|score)|cant (move|stop|run|pass|score)|keep (punting|stalling))\b/;
const NEG = /\b(weakness\w*|problems?|flaw|concern|suck\w*|wrong|bad|terrible|awful|struggl\w*|wrong|problem|issues?|stall\w*|can t|cant|not working|isn t working|isnt working|keep punting|so bad|worse|poor|slow)\b/;
const POS = /\b(strengths?|edge|good|great|dominat\w*|on fire|cooking|rolling|clicking|so good|better|elite|hot)\b/;

export function detectAnalysis(t) {
  if (!WHY.test(t)) return null;
  if (/\b(how many|how much|what is (the|his|their) (score|record)|who (is|has|leads))\b/.test(t)) return null;
  return {
    tone: NEG.test(t) ? 'neg' : POS.test(t) ? 'pos' : 'both',
    side: /\b(defen[cs]e|defending|stop (the )?(run|pass)|allow\w*|give up|giving up|pass rush|secondary|coverage)\b/.test(t) ? 'defense' : 'offense',
    focus: /\b(run(ning)? game|rushing|run(s|ning)?)\b/.test(t) ? 'run' : /\b(pass(ing)?( game)?|throw\w*|air)\b/.test(t) ? 'pass' : null,
    when: /\b(today|tonight|right now|so far|this game|the game|in game)\b/.test(t) ? 'game' : /\b(this season|season|this year|lately|recently|all year)\b/.test(t) ? 'season' : null,
  };
}

// ---- play-level measuring (works on live plays and stored plays alike) ----
const isRun = (p) => p.playType === 'run' || p.playType === 'scramble';
const isDrop = (p) => ['pass', 'sack'].includes(p.playType) || (p.playType === 'scramble');
const snap = (p) => ['run', 'pass', 'sack', 'scramble'].includes(p.playType);
// Success by yardage, the same for live and stored plays: 40% of the distance on 1st down, 60% on 2nd, all of it on 3rd/4th.
const gained = (p) => (p.playType === 'pass' && !p.complete ? 0 : p.yards || 0);
const ok = (p) => p.touchdown || p.firstDown || (p.down && p.toGo ? gained(p) >= p.toGo * (p.down === 1 ? 0.4 : p.down === 2 ? 0.6 : 1) : gained(p) >= 4);
const big = (p) => (isRun(p) ? gained(p) >= 10 : gained(p) >= 20);

function measure(plays) {
  const s = plays.filter(snap);
  const m = (list) => ({ n: list.length, ypp: list.length ? list.reduce((a, p) => a + gained(p), 0) / list.length : null, succ: list.length ? list.filter(ok).length / list.length : null });
  const runs = s.filter(isRun); const drops = s.filter(isDrop); const passes = s.filter((p) => p.playType === 'pass');
  const third = s.filter((p) => p.down === 3);
  const side = (w) => m(runs.filter((p) => p.runLocation === w));
  const rz = s.filter((p) => p.yardline100 != null && p.yardline100 <= 20);
  return {
    all: m(s), d1: m(s.filter((p) => p.down === 1)), d2: m(s.filter((p) => p.down === 2)), run: m(runs), drop: m(drops),
    third: { n: third.length, rate: third.length ? third.filter((p) => p.firstDown || p.touchdown).length / third.length : null },
    comp: passes.length ? passes.filter((p) => p.complete).length / passes.length : null,
    sackRate: drops.length ? drops.filter((p) => p.playType === 'sack').length / drops.length : null, sacks: drops.filter((p) => p.playType === 'sack').length,
    explosive: s.length ? s.filter(big).length / s.length : null, bigPlays: s.filter(big).length,
    giveaways: s.filter((p) => p.interception || p.fumbleLost).length, perGameTo: null,
    rz: { n: rz.length, td: rz.filter((p) => p.touchdown).length },
    left: side('left'), middle: side('middle'), right: side('right'),
    runShare: s.length ? runs.length / s.length : null,
  };
}

const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);
const one = (x) => (x == null ? '—' : x.toFixed(1));

// Findings: [score, sentence, row]. score > 0 means "worse than normal", < 0 "better". Small samples are skipped.
function compare(now, base, label, minN = 5) {
  const out = [];
  const gap = (key, a, b, n, fmt, text, higherIsGood = true) => {
    if (a == null || b == null || n < minN || !b) return;
    const rel = (a - b) / Math.abs(b);
    const score = (higherIsGood ? -rel : rel) * Math.sqrt(Math.min(n, 40) / 10);
    out.push({ score, key, text: text(fmt(a), fmt(b)), row: [key, fmt(a), fmt(b)] });
  };
  gap('Yards per play', now.all.ypp, base.all.ypp, now.all.n, one, (a, b) => `${a} yards a play ${label}, against ${b} normally`);
  gap('1st down yards/play', now.d1.ypp, base.d1.ypp, now.d1.n, one, (a, b) => `on 1st down they're getting ${a} yards a play (${b} normally), which leaves long 2nd and 3rd downs`);
  gap('Success rate', now.all.succ, base.all.succ, now.all.n, pct, (a, b) => `only ${a} of plays are staying on schedule (${b} normally)`);
  gap('Yards per carry', now.run.ypp, base.run.ypp, now.run.n, one, (a, b) => `the run game is at ${a} a carry (${b} normally)`);
  gap('Run success', now.run.succ, base.run.succ, now.run.n, pct, (a, b) => `${a} of runs are successful (${b} normally)`);
  gap('Yards per dropback', now.drop.ypp, base.drop.ypp, now.drop.n, one, (a, b) => `${a} yards per dropback (${b} normally)`);
  gap('Completion %', now.comp, base.comp, now.drop.n, pct, (a, b) => `completing ${a} (${b} normally)`);
  gap('Sack rate', now.sackRate, base.sackRate || 0.06, now.drop.n, pct, (a, b) => `sacked on ${a} of dropbacks (${b} normally)`, false);
  gap('3rd down', now.third.rate, base.third.rate, now.third.n, pct, (a, b) => `${a} on 3rd down (${b} normally)`, true);
  gap('Explosive plays', now.explosive, base.explosive, now.all.n, pct, (a, b) => `big plays on ${a} of snaps (${b} normally)`);
  return out;
}

function flipForDefense(findings) {
  // On defense a high number is bad for us: invert the sign and say it as "allowing".
  return findings.map((f) => ({ ...f, score: -f.score, text: f.text.replace(/they're getting/g, 'opponents are getting').replace(/^the run game is at/, 'opponents are running for').replace(/^completing/, 'opponents are completing').replace(/^sacked on/, 'getting home on') }));
}

function lead(findings, tone) {
  const bad = findings.filter((f) => f.score > 0.08).sort((a, b) => b.score - a.score);
  const good = findings.filter((f) => f.score < -0.08).sort((a, b) => a.score - b.score);
  return { bad, good, first: tone === 'pos' ? good : tone === 'neg' ? bad : [...bad.slice(0, 2), ...good.slice(0, 1)] };
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function sentence(list) {
  if (!list.length) return '';
  const [a, ...rest] = list;
  return `${cap(a.text)}${rest.length ? `; ${rest.map((r) => r.text).join('; ')}` : ''}.`;
}

// Direction note: the best and worst side to run at, when there are enough carries.
function sides(m) {
  const list = ['left', 'middle', 'right'].map((w) => [w, m[w]]).filter(([, v]) => v.n >= 4);
  if (list.length < 2) return null;
  list.sort((x, y) => y[1].ypp - x[1].ypp);
  const [best] = list; const worst = list.at(-1);
  if (best[1].ypp - worst[1].ypp < 1.5) return null;
  return `Runs ${best[0]} are going for ${one(best[1].ypp)} a carry, ${worst[0]} only ${one(worst[1].ypp)}.`;
}

export async function analysisAnswer(q, { store, meta, season, live, playsForTeam }) {
  const a = q.analysis;
  const team = q.subject?.kind === 'team' ? q.subject.id : q.subject?.team;
  const name = teamName(team);
  const sidePlays = (list) => list.filter((p) => (a.side === 'defense' ? p.defense === team : p.offense === team));
  const focus = (list) => (a.focus === 'run' ? list.filter(isRun) : a.focus === 'pass' ? list.filter(isDrop) : list);
  const seasonPlays = sidePlays(await playsForTeam(team)).filter((p) => p.season === season && p.seasonType !== 'POST');
  const liveOn = live && live.teams.includes(team);
  const useGame = a.when === 'game' || (!a.when && liveOn && live.state === 'in');
  const player = q.subject?.kind === 'player' ? q.subject : null;
  const pos = String(player?.pos || '');
  const mineP = (list) => {
    if (!player) return list;
    if (pos === 'QB') return list.filter((p) => p.passer?.id === player.id || (isDrop(p) && p.rusher?.id === player.id) || (p.playType === 'sack' && p.passer?.id === player.id));
    if (/WR|TE/.test(pos)) return list.filter((p) => p.receiver?.id === player.id);
    if (/RB|FB/.test(pos)) return list.filter((p) => p.rusher?.id === player.id || p.receiver?.id === player.id);
    return list.filter((p) => [p.passer?.id, p.rusher?.id, p.receiver?.id].includes(player.id));
  };

  let gameDone = false;
  if (useGame) {
    let gamePlays; let label;
    if (liveOn) { gamePlays = sidePlays(live.plays); label = live.state === 'in' ? 'today' : `in ${live.label}`; }
    else { const g = seasonPlays.at(-1)?.gameId; gamePlays = seasonPlays.filter((p) => p.gameId === g); label = `in Week ${seasonPlays.at(-1)?.week}`; }
    const base = seasonPlays.filter((p) => !gamePlays.length || p.gameId !== gamePlays[0].gameId);
    const now = measure(focus(mineP(gamePlays))); const was = measure(focus(mineP(base)));
    // Not asked about today and today is barely started: talk about the season instead.
    if (now.all.n < 12 && a.when !== 'game') gameDone = true;
    else if (now.all.n < 4) return { headline: now.all.n === 0 && player ? `${player.name} hasn’t had the ball ${label}.` : `There isn't enough of the game yet to say much: ${now.all.n} snaps.`, notes: [], plays: [], empty: true };
    if (!gameDone) {
    let f = compare(now, was, label, 4);
    if (a.side === 'defense') f = flipForDefense(f);
    let { bad, good, first } = lead(f, a.tone);
    let honest = '';
    if (!first.length && a.tone !== 'both' && f.length) {
      first = [...f].sort((x, y) => (a.tone === 'neg' ? y.score - x.score : x.score - y.score)).slice(0, 2);
      honest = a.tone === 'neg' ? 'it isn’t worse than usual; the closest thing to a problem: ' : 'it’s about their usual; the best of it: ';
    }
    const who = player ? player.name : `the ${name}${a.side === 'defense' ? ' defense' : ' offense'}`;
    const extra = [sides(now), now.giveaways ? `${now.giveaways} giveaway${now.giveaways > 1 ? 's' : ''} ${label}.` : null, now.rz.n ? `${now.rz.td} touchdown${now.rz.td === 1 ? '' : 's'} on ${now.rz.n} red-zone snaps.` : null].filter(Boolean);
    const open = first.length ? sentence(first.slice(0, 3)) : `Nothing is far off ${who}'s usual numbers ${label}.`;
    return {
      headline: `${cap(who)} ${label}: ${honest}${open.charAt(0).toLowerCase()}${open.slice(1)}`,
      line: extra.join(' '),
      table: { head: ['', cap(label), 'Season'], rows: f.sort((x, y) => Math.abs(y.score) - Math.abs(x.score)).map((x) => x.row) },
      notes: [`${now.all.n} snaps ${label}, measured against ${was.all.n} earlier this season.`, 'Success = gaining 40% of the yards needed on 1st down, 60% on 2nd, all of it on 3rd and 4th.',
        bad.length && good.length && a.tone !== 'pos' ? `On the plus side: ${good[0].text}.` : null].filter(Boolean),
      plays: [],
    };
    }
  }

  // A season: the team against every other team, from the per-game team lines.
  const sf = await store.file(`season/${season}`).catch(() => null);
  if (!sf || player) {
    const now = measure(focus(mineP(seasonPlays)));
    const prior = sidePlays(await playsForTeam(team, season - 1)).filter((p) => p.seasonType !== 'POST');
    const was = measure(focus(mineP(prior)));
    let f = compare(now, was, 'this season', 20);
    if (a.side === 'defense') f = flipForDefense(f);
    const { first } = lead(f, a.tone);
    const who = player ? player.name : `the ${name}`;
    return { headline: `${cap(who)} this season against last: ${first.length ? sentence(first.slice(0, 3)).replace(/^./, (c) => c.toLowerCase()) : 'close to last year across the board.'}`, table: { head: ['', 'This season', 'Last season'], rows: f.map((x) => x.row) }, notes: ['Measured against his own previous season.'], plays: [] };
  }
  const rows = sf.teams.filter((r) => r[3] === 'REG');
  const per = new Map();
  for (const [, t, opp, , s] of rows) {
    const k = a.side === 'defense' ? opp : t; // a defense is measured by what the other offense did
    const acc = per.get(k) || per.set(k, { g: 0 }).get(k);
    acc.g += 1;
    for (const [key, v] of Object.entries(s)) if (typeof v === 'number') acc[key] = (acc[key] || 0) + v;
  }
  const rate = (o) => ({
    'Yards per play': o.tyds / o.snp, 'EPA per play': o.epa / o.snp, 'Success rate': o.succ / o.snp, 'Yards per carry': o.ryds / o.runs,
    'Yards per dropback': o.npyds / o.dbk, 'Sack rate': o.sacked / o.dbk, '3rd down': o.d3c / o.d3a, 'Red zone TD %': o.rztd / o.rzt, 'Explosive plays': o.expl / o.snp, 'Points per drive': o.dpts != null ? null : null,
  });
  const lowerIsGood = new Set(['Sack rate']);
  const table = [...per.entries()].map(([k, o]) => [k, rate(o)]);
  const mine = table.find(([k]) => k === team)?.[1];
  if (!mine) return { headline: `I don't have ${name} games this season.`, notes: [], plays: [], empty: true };
  const findings = Object.keys(mine).filter((m) => mine[m] != null && Number.isFinite(mine[m])).map((m) => {
    const vals = table.map(([, r]) => r[m]).filter(Number.isFinite);
    const good = (x) => (a.side === 'defense' ? !lowerIsGood.has(m) : lowerIsGood.has(m)) ? -x : x; // bigger = better for us
    const rank = 1 + vals.filter((v) => good(v) > good(mine[m])).length;
    const avg = vals.reduce((x, y) => x + y, 0) / vals.length;
    const fmt = /EPA/.test(m) ? (x) => (x >= 0 ? '+' : '') + x.toFixed(2) : /%|rate|down|plays/i.test(m) ? pct : one;
    return { m, rank, n: vals.length, score: (rank - (vals.length + 1) / 2) / vals.length, text: `${/^(EPA|3rd)/.test(m) ? m : m.charAt(0).toLowerCase() + m.slice(1)} ${fmt(mine[m])} (${ord(rank)})`, row: [m, fmt(mine[m]), fmt(avg), ord(rank)] };
  });
  const focusRe = a.focus === 'run' ? /carry|success|explosive/i : a.focus === 'pass' ? /dropback|sack|3rd|explosive/i : /./;
  const scoped = findings.filter((x) => focusRe.test(x.m));
  const bad = scoped.filter((x) => x.score > 0.15).sort((x, y) => y.score - x.score);
  const good = scoped.filter((x) => x.score < -0.15).sort((x, y) => x.score - y.score);
  let pick = a.tone === 'pos' ? good : a.tone === 'neg' ? bad : [...bad.slice(0, 2), ...good.slice(0, 2)];
  // Asked why they're bad when they aren't (or the reverse): say so, then show the weakest (or strongest) spots anyway.
  let honest = '';
  if (!pick.length && a.tone !== 'both') {
    const sorted = [...scoped].sort((x, y) => (a.tone === 'neg' ? y.rank - x.rank : x.rank - y.rank));
    honest = a.tone === 'neg' ? `by the numbers they aren’t struggling (${good.length ? `${good.length} of ${scoped.length} measures are top-third in the NFL` : 'around the league average'}). The weakest spots: ` : 'by the numbers they’re about average. The best spots: ';
    pick = sorted.slice(0, 2);
  }
  // The drill-down the team lines can't give: by down and by side, from the team's own plays.
  const deep = measure(focus(seasonPlays));
  const extra = [sides(deep), deep.d1.n ? `1st down: ${one(deep.d1.ypp)} yards a play, ${pct(deep.d1.succ)} successful.` : null].filter(Boolean);
  const who = `The ${name}${a.side === 'defense' ? ' defense' : ' offense'}`;
  return {
    headline: pick.length ? `${who} this season: ${honest || (a.tone === 'neg' ? 'the biggest problems are ' : a.tone === 'pos' ? 'it’s winning with ' : '')}${pick.slice(0, 3).map((x) => x.text).join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : `${who} is close to the middle of the league in every measure I have this season.`,
    line: extra.join(' '),
    table: { head: ['', 'This season', 'NFL avg', 'Rank'], rows: findings.sort((x, y) => x.rank - y.rank).map((x) => x.row) },
    notes: [a.side === 'defense' ? 'Defense ranks: 1st = allows the least.' : 'Ranks among all 32 offenses, regular season.', a.tone === 'neg' && good.length ? `Not everything is bad: ${good[0].text}.` : a.tone === 'pos' && bad.length ? `The weak spot: ${bad[0].text}.` : null].filter(Boolean),
    plays: [],
  };
}
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
