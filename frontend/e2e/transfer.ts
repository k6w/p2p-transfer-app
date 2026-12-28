/* Real transfers between two browser pages, compared byte for byte.
   Needs Chromium once: `bunx playwright-core install chromium-headless-shell`.
   Set BEAM_URL to test a deployed Beam instead of a local one. */
import { chromium, type Browser, type Page } from 'playwright-core';

const API = 3901, WEB = 5901;
const live = process.env.BEAM_URL?.replace(/\/$/, '');
const url = live ?? `http://localhost:${WEB}`;
const api = live ?? `http://localhost:${API}`;
const root = `${import.meta.dir}/../..`;
const quiet = { stdout: 'ignore', stderr: 'inherit' } as const;
const servers = live ? [] : [
  Bun.spawn(['bun', 'src/server.js'], { cwd: `${root}/backend`, env: { ...process.env, PORT: `${API}`, FRONTEND_URL: url }, ...quiet }),
  Bun.spawn(['bun', 'x', 'vite', '--port', `${WEB}`, '--strictPort'], { cwd: `${root}/frontend`, env: { ...process.env, VITE_API_URL: `http://localhost:${API}` }, ...quiet }),
];

const random = (size: number) => { const data = Buffer.alloc(size); for (let i = 0; i < size; i += 65536) crypto.getRandomValues(data.subarray(i, i + 65536)); return data; };
const says = (page: Page, text: string, timeout = 20_000) => page.getByRole('heading', { name: text }).waitFor({ timeout });

async function until(check: () => Promise<unknown>) {
  for (let i = 0; i < 60; i++) { if (await check().catch(() => false)) return; await Bun.sleep(250); }
  throw new Error('servers did not start');
}

async function pages(browser: Browser) {
  const open = async () => (await browser.newContext({ acceptDownloads: true })).newPage();
  const [sender, recipient] = await Promise.all([open(), open()]);
  for (const page of [sender, recipient]) page.on('pageerror', error => { throw error; });
  return { sender, recipient };
}

async function share(sender: Page, files: { name: string; buffer: Buffer }[], passcode = false) {
  await sender.goto(url);
  await sender.locator('input[type=file]').setInputFiles(files.map(file => ({ ...file, mimeType: 'application/octet-stream' })));
  if (passcode) await sender.getByRole('button', { name: 'Add passcode' }).click();
  const code = passcode ? (await sender.locator('.code').innerText()).replace(/\D/g, '') : '';
  await sender.getByRole('button', { name: 'Create link' }).click();
  return { link: await sender.getByLabel('Link').inputValue(), code };
}

async function check(recipient: Page, files: { name: string; buffer: Buffer }[]) {
  await says(recipient, 'It’s yours.', 45_000);
  for (const file of files) {
    const [download] = await Promise.all([recipient.waitForEvent('download'), recipient.getByRole('button', { name: `Save ${file.name}`, exact: true }).click()]);
    const saved = Buffer.from(await Bun.file(await download.path()).arrayBuffer());
    if (download.suggestedFilename() !== file.name || !saved.equals(file.buffer)) throw new Error(`${file.name} arrived different`);
  }
}

const scenarios: Record<string, (browser: Browser) => Promise<void>> = {
  async 'one file'(browser) {
    const { sender, recipient } = await pages(browser), files = [{ name: 'one.bin', buffer: random(3_000_001) }];
    await recipient.goto((await share(sender, files)).link);
    await check(recipient, files);
    await says(sender, 'They have it.');
  },
  async 'several files, one empty, one over 100 MB'(browser) {
    const { sender, recipient } = await pages(browser);
    // Browser automation caps uploads at 50 MB, so the big file is made inside the page.
    await sender.goto(url);
    await sender.evaluate(() => {
      const big = new Uint8Array(120_000_000).map((_, i) => (i * 7 + (i >> 11)) & 255);
      const data = new DataTransfer();
      for (const file of [new File([big], 'big.bin'), new File([], 'empty.txt'), new File(['hello'], 'note.txt')]) data.items.add(file);
      dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
    });
    await sender.getByRole('button', { name: 'Create link' }).click();
    await recipient.goto(await sender.getByLabel('Link').inputValue());
    const big = Buffer.alloc(120_000_000);
    for (let i = 0; i < big.length; i++) big[i] = (i * 7 + (i >> 11)) & 255;
    await check(recipient, [{ name: 'big.bin', buffer: big }, { name: 'empty.txt', buffer: Buffer.alloc(0) }, { name: 'note.txt', buffer: Buffer.from('hello') }]);
    await says(sender, 'They have it.');
  },
  async 'passcode: wrong, then right'(browser) {
    const { sender, recipient } = await pages(browser), files = [{ name: 'a.bin', buffer: random(700_000) }, { name: 'b.bin', buffer: random(1_300_000) }];
    const { link, code } = await share(sender, files, true);
    const room = await (await fetch(link.replace(`${url}/receive`, `${api}/room`))).text();
    if (room.includes('a.bin')) throw new Error('the server knows a protected file name');
    await recipient.goto(link);
    await recipient.getByLabel('Six-digit passcode').fill(code === '000000' ? '111111' : '000000');
    await recipient.getByText('Wrong code. Try again.').waitFor();
    await recipient.getByLabel('Six-digit passcode').fill(code);
    await check(recipient, files);
    await says(sender, 'They have it.');
  },
  async 'recipient reloads and the same link still works'(browser) {
    const { sender, recipient } = await pages(browser), files = [{ name: 'again.bin', buffer: random(900_000) }];
    const { link } = await share(sender, files, true);
    const code = (await sender.locator('.code').innerText()).replace(/\D/g, '');
    await recipient.goto(link);
    await says(sender, 'They’re here.');
    await recipient.reload();
    await recipient.getByLabel('Six-digit passcode').fill(code);
    await check(recipient, files);
  },
  async 'sender leaves'(browser) {
    const { sender, recipient } = await pages(browser);
    const { link } = await share(sender, [{ name: 'x.bin', buffer: random(1000) }], true);
    await recipient.goto(link);
    await says(sender, 'They’re here.');
    await sender.context().close();
    await says(recipient, 'It broke.');
  },
  async 'dead link'(browser) {
    const { recipient } = await pages(browser);
    await recipient.goto(`${url}/receive/${crypto.randomUUID()}`);
    await says(recipient, 'Link’s gone.');
  },
};

let failed = 0;
// Headless pages cannot resolve the .local names Chromium hides local addresses behind.
const browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
try {
  await until(async () => (await fetch(`${api}/health`)).ok && (await fetch(url)).ok);
  await Promise.all(Object.entries(scenarios).map(async ([name, run]) => {
    try { await run(browser); console.log(`pass  ${name}`); }
    catch (error) { failed += 1; console.error(`FAIL  ${name}\n`, error); }
  }));
} finally {
  await browser.close();
  for (const server of servers) server.kill();
}
process.exit(failed ? 1 : 0);
