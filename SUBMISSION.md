# X Layer TapeOut Accelerate: form answers for TapeDex

Form: https://forms.gle/EoDNbxQ65dev1wFd9 (closes Dec 7 2026, 23:59 UTC = Dec 8, 05:29 IST)

## Project name

TapeDex

## One-liner

A directory, integrity check and change watch for every TapeOut on-chain website on X Layer, read straight from the chain and verified through two independent node operators.

## Category / type

Website + developer tool (read-only, uses TapeOut contracts and onchain data on X Layer)

## Access link

https://tapedex.surge.sh

## Repo link

https://github.com/predestinator/tapedex (private for now; make public before submitting, or share access with the judges)

## Demo video

VIDEO_LINK (local file: demo/tapedex-demo.mp4, 2:30)

## Contract addresses / circuit IDs used (X Layer, chain 196)

TapeDex deploys no contract. It reads these TapeOut contracts:

- Processor factory: 0x1f09DAeFA827f02CBb40967cc91b259763760761 (cpuCount, cpuAt)
- Container opener (ERC-6551): 0x536adD8F30f03b69f6fbF29d425A816A0dC50106 (accountOf, isOpened)
- SiteRegistry proxy: 0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6, implementation 0xa85c4143d1D4A77f54b8e4ecC9E6D1418Afea45f (pathCount, pathsRange, fileInfo, read, readRange, fallbackPath)
- DomainBinding proxy: 0x68809Fd2fb343aA57D0aeB7f33Defe477c9666f9, implementation 0x5eBF29b80789e548907C707530C3C7607C4347Df (isLive, isContainerLive)
- All 495 processor contracts from cpuAt(0..494) (nextId, name, ownerOf), covering 12,279 circuits
- Multicall3 0xcA11bde05977b3631167028862bE2a173976CA11 for batching

Circuits shown in the demo:

- 10.2.101.tape (DeWEB Launchpad): processor #101 "Genesis CPU X" 0x73153e5fd2acac604d49d6ca9fea27b750718f22, circuit #10, container 0x985221c6757805a67da97b727d3d62de02fbdd79
- 121.2.0.tape: processor #0 "OnlyTestXLayer" 0x839bdd6fa7a66416a609a735e11de5411b98574e, circuit #121, container 0xb1d1f4b4a376146c450876eac2cc7919ddc4d2b7
- 1413.2.265.tape (unfinished upload found by TapeDex): processor #265 "TAPELIQUID" 0x69f663931209096037474d7c20402232e5c762ca, circuit #1413, container 0x01edae1f6bdb93b1831defa4c979f2b96e04c76c

## Description

### Product

TapeOut sites are stored byte for byte in SiteRegistry on X Layer, but nobody keeps a list of them. To visit one you need its name, and once you are there you cannot easily tell whether every file is intact, whether the name is paid for, whether the page loads scripts from an off-chain server, or whether the holder rewrote it last night.

TapeDex scans all 495 processors and 12,279 circuits on X Layer, finds the 122 containers that hold a website, and reads every file (about 5,000 files, 212 MB). Each file is hashed with SHA-256 and compared with the hash and size recorded on chain. Every read goes to OKX and to dRPC at one pinned block and counts only if both return the same bytes, following the TAP-10 rules.

What a user gets:

1. A searchable directory with each site's title, description, processor, size, last write, activation state, and filters for verified sites, 100% on-chain sites and sites that publish TapeAPI or TapeRelay service manifests.
2. A report per site: every file with its on-chain hash and check result, holder, container, activation, the off-chain hosts it loads, and a one-click "Open site" through the TapeKit gateway.
3. Change watch: each crawl hashes the file list into a manifest hash; changes are recorded as added, changed and removed paths, with an RSS feed per site.
4. A badge that site holders can embed, linking back to the live report.
5. A live check that runs entirely in the visitor's browser with the TapeKit kernel: paste a name, container or processor#ID and watch every file being read and hashed.
6. A CLI for wallets, bots and CI: `tapedex check <site> --expect <manifest>` exits 2 if the site changed since you reviewed it.

The first crawl already found something useful: four sites hold files whose declared hash belongs to a bigger file than what was uploaded (whole 24,000-byte chunks, upload never finished). TapeOut shells refuse to show those files, so the holders have broken pages and may not know it.

### Target users and how to reach them

- People browsing DeWEB on X Layer, who need a way to discover sites and a reason to trust them. Reach: TapeOut and X Layer Telegram groups, tapeout.link news, X posts, and every embedded badge links back to TapeDex.
- DeWEB builders. All 122 site holders are already in the index, so outreach is direct: send each one their report and badge. Fab X raises mining weight for miners tied to DeWEB sites with more traffic, so builders already have a reason to want visitors.
- Wallets, gateways and AI agents that open tape:// sites for users. Reach: TapeKit repo and TAP discussions, an npm package for the CLI, and the static JSON API.

### Revenue model

- Featured listings and category placement on the directory, paid by DeWEB builders in USDT or OKB.
- Paid watch alerts: free RSS for everyone; Telegram, email and webhook alerts with longer history for teams that depend on a site staying the same (dapp frontends, DAO pages, marketplaces).
- Verification API for wallets, gateways and agents: free tier on the static JSON, paid keys for high-volume live checks with signed answers (TAP-13), served later as a TapeAPI service from a TapeOut container (TAP-11).

### Why users pay and keep using it

Builders pay for traffic, and traffic on DeWEB turns into Fab X mining weight. Integrators pay for alerts because a quietly rewritten frontend is the classic way users lose funds, and on TapeOut a holder can rewrite any file at any time. Agents and wallets keep calling the API because a pinned manifest hash gives them a yes or no answer to "is this still the site I reviewed" before every visit. The index improves with every crawl, so the change history becomes harder to copy over time.

### TapeOut features used

- TapeOut processor factory, processors and circuit NFTs (cpuCount, cpuAt, nextId, name, ownerOf)
- ERC-6551 circuit containers via the opener (accountOf, isOpened)
- DeWEB SiteRegistry (pathsRange, fileInfo, read, readRange, fallbackPath) and DomainBinding activation (isLive, isContainerLive)
- TapeKit kernel (vendored, MIT) for name resolution, SHA-256 and the purity scan; TapeKit gateway for opening sites
- TAP-10 read rules (two independent operators, pinned block, pinned store implementations via the ERC-1967 slot); TAP-11 TapeAPI and TapeRelay manifests

### What was built during the event

All of it. TapeDex is a new project started and built on Dec 7 2026: the two-operator RPC client with Multicall3 batching, the full-chain crawler, per-file verification with a cache, unfinished-upload detection, manifest hashing and change history, RSS feeds, SVG badges, the static web app with in-browser live checks, the CLI, 27 tests, and the deployment at tapedex.surge.sh.

## Team

Sahil Bhalerao (solo)
