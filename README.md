# TapeDex

Find, check and watch the on-chain websites on X Layer.

Live: https://tapedex.surge.sh

TapeOut sites live byte for byte in SiteRegistry on X Layer, under the container of a circuit NFT. There is no list of them anywhere. You need a name like `10.2.101.tape` before you can open one, and once you have it you have no quick way to tell whether every file is intact, whether the name is paid for, whether the page pulls scripts from an off-chain server, or whether the holder rewrote it since you last looked.

TapeDex answers those questions for every site on the chain.

It walks all 495 TapeOut processors and 12,279 circuits on X Layer, finds the 122 containers that hold files, and lists each site with its title, description, processor name, size, last write and activation state. Search and filters run in the browser.

Every file (4,989 files and 212 MB in the first crawl) is read through `read` or `readRange`, hashed with SHA-256 and compared with the hash and size in `fileInfo`. Each JSON-RPC call goes to OKX and to dRPC at one pinned block, and the answer is used only if both are byte-identical, as TAP-10 requires.

HTML and CSS go through the TapeKit kernel's purity scanner, so a site that loads code from a CDN is flagged with the hosts it uses. Sites that publish a TapeAPI manifest (`.well-known/tapeapi.json`, TAP-11) or a TapeRelay manifest are tagged, which lets agents find callable container services.

Each crawl hashes a site's whole file list into a manifest hash. When the hash moves, TapeDex records the paths that were added, changed or removed, in a per-site history, an RSS feed and a global Changes page. Each site also gets a report page and an SVG badge its holder can link from the site itself.

The Check page takes any input (`1.2.344.tape`, `#1@2.344`, a container address, `processor#ID`), resolves it with the TapeKit kernel inside your browser, reads every file from both operators, hashes it locally and says whether the site still matches the last TapeDex snapshot.

For scripts and agents there is a CLI. `tapedex check <site> --expect <manifest>` exits 0 when the site is unchanged and verified, 1 when a file fails, and 2 when the site changed, so a wallet, a bot or a CI job can run it before trusting a site.

All of it is read-only: no wallet, no keys, no transactions, no gas.

## What the first crawl found

Block 77,846,xxx (Dec 7 2026): 122 sites, 77 with an activated name, 41 publishing a service manifest, 35 loading something from off-chain hosts. Four sites hold an unfinished upload: a file whose declared SHA-256 belongs to a bigger file than the whole 24,000-byte chunks stored so far (`img/67796d80-2.jpg` on 1413.2.265, for example). Official TapeOut shells refuse those files, and the badge says "upload unfinished".

## How it uses TapeOut

Everything comes from TapeOut contracts on X Layer (chain 196):

| Contract | Address | Calls |
|---|---|---|
| Processor factory | `0x1f09DAeFA827f02CBb40967cc91b259763760761` | `cpuCount`, `cpuAt` |
| Each processor (circuit NFT) | from `cpuAt(i)` | `nextId`, `name`, `ownerOf` |
| Container opener (ERC-6551) | `0x536adD8F30f03b69f6fbF29d425A816A0dC50106` | `accountOf`, `isOpened` |
| SiteRegistry proxy | `0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6` (impl `0xa85c4143d1D4A77f54b8e4ecC9E6D1418Afea45f`) | `pathCount`, `pathsRange`, `fileInfo`, `read`, `readRange`, `fallbackPath` |
| DomainBinding proxy | `0x68809Fd2fb343aA57D0aeB7f33Defe477c9666f9` (impl `0x5eBF29b80789e548907C707530C3C7607C4347Df`) | `isLive`, `isContainerLive` |
| Multicall3 | `0xcA11bde05977b3631167028862bE2a173976CA11` | `aggregate3`, to batch the circuit scan |

The proxy implementations are read from the ERC-1967 slot on every crawl and compared with the audited list pinned by TapeKit.

Circuits used in the demo:

| Site | Processor | Circuit | Container |
|---|---|---|---|
| `10.2.101.tape` DeWEB Launchpad | #101 "Genesis CPU X" `0x73153e5fd2acac604d49d6ca9fea27b750718f22` | #10 | `0x985221c6757805a67da97b727d3d62de02fbdd79` |
| `121.2.0.tape` | #0 "OnlyTestXLayer" `0x839bdd6fa7a66416a609a735e11de5411b98574e` | #121 | `0xb1d1f4b4a376146c450876eac2cc7919ddc4d2b7` |
| `1413.2.265.tape` (unfinished upload) | #265 "TAPELIQUID" `0x69f663931209096037474d7c20402232e5c762ca` | #1413 | `0x01edae1f6bdb93b1831defa4c979f2b96e04c76c` |

Ecosystem pieces it builds on:

- **TapeKit kernel** (MIT, vendored in `web/vendor/tapekit-kernel`, commit `ebf861b`): name parsing and resolution in the browser and the CLI, SHA-256, ABI decoding, the purity scanner.
- **TapeKit gateway**: the "Open site" links go to `https://<id>-2-<cpu>.tapekit.org/`, which renders the site from the chain in a Service Worker.
- **TAP-10** read rules (two operators, pinned block, no majority vote), **TAP-11** service manifests.

## How it differs from TapeOut Audit

[TapeOut Audit](https://arindam5294.github.io/tapeout-audit/) checks the protocol: processor beacons, factory implementation, store pins, and how many bytes across the chain match their hashes. TapeDex works one site at a time, for the people who visit, build or embed those sites: what the site is, whether it is paid for, whether it loads off-chain code, what changed and when, and a badge and CLI to act on it.

## Run it

Node 18 or newer, no dependencies.

```bash
npm test                     # 24 offline tests
npm run test:live            # 3 tests against X Layer mainnet
node bin/tapedex.mjs check 10.2.101.tape
node bin/tapedex.mjs check 0xb1d1f4b4a376146c450876eac2cc7919ddc4d2b7 --json
node bin/tapedex.mjs list --active --q market
node bin/crawl.mjs           # full crawl into web/data (about 20 min cold, a few minutes after that)
node bin/serve.mjs 8787      # open http://localhost:8787/
bash bin/deploy.sh           # publish web/ to surge
```

The crawler keeps `web/data/verify-cache.json`, keyed by container, path, hash, size and write time, so later crawls only read files that changed. HTML and CSS are always read again because the title and the off-chain scan come from them.

## Layout

```
web/                 static app (index.html, app.js, style.css)
web/lib/chain.js     two-operator JSON-RPC client, Multicall3
web/lib/site.js      list, read and verify one container's site
web/lib/core.js      file status, manifest hash, diff, page metadata, badge, RSS
web/lib/resolve.js   any tape:// input -> X Layer circuit, via the TapeKit kernel
web/data/            crawl output: index.json, sites/, badges/, feeds/, history/, changes.json
src/crawl.js         scan every circuit, inspect every site, write web/data
src/cli.js, bin/     CLI, crawler, static server, deploy scripts
test/                offline tests; test/live hits mainnet
```

## Limits

- The index is as fresh as the last crawl. The live check reads the chain directly.
- X Layer has two independent public node operators today (OKX and dRPC; thirdweb forwards to OKX). If either is down, reads fail rather than trust one side.
- The off-chain scan is static. Addresses that a script builds at run time are not caught.
- Change history starts at the first crawl, Dec 7 2026. Earlier writes show up only as each file's last write time.

## License

MIT. The vendored TapeKit kernel is MIT, copyright TapeOut; see `web/vendor/tapekit-kernel/LICENSE`.
