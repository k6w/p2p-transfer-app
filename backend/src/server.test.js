import { afterAll, beforeAll, expect, test } from 'bun:test';
import { io } from 'socket.io-client';

// Point SIGNALING_URL at a running worker.js to hold it to the same tests.
const url = process.env.SIGNALING_URL || 'http://localhost:3921';
const sockets = [];
let server;
beforeAll(async () => {
  if (!process.env.SIGNALING_URL) server = Bun.spawn(['bun', `${import.meta.dir}/server.js`], { env: { ...process.env, PORT: '3921' }, stdout: 'ignore', stderr: 'ignore' });
  for (let i = 0; i < 40 && !(await fetch(`${url}/health`).catch(() => null)); i++) await Bun.sleep(50);
});
afterAll(() => { sockets.forEach(socket => socket.disconnect()); server?.kill(); });

const connect = room => { const socket = io(url, { transports: ['websocket'], forceNew: true, query: { room } }); sockets.push(socket); return socket; };
const next = (socket, event) => new Promise(resolve => socket.once(event, resolve));
async function join(room, key) {
  const socket = connect(room);
  socket.emit('join-room', room, key);
  return { socket, info: await Promise.race([next(socket, 'room-joined'), next(socket, 'error')]) };
}
const create = async () => (await fetch(`${url}/create-room`, { method: 'POST' })).json();
const heard = (socket, event) => { const got = []; socket.on(event, data => got.push(data)); return got; };

test('only the sender can offer or describe files; outsiders cannot reach the room', async () => {
  const { roomId, senderKey } = await create();
  const sender = await join(roomId, senderKey), recipient = await join(roomId);
  const offers = heard(recipient.socket, 'offer'), answers = heard(sender.socket, 'answer');
  const outsider = connect(roomId);
  await next(outsider, 'connect');
  outsider.emit('offer', { roomId, offer: 'evil' });
  outsider.emit('answer', { roomId, answer: 'evil' });
  recipient.socket.emit('describe-room', { roomId, hasPasscode: false });
  sender.socket.emit('describe-room', { roomId, hasPasscode: true });
  outsider.emit('describe-room', { roomId, hasPasscode: false });
  sender.socket.emit('offer', { roomId, offer: 'good' });
  recipient.socket.emit('answer', { roomId, answer: 'good' });
  await Bun.sleep(100);
  expect(offers.map(({ offer }) => offer)).toEqual(['good']);
  expect(answers.map(({ answer }) => answer)).toEqual(['good']);
  expect((await (await fetch(`${url}/room/${roomId}`)).json()).hasPasscode).toBe(true);
});

test('a second recipient is refused, a reconnecting sender is not, and the key stays private', async () => {
  const { roomId, senderKey } = await create();
  await join(roomId, senderKey);
  expect((await join(roomId)).info.senderPresent).toBe(true);
  expect((await join(roomId)).info).toBe('room is full');
  expect((await join(roomId, senderKey)).info.participantCount).toBe(2);
  expect(await (await fetch(`${url}/room/${roomId}`)).text()).not.toContain(senderKey);
});

test('malformed messages do not take the server down', async () => {
  const { roomId, senderKey } = await create();
  const { socket } = await join(roomId, senderKey);
  for (const event of ['offer', 'answer', 'ice-candidate', 'describe-room', 'join-room']) {
    socket.emit(event);
    socket.emit(event, null);
  }
  const hostile = { toString: 1, valueOf: 1 };
  socket.emit('describe-room', { roomId, hasPasscode: hostile });
  socket.emit('offer', { roomId: hostile, offer: hostile });
  socket.emit('join-room', hostile, hostile);
  await Bun.sleep(100);
  expect((await fetch(`${url}/health`)).ok).toBe(true);
});
