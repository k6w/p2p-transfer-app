import { beforeEach, expect, mock, test } from 'bun:test';

const handlers: Record<string, (data?: unknown) => void> = {};
const emitted: [string, Record<string, unknown>][] = [];
mock.module('socket.io-client', () => ({ io: () => ({
  on: (event: string, handler: (data?: unknown) => void) => { handlers[event] = handler; },
  emit: (event: string, data: Record<string, unknown>) => emitted.push([event, data]), disconnect() {},
}) }));

class FakeChannel {
  readyState = 'open'; bufferedAmount = 0; sent: unknown[] = [];
  onmessage?: (event: { data: string }) => void; onopen?: () => void; onclose?: () => void;
  send(data: unknown) { this.sent.push(data); }
  addEventListener() {} removeEventListener() {}
  says(message: object) { this.onmessage?.({ data: JSON.stringify(message) }); }
  count(type: string) { return this.sent.filter(data => typeof data === 'string' && JSON.parse(data).type === type).length; }
}
let latest: { ondatachannel?: (event: { channel: FakeChannel }) => void };
let channel: FakeChannel, options: RTCDataChannelInit, candidates: unknown[];
Object.assign(globalThis, {
  RTCPeerConnection: class {
    ondatachannel?: (event: { channel: FakeChannel }) => void;
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    constructor() { latest = this; }
    remoteDescription: unknown = null; signalingState = 'stable';
    createDataChannel(_: string, init: RTCDataChannelInit) { options = init; return channel = new FakeChannel(); }
    async setRemoteDescription(value: unknown) { await Bun.sleep(5); this.remoteDescription = value; }
    async setLocalDescription() {} async createOffer() { return {}; } async createAnswer() { return {}; }
    async addIceCandidate(candidate: unknown) { candidates.push(candidate); }
    close() {}
  },
  fetch: async () => Response.json({ roomId: 'room', shareUrl: 'link' }),
});
const { SendSession, ReceiveSession } = await import('./session');
const { Connection } = await import('./webrtc');
const files = () => [new File(['hello'], 'secret-name.txt'), new File(['there'], 'b.txt')];
beforeEach(() => { emitted.length = 0; candidates = []; });

async function connect(code: string | null) {
  const session = new SendSession(files(), code, () => {});
  const started = session.start();
  await Bun.sleep(1);
  handlers['room-joined']({ participantCount: 1, senderPresent: true });
  await started;
  handlers['user-joined']();
  await Bun.sleep(10);
  return session;
}

test('the channel is fully reliable', async () => {
  await connect(null);
  expect(options).toEqual({ ordered: true });
});

test('the right passcode sends each file exactly once, however often it is entered', async () => {
  const session = await connect('123456');
  expect(channel.count('files')).toBe(0);
  channel.says({ type: 'code', code: '000000' });
  expect(session.state.step).toBe('code');
  channel.says({ type: 'code', code: '123456' });
  channel.says({ type: 'code', code: '123456' });
  await Bun.sleep(10);
  expect([channel.count('files'), channel.count('file'), channel.count('end')]).toEqual([1, 2, 1]);
});

test('five wrong passcodes lock the link', async () => {
  const session = await connect('123456');
  for (let i = 0; i < 5; i++) channel.says({ type: 'code', code: '000000' });
  expect(session.state.step).toBe('broken');
  channel.says({ type: 'code', code: '123456' });
  expect(channel.count('files')).toBe(0);
  // Coming back through the same link does not hand out five more tries.
  channel.onclose?.();
  handlers['user-joined']();
  await Bun.sleep(10);
  channel.says({ type: 'code', code: '123456' });
  expect(channel.count('files')).toBe(0);
});

test('the passcode and file names never reach the server', async () => {
  await connect('123456');
  await connect(null);
  expect(emitted.some(([event]) => event === 'describe-room')).toBe(true);
  expect(JSON.stringify(emitted)).not.toMatch(/123456|secret-name/);
});

test('the sender is done only when the recipient confirms several files', async () => {
  const session = await connect(null);
  await Bun.sleep(10);
  expect(channel.count('end')).toBe(1);
  expect(session.state.step).toBe('sending');
  channel.says({ type: 'received' });
  expect(session.state.step).toBe('done');
});

test('network candidates that arrive early are kept', async () => {
  new Connection('room', 'recipient', { open() {}, message() {}, closed() {}, left() {}, refused() {} });
  handlers.offer({ offer: {} });
  handlers['ice-candidate']({ candidate: 'early' });
  expect(candidates).toEqual([]);
  await Bun.sleep(10);
  expect(candidates).toEqual(['early']);
});

test('losing the signaling server does not break a transfer that is under way', async () => {
  const session = await connect(null);
  handlers.error('room not found');
  expect(session.state.step).toBe('sending');
});

test('a recipient who reloads while the old channel is closing gets the files again', async () => {
  const session = await connect(null);
  channel.readyState = 'closing';
  handlers['user-joined']();
  await Bun.sleep(10);
  channel.onopen?.();
  await Bun.sleep(10);
  expect(session.state.step).toBe('sending');
  expect(channel.count('end')).toBe(1);
});

test('the recipient is told when nobody is at the other end', async () => {
  const session = new ReceiveSession('room', () => {});
  await session.start();
  handlers['room-joined']({ participantCount: 1, senderPresent: false });
  expect(session.state).toMatchObject({ step: 'broken', reason: 'They closed their tab.' });
});

test('the recipient is asked for a code even if the room did not mention one', async () => {
  const session = new ReceiveSession('room', () => {});
  await session.start();
  expect(session.state.step).toBe('connecting');
  handlers.offer({ offer: {} });
  const incoming = new FakeChannel();
  latest.ondatachannel?.({ channel: incoming });
  incoming.says({ type: 'code-required' });
  expect(session.state.step).toBe('code');
});
