import { describe, expect, it } from 'vitest';
import { floorNeon } from '../src/sim/config/floor-neon';
import { createSim } from '../src/sim/sim';
import type { VersusMode, VersusRule } from '../src/sim/types';
import { standing } from '../src/ui/standing';

const match = (rule: VersusRule, mode: VersusMode = 'ffa') => createSim(floorNeon, 7, { mode: 'versus', players: 3, names: ['Anna', 'Ben', 'Cleo'], versus: { mode, rule } });

describe('who leads, under a call of the time left', () => {
  it('names the one in front and the kills they still need, or that it is level', () => {
    const s = match('score');
    const [a, b] = s.players;
    expect(standing(s)).toBe('Neck and neck · 15 more kills win');
    s.versus!.scores[a.id] = 11;
    s.versus!.scores[b.id] = 7;
    expect(standing(s)).toBe('Anna leads · 4 more kills win');
    expect(standing(s, a.id)).toBe('You lead · 4 more kills win');
    expect(standing(s, b.id)).toBe('Anna leads · 4 more kills win');
    s.versus!.scores[a.id] = 14;
    expect(standing(s)).toBe('Anna leads · 1 more kill wins');
    s.versus!.scores[b.id] = 14;
    expect(standing(s)).toBe('Neck and neck · 1 more kill wins');
  });

  it('counts what the rule counts, and a team by its colour', () => {
    const king = match('king');
    king.versus!.scores[king.players[1].id] = 40;
    expect(standing(king)).toBe(`Ben leads · ${king.versus!.limit - 40} more points win`);
    const capture = match('capture', 'team');
    capture.versus!.teamScores = [0, 2];
    expect(standing(capture)).toMatch(/ leads · 1 more capture wins$/);
    expect(standing(match('conquest'))).toBe('Neck and neck · 3 more zones win');
  });

  it('says nothing in Last Player Standing, which has no clock', () => {
    expect(standing(match('rounds'))).toBeUndefined();
  });
});
