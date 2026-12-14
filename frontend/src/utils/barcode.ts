/** Client-side SVG Code-39 barcode generator (scannable by standard USB HID barcode scanners). */

const CODE39_MAP: Record<string, string> = {
  "0": "nnnwwnwnn",
  "1": "wnnwnnnnw",
  "2": "nnwwnnnnw",
  "3": "wnwwnnnnn",
  "4": "nnnwwnnnw",
  "5": "wnnwwnnnn",
  "6": "nnwwwnnnn",
  "7": "nnnwnnwnw",
  "8": "wnnwnnwnn",
  "9": "nnwwnnwnn",
  A: "wnnnnwnnw",
  B: "nnwnnwnnw",
  C: "wnwnnwnnn",
  D: "nnnnwwnnw",
  E: "wnnnwwnnn",
  F: "nnwnwwnnn",
  G: "nnnnnwwnw",
  H: "wnnnnwwnn",
  I: "nnwnnwwnn",
  J: "nnnnwwwnn",
  K: "wnnnnnnww",
  L: "nnwnnnnww",
  M: "wnwnnnnwn",
  N: "nnnnwnnww",
  O: "wnnnwnnwn",
  P: "nnwnwnnwn",
  Q: "nnnnnnwww",
  R: "wnnnnnwwn",
  S: "nnwnnnwwn",
  T: "nnnnwnwwn",
  U: "wwnnnnnnw",
  V: "nwwnnnnnw",
  W: "wwwnnnnnn",
  X: "nwnnwnnnw",
  Y: "wwnnwnnnn",
  Z: "nwwnwnnnn",
  "-": "nwnnnnwnw",
  ".": "wwnnnnwnn",
  " ": "nwwnnnwnn",
  $: "nwnwnwnnn",
  "/": "nwnwnnnwn",
  "+": "nwnnnwnwn",
  "%": "nnnwnwnwn",
  "*": "nwnnwnwnn",
};

export function sanitizeCode39(raw: string): string {
  const upper = raw.toUpperCase();
  let result = "";
  for (const ch of upper) {
    if (ch !== "*" && CODE39_MAP[ch]) {
      result += ch;
    } else if (ch === "_") {
      result += "-";
    }
  }
  return result || "ITEM";
}

export interface Code39Bar {
  x: number;
  width: number;
}

export function buildCode39Bars(rawValue: string): {
  encoded: string;
  bars: Code39Bar[];
  totalWidth: number;
} {
  const clean = sanitizeCode39(rawValue);
  const full = `*${clean}*`;
  const narrow = 1.6;
  const wide = 3.8;
  const quietZone = 10;

  let cursor = quietZone;
  const bars: Code39Bar[] = [];

  for (let c = 0; c < full.length; c += 1) {
    const pattern = CODE39_MAP[full[c]] || CODE39_MAP["-"];
    for (let i = 0; i < pattern.length; i += 1) {
      const w = pattern[i] === "w" ? wide : narrow;
      if (i % 2 === 0) {
        bars.push({ x: cursor, width: w });
      }
      cursor += w;
    }
    cursor += narrow; // inter-character gap
  }

  return {
    encoded: clean,
    bars,
    totalWidth: cursor + quietZone,
  };
}