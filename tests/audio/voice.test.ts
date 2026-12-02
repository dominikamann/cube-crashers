import { describe, expect, it } from 'vitest';
import { fromBase64, nextStart, toBase64 } from '../../src/audio/voice';

describe('voice chat audio', () => {
  it('turns opus bytes into text and back', () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 255, 128, 64]);
    expect([...fromBase64(toBase64(bytes))]).toEqual([...bytes]);
  });

  it('plays a speaker’s pieces one after the other, a little behind the live voice', () => {
    // the first piece starts a moment later, to ride out uneven packets
    const first = nextStart(0, 10);
    expect(first).toBeGreaterThan(10);
    expect(first).toBeLessThan(10.2);
    // the next one follows right after (no gap, no overlap)
    expect(nextStart(first + 0.02, 10.01)).toBe(first + 0.02);
    // fallen behind (a gap in the voice): start a little later again
    expect(nextStart(9.5, 10)).toBeCloseTo(first, 5);
    // too far ahead (the clocks drifted apart): catch up
    expect(nextStart(12, 10)).toBeCloseTo(first, 5);
  });
});
