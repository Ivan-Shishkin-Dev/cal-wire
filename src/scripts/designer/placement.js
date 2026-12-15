import { formatFeet, gateReach, WALLS } from "./config.js";

export function gaps(config) {
  const reach = gateReach(config);
  const offset = Math.max(-reach, Math.min(reach, config.gateOffset));
  return { left: formatFeet(reach + offset), right: formatFeet(reach - offset), reach, offset };
}

// Keep the offset in feet, even for walls with fractional dimensions.
// Only snap the movement. Both physical ends and true center stay reachable.
export function shifted(offset, inches, reach) {
  const next = offset + inches / 12;
  return Math.min(reach, Math.max(-reach, Math.abs(next) < 1e-9 ? 0 : next));
}

// A geometric cue only. Cal Wire confirms tracks and operating clearances.
export function travelNote(config) {
  const { reach, offset } = gaps(config);
  const available = config.gate === "double-sliding" ? 2 * (reach - Math.abs(offset)) : reach + Math.abs(offset);
  return config.gate.includes("sliding") && available + 1e-8 < config.gateWidth
    ? "The illustrated track extends past the wall. Cal Wire must confirm clearance." : "";
}

export function placement(element, onMove) {
  const slider = element.querySelector("input");
  let position;
  slider.addEventListener("keydown", event => {
    const { reach, offset } = position;
    const keys = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 12, PageDown: -12 };
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      onMove(event.key === "Home" ? -reach : reach);
    } else if (Object.hasOwn(keys, event.key)) {
      event.preventDefault();
      onMove(shifted(offset, keys[event.key], reach));
    }
  });
  slider.addEventListener("input", () => {
    const { reach } = position;
    const value = slider.valueAsNumber;
    onMove(Math.abs(value) >= reach - 1e-6 ? Math.sign(value) * reach : shifted(0, Math.round(value * 12), reach));
  });
  element.querySelector("[data-center]").addEventListener("click", () => onMove(0));
  return (config, visible = true) => {
    position = gaps(config);
    const { left, right, reach, offset } = position;
    element.hidden = !visible || config.gate === "none" || !WALLS[config.walls].includes(config.gateWall) || !reach;
    if (element.hidden) return;
    element.querySelector("[data-travel]").textContent = travelNote(config);
    slider.min = -reach;
    slider.max = reach;
    slider.value = offset;
    slider.setAttribute("aria-valuetext", `${left} from left, ${right} from right`);
    element.querySelector("[data-left]").textContent = `Left · ${left}`;
    element.querySelector("[data-right]").textContent = `Right · ${right}`;
  };
}
