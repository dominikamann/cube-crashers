import { t } from '../i18n';
import { cssColor, playerColor } from '../render/palette';
import { MIC_SVG } from './screens';
import type { SimState } from '../sim/types';

type Project = (x: number, z: number, y: number) => { x: number; y: number; behind: boolean };

/** someone in the game or the lobby, as the voice panel names them */
export interface VoiceMember {
  id: number;
  name: string;
  color: number;
}

/** the speech bubble's words, one step after the other while someone talks */
const BLA = ['bla', 'bla bla', 'bla bla bla', 'bla bla bla…'];
const BLA_STEP_MS = 280;

/** how high over the ground the voice tag floats: above the emote bubbles (2.6) */
const TAG_HEIGHT = 3.15;

/**
 * Who is talking in the game: a list at the left edge of the screen and a speech bubble over the head of whoever
 * talks (the lobby and the pause menu light their microphones instead, see markVoices). Problems are said here too.
 */
export function createVoicePanel(app: HTMLElement, hudRoot: HTMLElement) {
  const panel = document.createElement('div');
  panel.className = 'voice-panel';
  panel.style.display = 'none';
  app.append(panel);
  const list = document.createElement('div');
  list.className = 'voice-list';
  const hint = document.createElement('div');
  hint.className = 'voice-hint';
  panel.append(list, hint);

  const layer = document.createElement('div');
  layer.className = 'ui-layer voice-tags';
  hudRoot.append(layer);
  const tags = new Map<number, HTMLDivElement>();

  let lastList = '';
  /** what was last written to the page, so a frame with nothing new writes nothing */
  let shown = false;
  let layerShown = true;
  let problem: { text: string; until: number } | null = null;

  return {
    /** something went wrong (no microphone, …): said under the list for a few seconds */
    say(text: string) {
      problem = { text, until: performance.now() + 4000 };
    },
    hide() {
      if (shown) {
        panel.style.display = 'none';
        layer.style.display = 'none';
        shown = false;
        layerShown = false;
      }
    },
    /**
     * `members`: everyone who could talk; `talking`: their ids, this player's own while they talk; `s` and
     * `project`: the game, for the bubbles over the heads.
     */
    update(o: { members: VoiceMember[]; talking: number[]; me: number; s?: SimState | null; project?: Project }) {
      // (only what changed is written: this runs every frame)
      if (!shown) {
        panel.style.display = '';
        shown = true;
      }
      const now = performance.now();
      if (problem && now > problem.until) problem = null;
      const said = problem ? problem.text : '';
      if (hint.textContent !== said) {
        hint.textContent = said;
        hint.classList.toggle('problem', !!problem);
      }
      // the list: whoever talks right now, the own line marked
      const who = o.talking.map(id => o.members.find(m => m.id === id)).filter((m): m is VoiceMember => !!m);
      const key = who.length === 0 ? '' : JSON.stringify(who.map(m => [m.id, m.name, m.color]));
      if (key !== lastList) {
        lastList = key;
        list.replaceChildren(
          ...who.map(m => {
            const row = document.createElement('div');
            row.className = 'voice-row';
            // (the microphone of the lobby, in their colour)
            row.style.setProperty('--who', cssColor(playerColor(m.color)));
            const icon = document.createElement('span');
            icon.className = 'voice-icon';
            icon.innerHTML = MIC_SVG;
            const name = document.createElement('span');
            name.textContent = m.id === o.me ? `${m.name} (${t('lobby.you')})` : m.name;
            row.append(icon, name);
            return row;
          }),
        );
      }
      // the tags over the heads, in the game
      const tagged = !!(o.s && o.project) && o.talking.some(id => id !== o.me);
      if (tagged !== layerShown) {
        layer.style.display = tagged ? '' : 'none';
        layerShown = tagged;
      }
      // (the layout is asked for only when there is a bubble to place)
      const box = tagged ? layer.getBoundingClientRect() : null;
      const seen = new Set<number>();
      if (box && o.s && o.project)
        for (const id of o.talking) {
          // (not over one's own head: the list says it, and in first person it would sit in the camera)
          if (id === o.me) continue;
          const p = o.s.players.find(x => x.id === id);
          if (!p) continue;
          seen.add(id);
          let tag = tags.get(id);
          if (!tag) {
            tag = document.createElement('div');
            tag.className = 'emote voice-tag';
            layer.append(tag);
            tags.set(id, tag);
          }
          // a speech bubble: their microphone (as in the lobby, in their colour) and "bla bla bla…" that grows
          if (!tag.firstChild) tag.innerHTML = `<span class="voice-icon">${MIC_SVG}</span><span class="voice-bla"></span>`;
          const bla = tag.lastElementChild as HTMLElement;
          const words = BLA[Math.floor(now / BLA_STEP_MS) % BLA.length];
          if (bla.textContent !== words) bla.textContent = words;
          tag.style.setProperty('--who', cssColor(playerColor(p.color)));
          const at = o.project(p.pos.x, p.pos.z, TAG_HEIGHT);
          tag.style.display = at.behind ? 'none' : '';
          tag.style.transform = `translate(${at.x - box.left}px, ${at.y - box.top}px) translate(-50%, -100%)`;
        }
      for (const [id, tag] of tags)
        if (!seen.has(id)) {
          tag.remove();
          tags.delete(id);
        }
    },
  };
}
