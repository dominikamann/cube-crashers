import { MAX_VOICE_FRAMES } from '../net/protocol';

/**
 * Voice chat: while the talk key is held the microphone is encoded as Opus (WebCodecs) and sent in small
 * bundles through the game's own connection; the host passes it on (see HostSession). Every voice that arrives
 * is decoded and played a moment later, each speaker on their own clock, so a late packet does not stutter.
 */

/** what the encoder gave goes out every 60 ms as one message (however short its frames: a browser may ignore the
 *  wish for 20 ms ones), so a talker sends about 17 messages a second, far below what a server lets through */
const SEND_EVERY_MS = 60;
/** frames per message at most (what the host takes): a burst beyond that is split */
const MAX_FRAMES = MAX_VOICE_FRAMES;
const BITRATE = 24_000;
/** how far behind the live voice the playback runs, to ride out packets that come unevenly */
const JITTER_S = 0.08;
/** a speaker who runs this far behind is brought back (the clocks of two machines drift) */
const MAX_LAG_S = 0.4;
/** someone counts as talking until this long after their last packet */
const TALKING_MS = 350;
/** the microphone closes this long after the talk key was let go (the system's microphone light goes out); a press
 *  in between keeps it open, so talking back and forth loses no syllable to opening it again */
export const MIC_IDLE_MS = 5000;
/** a speaker silent this long gives back their decoder */
const FORGET_MS = 30_000;

// (Chromium has it on the window; it is not in TypeScript's DOM types yet)
declare const MediaStreamTrackProcessor: { new (init: { track: MediaStreamTrack }): { readable: ReadableStream<AudioData> } };

export type VoiceProblem = 'noMic' | 'unsupported';

/** the browser can do voice chat: Opus in and out, and the microphone as raw audio */
export function voiceSupported(): boolean {
  return typeof AudioEncoder !== 'undefined' && typeof AudioDecoder !== 'undefined' && typeof AudioData !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

/** hearing needs only the decoder (no microphone, no encoder: a page without the microphone still hears) */
export function hearingSupported(): boolean {
  return typeof AudioDecoder !== 'undefined' && typeof EncodedAudioChunk !== 'undefined';
}

/** Chromium (the desktop app) hands out the microphone as AudioData itself; elsewhere a worklet taps it */
const hasTrackProcessor = () => typeof MediaStreamTrackProcessor !== 'undefined';

/** the worklet that passes on what the microphone hears, 128 samples at a time (Safari, Firefox) */
/** the worklet's module, added once per audio context (a second registration under the same name fails) */
const tapReady = new WeakMap<BaseAudioContext, Promise<void>>();
// (told to stop, it returns false: the audio thread lets it go instead of running it for ever)
const TAP = `registerProcessor('cc-voice-tap', class extends AudioWorkletProcessor {
  constructor() { super(); this.alive = true; this.port.onmessage = () => { this.alive = false; }; }
  process(inputs) { const ch = inputs[0] && inputs[0][0]; if (ch && this.alive) this.port.postMessage(ch.slice(0)); return this.alive; }
});`;

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

export function fromBase64(text: string): Uint8Array {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/**
 * When the next piece of someone's voice starts on the audio clock: right after the last one, unless that has
 * passed already (a gap: start a little later again) or lies too far ahead (catch up).
 */
export function nextStart(scheduled: number, now: number): number {
  return scheduled < now + 0.01 || scheduled > now + MAX_LAG_S ? now + JITTER_S : scheduled;
}

interface Speaker {
  decoder: AudioDecoder | null;
  /** where the next piece plays, on the audio clock */
  at: number;
  /** the timestamps the decoder wants, in microseconds */
  ts: number;
  heard: number;
}

export interface VoiceChat {
  /** the talk key went down: the microphone opens the first time (the system may ask) */
  press(): void;
  release(): void;
  /** someone's voice arrived */
  hear(from: number, frames: string[]): void;
  /** this player's own microphone off: the talk key sends nothing */
  setSelfMuted(on: boolean): void;
  readonly selfMuted: boolean;
  /** the microphone could not be used (no permission, none there, not supported here); a new try clears it */
  readonly micProblem: boolean;
  clearMicProblem(): void;
  /** one player muted (for this player only, for as long as the game with others lasts) */
  setPlayerMuted(id: number, on: boolean): void;
  playerMuted(id: number): boolean;
  /** the players muted one by one */
  mutedPlayers(): number[];
  /** who is in the game or the lobby now: a mute (and a speaker's state) of whoever left goes, so a newcomer who
   *  gets their number does not inherit it */
  keepOnly(ids: number[]): void;
  /** how loud the other players' voices play, 0 to 1 (Settings → Sound) */
  setVolume(v: number): void;
  /** everybody else is muted (the voices that come are dropped) */
  setMuted(on: boolean): void;
  readonly muted: boolean;
  /** this player is talking right now (the key is held and the microphone is open) */
  readonly talking: boolean;
  /** who else is talking right now */
  speakers(now?: number): number[];
  /** the game with others is over: the microphone is let go, the decoders are closed */
  stop(): void;
}

export function createVoiceChat(opts: { ctx: () => AudioContext; send: (frames: string[]) => void; onProblem: (p: VoiceProblem) => void }): VoiceChat {
  let muted = false;
  let volume = 1;
  let selfMuted = false;
  let micProblem = false;
  let held = false;
  const problem = (p: VoiceProblem) => {
    micProblem = true;
    opts.onProblem(p);
  };
  let stream: MediaStream | null = null;
  let opening: Promise<void> | null = null;
  /** counts the stops: a microphone that opens after the game was left is closed again at once */
  let session = 0;
  let encoder: AudioEncoder | null = null;
  let encoderFor = '';
  let pending: string[] = [];
  let out: GainNode | null = null;
  const speakers = new Map<number, Speaker>();
  const mutedPlayers = new Set<number>();

  let lastSent = 0;
  /** the encoder failed once and that was said: not again with every piece of audio */
  let told = false;
  /** the worklet's nodes, to let go of them (see TAP) */
  let tapNodes: AudioNode[] = [];
  /** the worklet's clock for the encoder: it goes on across openings of the microphone (never backwards) */
  let tapTime = 0;
  /** closes the microphone a while after the key was let go (see MIC_IDLE_MS) */
  let idleTimer: ReturnType<typeof setTimeout> | null = null;

  /** the microphone light goes out; the next press opens it again */
  function closeMic() {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = null;
    session++;
    // (the next open may try the encoder again)
    told = false;
    for (const n of tapNodes) {
      if (n instanceof AudioWorkletNode) n.port.postMessage('stop');
      n.disconnect();
    }
    tapNodes = [];
    for (const tr of stream?.getTracks() ?? []) tr.stop();
    stream = null;
    opening = null;
  }
  const flush = () => {
    while (pending.length > 0) opts.send(pending.splice(0, MAX_FRAMES));
    lastSent = performance.now();
  };

  function makeEncoder(data: AudioData): AudioEncoder | null {
    const key = `${data.sampleRate}/${data.numberOfChannels}`;
    if (encoder && encoder.state === 'configured' && encoderFor === key) return encoder;
    try {
      if (encoder && encoder.state !== 'closed') encoder.close();
    } catch {
      // (already gone)
    }
    encoder = null;
    try {
      const e = new AudioEncoder({
        output: chunk => {
          const bytes = new Uint8Array(chunk.byteLength);
          chunk.copyTo(bytes);
          pending.push(toBase64(bytes));
          if (pending.length >= MAX_FRAMES || performance.now() - lastSent >= SEND_EVERY_MS) flush();
        },
        error: () => {
          encoder = null;
          if (!told) problem('unsupported');
          told = true;
        },
      });
      encoder = e;
      e.configure({ codec: 'opus', sampleRate: data.sampleRate, numberOfChannels: data.numberOfChannels, bitrate: BITRATE, opus: { frameDuration: 20_000, application: 'voip', signal: 'voice' } } as AudioEncoderConfig);
      encoderFor = key;
    } catch {
      // (said once; no new encoder for every piece of audio until the microphone is opened again)
      try {
        if (encoder && encoder.state !== 'closed') encoder.close();
      } catch {
        // (already gone)
      }
      encoder = null;
      if (!told) problem('unsupported');
      told = true;
    }
    return encoder;
  }

  /** a piece of what the microphone heard: encoded and sent while the key is held, dropped otherwise */
  function take(data: AudioData) {
    try {
      if (held && !told) makeEncoder(data)?.encode(data);
    } catch {
      // a bad moment of audio: skip it
    } finally {
      data.close();
    }
  }

  /** reads the microphone for as long as it is open (Chromium) */
  async function pump(reader: ReadableStreamDefaultReader<AudioData>) {
    for (;;) {
      let r: ReadableStreamReadResult<AudioData>;
      try {
        r = await reader.read();
      } catch {
        return;
      }
      if (r.done) return;
      take(r.value);
    }
  }

  /** the same through the game's audio: a worklet hands over the samples, 20 ms of them become one AudioData */
  async function tap(stream: MediaStream, mine: number) {
    const ctx = opts.ctx();
    let ready = tapReady.get(ctx);
    if (!ready) {
      const url = URL.createObjectURL(new Blob([TAP], { type: 'application/javascript' }));
      ready = ctx.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
      tapReady.set(ctx, ready);
      ready.catch(() => tapReady.delete(ctx));
    }
    await ready;
    if (mine !== session) return;
    const source = ctx.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(ctx, 'cc-voice-tap');
    // (a worklet only runs while something listens: a silent gain into the speakers)
    const sink = ctx.createGain();
    sink.gain.value = 0;
    source.connect(node).connect(sink).connect(ctx.destination);
    tapNodes = [source, node, sink];
    const rate = ctx.sampleRate, size = Math.round(rate / 50);
    let buf = new Float32Array(size), fill = 0;
    node.port.onmessage = (e: MessageEvent<Float32Array>) => {
      let chunk = e.data;
      while (chunk.length > 0) {
        const n = Math.min(size - fill, chunk.length);
        buf.set(chunk.subarray(0, n), fill);
        fill += n;
        chunk = chunk.subarray(n);
        if (fill < size) break;
        take(new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfFrames: size, numberOfChannels: 1, timestamp: tapTime, data: buf }));
        tapTime += (size / rate) * 1e6;
        buf = new Float32Array(size);
        fill = 0;
      }
    };
  }

  function openMic(): Promise<void> {
    const mine = session;
    return (opening ??= (async () => {
      let got: MediaStream;
      try {
        got = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      } catch {
        if (mine === session) {
          opening = null;
          problem('noMic');
        }
        return;
      }
      if (mine !== session) {
        for (const tr of got.getTracks()) tr.stop();
        return;
      }
      const track = got.getAudioTracks()[0];
      if (!track) {
        for (const tr of got.getTracks()) tr.stop();
        opening = null;
        problem('noMic');
        return;
      }
      stream = got;
      micProblem = false;
      if (hasTrackProcessor()) void pump(new MediaStreamTrackProcessor({ track }).readable.getReader());
      else
        await tap(stream, mine).catch(() => {
          // (let go of the microphone: the next press tries again)
          if (mine !== session) return;
          closeMic();
          problem('unsupported');
        });
    })());
  }

  function output(): GainNode {
    if (!out) {
      const ctx = opts.ctx();
      out = ctx.createGain();
      out.gain.value = volume;
      out.connect(ctx.destination);
    }
    return out;
  }

  function speaker(from: number): Speaker {
    let sp = speakers.get(from);
    if (!sp) speakers.set(from, (sp = { decoder: null, at: 0, ts: 0, heard: 0 }));
    if (!sp.decoder || sp.decoder.state === 'closed') {
      const me = sp;
      try {
        const d = new AudioDecoder({
          output: data => play(me, data),
          error: () => {
            me.decoder = null;
          },
        });
        d.configure({ codec: 'opus', sampleRate: 48_000, numberOfChannels: 1 });
        sp.decoder = d;
      } catch {
        sp.decoder = null;
      }
    }
    return sp;
  }

  function play(sp: Speaker, data: AudioData) {
    try {
      if (muted) return;
      const ctx = opts.ctx();
      // (the window is hidden and the game's audio stands still: what comes meanwhile is dropped, not piled up
      // to burst out all at once when it comes back)
      if (ctx.state !== 'running') return;
      const n = data.numberOfFrames;
      const samples = new Float32Array(n);
      data.copyTo(samples, { planeIndex: 0, format: 'f32-planar' });
      const buf = ctx.createBuffer(1, n, data.sampleRate);
      buf.copyToChannel(samples, 0);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(output());
      sp.at = nextStart(sp.at, ctx.currentTime);
      src.start(sp.at);
      sp.at += buf.duration;
    } catch {
      // (a piece that cannot be played is skipped)
    } finally {
      data.close();
    }
  }

  function forget(from: number) {
    const sp = speakers.get(from);
    try {
      if (sp?.decoder && sp.decoder.state !== 'closed') sp.decoder.close();
    } catch {
      // (already gone)
    }
    speakers.delete(from);
  }

  return {
    press() {
      if (held || selfMuted) return;
      if (!voiceSupported()) return problem('unsupported');
      held = true;
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = null;
      void openMic();
    },
    release() {
      if (!held) return;
      held = false;
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(closeMic, MIC_IDLE_MS);
      // what the encoder still holds goes out too, then the rest of the bundle
      const e = encoder;
      if (e && e.state === 'configured') void e.flush().then(flush, flush);
      else flush();
    },
    hear(from, frames) {
      if (muted || mutedPlayers.has(from) || !hearingSupported()) return;
      const now = performance.now();
      for (const [id, sp] of speakers) if (now - sp.heard > FORGET_MS) forget(id);
      const sp = speaker(from);
      sp.heard = now;
      if (!sp.decoder) return;
      for (const f of frames) {
        try {
          sp.decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp: sp.ts, data: fromBase64(f) }));
        } catch {
          // (a broken frame is dropped)
        }
        sp.ts += 20_000;
      }
    },
    setSelfMuted(on) {
      // (settings are applied again on every change of any of them: nothing to do when this one stayed)
      if (on === selfMuted) return;
      selfMuted = on;
      if (on) {
        // (what was being said ends here, and the microphone light goes out)
        this.release();
        closeMic();
      }
    },
    get selfMuted() {
      return selfMuted;
    },
    get micProblem() {
      return micProblem;
    },
    clearMicProblem() {
      micProblem = false;
    },
    setPlayerMuted(id, on) {
      if (on) {
        mutedPlayers.add(id);
        forget(id);
      } else mutedPlayers.delete(id);
    },
    playerMuted(id) {
      return mutedPlayers.has(id);
    },
    mutedPlayers() {
      return [...mutedPlayers];
    },
    keepOnly(ids) {
      for (const id of [...mutedPlayers]) if (!ids.includes(id)) mutedPlayers.delete(id);
      for (const id of [...speakers.keys()]) if (!ids.includes(id)) forget(id);
    },
    setVolume(v) {
      volume = Math.max(0, Math.min(1, v));
      if (out) out.gain.value = volume;
    },
    setMuted(on) {
      if (on === muted) return;
      muted = on;
      if (on) for (const id of [...speakers.keys()]) forget(id);
    },
    get muted() {
      return muted;
    },
    get talking() {
      return held && !!stream && !told;
    },
    speakers(now = performance.now()) {
      if (muted) return [];
      return [...speakers].filter(([, sp]) => now - sp.heard < TALKING_MS).map(([id]) => id);
    },
    stop() {
      held = false;
      // (a microphone that failed in one game gets a new try in the next)
      micProblem = false;
      mutedPlayers.clear();
      pending = [];
      for (const id of [...speakers.keys()]) forget(id);
      try {
        if (encoder && encoder.state !== 'closed') encoder.close();
      } catch {
        // (already gone)
      }
      encoder = null;
      closeMic();
    },
  };
}
