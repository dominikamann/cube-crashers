import { describe, expect, it } from 'vitest';
import { parseMessage, PROTOCOL_VERSION } from '../../src/net/protocol';
import { ClientSession, HostSession, VOICE_PER_SECOND } from '../../src/net/session';
import { createMemoryHub } from '../../src/net/transport';

function setup(now = () => 0) {
  const hub = createMemoryHub();
  const host = new HostSession(hub.host(), { name: 'Host', now });
  const a = new ClientSession(hub.client(), { name: 'Kim' });
  const b = new ClientSession(hub.client(), { name: 'Sam' });
  hub.flush();
  const heard = { host: [] as [number, string[]][], a: [] as [number, string[]][], b: [] as [number, string[]][] };
  host.onVoice = (from, d) => heard.host.push([from, d]);
  a.onVoice = (from, d) => heard.a.push([from, d]);
  b.onVoice = (from, d) => heard.b.push([from, d]);
  return { hub, host, a, b, heard };
}

describe('voice chat', () => {
  it('passes a client’s voice to everyone else, the host included, with who it is from', () => {
    const { hub, a, heard } = setup();
    a.sendVoice(['AAEC', 'AwQF']);
    hub.flush();
    expect(heard.host).toEqual([[1, ['AAEC', 'AwQF']]]);
    expect(heard.b).toEqual([[1, ['AAEC', 'AwQF']]]);
    // nobody hears themselves
    expect(heard.a).toEqual([]);
  });

  it('sends the host’s own voice to every client', () => {
    const { hub, host, heard } = setup();
    host.sendVoice(['AAEC']);
    hub.flush();
    expect(heard.a).toEqual([[0, ['AAEC']]]);
    expect(heard.b).toEqual([[0, ['AAEC']]]);
  });

  it('takes the sender from the connection, not from what the client wrote in', () => {
    const hub = createMemoryHub();
    const host = new HostSession(hub.host(), { name: 'Host', now: () => 0 });
    const net = hub.client();
    net.send('all', JSON.stringify({ type: 'hello', v: PROTOCOL_VERSION, name: 'Liar' }));
    const b = new ClientSession(hub.client(), { name: 'Sam' });
    hub.flush();
    const heard: number[] = [];
    b.onVoice = from => heard.push(from);
    net.send('all', JSON.stringify({ type: 'voice', from: 0, d: ['AAEC'] }));
    hub.flush();
    expect(heard).toEqual([1]);
    expect(host.lobby.length).toBe(3);
  });

  it('passes on no more than its share a second from one client', () => {
    let t = 0;
    const { hub, a, heard } = setup(() => t);
    for (let i = 0; i < VOICE_PER_SECOND + 10; i++) a.sendVoice(['AAEC']);
    hub.flush();
    expect(heard.b).toHaveLength(VOICE_PER_SECOND);
    t = 1000;
    a.sendVoice(['AAEC']);
    hub.flush();
    expect(heard.b).toHaveLength(VOICE_PER_SECOND + 1);
  });

  it('drops voice from someone who is not in the lobby', () => {
    const hub = createMemoryHub();
    const host = new HostSession(hub.host(), { name: 'Host', now: () => 0 });
    const heard: number[] = [];
    host.onVoice = from => heard.push(from);
    const stranger = hub.client();
    stranger.send('all', JSON.stringify({ type: 'voice', d: ['AAEC'] }));
    hub.flush();
    expect(heard).toEqual([]);
  });

  it('keeps the voice message small and well-formed', () => {
    expect(parseMessage(JSON.stringify({ type: 'voice', d: ['AAEC'] }))).toEqual({ type: 'voice', d: ['AAEC'] });
    expect(parseMessage(JSON.stringify({ type: 'voice', from: 3, d: ['AAEC'] }))).toEqual({ type: 'voice', from: 3, d: ['AAEC'] });
    expect(parseMessage(JSON.stringify({ type: 'voice', d: [] }))).toBeNull();
    expect(parseMessage(JSON.stringify({ type: 'voice', d: Array(7).fill('AAEC') }))).toBeNull();
    expect(parseMessage(JSON.stringify({ type: 'voice', d: ['A'.repeat(1025)] }))).toBeNull();
    expect(parseMessage(JSON.stringify({ type: 'voice', d: ['<script>'] }))).toBeNull();
    expect(parseMessage(JSON.stringify({ type: 'voice', from: 'x', d: ['AAEC'] }))).toBeNull();
  });

  it('passes on several voices at once, each with its own sender', () => {
    const { hub, host, a, b, heard } = setup();
    // everybody talks in the same moment
    a.sendVoice(['AAEC']);
    b.sendVoice(['AwQF']);
    host.sendVoice(['BgcI']);
    hub.flush();
    expect(heard.host).toEqual([[1, ['AAEC']], [2, ['AwQF']]]);
    expect(heard.a.sort()).toEqual([[0, ['BgcI']], [2, ['AwQF']]].sort());
    expect(heard.b.sort()).toEqual([[0, ['BgcI']], [1, ['AAEC']]].sort());
  });

  it('counts the limit per speaker: one who talks a lot does not cut off another', () => {
    const { hub, a, b, heard } = setup(() => 0);
    for (let i = 0; i < VOICE_PER_SECOND + 10; i++) a.sendVoice(['AAEC']);
    b.sendVoice(['AwQF']);
    hub.flush();
    expect(heard.host.filter(([from]) => from === 1)).toHaveLength(VOICE_PER_SECOND);
    expect(heard.host.filter(([from]) => from === 2)).toHaveLength(1);
  });

  it('keeps passing voices on during a match', () => {
    const { hub, host, a, heard } = setup();
    host.start(7);
    hub.flush();
    expect(a.status).toBe('playing');
    a.sendVoice(['AAEC']);
    hub.flush();
    expect(heard.b).toEqual([[1, ['AAEC']]]);
  });

  it('sends nothing before the client is in the lobby', () => {
    const hub = createMemoryHub();
    const host = new HostSession(hub.host(), { name: 'Host', now: () => 0 });
    const heard: number[] = [];
    host.onVoice = from => heard.push(from);
    const c = new ClientSession(hub.client(), { name: 'Early' });
    // (still connecting: no welcome yet)
    c.sendVoice(['AAEC']);
    hub.flush();
    expect(heard).toEqual([]);
  });
});
