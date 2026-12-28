/* Screenshots of every state: `bun e2e/shots.ts <folder> [name...]`. The name `social` redraws the link preview and icon. */
import { chromium } from 'playwright-core';

const [out, ...only] = process.argv.slice(2);
const port = 5902;
const server = Bun.spawn(['bun', 'x', 'vite', '--port', `${port}`, '--strictPort'], { cwd: `${import.meta.dir}/..`, stdout: 'ignore', stderr: 'inherit' });
const states: Record<string, string> = {
  empty: '/', ready: '/?state=ready', many: '/?state=many', link: '/?state=link', code: '/?state=code', sending: '/?state=sending', done: '/?state=done', broken: '/?state=broken',
  ...Object.fromEntries(['finding', 'code', 'wrong', 'connecting', 'receiving', 'done', 'gone', 'broken'].map(state => [`their-${state}`, `/receive/demo?state=${state}`])),
  missing: '/nowhere',
};
const sizes = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
const browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'], args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
for (let i = 0; i < 40 && !(await fetch(`http://localhost:${port}`).catch(() => null)); i++) await Bun.sleep(250);
for (const [size, viewport] of Object.entries(sizes)) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: size === 'phone' ? 2 : 1, hasTouch: size === 'phone' });
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) console.log(size, message.text()); });
  for (const [name, path] of Object.entries(states)) {
    if (only.length && !only.includes(name)) continue;
    await page.goto(`http://localhost:${port}${path}`);
    await page.waitForTimeout(1600);
    await page.screenshot({ path: `${out}/${size}-${name}.png` });
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    if (wide) console.log(`${size} ${name}: scrolls sideways`);
  }
}
if (only.includes('social')) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.goto(`http://localhost:${port}/?state=done`);
  await page.addStyleTag({ content: '.below,header a:not(.logo){display:none!important}.logo{font-size:44px!important}header{height:120px!important;padding:0 48px!important}.stage{--pad:48px!important}' });
  await page.evaluate(() => {
    document.querySelector<HTMLElement>('.stage')!.style.setProperty('--chars', '16');
    for (const element of document.querySelectorAll('h1,.floor')) element.textContent = 'Straight across.';
  });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${import.meta.dir}/../public/og.png` });
  await page.setViewportSize({ width: 180, height: 180 });
  await page.goto('about:blank');
  await page.setContent(`<body style="margin:0;background:#000"><img src="http://localhost:${port}/icon.svg" width="180" height="180">`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${import.meta.dir}/../public/apple-touch-icon.png` });
}
await browser.close();
server.kill();
