// Sinyal remote inframerah protokol NEC, format yang dipakai library IRremote.

/** tombol remote 21 tombol yang ada di kit Arduino: [tulisan, kode perintah] */
export const REMOTE_KEYS: [string, number][] = [
  ['CH-', 0x45], ['CH', 0x46], ['CH+', 0x47],
  ['⏮', 0x44], ['⏭', 0x40], ['⏯', 0x43],
  ['VOL-', 0x07], ['VOL+', 0x15], ['EQ', 0x09],
  ['0', 0x16], ['100+', 0x19], ['200+', 0x0d],
  ['1', 0x0c], ['2', 0x18], ['3', 0x5e],
  ['4', 0x08], ['5', 0x1c], ['6', 0x5a],
  ['7', 0x42], ['8', 0x52], ['9', 0x4a],
];

/** 32 bit data seperti decodedRawData: alamat, kebalikan alamat, perintah, kebalikan perintah */
export function necFrame(address: number, command: number): number {
  const low = address & 0xffff;
  const addr = low > 0xff ? low : low | ((~low & 0xff) << 8);
  const cmd = command & 0xff;
  return (addr | (cmd << 16) | ((~cmd & 0xff) << 24)) >>> 0;
}

export const commandOf = (raw: number) => (raw >>> 16) & 0xff;
export const addressOf = (raw: number) => {
  const low = raw & 0xffff;
  return (low & 0xff) === (~(low >> 8) & 0xff) ? low & 0xff : low;
};

/** library lama (results.value) menyusun bit yang sama dari arah sebaliknya */
export function reverseBits(raw: number): number {
  let out = 0;
  for (let i = 0; i < 32; i++) out = (out << 1) | ((raw >>> i) & 1);
  return out >>> 0;
}
