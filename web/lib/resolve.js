// Turn any tape:// input (1.2.344.tape, #1@2.344, tape://..., container 0x..., processor#ID)
// into an X Layer circuit reference, using the TapeKit kernel's resolver (two operators must agree).
import { createKernel } from '../vendor/tapekit-kernel/index.js';

let kernel;
export async function resolveXLayer(input) {
  kernel = kernel || createKernel({});
  const res = await kernel.resolve(String(input).trim(), { fresh: true });
  if (res.chainId !== 196) throw new Error(`${input} is on chain ${res.chainId}, TapeDex covers X Layer (196) only`);
  if (!res.container) throw new Error(`${input}: ${res.status}`);
  return {
    status: res.status, name: res.name, short: res.short, block: res.block,
    ref: { container: res.container.toLowerCase(), processor: String(res.circuits).toLowerCase(), id: Number(res.tokenId), cpu: Number(res.cpu) },
    cpuName: res.cpuName || '', holder: res.holder || null, opened: res.opened,
  };
}
