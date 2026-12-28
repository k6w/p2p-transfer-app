/* The signaling server for Cloudflare Workers: the same rooms and events as server.js, with one Durable Object per
   room. It speaks the WebSocket part of the Socket.IO protocol, so the app uses the same client for both. */
import { DurableObject } from 'cloudflare:workers';

const DEFAULT_MAX_RECEIVERS = 1;
const ABSOLUTE_MAX_RECEIVERS = 50;
const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
const EMPTY_ROOM_CLEANUP_MS = 5 * 60 * 1000;
const PING_INTERVAL_MS = 25 * 1000;
const PING_TIMEOUT_MS = 20 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const fail = (status, error) => Response.json({ error }, { status });

export default {
  async fetch(request, env) {
    const { pathname, searchParams, origin } = new URL(request.url);
    // Browsers only allow parts of the app, such as copying the link, over HTTPS.
    if (request.headers.get('X-Forwarded-Proto') === 'http' && ['GET', 'HEAD'].includes(request.method) && !request.headers.has('Upgrade')) {
      return Response.redirect(request.url.replace(/^http:/, 'https:'), 301);
    }
    if (pathname === '/' || pathname.startsWith('/receive/')) return env.ASSETS.fetch(request);

    const roomOf = id => env.ROOMS.get(env.ROOMS.idFromName(id.toLowerCase()));

    if (pathname === '/health') return Response.json({ status: 'ok', timestamp: new Date().toISOString() });

    if (pathname === '/create-room' && request.method === 'POST') {
      const { success } = await env.CREATE_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'local' });
      if (!success) return fail(429, 'Too many requests');
      const wanted = (await request.json().catch(() => null))?.maxReceivers;
      const maxReceivers = typeof wanted === 'number' ? Math.max(1, Math.min(Math.floor(wanted), ABSOLUTE_MAX_RECEIVERS)) : DEFAULT_MAX_RECEIVERS;
      const roomId = crypto.randomUUID();
      // Only the browser that made the room knows this. It is what makes a socket the sender.
      const senderKey = crypto.randomUUID();
      await roomOf(roomId).open({ id: roomId, senderKey, maxReceivers });
      return Response.json({ roomId, senderKey, shareUrl: `${origin}/receive/${roomId}`, maxReceivers });
    }

    if (pathname.startsWith('/room/') && request.method === 'GET') {
      const roomId = pathname.slice('/room/'.length);
      if (!UUID.test(roomId)) return fail(400, 'Invalid room ID format');
      const info = await roomOf(roomId).info();
      return info ? Response.json(info) : fail(404, 'Room not found');
    }

    if (pathname === '/socket.io/') {
      const roomId = searchParams.get('room') ?? '';
      if (request.headers.get('Upgrade') !== 'websocket') return fail(426, 'WebSocket only');
      if (!UUID.test(roomId)) return fail(400, 'Invalid room ID format');
      return roomOf(roomId).fetch(request);
    }

    return fail(404, 'Not found');
  },
};

/* Each socket's attachment holds { id, joined, seen }; everything else about the room is in storage, so the object can
   be evicted between messages. */
export class Room extends DurableObject {
  get room() { return this.ctx.storage.kv.get('room'); }
  set room(room) { this.ctx.storage.kv.put('room', room); }

  async open(room) {
    const now = Date.now();
    this.room = { ...room, senderId: null, hasPasscode: false, createdAt: now, emptySince: now };
    await this.ctx.storage.setAlarm(now + EMPTY_ROOM_CLEANUP_MS);
  }

  info() {
    const { room } = this;
    return room ? { roomId: room.id, participantCount: this.joined().length, maxReceivers: room.maxReceivers, hasPasscode: room.hasPasscode } : null;
  }

  async fetch() {
    const { 0: client, 1: server } = new WebSocketPair();
    const id = crypto.randomUUID();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ id, joined: false, seen: Date.now() });
    server.send(`0${JSON.stringify({ sid: id, upgrades: [], pingInterval: PING_INTERVAL_MS, pingTimeout: PING_TIMEOUT_MS, maxPayload: 1e6 })}`);
    const next = Date.now() + PING_INTERVAL_MS, alarm = await this.ctx.storage.getAlarm();
    if (!alarm || alarm > next) await this.ctx.storage.setAlarm(next);
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, data) {
    if (typeof data !== 'string') return;
    ws.serializeAttachment({ ...ws.deserializeAttachment(), seen: Date.now() });
    if (data.startsWith('40')) return ws.send(`40${JSON.stringify({ sid: ws.deserializeAttachment().id })}`);
    if (data.startsWith('41')) return this.leave(ws);
    if (!data.startsWith('42[')) return;
    let event;
    try { event = JSON.parse(data.slice(2)); } catch { return; }
    const [name, ...args] = event;
    if (name === 'join-room') this.join(ws, ...args);
    else this.relay(ws, name, args[0]);
  }

  webSocketClose(ws) { this.leave(ws); }
  webSocketError(ws) { this.leave(ws); }

  /** Pings everyone, drops whoever stopped answering, and removes the room once it is old or has stayed empty. */
  async alarm() {
    const now = Date.now();
    this.dropSilent();
    for (const ws of this.ctx.getWebSockets()) this.send(ws, '2');
    // A deploy ends every socket without reporting it.
    if (this.room && !this.room.emptySince && !this.joined().length) this.room = { ...this.room, emptySince: now };
    const { room } = this, connected = this.ctx.getWebSockets().some(ws => ws.readyState === WebSocket.OPEN);
    const expired = room && (now - room.createdAt >= ROOM_TTL_MS || (room.emptySince && now - room.emptySince >= EMPTY_ROOM_CLEANUP_MS));
    if (expired) {
      await this.ctx.storage.deleteAll();
      for (const ws of this.ctx.getWebSockets()) this.drop(ws);
    } else if (connected) await this.ctx.storage.setAlarm(now + PING_INTERVAL_MS);
    else if (room) await this.ctx.storage.setAlarm((room.emptySince ?? now) + EMPTY_ROOM_CLEANUP_MS);
  }

  join(ws, roomId, senderKey) {
    this.dropSilent();
    const { room } = this, me = ws.deserializeAttachment();
    if (typeof roomId !== 'string' || !UUID.test(roomId)) return this.emit(ws, 'error', 'invalid room id');
    if (roomId.toLowerCase() !== room?.id) return this.emit(ws, 'error', 'room not found');

    const isSender = senderKey === room.senderKey;
    if (isSender) {
      // A sender who reconnects replaces their old socket, which may not have timed out yet.
      for (const old of this.joined(ws)) {
        const info = old.deserializeAttachment();
        if (info.id === room.senderId) old.serializeAttachment({ ...info, joined: false });
      }
      room.senderId = me.id;
    }
    const others = this.joined(ws);
    if (!isSender && !me.joined && others.filter(other => other.deserializeAttachment().id !== room.senderId).length >= room.maxReceivers) {
      return this.emit(ws, 'error', 'room is full');
    }

    ws.serializeAttachment({ ...me, joined: true });
    this.room = { ...room, emptySince: null };
    const participantCount = others.length + 1;
    for (const other of others) this.emit(other, 'user-joined', { userId: me.id, participantCount });
    this.emit(ws, 'room-joined', {
      roomId: room.id,
      participantCount,
      senderPresent: this.joined().some(other => other.deserializeAttachment().id === room.senderId),
      maxReceivers: room.maxReceivers,
    });
  }

  /** Passes a message on only from a socket that has joined, in the role the event belongs to. */
  relay(ws, name, payload) {
    const { room } = this, me = ws.deserializeAttachment();
    if (!room || !me.joined || typeof payload?.roomId !== 'string' || payload.roomId.toLowerCase() !== room.id) return;
    const isSender = me.id === room.senderId;
    if (name === 'describe-room') {
      if (isSender) this.room = { ...room, hasPasscode: payload.hasPasscode === true };
      return;
    }
    const field = { offer: isSender && 'offer', answer: !isSender && 'answer', 'ice-candidate': 'candidate' }[name];
    if (!field || !payload[field]) return;
    for (const other of this.joined(ws)) this.emit(other, name, { [field]: payload[field], senderId: me.id });
  }

  leave(ws) {
    const me = ws.deserializeAttachment();
    if (!me.joined) return;
    ws.serializeAttachment({ ...me, joined: false });
    const { room } = this, others = this.joined(ws);
    for (const other of others) this.emit(other, 'user-left', { userId: me.id, participantCount: others.length });
    if (room && !others.length) this.room = { ...room, emptySince: Date.now() };
  }

  /** Someone whose network died may come back before their old socket is reported closed. */
  dropSilent() {
    const oldest = Date.now() - PING_INTERVAL_MS - PING_TIMEOUT_MS;
    for (const ws of this.ctx.getWebSockets()) if (ws.deserializeAttachment().seen < oldest) this.drop(ws);
  }

  drop(ws) {
    this.leave(ws);
    try { ws.close(1001, 'gone'); } catch { /* already closed */ }
  }

  joined(except) { return this.ctx.getWebSockets().filter(ws => ws !== except && ws.deserializeAttachment().joined); }
  emit(ws, ...event) { this.send(ws, `42${JSON.stringify(event)}`); }
  send(ws, text) { try { ws.send(text); } catch { /* it is closing, and will be reported as gone */ } }
}
