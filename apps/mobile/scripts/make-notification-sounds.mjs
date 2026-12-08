// Generates Cotto's notification sounds (HANDOFF.md §63 group 6). Original,
// synthesized here, so they're ours to use with no license. Run:
//   node apps/mobile/scripts/make-notification-sounds.mjs
// Writes 16-bit mono 44.1 kHz WAVs to apps/mobile/assets/sounds/ (iOS needs
// under 30 s; these are about 1 s).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RATE = 44100;
const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "assets", "sounds");

/** A struck tone: partials [ratio, gain], exponential decay, soft attack. */
function strike(buf, at, freq, { dur = 1, decay = 4, partials = [[1, 1]], gain = 0.5 } = {}) {
  const start = Math.floor(at * RATE);
  const n = Math.floor(dur * RATE);
  for (let i = 0; i < n && start + i < buf.length; i++) {
    const t = i / RATE;
    const attack = Math.min(1, t / 0.004);
    let s = 0;
    for (const [ratio, g] of partials) s += g * Math.sin(2 * Math.PI * freq * ratio * t) * Math.exp(-decay * ratio ** 0.5 * t);
    buf[start + i] += gain * attack * s;
  }
}

function sweep(buf, at, f0, f1, dur, gain = 0.5) {
  const start = Math.floor(at * RATE);
  const n = Math.floor(dur * RATE);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const f = f0 * (f1 / f0) ** t;
    phase += (2 * Math.PI * f) / RATE;
    const env = Math.sin(Math.PI * t) ** 2;
    buf[start + i] += gain * env * Math.sin(phase);
  }
}

const bell = [[1, 1], [2.76, 0.45], [5.4, 0.2], [8.93, 0.08]];
const marimba = [[1, 1], [3.99, 0.25], [10.7, 0.05]];
const sine = [[1, 1], [2, 0.15]];
const note = (semitonesFromA4) => 440 * 2 ** (semitonesFromA4 / 12);

const sounds = {
  // Service bell on the counter: one bright ring.
  "kitchen-bell": (b) => strike(b, 0, 1568, { dur: 1.4, decay: 3.2, partials: bell, gain: 0.45 }),
  // "Order up": two quick dings.
  "order-up": (b) => {
    strike(b, 0, 1760, { dur: 0.5, decay: 6, partials: bell, gain: 0.4 });
    strike(b, 0.16, 1760, { dur: 1.1, decay: 4, partials: bell, gain: 0.4 });
  },
  // Two-note doorbell chime, high then low.
  "two-tone": (b) => {
    strike(b, 0, note(19), { dur: 0.7, decay: 3.5, partials: sine, gain: 0.45 }); // E6
    strike(b, 0.28, note(15), { dur: 1.0, decay: 3, partials: sine, gain: 0.45 }); // C6
  },
  // Wooden three-note rise.
  marimba: (b) => {
    strike(b, 0, note(3), { dur: 0.6, decay: 7, partials: marimba, gain: 0.55 }); // C5
    strike(b, 0.11, note(7), { dur: 0.6, decay: 7, partials: marimba, gain: 0.55 }); // E5
    strike(b, 0.22, note(10), { dur: 0.9, decay: 6, partials: marimba, gain: 0.55 }); // G5
  },
  // Short, light bubble pop.
  pop: (b) => {
    sweep(b, 0, 500, 1400, 0.09, 0.6);
    strike(b, 0.07, 1400, { dur: 0.25, decay: 18, partials: sine, gain: 0.25 });
  },
  // Gentle major-chord swell, for people who like it quiet.
  "soft-rise": (b) => {
    for (const [i, st] of [3, 7, 10, 15].entries()) strike(b, i * 0.07, note(st), { dur: 1.2, decay: 2.6, partials: sine, gain: 0.22 });
  },
};

function wav(samples) {
  const data = Buffer.alloc(samples.length * 2);
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  const scale = peak > 0 ? 0.89 / peak : 1;
  samples.forEach((s, i) => data.writeInt16LE(Math.round(s * scale * 32767), i * 2));
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(RATE * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

fs.mkdirSync(outDir, { recursive: true });
for (const [name, make] of Object.entries(sounds)) {
  const buf = new Float64Array(Math.floor(1.5 * RATE));
  make(buf);
  // Trim trailing near-silence, then a short fade out.
  let end = buf.length;
  while (end > RATE * 0.2 && Math.abs(buf[end - 1]) < 1e-4) end--;
  const out = buf.slice(0, end);
  const fade = Math.min(out.length, Math.floor(0.03 * RATE));
  for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= i / fade;
  // Android resource names allow only a-z, 0-9 and _.
  fs.writeFileSync(path.join(outDir, `${name.replace(/-/g, "_")}.wav`), wav(out));
  console.log(`${name.replace(/-/g, "_")}.wav  ${(out.length / RATE).toFixed(2)} s`);
}
