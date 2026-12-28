import { io, type Socket } from 'socket.io-client';
import { sendFiles, type Message } from '@/lib/transfer';

const SIGNALING_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';
const ICE_SERVERS = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];

export interface ConnectionEvents {
  /** Joined the room on the signaling server. */
  joined?(): void;
  open(channel: RTCDataChannel): void;
  message(message: Message): void;
  chunk?(data: ArrayBuffer): void;
  /** The peer connection ended. `wasOpen` is false when the two browsers never managed to connect. */
  closed(wasOpen: boolean): void;
  /** The other person left before the browsers were connected. */
  left(): void;
  refused(reason: string): void;
}

/** One room, one peer: signaling over Socket.IO, then a data channel straight to the other browser. */
export class Connection {
  private socket: Socket;
  private pc: RTCPeerConnection | null = null;
  private channel: RTCDataChannel | null = null;
  private candidates: RTCIceCandidateInit[] = [];
  private wasOpen = false;
  private someoneWaiting = false;
  private roomId: string;
  private role: 'sender' | 'recipient';
  private events: ConnectionEvents;

  /** `senderKey` comes with a new room and proves to the server which browser is the sender. */
  constructor(roomId: string, role: 'sender' | 'recipient', events: ConnectionEvents, senderKey?: string) {
    this.roomId = roomId;
    this.role = role;
    this.events = events;
    this.socket = io(SIGNALING_URL, { transports: ['websocket'], query: { room: roomId } });
    // Also runs after a dropped signaling connection. A recipient who is already connected has no need to rejoin.
    this.socket.on('connect', () => { if (role === 'sender' || !this.isOpen) this.socket.emit('join-room', roomId, senderKey); });
    this.socket.on('room-joined', ({ participantCount, senderPresent }) => {
      events.joined?.();
      if (role === 'recipient' && !senderPresent) events.left();
      if (role === 'sender' && participantCount > 1 && !this.isOpen) void this.offer();
    });
    this.socket.on('user-joined', () => {
      if (role !== 'sender') return;
      if (this.isOpen) this.someoneWaiting = true;
      else void this.offer();
    });
    this.socket.on('user-left', () => {
      this.someoneWaiting = false;
      if (this.isOpen) return;
      // A channel that is closing has not reported it yet.
      if (!this.replace()) events.left();
    });
    this.socket.on('offer', ({ offer }) => { if (role === 'recipient') void this.answer(offer); });
    this.socket.on('answer', ({ answer }) => { if (this.pc?.signalingState === 'have-local-offer') void this.accept(this.pc, answer); });
    this.socket.on('ice-candidate', ({ candidate }) => this.addCandidate(candidate));
    this.socket.on('error', (reason: string) => events.refused(reason));
  }

  get isOpen() { return this.channel?.readyState === 'open'; }

  describe(room: { hasPasscode: boolean }) { this.socket.emit('describe-room', { roomId: this.roomId, ...room }); }

  send(message: Message) { if (this.isOpen) this.channel!.send(JSON.stringify(message)); }

  /** Sends the files in the largest pieces both browsers accept, up to 64 KB. */
  async stream(files: File[]) {
    if (this.channel) await sendFiles(this.channel, files, Math.min(64 * 1024, this.pc?.sctp?.maxMessageSize || 16 * 1024));
  }

  close() {
    this.socket.disconnect();
    this.drop();
  }

  private create() {
    this.drop();
    const pc = this.pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    pc.onicecandidate = ({ candidate }) => { if (candidate) this.socket.emit('ice-candidate', { roomId: this.roomId, candidate }); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') this.ended(pc); };
    pc.ondatachannel = ({ channel }) => this.attach(pc, channel);
    return pc;
  }

  private attach(pc: RTCPeerConnection, channel: RTCDataChannel) {
    this.channel = channel;
    channel.binaryType = 'arraybuffer';
    const opened = () => {
      if (this.pc !== pc || this.wasOpen) return;
      this.wasOpen = true;
      this.events.open(channel);
    };
    channel.onopen = opened;
    channel.onclose = () => this.ended(pc);
    channel.onmessage = ({ data }) => {
      if (this.pc !== pc) return;
      if (typeof data === 'string') this.events.message(JSON.parse(data));
      else this.events.chunk?.(data);
    };
    if (channel.readyState === 'open') opened();
  }

  private ended(pc: RTCPeerConnection) {
    if (this.pc !== pc) return;
    const { wasOpen } = this;
    this.drop();
    this.events.closed(wasOpen);
    if (this.role === 'sender' && this.someoneWaiting) void this.offer();
  }

  private drop() {
    const { pc } = this;
    this.pc = this.channel = null;
    this.candidates = [];
    this.wasOpen = false;
    pc?.close();
  }

  /** Drops the current connection, reporting it as closed if it had been open. */
  private replace() {
    const { wasOpen } = this;
    this.drop();
    if (wasOpen) this.events.closed(true);
    return wasOpen;
  }

  private async offer() {
    this.someoneWaiting = false;
    this.replace();
    const pc = this.create();
    // Ordered and fully reliable: a file with a missing piece is worse than a slow one.
    this.attach(pc, pc.createDataChannel('files', { ordered: true }));
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (this.pc === pc) this.socket.emit('offer', { roomId: this.roomId, offer });
    } catch { this.ended(pc); }
  }

  private async answer(offer: RTCSessionDescriptionInit) {
    const pc = this.create();
    await this.accept(pc, offer);
    if (this.pc !== pc) return;
    try {
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (this.pc === pc) this.socket.emit('answer', { roomId: this.roomId, answer });
    } catch { this.ended(pc); }
  }

  private async accept(pc: RTCPeerConnection, description: RTCSessionDescriptionInit) {
    try { await pc.setRemoteDescription(description); } catch { return this.ended(pc); }
    if (this.pc !== pc) return;
    for (const candidate of this.candidates.splice(0)) this.addCandidate(candidate);
  }

  private addCandidate(candidate: RTCIceCandidateInit) {
    if (!this.pc) return;
    // Candidates can overtake the description they belong to; keep them until it is set.
    if (!this.pc.remoteDescription) this.candidates.push(candidate);
    else this.pc.addIceCandidate(candidate).catch(() => { /* one unusable route is not a failure */ });
  }
}
