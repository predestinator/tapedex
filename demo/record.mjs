// Records each demo scene from the live app with Playwright. Usage: node record.mjs [scene...]
import { chromium } from '/workspace/ships/xlayer-tapeout/demo-tools/node_modules/playwright-core/index.mjs';
import fs from 'node:fs';
const W = new URL('./work/', import.meta.url).pathname;
const D = JSON.parse(fs.readFileSync(W + 'durations.json', 'utf8'));
const U = 'https://tapedex.surge.sh/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });

async function scene(name, fn) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir: W + 'raw-' + name, size: { width: 1280, height: 800 } } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log(name, 'pageerror:', e.message));
  const t0 = Date.now();
  const until = async (sec) => { const ms = sec * 1000 - (Date.now() - t0); if (ms > 0) await p.waitForTimeout(ms); };
  const cap = (t) => p.evaluate((t) => {
    let d = document.getElementById('cap');
    if (!d) { d = document.createElement('div'); d.id = 'cap'; d.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);max-width:1060px;background:rgba(8,10,14,.93);color:#fff;border:1px solid #2f3a46;border-radius:12px;padding:11px 18px;font:500 19px/1.4 system-ui,sans-serif;z-index:99;text-align:center'; document.body.appendChild(d); }
    d.textContent = t; d.style.display = t ? 'block' : 'none';
  }, t);
  const scroll = (y) => p.evaluate((y) => window.scrollTo({ top: y, behavior: 'smooth' }), y);
  const lead = Date.now();
  await fn(p, { until, cap, scroll });
  await until(D[name] + 0.9);
  const v = p.video();
  await ctx.close();
  fs.renameSync(await v.path(), W + name + '.webm');
  fs.rmSync(W + 'raw-' + name, { recursive: true, force: true });
  console.log(name, ((Date.now() - lead) / 1000).toFixed(1) + 's');
}

const S = {
  s0: async (p) => { await p.goto('file://' + W + 'card.html?k=s0'); },
  s1: async (p, { until, cap, scroll }) => {
    await p.goto(U + '#/'); await p.waitForSelector('.card');
    await cap('TapeOut sites live byte for byte in SiteRegistry on X Layer. Nobody keeps a list of them.');
    await until(5); await cap('Is a site intact? Is its name paid for? Was it rewritten since you last looked?');
    await scroll(300); await until(10); await scroll(0);
  },
  s2: async (p, { until, cap, scroll }) => {
    await p.goto(U + '#/'); await p.waitForSelector('.card');
    await cap('495 processors, 12,279 circuits scanned. 122 containers hold a website.');
    await until(6); await cap('Every file hashed and compared with its on-chain SHA-256. OKX and dRPC must agree on each read.');
    await until(12); await cap('Search and filter: verified, 100% on-chain, sites that publish TapeAPI or TapeRelay services');
    await p.click('#q'); await p.keyboard.type('market', { delay: 90 }); await until(17);
    await p.fill('#q', ''); await p.check('#pure'); await until(21);
    await p.uncheck('#pure'); await p.check('#services'); await until(25);
    await p.uncheck('#services'); await scroll(250);
  },
  s3: async (p, { until, cap, scroll }) => {
    await p.goto(U + '#/site/10.2.101'); await p.waitForSelector('table'); await p.waitForTimeout(600);
    await cap('Report per site: container, processor, holder, activation, off-chain hosts, manifest hash');
    await until(5); await scroll(560); await cap('An embeddable badge, and a manifest hash that pins this exact version');
    await until(9.5); await scroll(1250); await cap('Every file with its on-chain SHA-256 and check result');
  },
  s4: async (p, { until, cap, scroll }) => {
    await p.goto(U + '#/site/1413.2.265'); await p.waitForSelector('table'); await p.waitForTimeout(500);
    await cap('Found in the first crawl: 4 sites with unfinished uploads');
    await until(4); await scroll(1250); await cap('Declared hash is for a bigger file than the whole 24,000-byte chunks stored. Shells refuse it.');
  },
  s5: async (p, { until, cap }) => {
    await p.goto(U + '#/check'); await p.waitForSelector('#in');
    await cap('Live check, entirely in your browser: TapeKit kernel resolves, both operators serve, SHA-256 runs locally');
    await p.click('#in'); await p.keyboard.type('10.2.101.tape', { delay: 80 }); await p.click('#go');
    await p.waitForSelector('#res .kv', { timeout: 90000 }); await p.waitForTimeout(500);
    await cap('Same files as the last TapeDex snapshot, all 47 verified');
  },
  s6: async (p, { until, cap }) => {
    await p.goto(U + '#/changes'); await p.waitForTimeout(1200);
    await cap('Holders can rewrite files any time. TapeDex records each change, with an RSS feed per site.');
  },
  s7: async (p, { cap }) => {
    await p.goto('file://' + W + 'term.html'); await p.waitForTimeout(300);
    await cap('CLI for wallets, bots and CI: pin a manifest hash, exit code 2 if the site changed');
    await p.evaluate(() => window.play());
  },
  s8: async (p) => { await p.goto('file://' + W + 'card.html?k=s8'); },
  s9: async (p) => { await p.goto('file://' + W + 'card.html?k=s9'); },
};
const which = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(S);
for (const k of which) await scene(k, S[k]);
await b.close();
