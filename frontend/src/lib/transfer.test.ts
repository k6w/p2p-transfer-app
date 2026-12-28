import { describe, expect, test } from 'bun:test';
import { currentFile, formatSize, share } from './format';
import { Incoming, sendFiles, type Channel, type FileMeta, type Message } from './transfer';

const bytes = (size: number) => Uint8Array.from({ length: size }, (_, i) => (i * 31 + (i >> 8)) % 256);

/** Joins a sender to a recipient; `lose` drops matching binary chunks. */
async function transfer(files: File[], lose: (index: number) => boolean = () => false, sent?: (data: string) => void) {
  const saved: File[] = [], replies: Message[] = [], progress: number[] = [];
  let listed: FileMeta[] = [], done = 0, failed = 0, chunks = 0;
  const incoming = new Incoming(message => replies.push(message), {
    files: value => { listed = value; }, progress: value => progress.push(value), file: file => saved.push(file),
    done: () => { done += 1; }, failed: () => { failed += 1; },
  });
  const channel: Channel = {
    readyState: 'open', bufferedAmount: 0, bufferedAmountLowThreshold: 0, addEventListener() {}, removeEventListener() {},
    send: data => { if (typeof data === 'string') { sent?.(data); incoming.message(JSON.parse(data)); } else if (!lose(chunks++)) incoming.chunk(data); },
  };
  await sendFiles(channel, files, 1000);
  return { saved, replies, progress, listed, done, failed };
}

describe('transfer', () => {
  test('several files, including an empty one, arrive byte for byte', async () => {
    const files = [new File([bytes(2_500_123)], 'a.bin', { type: 'application/x-a' }), new File([], 'empty.txt'), new File([bytes(999)], 'b.bin')];
    const result = await transfer(files);
    expect(result.listed.map(file => file.name)).toEqual(['a.bin', 'empty.txt', 'b.bin']);
    expect(result.saved.map(file => file.size)).toEqual([2_500_123, 0, 999]);
    for (const [i, file] of files.entries()) expect(await result.saved[i].bytes()).toEqual(await file.bytes());
    expect(result.progress.at(-1)).toBe(2_501_122);
    expect(result.replies.at(-1)).toEqual({ type: 'received' });
    expect([result.done, result.failed]).toEqual([1, 0]);
  });

  test('a very long list is split into messages browsers accept', async () => {
    const sizes: number[] = [];
    const files = Array.from({ length: 1001 }, (_, i) => new File([], `${i}-${'x'.repeat(200)}`));
    const { listed, done } = await transfer(files, undefined, data => sizes.push(data.length));
    expect(listed.length).toBe(1001);
    expect(done).toBe(1);
    expect(Math.max(...sizes)).toBeLessThan(200_000);
  });

  test('a missing piece fails the transfer instead of saving a damaged file', async () => {
    const result = await transfer([new File([bytes(5000)], 'a.bin')], index => index === 2);
    expect(result.saved).toEqual([]);
    expect(result.replies.at(-1)).toEqual({ type: 'failed' });
    expect([result.done, result.failed]).toEqual([0, 1]);
  });
});

describe('format', () => {
  test('progress never claims to be full before arrival is confirmed', () => {
    expect(share(50, 100)).toBe(.5);
    expect(share(100, 100)).toBe(.99);
    expect(share(0, 0)).toBe(0);
  });
  test('names the file being moved', () => {
    const files = [{ size: 10 }, { size: 0 }, { size: 5 }];
    expect(currentFile(files, 9)).toBe(files[0]);
    expect(currentFile(files, 10)).toBe(files[2]);
    expect(currentFile(files, 15)).toBe(files[2]);
  });
  test('sizes', () => {
    expect([0, 999, 1000, 7_690_000, 327_200_000].map(formatSize)).toEqual(['0 B', '999 B', '1 KB', '7.7 MB', '327 MB']);
  });
});
