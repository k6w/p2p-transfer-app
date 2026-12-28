/* The file protocol, independent of WebRTC: anything shaped like a data channel can carry it. */

export interface FileMeta { name: string; size: number; type: string }

export type Message =
  | { type: 'code'; code: string }
  | { type: 'code-result'; ok: boolean; locked?: boolean }
  | { type: 'code-required' }
  | { type: 'files'; files: FileMeta[]; more: boolean }
  | { type: 'file'; index: number }
  | { type: 'file-end' }
  | { type: 'end' }
  | { type: 'progress'; received: number }
  | { type: 'received' }
  | { type: 'failed' };

export type Channel = Pick<RTCDataChannel, 'readyState' | 'bufferedAmount' | 'bufferedAmountLowThreshold' | 'addEventListener' | 'removeEventListener'> & {
  send(data: string | ArrayBuffer): void;
};

/* Files listed per message, so a long list stays under the 256 KB browsers accept. */
const LISTED = 200;
const CHUNK = 64 * 1024;
const BLOCK = 1024 * 1024;
const MAX_BUFFERED = 8 * 1024 * 1024;
/* Chunks are folded into a Blob at this size, so the browser can move big files out of memory. */
const FOLD = 32 * 1024 * 1024;

export const metaOf = ({ name, size, type }: File): FileMeta => ({ name, size, type });
export const totalOf = (files: { size: number }[]) => files.reduce((sum, file) => sum + file.size, 0);
export const post = (channel: Channel, message: Message) => channel.send(JSON.stringify(message));

function drained(channel: Channel) {
  if (channel.bufferedAmount <= MAX_BUFFERED) return Promise.resolve();
  return new Promise<void>(resolve => {
    channel.bufferedAmountLowThreshold = MAX_BUFFERED / 2;
    const done = () => {
      channel.removeEventListener('bufferedamountlow', done);
      channel.removeEventListener('close', done);
      resolve();
    };
    channel.addEventListener('bufferedamountlow', done);
    channel.addEventListener('close', done);
  });
}

/** Sends every file in order. Resolves once queued; the recipient's `received` message is the proof of arrival. */
export async function sendFiles(channel: Channel, files: File[], chunk = CHUNK) {
  for (let at = 0; at < files.length; at += LISTED) {
    post(channel, { type: 'files', files: files.slice(at, at + LISTED).map(metaOf), more: at + LISTED < files.length });
  }
  for (const [index, file] of files.entries()) {
    post(channel, { type: 'file', index });
    for (let offset = 0; offset < file.size; offset += BLOCK) {
      const block = await file.slice(offset, offset + BLOCK).arrayBuffer();
      for (let at = 0; at < block.byteLength; at += chunk) {
        await drained(channel);
        if (channel.readyState !== 'open') return;
        channel.send(block.slice(at, at + chunk));
      }
    }
    if (channel.readyState !== 'open') return;
    post(channel, { type: 'file-end' });
  }
  post(channel, { type: 'end' });
}

export interface IncomingEvents {
  files(files: FileMeta[]): void;
  progress(received: number): void;
  file(file: File): void;
  done(): void;
  failed(): void;
}

/** Rebuilds files from the channel, and only calls a file received when every byte is there. */
export class Incoming {
  private files: FileMeta[] = [];
  private index = -1;
  private parts: BlobPart[] = [];
  private loose = 0;
  private size = 0;
  private complete = 0;
  private received = 0;
  private reported = 0;
  private stopped = false;
  private reply: (message: Message) => void;
  private events: IncomingEvents;

  constructor(reply: (message: Message) => void, events: IncomingEvents) {
    this.reply = reply;
    this.events = events;
  }

  chunk(data: ArrayBuffer) {
    if (this.stopped) return;
    this.parts.push(data);
    this.size += data.byteLength;
    this.loose += data.byteLength;
    this.received += data.byteLength;
    if (this.loose >= FOLD) {
      this.parts = [new Blob(this.parts)];
      this.loose = 0;
    }
    const total = totalOf(this.files);
    if (this.received - this.reported >= Math.max(CHUNK, total / 200) || this.received === total) {
      this.reported = this.received;
      this.reply({ type: 'progress', received: this.received });
      this.events.progress(this.received);
    }
  }

  message(message: Message) {
    if (this.stopped) return;
    if (message.type === 'files') {
      this.files.push(...message.files);
      if (!message.more) this.events.files(this.files);
    } else if (message.type === 'file') {
      this.index = message.index;
      this.parts = [];
      this.loose = this.size = 0;
    } else if (message.type === 'file-end') {
      const meta = this.files[this.index];
      if (!meta || this.size !== meta.size) return this.fail();
      this.complete += 1;
      this.events.file(new File(this.parts, meta.name, { type: meta.type }));
      this.parts = [];
    } else if (message.type === 'end') {
      if (this.complete !== this.files.length) return this.fail();
      this.stopped = true;
      this.reply({ type: 'received' });
      this.events.done();
    }
  }

  private fail() {
    this.stopped = true;
    this.parts = [];
    this.reply({ type: 'failed' });
    this.events.failed();
  }
}
