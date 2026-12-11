import { describe, expect, it } from 'vitest';
import { floor01 } from '../../src/sim/config/floor01';
import { RUN_CHOICES, runBosses, runFloors } from '../../src/sim/config/floors';
import { isWinterSeason, localDay, WINTER_RUN } from '../../src/sim/config/season';
import { createSim } from '../../src/sim/sim';

describe('the winter season', () => {
  it('runs from the first of December to Epiphany', () => {
    expect(isWinterSeason('2026-11-30')).toBe(false);
    expect(isWinterSeason('2026-12-01')).toBe(true);
    expect(isWinterSeason('2026-12-24')).toBe(true);
    expect(isWinterSeason('2026-12-31')).toBe(true);
    expect(isWinterSeason('2027-01-01')).toBe(true);
    expect(isWinterSeason('2027-01-06')).toBe(true);
    expect(isWinterSeason('2027-01-07')).toBe(false);
    expect(isWinterSeason('2027-07-15')).toBe(false);
    expect(localDay(new Date(2026, 11, 1, 0, 30))).toBe('2026-12-01');
  });

  it('out of season every run is just what it always was', () => {
    for (let seed = 1; seed <= 1000; seed++) {
      const floors = runFloors(seed);
      expect(runFloors(seed, false)).toEqual(floors);
      expect(floors).not.toContain('winter');
      expect(runBosses(seed, floors, [], false)).toEqual(runBosses(seed, floors));
      expect(runBosses(seed, floors)).not.toContain('ruprecht');
    }
    expect(RUN_CHOICES.flat()).not.toContain('winter');
  });

  it('in season now and then a run goes through the village, in place of the second or fourth floor; the rest stays', () => {
    let village = 0;
    const n = 2000;
    for (let seed = 1; seed <= n; seed++) {
      const plain = runFloors(seed), winter = runFloors(seed, true);
      const at = winter.indexOf('winter');
      if (at < 0) {
        expect(winter).toEqual(plain);
        continue;
      }
      village++;
      expect([1, 3]).toContain(at);
      expect(winter.filter((id, i) => id !== plain[i])).toEqual(['winter']);
    }
    expect(village / n).toBeGreaterThan(WINTER_RUN.floorChance - 0.05);
    expect(village / n).toBeLessThan(WINTER_RUN.floorChance + 0.05);
  });

  it('in season now and then Knecht Ruprecht is the boss at the top of the run', () => {
    let ruprecht = 0;
    const n = 2000;
    for (let seed = 1; seed <= n; seed++) {
      const floors = runFloors(seed, true);
      const bosses = runBosses(seed, floors, [], true);
      if (bosses.includes('ruprecht')) {
        ruprecht++;
        expect(bosses[bosses.length - 1]).toBe('ruprecht');
      }
    }
    expect(ruprecht / n).toBeGreaterThan(WINTER_RUN.bossChance - 0.05);
    expect(ruprecht / n).toBeLessThan(WINTER_RUN.bossChance + 0.05);
  });

  it('a run started in the season carries it: its floors and bosses are the winter ones', () => {
    let seed = 1;
    while (!runFloors(seed, true).includes('winter')) seed++;
    const s = createSim(floor01, seed, { mode: 'run', winter: true });
    expect(s.run.floors).toContain('winter');
    expect(createSim(floor01, seed, { mode: 'run' }).run.floors).not.toContain('winter');
  });
});
