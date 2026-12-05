import { padAt } from '../sim/systems/towers';
import { cycleSlot } from './cycle';
import { instantUse } from './context';
import { aimDistance, clampPitch, forwardOf, lookOf, MOUSE_TURN, PITCH_START, viewMove, yawOf } from './first-person';
import type { Command, EmoteId, SimEvent, SimState, TowerKind, Vec2 } from '../sim/types';
import { EMOTES } from '../sim/systems/emotes';
import { actionOf, DEFAULT_BINDINGS, keysOf, WEAPON_ACTIONS, type Action, type Bindings } from './bindings';

import { TOWER_ORDER } from '../sim/config/towers';

export const BUILD_HOLD_MS = 150;
/** keep holding E this long on an empty pad and the preselected (first) tower gets built */
export const AUTO_BUILD_MS = 700;
/** the card that is preselected when the build menu opens */
export const DEFAULT_TOWER: TowerKind = 'laser';
/** 0–5 for the weapon keys, else -1 */
const slotOf = (action: Action | null) => (action === null ? -1 : (WEAPON_ACTIONS as readonly string[]).indexOf(action));

/**
 * Turns key state into sim commands. Times are passed in so it can be tested without a DOM.
 * The comments name the default keys (E, Space, 1–6 …); the player can move every action to another key.
 */
export class Keyboard {
  buildMenuOpen = false;
  /** on foot, W walks toward the crosshair instead of up the screen */
  steerWithMouse = false;
  /** first-person view (V): the mouse turns the view, W walks where it looks */
  firstPerson = false;
  /** where the first-person view looks (see forwardOf), and how far it tilts up (+) or down (-) */
  yaw = 0;
  pitch = PITCH_START;
  private toggleView = false;
  /** the view is not the player's to choose right now (the Town, a LAN host's fixed view): the view key does nothing */
  viewLocked = false;
  private forward: Vec2 = { x: 0, z: -1 };
  /** the pad the open menu belongs to */
  menuPad: number | null = null;
  /** the highlighted card in the build menu: E builds it */
  selected: TowerKind = DEFAULT_TOWER;
  /** the E press that is still held opened the build menu (so letting go is not "use") */
  private eOpened = false;
  /** E went down and up again before commands() saw the press */
  private eTapPending = false;
  private down = new Set<string>();
  private eSince: number | null = null;
  private chosen: TowerKind | null = null;
  private jump = false;
  private dash = false;
  private use = false;
  /** E went down since the last commands(): maybe a kart wants it right away */
  private ePressed = false;
  private firing = false;
  private aim: Vec2 | null = null;
  private slot: number | null = null;
  private wheelSteps = 0;
  /** presses of the next-weapon key (Q): round the weapons and the special weapon, as the wheel */
  private cycleSteps = 0;
  private buys: number[] = [];
  private readyPressed = false;
  private shopKey: number | null = null;
  /** the emote bar (C) is open: 1–6 send a quick message instead of switching weapons */
  emoteOpen = false;
  private emote: { emote: EmoteId; ping: boolean } | null = null;
  private bindings: Bindings = { ...DEFAULT_BINDINGS };
  /** every key of each action, worked out once per change of the bindings */
  private keys = new Map<Action, string[]>();

  constructor(bindings: Readonly<Bindings> = DEFAULT_BINDINGS) {
    this.setBindings(bindings);
  }

  /** the player's keys (Settings → Controls); on a change, keys held right now are let go */
  setBindings(b: Readonly<Bindings>): void {
    if (this.keys.size > 0 && (Object.keys(b) as Action[]).every(a => this.bindings[a] === b[a])) return;
    this.bindings = { ...b };
    this.keys.clear();
    for (const a of Object.keys(b) as Action[]) this.keys.set(a, keysOf(b, a));
    this.down.clear();
  }

  private held(action: Action): boolean {
    return (this.keys.get(action) ?? []).some(c => this.down.has(c));
  }

  /** `repeat`: the key is held and the keyboard sends it again (false for a press of its own) */
  keyDown(code: string, now: number, repeat = true): void {
    const action = actionOf(this.bindings, code);
    // (a press of its own counts even if the key seems down still: its release can get lost, with Cmd held on a
    // Mac or when the window loses the keyboard for a moment, and the key would be dead until the next pause)
    const first = !this.down.has(code) || !repeat;
    const slot = slotOf(action);
    if (action === 'dance' && first) {
      // the figure's own dance, for everyone to see
      this.emote = { emote: 'dance', ping: false };
      this.down.add(code);
      return;
    }
    if (action === 'emotes' && first) {
      this.emoteOpen = !this.emoteOpen;
      this.down.add(code);
      return;
    }
    if (this.emoteOpen) {
      // the weapon keys pick the message
      if (slot >= 0) {
        const emote = EMOTES[slot];
        // the ping and "nest here" mark the spot under the crosshair
        this.emote = { emote, ping: emote === 'here' || emote === 'nest' };
        this.emoteOpen = false;
        this.down.add(code);
        return;
      }
      if (code === 'Escape') this.emoteOpen = false;
    }
    if (action === 'use' && first) {
      this.eSince = now;
      this.ePressed = true;
    }
    if (action === 'jump' && first) this.jump = true;
    if (action === 'dash' && first) this.dash = true;
    if (action === 'view' && first) this.toggleView = true;
    this.down.add(code);
    if (this.buildMenuOpen) {
      // the first weapon keys pick a card in the open build menu
      if (slot >= 0 && slot < TOWER_ORDER.length) this.chosen = TOWER_ORDER[slot];
    } else {
      if (slot >= 0) this.slot = this.shopKey = slot;
      if (action === 'rare' && first) this.cycleSteps++;
      // R says ready in the shop unless the player gave R a job of its own
      if (code === 'Enter' || (code === 'KeyR' && action === null)) this.readyPressed = true;
    }
  }

  /** the middle mouse button: "over here!" at the crosshair */
  ping(): void {
    this.emote = { emote: 'here', ping: true };
  }

  /** elevator shop: buy offer `i` (clicked) */
  buy(i: number): void {
    this.buys.push(i);
  }

  ready(): void {
    this.readyPressed = true;
  }

  /** switch first person on or off from outside (versus starts in it), looking along `aim` */
  setFirstPerson(on: boolean, aim: Vec2): void {
    this.firstPerson = on;
    if (on) {
      this.yaw = yawOf(aim);
      this.pitch = PITCH_START;
    }
  }

  /** mouse movement while the pointer is captured (first person): turns the view */
  /** how fast the mouse turns the view in first person (1 = normal; a touchpad wants more) */
  mouseSensitivity = 1;

  look(dx: number, dy: number): void {
    if (!this.firstPerson) return;
    const turn = MOUSE_TURN * this.mouseSensitivity;
    this.yaw -= dx * turn;
    this.pitch = clampPitch(this.pitch - dy * turn);
  }
  /** where the mouse points on the ground, or null when it is outside the game */
  setAim(point: Vec2 | null): void {
    this.aim = point;
  }

  mouseDown(): void {
    this.firing = true;
  }

  mouseUp(): void {
    this.firing = false;
  }

  /** one step per notch; positive = next weapon */
  wheel(steps: number): void {
    this.wheelSteps += Math.sign(steps);
  }

  /** `now` lets a short tap of E (get in/out of a kart) be told apart from holding it (plant, build) */
  keyUp(code: string, now = Infinity): void {
    this.down.delete(code);
    if (actionOf(this.bindings, code) === 'use') {
      // with the build menu open a tap of E builds the preselected tower; otherwise a tap is "use"
      // a press commands() has not seen yet decides there whether it was "use"
      if (this.ePressed) this.eTapPending = true;
      // a short tap away from a build pad is "use"
      else if (this.eSince !== null && now - this.eSince < BUILD_HOLD_MS && !this.eOpened && !this.buildMenuOpen) this.use = true;
      this.eSince = null;
      this.eOpened = false;
    }
  }

  /** Called when the window loses focus: forget all held keys. */
  releaseAll(): void {
    this.down.clear();
    this.emoteOpen = false;
    this.eSince = null;
    this.firing = false;
    this.jump = this.dash = this.use = this.ePressed = this.eTapPending = false;
    this.slot = null;
    this.wheelSteps = this.cycleSteps = 0;
    this.closeMenu();
  }

  /** The menu stays open until the sim confirms the build, so a denied build can shake the cards. */
  onEvents(events: SimEvent[]): void {
    if (events.some(e => (e.type === 'towerBuilt' || e.type === 'towerUpgrade') && e.padId === this.menuPad)) {
      this.closeMenu();
      this.eSince = null;
    }
  }

  chooseTower(kind: TowerKind): void {
    if (this.buildMenuOpen) this.chosen = kind;
  }

  private closeMenu() {
    this.buildMenuOpen = false;
    this.menuPad = null;
    this.chosen = null;
  }

  commands(s: SimState, playerId: number, now: number): Command[] {
    let x = (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0);
    let z = (this.held('down') ? 1 : 0) - (this.held('up') ? 1 : 0);
    const len = Math.hypot(x, z);
    if (len > 0) {
      x /= len;
      z /= len;
    }
    const p = s.players.find(pl => pl.id === playerId);
    if (s.run.stage === 'shop') {
      // in the shop the number keys buy and Enter/R says ready
      const out: Command[] = [];
      if (this.shopKey !== null) out.push({ type: 'buy', playerId, offer: this.shopKey });
      for (const i of this.buys) out.push({ type: 'buy', playerId, offer: i });
      if (this.readyPressed) out.push({ type: 'ready', playerId });
      this.shopKey = null;
      this.buys = [];
      this.readyPressed = false;
      this.slot = null;
      this.jump = this.dash = this.use = this.ePressed = this.eTapPending = false;
      return out;
    }
    this.shopKey = null;
    this.buys = [];
    this.readyPressed = false;
    if (this.viewLocked) this.toggleView = false;
    if (this.toggleView) {
      this.toggleView = false;
      this.firstPerson = !this.firstPerson;
      if (this.firstPerson && p) {
        this.yaw = yawOf(lookOf(p));
        this.pitch = PITCH_START;
      }
    }
    if (this.firstPerson) {
      // first person: W walks (and drives) where the view looks, A and D step sideways
      const d = viewMove(this.yaw, x, -z);
      x = d.x;
      z = d.z;
    }
    // on foot only: a kart is always steered with the keys alone, the mouse just aims
    else if (this.steerWithMouse && p && p.vehicleId === null && this.aim) {
      const fx = this.aim.x - p.pos.x, fz = this.aim.z - p.pos.z;
      const fl = Math.hypot(fx, fz);
      // too close to tell a direction: keep the last one
      if (fl > 0.6) this.forward = { x: fx / fl, z: fz / fl };
      const ahead = -z, side = x;
      x = this.forward.x * ahead - this.forward.z * side;
      z = this.forward.z * ahead + this.forward.x * side;
    }
    const cmds: Command[] = [{ type: 'move', playerId, dir: { x, z } }];
    const onPad = p && p.downUntil === null ? padAt(s, p.pos) : null;
    // a tower still being built just gets built while E is held; a finished one offers its upgrade
    const tower = onPad === null ? undefined : s.towers.find(t => t.padId === onPad);
    const pad = onPad !== null && (!tower || tower.buildLeft === 0) ? onPad : null;
    if (pad === null) this.closeMenu();
    // E acts on the press itself: in or out of a kart, open the build menu, or build the selected card
    if (this.ePressed) {
      this.ePressed = false;
      if (p && instantUse(s, p)) {
        cmds.push({ type: 'use', playerId });
        this.eSince = null;
      } else if (this.buildMenuOpen) {
        this.chosen = this.selected;
        this.eSince = null;
      } else if (pad !== null) {
        this.buildMenuOpen = true;
        this.menuPad = pad;
        this.selected = DEFAULT_TOWER;
        this.eOpened = !this.eTapPending;
      } else if (this.eTapPending) {
        cmds.push({ type: 'use', playerId });
      }
      this.eTapPending = false;
    }
    // in the open menu the wheel moves along the cards instead of switching weapons
    if (this.buildMenuOpen && !tower && this.wheelSteps !== 0) {
      const n = TOWER_ORDER.length;
      this.selected = TOWER_ORDER[(((TOWER_ORDER.indexOf(this.selected) + this.wheelSteps) % n) + n) % n];
      this.wheelSteps = 0;
    }

    if (this.firstPerson && p) {
      const f = forwardOf(this.yaw), d = aimDistance(this.pitch);
      // (the tilt goes along: a shot at nothing leaves along the view)
      cmds.push({ type: 'aim', playerId, point: { x: p.pos.x + f.x * d, z: p.pos.z + f.z * d }, pitch: this.pitch });
    } else if (this.aim) cmds.push({ type: 'aim', playerId, point: { ...this.aim } });
    // back in the view from above before the mouse has moved: the aim stays, the tilt goes
    else if (p && p.aimPitch !== undefined) cmds.push({ type: 'aim', playerId, point: { ...p.aimPoint } });
    if (this.firing) cmds.push({ type: 'fire', playerId });
    if (this.jump) cmds.push({ type: 'jump', playerId });
    if (this.held('jump')) cmds.push({ type: 'fly', playerId });
    if (this.dash) cmds.push({ type: 'dash', playerId });
    if (this.use) cmds.push({ type: 'use', playerId });
    if (this.held('use')) cmds.push({ type: 'hold', playerId });
    this.jump = this.dash = this.use = false;
    const steps = this.wheelSteps + this.cycleSteps;
    if (p && steps !== 0 && p.weapons.length > 0) this.slot = cycleSlot(p, steps);
    this.wheelSteps = this.cycleSteps = 0;
    if (this.emote) {
      // the spot: the first-person aim point, or the crosshair on the ground
      const aimCmd = cmds.find(c => c.type === 'aim');
      const at = this.emote.ping && aimCmd?.type === 'aim' ? aimCmd.point : null;
      cmds.push(at ? { type: 'emote', playerId, emote: this.emote.emote, at: { ...at } } : { type: 'emote', playerId, emote: this.emote.emote });
      this.emote = null;
    }
    if (this.slot !== null) cmds.push({ type: 'select', playerId, slot: this.slot });
    this.slot = null;

    // still holding the E that opened the menu on an empty pad: build the selected tower right away
    if (this.buildMenuOpen && !tower && this.eOpened && this.eSince !== null && now - this.eSince >= AUTO_BUILD_MS) {
      this.chosen ??= this.selected;
      // one build per press: the tower shows up only a tick (or a snapshot) later
      this.eSince = null;
    }
    if (this.buildMenuOpen && this.chosen && this.menuPad !== null) {
      // on a pad with a tower any of the menu keys picks the single card: the upgrade
      if (tower) cmds.push({ type: 'upgrade', playerId, padId: this.menuPad });
      else cmds.push({ type: 'build', playerId, padId: this.menuPad, tower: this.chosen });
      this.chosen = null;
    }
    return cmds;
  }
}
