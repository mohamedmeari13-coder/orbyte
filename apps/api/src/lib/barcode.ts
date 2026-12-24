/**
 * EAN-13 bar patterns as SVG, for shelf and box labels. Built from the standard's L, G and R codes;
 * the first digit chooses the L/G parity pattern of the left half.
 */
const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const G = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"];
const R = ["1110010", "1100110", "1101100", "1000010", "1011100", "1001110", "1010000", "1000100", "1001000", "1110100"];
const PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

export function ean13Bits(code: string): string {
  if (!/^\d{13}$/.test(code)) throw new Error("EAN-13 needs 13 digits");
  const d = code.split("").map(Number);
  const parity = PARITY[d[0]!]!;
  let bits = "101";
  for (let i = 1; i <= 6; i++) bits += (parity[i - 1] === "L" ? L : G)[d[i]!];
  bits += "01010";
  for (let i = 7; i <= 12; i++) bits += R[d[i]!];
  return bits + "101";
}

export function ean13Svg(code: string, opts: { module?: number; height?: number } = {}): string {
  const m = opts.module ?? 2;
  const h = opts.height ?? 60;
  const bits = ean13Bits(code);
  const quiet = 11 * m;
  const width = bits.length * m + quiet * 2;
  let rects = "";
  for (let i = 0; i < bits.length; i++) {
    if (bits[i] !== "1") continue;
    const guard = i < 3 || (i >= 45 && i < 50) || i >= 92;
    rects += `<rect x="${quiet + i * m}" y="0" width="${m}" height="${guard ? h + 8 : h}"/>`;
  }
  const text = `<text x="${quiet - 4}" y="${h + 18}" font-size="${7 * m}" text-anchor="end">${code[0]}</text><text x="${quiet + 24 * m}" y="${h + 18}" font-size="${7 * m}" text-anchor="middle" letter-spacing="${m}">${code.slice(1, 7)}</text><text x="${quiet + 71 * m}" y="${h + 18}" font-size="${7 * m}" text-anchor="middle" letter-spacing="${m}">${code.slice(7)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${h + 22}" width="${width}" height="${h + 22}" font-family="monospace"><g fill="#000">${rects}</g>${text}</svg>`;
}
