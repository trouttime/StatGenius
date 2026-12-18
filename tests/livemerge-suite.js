// Fast live plays: plays only the play-by-play list has are slotted into the summary.
import { mergeCorePlays, toSummaryPlay, fetchTail } from '../js/data/livemerge.js';

export async function run(load) {
  let count = 0;
  const failures = [];
  const eq = (label, got, want) => { count += 1; if (JSON.stringify(got) !== JSON.stringify(want)) failures.push(`${label}\n    expected ${JSON.stringify(want)}\n    got      ${JSON.stringify(got)}`); };
  const base = await load('fixtures/summary_401873117.json');
  const ref = (path) => ({ $ref: `http://sports.core.api.espn.com/v2/sports/football/leagues/nfl/${path}?lang=en&region=us` });
  const lastDrive = base.drives.previous.at(-1);
  const lastPlay = lastDrive.plays.at(-1);
  const mk = (id, seq, driveId, extra = {}) => ({ id, sequenceNumber: String(seq), text: 'x', period: { number: 4 }, clock: { displayValue: '0:31' }, homeScore: 33, awayScore: 24, scoringPlay: false,
    drive: ref(`events/1/competitions/1/drives/${driveId}`), start: { down: 1, team: ref('seasons/2026/teams/8') }, end: { down: 2, team: ref('seasons/2026/teams/8') }, team: ref('seasons/2026/teams/8'), participants: [{ type: 'passer' }], ...extra });

  // A play the summary already has changes nothing.
  eq('known play', mergeCorePlays(base, [mk(lastPlay.id, lastPlay.sequenceNumber, lastDrive.id)]).added, 0);
  // A new play on the current last drive is appended to it.
  const a = mergeCorePlays(base, [mk('9001', 999999, lastDrive.id)]);
  eq('added', a.added, 1);
  eq('appended to drive', a.summary.drives.previous.at(-1).plays.length, lastDrive.plays.length + 1);
  eq('team ref becomes id', a.summary.drives.previous.at(-1).plays.at(-1).start.team, { id: '8' });
  eq('score and clock follow the newest play', [a.summary.header.competitions[0].status.displayClock, a.summary.header.competitions[0].competitors.map((c) => c.score).sort()], ['0:31', ['24', '33']]);
  eq('original untouched', base.drives.previous.at(-1).plays.length, lastDrive.plays.length);
  // A play on a drive the summary hasn't got starts a new drive.
  const b = mergeCorePlays(base, [mk('9002', 1000000, '99999')]);
  eq('new drive', [b.summary.drives.current?.id, b.summary.drives.current?.plays.length, b.summary.drives.previous.length], ['99999', 1, base.drives.previous.length + 1]);
  // Nothing of the list's extra fields leaks into the summary shape.
  eq('trimmed', Object.keys(toSummaryPlay(mk('1', 1, 'd'))).includes('participants'), false);
  // A gap is flagged when the list says there are more plays than we hold.
  eq('gap flagged', mergeCorePlays(base, [mk('9003', 1000001, lastDrive.id)], 9999).gap, true);
  // A play with no drive (coin toss) never makes a drive.
  const c = mergeCorePlays(base, [mk('9004', 5, 'x', { drive: undefined })]);
  eq('driveless play ignored', [c.added, c.summary.drives.previous.length], [0, base.drives.previous.length]);
  // The drive in progress listed in both previous and current stays one drive and takes the new play once.
  const live = { ...base, drives: { previous: base.drives.previous, current: base.drives.previous.at(-1) } };
  const d = mergeCorePlays(live, [mk('9005', 999999, lastDrive.id)]);
  eq('shared drive stays shared', [d.summary.drives.previous.length, d.summary.drives.previous.at(-1) === d.summary.drives.current, d.summary.drives.current.plays.length], [base.drives.previous.length, true, lastDrive.plays.length + 1]);
  // Tail polling: a fake play list of 21 plays, 8 to a page.
  const calls = [];
  const fake = async (url) => {
    const q = new URL(url).searchParams; const limit = +q.get('limit'); const page = +q.get('page') || 1;
    calls.push(limit); const all = Array.from({ length: 21 }, (_, i) => ({ id: `p${i + 1}`, sequenceNumber: String(i + 1) }));
    return { count: 21, items: all.slice((page - 1) * limit, page * limit) };
  };
  const tail = await fetchTail('nfl', '1', 20, fake);
  eq('tail reaches the newest play', tail.items.some((p) => p.id === 'p21'), true);
  eq('tail is paged, not the whole list', calls.every((n) => n === 8), true);
  const first = await fetchTail('nfl', '1', 0, fake);
  eq('first fetch is the whole list', first.items.length > 0, true);
  return { count, failures };
}
