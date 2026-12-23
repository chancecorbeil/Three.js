// Reads chameleon.bin, which sculpt/build.js writes.

import url from './chameleon.bin?url';

export async function loadChameleon() {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`The chameleon could not be loaded (${response.status})`);
  const file = await response.arrayBuffer();
  let at = 0;
  const take = (Type, count) => {
    const array = new Type(file, at, count);
    at += Math.ceil(array.byteLength / 4) * 4;
    return array;
  };
  const [scales, triangles, spikes, along, around] = take(Uint32Array, 6);
  const box = take(Float32Array, 6);
  return {
    scales, triangles, spikes, along, around,
    low: box.slice(0, 3),
    high: box.slice(3),
    spikeData: take(Float32Array, spikes * 11),
    position: take(Uint16Array, scales * 3),
    index: take(Uint16Array, triangles * 3),
    detail: take(Uint8Array, scales * 8),
    map: take(Uint8Array, scales * 2),
    bark: take(Uint8Array, along * around),
  };
}
