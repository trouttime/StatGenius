// Where the ball was and where it went on one play, for the field picture. Pure data, no DOM.
// The field is 120 yards wide in drawing units: 10 end zone, 100 field, 10 end zone.
// The away team's end zone is on the left and the home team's is on the right, so the away offense moves right.
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const fieldX = (game, teamId, toEnd) => {
  const e = clamp(toEnd, -8, 108);
  return teamId === game.home.id ? 10 + e : 110 - e;
};
const short = (full) => {
  const parts = String(full || '').trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0][0]}. ${parts.slice(1).join(' ')}` : parts[0] || '';
};
const who = (a) => (a?.name ? { id: a.id, name: short(a.name) } : null);
const scored = (p) => p.touchdown && !p.interception && !p.fumbleLost;

// kind: carry | sack | catch | incomplete | pick | kick | none
export function playMove(game, p) {
  if (!p || p.yardline100 == null) return { kind: 'none', team: p?.offense };
  const team = p.offense;
  const start = p.yardline100;
  const x0 = fieldX(game, team, start);
  const to = (yds) => fieldX(game, team, scored(p) ? Math.min(start - yds, 0) - 3 : start - yds);
  if (['run', 'scramble', 'kneel'].includes(p.playType) && p.rusher) return { kind: 'carry', team, mover: who(p.rusher), x0, x1: to(p.yards) };
  if (p.playType === 'sack' && p.passer) return { kind: 'sack', team, mover: who(p.passer), x0, x1: to(p.yards) };
  if (p.playType === 'pass' && p.passer) {
    const passer = who(p.passer);
    if (p.interception) return { kind: 'pick', team, passer, x0 };
    if (p.complete && p.receiver) return { kind: 'catch', team, passer, mover: who(p.receiver), x0, x1: to(p.yards) };
    return { kind: 'incomplete', team, passer, target: who(p.receiver), x0 };
  }
  if (['punt', 'kickoff'].includes(p.playType) && p.end?.team?.id && p.end.yardsToEndzone != null) {
    const kicker = p.playType === 'kickoff' ? p.defense : team;
    return { kind: 'kick', team: kicker, x0: fieldX(game, kicker, start), x1: fieldX(game, String(p.end.team.id), p.end.yardsToEndzone) };
  }
  return { kind: 'none', team, x0 };
}

// Where the next snap will happen: the line of scrimmage and the first-down line.
export function nextSnap(game, sit) {
  if (!sit || sit.yardsToEndzone == null) return null;
  const los = fieldX(game, sit.possession, sit.yardsToEndzone);
  const first = sit.distance == null ? null : fieldX(game, sit.possession, Math.max(0, sit.yardsToEndzone - sit.distance));
  return { team: sit.possession, los, first, text: sit.text };
}

const yds = (n) => (n > 0 ? `+${n} yds` : n < 0 ? `−${-n} yds` : 'No gain');
// Short result tags shown on the play box.
export function resultTags(p) {
  const tags = [];
  if (p.noPlay) return ['No play'];
  if (scored(p)) tags.push('TOUCHDOWN');
  else if (p.interception) tags.push('INTERCEPTED');
  else if (p.playType === 'sack') tags.push(`Sack ${yds(p.yards)}`);
  else if (p.playType === 'pass') tags.push(p.complete ? yds(p.yards) : 'Incomplete');
  else if (['run', 'scramble', 'kneel'].includes(p.playType)) tags.push(yds(p.yards));
  if (p.firstDown && !scored(p)) tags.push('1st down');
  if (p.fumbleLost) tags.push('Fumble lost');
  if (p.penalties?.some((n) => n.accepted)) tags.push('Penalty');
  return tags;
}
