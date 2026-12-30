import { frameNote } from "./frame.js";
import { scopeText } from "./conversation.js";
import { placement, travelNote } from "./placement.js";
import { gateList, gatePatch, resizeDesign, GATES, LIMITS, WALL_NAMES, WALLS, applyPatch, summaryLines, wallLength } from "./config.js";

const steps = [
  ["Layout", "What do you need?", "", "Set dimensions"],
  ["Dimensions", "Size your enclosure", "Enter feet or use the controls to adjust by 1 ft.", "Choose a gate"],
  ["Gate", "Choose your gate", "", "Review design"],
  ["Review", "Your design", "Fine-tune it in chat or Settings before requesting pricing.", "Continue to chat"],
];

export function limits(config, field) {
  if (field === "gateWidth") return [LIMITS.gateWidth[0], Math.min(LIMITS.gateWidth[1], wallLength(config, config.gateWall) - 1)];
  return field === "height" ? LIMITS.height : LIMITS.side;
}

// Keep changes in a draft until the last step. Only the preview hides parts.
export function guidePreview(config, step) {
  return step < 2 ? { ...config, gate: "none", ceiling: step === 1 && config.ceiling } : config;
}

export function revise(config, patch) {
  const next = resizeDesign(config, patch);
  if (next.walls === 1) next.ceiling = false;
  const max = limits(next, "gateWidth")[1];
  return next.gateWidth > max ? applyPatch(next, { gateWidth: max }) : next;
}

export function createGuide(root, { preview, finish, cancel, hasProfile }) {
  const $ = selector => root.querySelector(selector);
  const form = $("#guide");
  const fields = form.elements;
  const syncPosition = placement($("#guide-position"), gateOffset => edit({ gateOffset }));
  const submit = form.querySelector("[type=submit]");
  let draft, index, canSkip, savedName;
  const name = () => fields.profile.value.trim();
  const conflict = () => index === 3 && name() && hasProfile(name());

  function warn() {
    $("#guide-warning").textContent = conflict() ? "That name already has a saved design. Use a different name or leave it blank." : "";
    submit.disabled = Boolean(conflict());
    fields.profile.setAttribute("aria-invalid", String(!!conflict()));
    if (index === 3) $("#guide-next").textContent = name() || savedName ? "Save and continue" : "Continue as guest";
  }
  function paint() {
    const [label, title, tip, action] = steps[index];
    root.dataset.stage = index;
    $("#step-label").textContent = `Step ${index + 1} of 4 · ${label}`;
    $("#step-title").textContent = index === 1 && draft.walls === 1 ? "Size your partition" : title;
    const multiple = draft.extraGates?.length;
    const info = multiple && index === 0 ? "Move or remove gates in Settings to use a layout without those walls."
      : multiple && index === 2 ? "Editing gate 1. Use Settings to edit each gate." : tip;
    $("#step-tip").textContent = info;
    $("#step-tip").hidden = !info;
    syncPosition(draft, index === 2);
    $("#skip-guide").textContent = canSkip && !index ? "Skip to chat" : "Cancel setup";
    $("#guide-next").textContent = action;
    $("#guide-prev").hidden = index === 0;
    root.querySelectorAll(".progress span").forEach((bar, i) => bar.classList.toggle("active", i <= index));
    for (const part of form.querySelectorAll("[data-step]")) part.hidden = Number(part.dataset.step) !== index;
    for (const button of form.querySelectorAll("[data-layout]")) button.setAttribute("aria-pressed", Number(button.dataset.layout) === draft.walls);
    for (const button of form.querySelectorAll("[data-layout]")) {
      button.disabled = !!multiple && gateList(draft).some(g => !WALLS[button.dataset.layout].includes(g.gateWall));
    }
    for (const button of form.querySelectorAll("[data-gate]")) {
      button.disabled = !!multiple && button.dataset.gate === "none";
      button.hidden = button.dataset.gate !== "none" && !GATES[draft.system].includes(button.dataset.gate);
      button.setAttribute("aria-pressed", button.dataset.gate === draft.gate);
    }
    for (const row of form.querySelectorAll("[data-measure]")) {
      const key = row.dataset.measure;
      const input = fields[key];
      const [lo, hi] = limits(draft, key);
      row.hidden ||= (key === "depth" && draft.walls === 1) || (key === "gateWidth" && draft.gate === "none");
      input.disabled = row.hidden;
      input.min = lo;
      input.max = hi;
      if (input.disabled || (input !== document.activeElement && !input.hasAttribute("aria-invalid"))) input.value = draft[key];
      validate(input);
      row.querySelector('[data-delta="-1"]').disabled = draft[key] <= lo;
      row.querySelector('[data-delta="1"]').disabled = draft[key] >= hi;
    }
    $("#guide-roof").hidden ||= draft.walls === 1;
    fields.ceiling.checked = draft.ceiling;
    $("#guide-wall").hidden ||= draft.gate === "none" || draft.walls === 1;
    const walls = WALLS[draft.walls];
    if (fields.gateWall.options.length !== walls.length) {
      fields.gateWall.replaceChildren(...walls.map(wall => new Option(WALL_NAMES[wall], wall)));
    }
    for (const option of fields.gateWall.options) option.disabled = !!draft.extraGates?.some(g => g.gateWall === option.value);
    fields.gateWall.value = draft.gateWall;
    if (index === 3) {
      const [system, size, layout, gate, ceiling, finish] = summaryLines(draft);
      $("#guide-summary").replaceChildren(...[size, layout, gate, [system, finish, draft.ceiling && ceiling].filter(Boolean).join(" · "), scopeText(draft), frameNote(draft), gateList(draft).map(g => travelNote({...draft, ...g})).find(Boolean)].filter(Boolean).map(line => {
        const p = document.createElement("p");
        p.textContent = line;
        return p;
      }));
    }
    warn();
    preview(guidePreview(draft, index), index);
  }

  function validate(input) {
    const note = $("#help-" + input.name);
    const invalid = !input.disabled && !input.validity.valid;
    if (invalid) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
    note.classList.toggle("frame-info", !invalid && input.name === "height");
    note.textContent = invalid ? `Use ${input.min}–${input.max} ft for this preview.` : input.name === "height" ? frameNote(draft) : "";
    return !invalid;
  }

  function go(step) {
    index = step;
    paint();
    $(".guide-body").scrollTop = 0;
    $("#step-title").focus({ preventScroll: true });
  }
  function edit(patch) {
    canSkip = false;
    draft = revise(draft, patch);
    paint();
  }
  form.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    const { layout, gate, delta } = button.dataset;
    if (layout) edit({ walls: Number(layout) });
    if (gate) edit({ gate });
    if (delta) {
      const key = button.closest("[data-measure]").dataset.measure;
      const [lo, hi] = limits(draft, key);
      fields[key].removeAttribute("aria-invalid");
      edit({ [key]: Math.max(lo, Math.min(hi, draft[key] + Number(delta))) });
    }
  });
  form.addEventListener("input", ({ target }) => {
    if (!target.name) return;
    if (target === fields.profile) return warn();
    if (target.type === "number" && !validate(target)) return;
    const value = target.type === "number" ? target.valueAsNumber : target.type === "checkbox" ? target.checked : target.value;
    edit({ [target.name]: value });
  });
  form.addEventListener("focusin", ({ target }) => {
    if (target.type === "number") target.select();
  });
  $("#guide-prev").addEventListener("click", () => go(index - 1));
  $("#skip-guide").addEventListener("click", cancel);
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    if (index < 3) go(index + 1);
    else if (!conflict()) finish(draft, name());
  });
  return {
    start(config, saved) {
      draft = { ...config };
      savedName = saved;
      fields.profile.value = "";
      fields.profile.disabled = saved;
      $("#guide-name").hidden = saved;
      $("#guide-privacy").hidden = saved;
      canSkip = !saved;
      go(0);
    },
    get config() { return draft; },
    moveGate(gateOffset, wall) {
      const list = gateList(draft);
      const gate = list.find(item => item.gateWall === wall);
      if (gate) edit(gatePatch(list.map(item => item === gate ? { ...item,gateOffset } : item)));
    },
  };
}
