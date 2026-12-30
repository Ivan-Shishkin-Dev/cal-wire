// Drawing dimensions only, in feet. The walkthrough supplied two examples,
// not breakpoints or a sizing table. Never use these shapes for a takeoff.
import { LIMITS, formatFeet } from "./config.js";

export function postExample(height) {
  if (height === 8) return [2, 2];
  if (height === 15) return [2, 4];
  return null;
}

export function frameNote({ height }) {
  if (height < LIMITS.height[0] || height > LIMITS.height[1]) return "";
  return height > 12 ? "Cal Wire will confirm post sizes and support for this height." : "";
}

export function heightNote(config) {
  const shown = Math.min(LIMITS.height[1],Math.max(LIMITS.height[0],config.height));
  return config.height === shown ? frameNote(config)
    : `Requested ${formatFeet(config.height)} high. The drawing shows ${formatFeet(shown)}. Cal Wire will review the requested height.`;
}

// Divide the wall into fixed spans on either side of the opening. Reuse
// those spans for mesh and rails so a moving door never leaves a crossbar.
export function wallFrame(length, height, gate) {
  const half = length / 2;
  const left = gate ? gate.gateOffset - gate.gateWidth / 2 : half;
  const right = gate ? gate.gateOffset + gate.gateWidth / 2 : half;
  const spans = [[-half,left],[right,half]].filter(([a,b]) => b-a > 1e-8);
  const gateTop = Math.min(height,7);
  const middle = height / 2;
  const rails = gate && middle > gateTop + .4 ? [[-half,half]] : spans;
  const posts = gate ? [left,right] : [];
  const bays = Math.max(1,Math.round(length / 4));
  for (let i = 0; i <= bays; i++) {
    const x = -half + i * length / bays;
    if (!gate || x <= left - .3 || x >= right + .3) posts.push(x);
  }
  return { spans, rails, posts, middle, gateTop, left, right };
}
