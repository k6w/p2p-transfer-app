import { Incoming, totalOf, type FileMeta, type Message } from '@/lib/transfer';
import { createRoom, getRoom, RoomGone } from './api';
import { Connection } from './webrtc';

const UNREACHABLE = 'Beam can’t be reached. Check your connection.';
const NO_ROUTE = 'These two networks won’t connect. Try the same Wi-Fi.';
const DAMAGED = 'Something went missing on the way.';
const MAX_WRONG_CODES = 5;
const JOIN_TIMEOUT = 10_000;

export interface SendState {
  step: 'link' | 'code' | 'sending' | 'done' | 'broken';
  received: number;
  reason?: string;
}

export class SendSession {
  state: SendState = { step: 'link', received: 0 };
  private connection: Connection | null = null;
  private wrongCodes = 0;
  private closed = false;
  private files: File[];
  private code: string | null;
  private onChange: (state: SendState) => void;

  constructor(files: File[], code: string | null, onChange: (state: SendState) => void) {
    this.files = files;
    this.code = code;
    this.onChange = onChange;
  }

  /** Opens a room and returns the link to share. */
  async start() {
    const { roomId, senderKey, shareUrl } = await createRoom().catch(error => {
      throw error instanceof TypeError ? new Error(UNREACHABLE) : error;
    });
    if (this.closed) return shareUrl;
    const { code } = this;
    let ready = () => {};
    const joined = new Promise<void>((resolve, reject) => {
      ready = resolve;
      setTimeout(() => reject(new Error(UNREACHABLE)), JOIN_TIMEOUT);
    });
    const connection = this.connection = new Connection(roomId, 'sender', {
      // The server learns whether there is a passcode. Names and sizes travel between the browsers.
      joined: () => { connection.describe({ hasPasscode: Boolean(code) }); ready(); },
      open: () => {
        if (this.isLocked) connection.send({ type: 'code-result', ok: false, locked: true });
        else if (code) {
          connection.send({ type: 'code-required' });
          this.set({ step: 'code', received: 0 });
        }
        else this.send();
      },
      message: message => this.message(message),
      closed: wasOpen => {
        if (this.state.step === 'done' || this.isLocked) return;
        if (!wasOpen) this.set({ step: 'broken', received: 0, reason: NO_ROUTE });
        else if (this.state.step === 'sending') this.set({ ...this.state, step: 'broken', reason: 'They left. The same link still works.' });
        else this.set({ step: 'link', received: 0 });
      },
      left: () => { if (this.state.step === 'code') this.set({ step: 'link', received: 0 }); },
      refused: () => { if (this.state.step !== 'done' && !connection.isOpen) this.set({ ...this.state, step: 'broken', reason: 'This link has expired.' }); },
    }, senderKey);
    // A link is only worth sharing once there is someone at this end of it.
    try { await joined; } catch (error) { this.close(); throw error; }
    return shareUrl;
  }

  close() {
    this.closed = true;
    this.connection?.close();
  }

  private get isLocked() { return this.wrongCodes >= MAX_WRONG_CODES; }

  private send() {
    if (this.state.step === 'sending') return;
    this.set({ step: 'sending', received: 0 });
    this.connection?.stream(this.files).catch(() => {
      this.set({ ...this.state, step: 'broken', reason: 'A file couldn’t be read. Was it moved or changed?' });
      this.close();
    });
  }

  private message(message: Message) {
    if (message.type === 'code' && this.state.step === 'code') {
      const ok = message.code === this.code;
      if (!ok) this.wrongCodes += 1;
      this.connection?.send({ type: 'code-result', ok, locked: this.isLocked });
      if (ok) this.send();
      else if (this.isLocked) this.set({ step: 'broken', received: 0, reason: 'Five wrong passcodes. Make a new link.' });
    } else if (message.type === 'progress' && this.state.step === 'sending') {
      this.set({ step: 'sending', received: message.received });
    } else if (message.type === 'received' && this.state.step === 'sending') {
      this.set({ step: 'done', received: totalOf(this.files) });
      this.close();
    } else if (message.type === 'failed' && this.state.step === 'sending') {
      this.set({ ...this.state, step: 'broken', reason: DAMAGED });
    }
  }

  private set(state: SendState) {
    if (this.closed && state.step !== 'broken') return;
    this.state = state;
    this.onChange(state);
  }
}

export interface ReceiveState {
  step: 'finding' | 'code' | 'connecting' | 'receiving' | 'done' | 'gone' | 'broken';
  files: FileMeta[];
  saved: File[];
  received: number;
  checking?: boolean;
  wrong?: boolean;
  reason?: string;
}

export class ReceiveSession {
  state: ReceiveState = { step: 'finding', files: [], saved: [], received: 0 };
  private connection: Connection | null = null;
  private pendingCode: string | null = null;
  private closed = false;
  private roomId: string;
  private onChange: (state: ReceiveState) => void;

  constructor(roomId: string, onChange: (state: ReceiveState) => void) {
    this.roomId = roomId;
    this.onChange = onChange;
  }

  async start() {
    try {
      const room = await getRoom(this.roomId);
      if (this.closed) return;
      this.set({ step: room.hasPasscode ? 'code' : 'connecting' });
    } catch (error) {
      return this.set(error instanceof RoomGone ? { step: 'gone' } : { step: 'broken', reason: UNREACHABLE });
    }
    let incoming: Incoming;
    const connection = this.connection = new Connection(this.roomId, 'recipient', {
      open: () => {
        incoming = new Incoming(message => connection.send(message), {
          files: files => this.set({ step: 'receiving', files, saved: [], received: 0, checking: false }),
          progress: received => this.set({ received }),
          file: file => this.set({ saved: [...this.state.saved, file] }),
          done: () => this.set({ step: 'done', received: totalOf(this.state.files) }),
          failed: () => this.fail(DAMAGED),
        });
        if (this.pendingCode) connection.send({ type: 'code', code: this.pendingCode });
        this.pendingCode = null;
      },
      message: message => {
        if (message.type === 'code-required') { if (this.state.step !== 'code') this.set({ step: 'code' }); return; }
        if (message.type !== 'code-result') return incoming.message(message);
        if (message.locked) this.fail('Too many wrong passcodes. Ask for a new link.');
        else if (!message.ok) this.set({ checking: false, wrong: true });
      },
      chunk: data => incoming.chunk(data),
      closed: wasOpen => this.fail(wasOpen ? 'They left before it finished.' : NO_ROUTE),
      left: () => this.fail('They closed their tab.'),
      refused: reason => { if (!connection.isOpen) this.fail(reason === 'room is full' ? 'Someone else has this link open.' : 'This link has expired.'); },
    });
  }

  enter(code: string) {
    this.set({ checking: true, wrong: false });
    if (this.connection?.isOpen) this.connection.send({ type: 'code', code });
    else this.pendingCode = code;
  }

  close() {
    this.closed = true;
    this.connection?.close();
  }

  private fail(reason: string) {
    if (this.state.step === 'done' || this.state.step === 'broken') return;
    this.set({ step: 'broken', reason, checking: false });
    this.close();
  }

  private set(change: Partial<ReceiveState>) {
    if (this.closed) return;
    this.state = { ...this.state, ...change };
    this.onChange(this.state);
  }
}
