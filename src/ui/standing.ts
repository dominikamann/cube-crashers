import { t } from '../i18n';
import type { SimState } from '../sim/types';

/**
 * A versus match: who leads (`me`, the player this screen shows: 'you') and how much they still need to win, or that it is level, for the line under a call of
 * the time left (a rule without a clock: nothing). In Gun Game every kill is a step up the ladder, so it counts kills
 * too.
 */
export function standing(s: SimState, me?: number): string | undefined {
  const v = s.versus;
  if (!v || v.rule === 'rounds') return undefined;
  const unit = v.rule === 'king' ? 'point' : v.rule === 'conquest' ? 'zone' : v.rule === 'capture' ? 'capture' : 'kill';
  let who: string | null, best: number;
  if (v.mode === 'team') {
    best = Math.max(v.teamScores[0], v.teamScores[1]);
    who = v.teamScores[0] === v.teamScores[1] ? null : t(v.teamScores[0] > v.teamScores[1] ? 'board.red' : 'board.blue');
  } else {
    best = Math.max(0, ...s.players.map(p => v.scores[p.id] ?? 0));
    const top = s.players.filter(p => (v.scores[p.id] ?? 0) === best);
    who = top.length !== 1 ? null : top[0].id === me ? '' : top[0].name;
  }
  const n = Math.max(1, v.limit - best);
  const togo = n === 1 ? t(`lead.${unit}` as 'lead.kill') : t(`lead.${unit}s` as 'lead.kills', { n });
  // (whoever this screen shows is in front: they read that they are)
  return who === null ? t('lead.level', { togo }) : who === '' ? t('lead.you', { togo }) : t('lead.leads', { who, togo });
}
