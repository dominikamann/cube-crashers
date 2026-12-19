import { describe, expect, it } from 'vitest';
import { ALARM_MAX } from '../../src/sim/config/balance';
import { floor01 } from '../../src/sim/config/floor01';
import { FLOORS } from '../../src/sim/config/floors';
import { createSim, stepSim } from '../../src/sim/sim';
import { lateness, nightAmount, pickLook } from '../../src/sim/systems/daytime';
import { applySnapshot, serializeSnapshot } from '../../src/net/snapshot';

const versus = (seed: number, map = FLOORS.hills.map) => createSim(map, seed, { mode: 'versus', players: 2, versus: { mode: 'ffa', rule: 'score' } });

describe('the time of day', () => {
  it('a game starts by day about half the time, at dusk or at night a quarter each, by its seed', () => {
    const count = { day: 0, dusk: 0, night: 0 };
    for (let seed = 1; seed <= 400; seed++) count[createSim(floor01, seed, { mode: 'quick' }).look]++;
    expect(count.day).toBeGreaterThan(150);
    expect(count.day).toBeLessThan(250);
    expect(count.dusk).toBeGreaterThan(60);
    expect(count.night).toBeGreaterThan(60);
    // (the same seed, the same time of day: everyone in the game sees the same)
    expect(createSim(floor01, 77, { mode: 'quick' }).look).toBe(createSim(floor01, 77, { mode: 'quick' }).look);
  });

  it('in versus too, a match by its own seed', () => {
    const looks = new Set(Array.from({ length: 40 }, (_, i) => versus(i + 1).look));
    expect(looks).toEqual(new Set(['day', 'dusk', 'night']));
  });

  it('picking it uses none of the game\'s random numbers (they play out as before)', () => {
    const a = createSim(floor01, 5, { mode: 'quick' });
    const b = createSim(floor01, 5, { mode: 'quick' });
    for (let i = 0; i < 10; i++) pickLook(a);
    expect([a.rng.next(), a.rng.next()]).toEqual([b.rng.next(), b.rng.next()]);
  });

  it('worlds with a time of day of their own keep it: the city and the Moon at night, the halls and the sea by day', () => {
    for (let seed = 1; seed <= 20; seed++) {
      expect(createSim(FLOORS.neon.map, seed, { mode: 'quick' }).look).toBe('night');
      expect(createSim(FLOORS.moon.map, seed, { mode: 'quick' }).look).toBe('night');
      expect(createSim(FLOORS.servers.map, seed, { mode: 'quick' }).look).toBe('day');
      expect(createSim(FLOORS.underwater.map, seed, { mode: 'quick' }).look).toBe('day');
    }
    const s = createSim(FLOORS.neon.map, 3, { mode: 'quick' });
    s.alarm.level = 3;
    expect(nightAmount(s)).toBe(1);
  });

  it('the overload brings the night, whatever the floor started at, and it gives way to that again on the next floor', () => {
    let seed = 1;
    while (createSim(floor01, seed, { mode: 'quick' }).look !== 'day') seed++;
    const s = createSim(floor01, seed, { mode: 'quick' });
    s.alarm.level = ALARM_MAX;
    s.alarm.nextAt = s.tick + 1e6;
    stepSim(s, []);
    expect(s.look).toBe('night');
    s.alarm.level = 0;
    stepSim(s, []);
    expect(s.look).toBe('day');
  });

  it('it gets later toward the end: a versus match by its clock, a floor by its alarm; day turns to dusk, dusk to night', () => {
    let seed = 1;
    while (versus(seed).look !== 'day') seed++;
    const day = versus(seed);
    const v = day.versus!;
    expect(lateness(day)).toBe(0);
    expect(nightAmount(day)).toBe(0);
    day.tick = v.startedAt! + (v.endsAt - v.startedAt!) * 0.4;
    expect(nightAmount(day)).toBe(0);
    day.tick = v.endsAt;
    expect(lateness(day)).toBe(1);
    expect(nightAmount(day)).toBeCloseTo(0.5);
    day.look = 'dusk';
    expect(nightAmount(day)).toBeCloseTo(1);
    // a floor of nests: by its alarm
    const floor = createSim(floor01, seed, { mode: 'quick' });
    floor.look = 'day';
    floor.alarm.level = 0;
    expect(nightAmount(floor)).toBe(0);
    floor.alarm.level = ALARM_MAX - 1;
    expect(nightAmount(floor)).toBeGreaterThan(0.2);
    expect(nightAmount(floor)).toBeLessThan(0.5);
  });

  it('last player standing has no clock: it gets later by the rounds won', () => {
    const s = createSim(FLOORS.hills.map, 4, { mode: 'versus', players: 2, versus: { mode: 'ffa', rule: 'rounds' } });
    s.tick = s.versus!.endsAt;
    expect(lateness(s)).toBe(0);
    s.versus!.roundWins = { 0: 2, 1: 1 };
    expect(lateness(s)).toBeCloseTo(0.5);
    s.versus!.roundWins = { 0: 3, 1: 3 };
    expect(lateness(s)).toBeCloseTo(0.75);
  });

  it('a LAN client gets the time of day the host has, dusk too', () => {
    let seed = 1;
    while (createSim(floor01, seed, { mode: 'quick' }).look !== 'dusk') seed++;
    const host = createSim(floor01, seed, { mode: 'quick' });
    const client = createSim(floor01, 1, { mode: 'quick' });
    applySnapshot(client, JSON.parse(serializeSnapshot(host, [])).state);
    expect(client.look).toBe('dusk');
    expect(nightAmount(client)).toBe(nightAmount(host));
    expect(pickLook(host)).toBe('dusk');
  });
});
