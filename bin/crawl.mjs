#!/usr/bin/env node
import { crawl } from '../src/crawl.js';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const out = arg('--out', new URL('../web/data', import.meta.url).pathname);
const idx = await crawl({ outDir: out, baseUrl: arg('--base', 'https://tapedex.surge.sh'), budgetBytes: Number(arg('--budget', 'Infinity')) });
console.log(JSON.stringify(idx.stats, null, 1));
