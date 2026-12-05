import { describe, expect, it } from 'vitest';
import { AUTO_BUILD_MS, Keyboard } from '../src/input/keyboard';
import { assignKey, DEFAULT_BINDINGS } from '../src/input/bindings';
import { createSim, stepSim } from '../src/sim/sim';
import { floor01 } from '../src/sim/config/floor01';

// (the pad marked at 31.5,56.5: the nearest, as a pad next to a wall moves off it)
const PAD = floor01.pads.indexOf([...floor01.pads].sort((a, b) => Math.hypot(a.pos.x - 31.5, a.pos.z - 56.5) - Math.hypot(b.pos.x - 31.5, b.pos.z - 56.5))[0]);

function onPad() {
  const s = createSim(floor01, 1);
  s.players[0].pos = { ...floor01.pads[PAD].pos };
  return s;
}

describe('Keyboard', () => {
  it('normalizes diagonal movement', () => {
    const k = new Keyboard();
    k.keyDown('KeyW', 0);
    k.keyDown('KeyD', 0);
    const [move] = k.commands(createSim(floor01, 1), 0, 10);
    expect(move.type).toBe('move');
    if (move.type === 'move') expect(Math.hypot(move.dir.x, move.dir.z)).toBeCloseTo(1);
  });

  it('E on a pad opens the build menu right away; a number key builds that tower once', () => {
    const s = onPad();
    const k = new Keyboard();
    k.keyDown('KeyE', 0);
    k.commands(s, 0, 10);
    expect(k.buildMenuOpen).toBe(true);
    k.keyDown('Digit2', 210);
    const cmds = k.commands(s, 0, 220);
    expect(cmds.filter(c => c.type === 'build')).toEqual([{ type: 'build', playerId: 0, padId: PAD, tower: 'popcorn' }]);
    expect(k.commands(s, 0, 240).filter(c => c.type === 'build')).toHaveLength(0);
    k.onEvents([{ type: 'towerBuilt', kind: 'popcorn', padId: PAD, playerId: 0 }]);
    expect(k.buildMenuOpen).toBe(false);
  });

  it('keeps the menu open after a denied build so the cards can shake', () => {
    const s = onPad();
    const k = new Keyboard();
    k.keyDown('KeyE', 0);
    k.commands(s, 0, 200);
    k.keyDown('Digit1', 210);
    k.commands(s, 0, 220);
    k.onEvents([{ type: 'buildDenied', padId: PAD, reason: 'coins', playerId: 0 }]);
    expect(k.buildMenuOpen).toBe(true);
    expect(k.commands(s, 0, 240).filter(c => c.type === 'build')).toHaveLength(0);
  });

  it('does not open the build menu away from a pad', () => {
    const s = createSim(floor01, 1);
    const k = new Keyboard();
    k.keyDown('KeyE', 0);
    k.commands(s, 0, 500);
    expect(k.buildMenuOpen).toBe(false);
  });

  it('keeps the menu open when E is released and closes it when leaving the pad', () => {
    const s = onPad();
    const k = new Keyboard();
    k.keyDown('KeyE', 0);
    k.commands(s, 0, 200);
    k.keyUp('KeyE', 250);
    k.commands(s, 0, 260);
    expect(k.buildMenuOpen).toBe(true);
    s.players[0].pos.x += 4;
    k.commands(s, 0, 300);
    expect(k.buildMenuOpen).toBe(false);
  });

  it('on a finished tower the menu offers the upgrade; on a tower under construction it does not open', () => {
    const s = onPad();
    const tower = { id: 1, kind: 'laser' as const, padId: PAD, pos: { ...floor01.pads[PAD].pos }, hp: 40, maxHp: 40, cooldown: 0, level: 1, buildLeft: 50, upgrading: false };
    s.towers.push(tower);
    const k = new Keyboard();
    k.keyDown('KeyE', 0);
    expect(k.commands(s, 0, 300)).toContainEqual({ type: 'hold', playerId: 0 });
    expect(k.buildMenuOpen).toBe(false);
    tower.buildLeft = 0;
    k.keyUp('KeyE', 350);
    k.keyDown('KeyE', 380);
    k.commands(s, 0, 400);
    expect(k.buildMenuOpen).toBe(true);
    k.keyDown('Digit1', 450);
    expect(k.commands(s, 0, 500)).toContainEqual({ type: 'upgrade', playerId: 0, padId: PAD });
  });

  it('the first tower is preselected: keep holding E to build it, or tap E again', () => {
    const held = onPad();
    const k = new Keyboard();
    k.keyDown('KeyE', 0);
    k.commands(held, 0, 200);
    expect(k.buildMenuOpen).toBe(true);
    expect(k.commands(held, 0, AUTO_BUILD_MS + 10)).toContainEqual({ type: 'build', playerId: 0, padId: PAD, tower: 'laser' });

    const tapped = onPad();
    const k2 = new Keyboard();
    k2.keyDown('KeyE', 0);
    k2.keyUp('KeyE', 50);
    expect(k2.commands(tapped, 0, 60)).not.toContainEqual({ type: 'use', playerId: 0 });
    expect(k2.buildMenuOpen).toBe(true);
    k2.keyDown('KeyE', 400);
    k2.keyUp('KeyE', 450);
    const cmds = k2.commands(tapped, 0, 460);
    expect(cmds).toContainEqual({ type: 'build', playerId: 0, padId: PAD, tower: 'laser' });
    expect(cmds).not.toContainEqual({ type: 'use', playerId: 0 });
  });

  it('the mouse wheel moves the selection in the open menu; E builds the selected tower', () => {
    const s = onPad();
    const k = new Keyboard();
    k.keyDown('KeyE', 0);
    k.keyUp('KeyE', 50);
    k.commands(s, 0, 60);
    k.wheel(1);
    expect(k.commands(s, 0, 70).some(c => c.type === 'build' || c.type === 'select')).toBe(false);
    expect(k.selected).toBe('popcorn');
    k.wheel(1);
    k.commands(s, 0, 80);
    expect(k.selected).toBe('frost');
    k.keyDown('KeyE', 100);
    expect(k.commands(s, 0, 110)).toContainEqual({ type: 'build', playerId: 0, padId: PAD, tower: 'frost' });
  });

  it('builds via a clicked card while the menu is open', () => {
    const s = onPad();
    const k = new Keyboard();
    k.keyDown('KeyE', 0);
    k.commands(s, 0, 200);
    k.chooseTower('frost');
    expect(k.commands(s, 0, 210).filter(c => c.type === 'build')).toEqual([{ type: 'build', playerId: 0, padId: PAD, tower: 'frost' }]);
  });
});

describe('action keys and mouse', () => {
  const types = (k: Keyboard, s: ReturnType<typeof createSim>, now: number) => k.commands(s, 0, now).map(c => c.type);

  it('sends one jump per press of Space and one dash per press of Shift', () => {
    const s = createSim(floor01, 1);
    const k = new Keyboard();
    k.keyDown('Space', 0);
    k.keyDown('ShiftLeft', 0);
    expect(types(k, s, 10)).toEqual(expect.arrayContaining(['jump', 'dash']));
    expect(types(k, s, 20)).not.toEqual(expect.arrayContaining(['jump']));
    expect(types(k, s, 20)).not.toEqual(expect.arrayContaining(['dash']));
  });

  it('sends use when E is tapped, and only hold while it is held down', () => {
    const s = createSim(floor01, 1);
    const k = new Keyboard();
    k.keyDown('KeyE', 0);
    expect(types(k, s, 10)).toContain('hold');
    expect(types(k, s, 10)).not.toContain('use');
    k.keyUp('KeyE', 80);
    expect(types(k, s, 90)).toContain('use');
    expect(types(k, s, 100)).not.toContain('use');
    expect(types(k, s, 100)).not.toContain('hold');
  });

  it('does not send use when E was held long (planting or building)', () => {
    const s = createSim(floor01, 1);
    const k = new Keyboard();
    k.keyDown('KeyE', 0);
    types(k, s, 100);
    k.keyUp('KeyE', 400);
    expect(types(k, s, 410)).not.toContain('use');
  });

  it('aims at the mouse point and fires while the button is held', () => {
    const s = createSim(floor01, 1);
    const k = new Keyboard();
    k.setAim({ x: 3, z: 4 });
    k.mouseDown();
    const cmds = k.commands(s, 0, 10);
    expect(cmds).toContainEqual({ type: 'aim', playerId: 0, point: { x: 3, z: 4 } });
    expect(cmds).toContainEqual({ type: 'fire', playerId: 0 });
    k.mouseUp();
    expect(types(k, s, 20)).not.toContain('fire');
  });

  it('selects weapons with the number keys and the mouse wheel', () => {
    const s = createSim(floor01, 1);
    s.players[0].weapons.push({ kind: 'bomb', level: 1, cooldown: 0 }, { kind: 'laserSword', level: 1, cooldown: 0 });
    const k = new Keyboard();
    k.keyDown('Digit3', 0);
    expect(k.commands(s, 0, 10)).toContainEqual({ type: 'select', playerId: 0, slot: 2 });
    s.players[0].selected = 2;
    k.wheel(1);
    expect(k.commands(s, 0, 20)).toContainEqual({ type: 'select', playerId: 0, slot: 0 });
    s.players[0].selected = 0;
    k.wheel(-1);
    expect(k.commands(s, 0, 30)).toContainEqual({ type: 'select', playerId: 0, slot: 2 });
  });

  it('uses the number keys for towers while the build menu is open', () => {
    const s = onPad();
    const k = new Keyboard();
    k.keyDown('KeyE', 0);
    k.commands(s, 0, 200);
    k.keyDown('Digit2', 210);
    const cmds = k.commands(s, 0, 220);
    expect(cmds.some(c => c.type === 'select')).toBe(false);
    expect(cmds.some(c => c.type === 'build')).toBe(true);
  });
});

describe('mouse steering', () => {
  const moveOf = (k: Keyboard, s: ReturnType<typeof createSim>) => {
    const c = k.commands(s, 0, 10)[0];
    return c.type === 'move' ? c.dir : { x: NaN, z: NaN };
  };

  it('W walks toward the crosshair, S away from it, A and D sideways', () => {
    const s = createSim(floor01, 1);
    const p = s.players[0].pos;
    const k = new Keyboard();
    k.steerWithMouse = true;
    k.setAim({ x: p.x + 5, z: p.z });
    k.keyDown('KeyW', 0);
    expect(moveOf(k, s).x).toBeCloseTo(1);
    expect(moveOf(k, s).z).toBeCloseTo(0);
    k.keyUp('KeyW');
    k.keyDown('KeyS', 0);
    expect(moveOf(k, s).x).toBeCloseTo(-1);
    k.keyUp('KeyS');
    k.keyDown('KeyD', 0);
    // crosshair is to the right of the player, so "right of forward" points down the screen
    expect(moveOf(k, s).z).toBeCloseTo(1);
    expect(moveOf(k, s).x).toBeCloseTo(0);
  });

  it('keeps the last direction when the crosshair sits on the player', () => {
    const s = createSim(floor01, 1);
    const p = s.players[0].pos;
    const k = new Keyboard();
    k.steerWithMouse = true;
    k.setAim({ x: p.x, z: p.z - 5 });
    k.keyDown('KeyW', 0);
    moveOf(k, s);
    k.setAim({ x: p.x + 0.05, z: p.z });
    expect(moveOf(k, s).z).toBeCloseTo(-1);
  });

  it('uses fixed screen directions when switched off', () => {
    const s = createSim(floor01, 1);
    const p = s.players[0].pos;
    const k = new Keyboard();
    k.steerWithMouse = false;
    k.setAim({ x: p.x + 5, z: p.z });
    k.keyDown('KeyW', 0);
    expect(moveOf(k, s).z).toBeCloseTo(-1);
  });

  it('never steers a kart with the mouse: driving keys stay fixed to the screen', () => {
    const s = createSim(floor01, 1);
    const p = s.players[0];
    p.vehicleId = 99;
    const k = new Keyboard();
    k.steerWithMouse = true;
    k.setAim({ x: p.pos.x + 5, z: p.pos.z });
    k.keyDown('KeyW', 0);
    expect(moveOf(k, s).z).toBeCloseTo(-1);
    expect(moveOf(k, s).x).toBeCloseTo(0);
  });

  it('sends fly on every tick while Space is held, and jump only on the press', () => {
    const types = (k: Keyboard, s: ReturnType<typeof createSim>, now: number) => k.commands(s, 0, now).map(c => c.type);
    const s = createSim(floor01, 1);
    const k = new Keyboard();
    k.keyDown('Space', 0);
    expect(types(k, s, 10)).toEqual(expect.arrayContaining(['jump', 'fly']));
    const second = types(k, s, 20);
    expect(second).toContain('fly');
    expect(second).not.toContain('jump');
    k.keyUp('Space');
    expect(types(k, s, 30)).not.toContain('fly');
  });

  it('selects the rare weapon with Q', () => {
    const s = createSim(floor01, 1);
    s.players[0].rare = { kind: 'slushMachine', until: 1e9, cooldown: 0 };
    const k = new Keyboard();
    k.keyDown('KeyQ', 0);
    expect(k.commands(s, 0, 10)).toContainEqual({ type: 'select', playerId: 0, slot: -1 });
  });

  it('the view key does nothing while the view is fixed (the Town, a LAN host\'s view)', () => {
    const s = createSim(floor01, 1);
    const k = new Keyboard();
    k.setFirstPerson(true, { x: 0, z: -1 });
    k.yaw = 1.3;
    k.pitch = 0.2;
    k.viewLocked = true;
    k.keyDown('KeyV', 0);
    k.commands(s, 0, 10);
    k.keyUp('KeyV');
    expect(k.firstPerson).toBe(true);
    expect(k.yaw).toBe(1.3);
    expect(k.pitch).toBe(0.2);
    // (and the press is not kept for later)
    k.viewLocked = false;
    k.commands(s, 0, 20);
    expect(k.firstPerson).toBe(true);
    k.keyDown('KeyV', 0);
    k.commands(s, 0, 30);
    expect(k.firstPerson).toBe(false);
  });

  it('Q counts once per press, however long it is held (what it picks is the rules\' business)', () => {
    const s = createSim(floor01, 1);
    withRare(s);
    const k = new Keyboard();
    k.keyDown('KeyQ', 0);
    expect(k.commands(s, 0, 10)).toContainEqual({ type: 'select', playerId: 0, slot: 1 });
    // (held down, the key repeats: that is still one press)
    k.keyDown('KeyQ', 0);
    expect(k.commands(s, 0, 20).some(c => c.type === 'select')).toBe(false);
    k.keyUp('KeyQ');
    k.keyDown('KeyQ', 0);
    expect(k.commands(s, 0, 30)).toContainEqual({ type: 'select', playerId: 0, slot: 1 });
  });

  it('Q goes round all the weapons, the special weapon too, as the wheel (the number keys pick one straight away)', () => {
    const s = createSim(floor01, 1);
    const p = withRare(s);
    const k = new Keyboard();
    const press = () => {
      k.keyDown('KeyQ', 0, false);
      k.keyUp('KeyQ');
      stepSim(s, k.commands(s, 0, 10));
      return p.rareSelected ? -1 : p.selected;
    };
    expect([press(), press(), press(), press()]).toEqual([1, -1, 0, 1]);
  });
});

describe('Keyboard and karts', () => {
  it('pressing E next to a free kart gets in right away, without waiting for the key to come up', () => {
    const s = createSim(floor01, 1);
    const kart = s.vehicles[0];
    s.players[0].pos = { x: kart.pos.x + 1, z: kart.pos.z };
    const k = new Keyboard();
    k.keyDown('KeyE', 0);
    expect(k.commands(s, 0, 20)).toContainEqual({ type: 'use', playerId: 0 });
    // a long press does not turn into a second "use" when the key comes up
    k.keyUp('KeyE', 400);
    expect(k.commands(s, 0, 420)).not.toContainEqual({ type: 'use', playerId: 0 });
  });

  it('pressing E while driving gets out right away', () => {
    const s = createSim(floor01, 1);
    s.players[0].vehicleId = s.vehicles[0].id;
    const k = new Keyboard();
    k.keyDown('KeyE', 0);
    expect(k.commands(s, 0, 20)).toContainEqual({ type: 'use', playerId: 0 });
  });
});

describe('Keyboard with rebound keys', () => {
  const rebound = (action: Parameters<typeof assignKey>[1], code: string) => {
    const k = new Keyboard();
    k.setBindings(assignKey(DEFAULT_BINDINGS, action, code).bindings);
    return k;
  };
  const types = (k: Keyboard, s = createSim(floor01, 1)) => k.commands(s, 0, 10).map(c => c.type);

  it('jump on J: J jumps, Space no longer does', () => {
    const k = rebound('jump', 'KeyJ');
    k.keyDown('Space', 0);
    expect(types(k)).not.toContain('jump');
    k.keyUp('Space');
    k.keyDown('KeyJ', 0);
    expect(types(k)).toEqual(expect.arrayContaining(['jump', 'fly']));
  });

  it('use on F opens the build menu on a pad, E does nothing', () => {
    const k = rebound('use', 'KeyF');
    const s = onPad();
    k.keyDown('KeyE', 0);
    k.commands(s, 0, 10);
    expect(k.buildMenuOpen).toBe(false);
    k.keyUp('KeyE', 20);
    k.keyDown('KeyF', 30);
    k.commands(s, 0, 40);
    expect(k.buildMenuOpen).toBe(true);
  });

  it('walking on IJKL: I walks up, W stands still, the arrows still walk', () => {
    const k = new Keyboard();
    k.setBindings({ ...DEFAULT_BINDINGS, up: 'KeyI', left: 'KeyJ', down: 'KeyK', right: 'KeyL' });
    const move = () => k.commands(createSim(floor01, 1), 0, 10)[0];
    k.keyDown('KeyW', 0);
    expect(move()).toEqual({ type: 'move', playerId: 0, dir: { x: 0, z: 0 } });
    k.keyUp('KeyW');
    k.keyDown('KeyI', 0);
    expect(move()).toEqual({ type: 'move', playerId: 0, dir: { x: 0, z: -1 } });
    k.keyUp('KeyI');
    k.keyDown('ArrowUp', 0);
    expect(move()).toEqual({ type: 'move', playerId: 0, dir: { x: 0, z: -1 } });
  });

  it('a swapped weapon key picks that slot, and the emote bar follows the weapon keys', () => {
    // weapon 1 and weapon 2 swapped: 2 now selects slot 0
    const k = rebound('weapon1', 'Digit2');
    k.keyDown('Digit2', 0);
    expect(k.commands(createSim(floor01, 1), 0, 10)).toContainEqual({ type: 'select', playerId: 0, slot: 0 });
    k.keyUp('Digit2');
    const e = rebound('emotes', 'KeyG');
    e.keyDown('KeyC', 0);
    expect(e.emoteOpen).toBe(false);
    e.keyDown('KeyG', 0);
    expect(e.emoteOpen).toBe(true);
  });

  it('the rare weapon on R, dash on Ctrl, first person on B', () => {
    const k = new Keyboard();
    k.setBindings({ ...DEFAULT_BINDINGS, rare: 'KeyR', dash: 'ControlLeft', view: 'KeyB' });
    k.keyDown('KeyQ', 0);
    k.keyDown('ShiftLeft', 0);
    k.keyDown('KeyV', 0);
    const before = k.commands(createSim(floor01, 1), 0, 10);
    expect(before.some(c => c.type === 'select' || c.type === 'dash')).toBe(false);
    expect(k.firstPerson).toBe(false);
    k.keyDown('KeyR', 0);
    k.keyDown('ControlLeft', 0);
    k.keyDown('KeyB', 0);
    const s = createSim(floor01, 1);
    s.players[0].rare = { kind: 'slushMachine', until: 1e9, cooldown: 0 };
    const after = k.commands(s, 0, 20);
    expect(after).toContainEqual({ type: 'select', playerId: 0, slot: -1 });
    expect(after).toContainEqual({ type: 'dash', playerId: 0 });
    expect(k.firstPerson).toBe(true);
  });
});

describe('mouse sensitivity (first person)', () => {
  it('turns the view further per mouse move when it is set higher, e.g. for a touchpad', () => {
    const turned = (sensitivity: number) => {
      const k = new Keyboard();
      k.mouseSensitivity = sensitivity;
      k.setFirstPerson(true, { x: 0, z: -1 });
      const before = k.yaw;
      k.look(100, 0);
      return before - k.yaw;
    };
    expect(turned(2)).toBeCloseTo(turned(1) * 2);
    expect(turned(0.5)).toBeCloseTo(turned(1) / 2);
  });
});

describe('a key whose release got lost', () => {
  it('works again with the next press of its own (the rare weapon key switched no weapon until the next pause)', () => {
    const k = new Keyboard();
    const sim = createSim(floor01, 1);
    withRare(sim);
    const slots = () => k.commands(sim, 0, 10).filter(c => c.type === 'select').map(c => (c as { slot: number }).slot);
    k.keyDown('KeyQ', 0, false);
    expect(slots()).toEqual([1]);
    // (no keyUp came; the keyboard's own repeats while it is held do not count)
    k.keyDown('KeyQ', 50, true);
    expect(slots()).toEqual([]);
    k.keyDown('KeyQ', 900, false);
    expect(slots()).toEqual([1]);
  });
});

/** two weapons and a special weapon in hand, the first weapon picked */
function withRare(s: ReturnType<typeof createSim>) {
  const p = s.players[0];
  p.weapons.push({ ...p.weapons[0] });
  p.rare = { kind: 'bubblegumBazooka', until: s.tick + 10_000, cooldown: 0 };
  return p;
}
