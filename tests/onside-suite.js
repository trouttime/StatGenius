// Onside kick questions, on a small made-up table.
import { isOnside, onsideAnswer } from '../js/ask/onside.js';

const DATA = { cols: ['season', 'kick', 'recv', 'qtr', 'got'], rows: [
  [2024, 'DET', 'GB', 4, 1], [2025, 'DET', 'CHI', 4, 0], [2025, 'GB', 'DET', 2, 1], [2025, 'CHI', 'DET', 4, 0],
] };

export async function run() {
  const failures = [];
  const CASES = [
    ['onside kick percentage', 'recovered 2 of 4 (50.0%) onside kicks from 2024 to 2025'],
    ['NFL onside kick success rate by team', '2 of 4'],
    ['Lions onside kicks', 'The Lions recovered 1 of 2 (50.0%)'],
    ['our onside kick rate this season', 'The Lions recovered 0 of 1'],
    ['onside kicks against the Lions', 'Opponents recovered 1 of 2 (50.0%)'],
    ['onside recovery rate in 2024', '1 of 1 (100.0%) onside kicks in 2024'],
    ['onside kicks in 2001', 'My data runs 2024 to 2025'],
  ];
  for (const [q, want] of CASES) {
    const got = onsideAnswer(q, DATA, { followed: 'DET' }).headline;
    if (!isOnside(q) || !got.includes(want)) failures.push(`${q} → ${got}`);
  }
  if (onsideAnswer('onside kicks', DATA).table.rows.length !== 32) failures.push('team table should list all 32 teams');
  if (isOnside('how many offside penalties') || isOnside('Gibbs yards')) failures.push('matched a question that is not about onside kicks');
  return { count: CASES.length + 2, failures };
}
