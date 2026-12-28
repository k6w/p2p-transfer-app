/* Films a real transfer from both ends: `bun e2e/film.ts <folder>` writes numbered frames and an ffmpeg list. */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';

const out = process.argv[2];
mkdirSync(out, { recursive: true });
const API = 3903, WEB = 5903, url = `http://localhost:${WEB}`, root = `${import.meta.dir}/../..`;
const servers = [
  Bun.spawn(['bun', 'src/server.js'], { cwd: `${root}/backend`, env: { ...process.env, PORT: `${API}`, FRONTEND_URL: url } }),
  Bun.spawn(['bun', 'x', 'vite', '--port', `${WEB}`, '--strictPort'], { cwd: `${root}/frontend`, env: { ...process.env, VITE_API_URL: `http://localhost:${API}` }, stdout: 'ignore' }),
];
const browser = await chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
for (let i = 0; i < 40 && !(await fetch(url).catch(() => null)); i++) await Bun.sleep(250);
const open = async () => (await browser.newContext({ viewport: { width: 960, height: 640 } })).newPage();
const [you, them] = await Promise.all([open(), open()]);
const films = [you, them].map((page, index) => ({ page, name: ['you', 'them'][index] }));

let rolling = true, count = 0;
const times: number[] = [];
const roll = async () => {
  while (rolling) {
    times.push(performance.now());
    const id = String(count++).padStart(4, '0');
    await Promise.all(films.map(({ page, name }) => page.screenshot({ path: `${out}/${name}-${id}.jpg`, type: 'jpeg', quality: 92 })));
  }
};
const says = (page: Page, text: string) => page.getByRole('heading', { name: text }).waitFor({ timeout: 45_000 });

await Promise.all([you.goto(url), them.setContent('<body style="background:#000">')]);
await Bun.sleep(900);
const filming = roll();
await Bun.sleep(1300);
await you.evaluate(() => {
  const data = new DataTransfer();
  for (const [name, size] of [['Lisbon, last night.mov', 84e6], ['Contact sheet.pdf', 9e6], ['Stems.zip', 31e6]] as const) data.items.add(new File([new Uint8Array(size)], name));
  dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
});
await Bun.sleep(1700);
await you.getByRole('button', { name: 'Create link' }).click();
const link = await you.getByLabel('Link').inputValue();
await Bun.sleep(1500);
await them.goto(link);
await Promise.all([says(you, 'They have it.'), says(them, 'It’s yours.')]);
await Bun.sleep(2600);
rolling = false;
await filming;
for (const { name } of films) {
  await Bun.write(`${out}/${name}.txt`, times.map((at, i) => `file '${name}-${String(i).padStart(4, '0')}.jpg'\nduration ${(((times[i + 1] ?? at + 80) - at) / 1000).toFixed(4)}`).join('\n'));
}
console.log(`${count} frames, ${((times.at(-1)! - times[0]) / 1000).toFixed(1)} s`);
await browser.close();
for (const server of servers) server.kill();
