// Connects the design page to the designer's rules. This is the only
// designer module that touches the page.
import { GATES, GATE_NAMES, WALLS, WALL_NAMES, formatFeet, summaryLines } from "./config.js";
import { createState, describeReason, reasons, removeSentence, setControl, submitSentence } from "./state.js";

const root = document.querySelector("#designer");
const $ = selector => root.querySelector(selector);
const sayForm = $("#say-form");
const sayInput = $("#say-input");
const controls = $("#controls");
const field = name => controls.elements[name];

let state = createState();
let model = null;

const sentenceCase = text => text.charAt(0).toUpperCase() + text.slice(1);

function setOptions(select, options, current) {
  select.replaceChildren(...options.map(([value, label]) => new Option(label, value, false, value === current)));
}

function show(element, visible) {
  element.hidden = !visible;
}

function renderControls({ config }) {
  for (const name of ["system", "weave", "walls", "finish"]) field(name).value = String(config[name]);
  for (const name of ["width", "depth", "height", "gateWidth"]) {
    if (document.activeElement !== field(name)) field(name).value = formatFeet(config[name]);
  }
  field("ceiling").checked = config.ceiling;
  setOptions(field("gate"), ["none", ...GATES[config.system]].map(type => [type, GATE_NAMES[type]]), config.gate);
  // A gate on a wall this layout doesn't have stays listed until it's moved.
  const gateWalls = [...new Set([...WALLS[config.walls], config.gateWall])];
  setOptions(field("gateWall"), gateWalls.map(wall => [wall, WALL_NAMES[wall]]), config.gateWall);

  show(field("weave").closest("label"), config.system === "type-101");
  show(field("depth").closest("label"), config.walls !== 1);
  show(field("gateWidth").closest("label"), config.gate !== "none");
  show(field("gateWall").closest("label"), config.gate !== "none");
}

function renderSaid({ sentences }) {
  show($("#say-said"), sentences.length > 0);
  $("#say-list").replaceChildren(...sentences.map(sentence => {
    const item = document.createElement("li");
    item.className = "flex items-start justify-between gap-4 py-3";
    const text = document.createElement("p");
    text.className = "wrap-anywhere";
    text.textContent = `“${sentence.text}”`;
    if (sentence.unclear.length) {
      const note = document.createElement("span");
      note.className = "block text-sm text-ink-2";
      note.textContent = "Special job";
      text.append(note);
    }
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "link shrink-0 text-sm";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", `Remove “${sentence.text}”`);
    remove.addEventListener("click", () => update(removeSentence(state, sentence.id)));
    item.append(text, remove);
    return item;
  }));
}

function renderSummary(current) {
  const lines = summaryLines(current.config);
  $("#summary").replaceChildren(...lines.map(line => {
    const item = document.createElement("li");
    item.className = "py-3";
    item.textContent = line;
    return item;
  }));
  $("#model-canvas").setAttribute("aria-label", lines.join(". "));

  const why = reasons(current);
  show($("#special"), why.length > 0);
  show($("#price-line"), why.length === 0);
  $("#special-list").replaceChildren(...why.map(reason => {
    const item = document.createElement("li");
    item.textContent = sentenceCase(describeReason(reason));
    return item;
  }));
}

function render() {
  renderControls(state);
  renderSaid(state);
  renderSummary(state);
  model?.update(state.config);
}

function update(next) {
  if (next === state) return;
  state = next;
  render();
}

sayForm.addEventListener("submit", event => {
  event.preventDefault();
  update(submitSentence(state, sayInput.value));
  sayInput.value = "";
});

controls.addEventListener("submit", event => event.preventDefault());
controls.addEventListener("change", event => {
  const { name, type, checked, value } = event.target;
  if (!name) return;
  const next = setControl(state, name, type === "checkbox" ? String(checked) : value);
  // An unreadable size keeps the old value, so put the old text back.
  if (next === state) render();
  else update(next);
});

render();

// The 3D model loads after the page works, so a browser that can't draw it
// still gets the text box, controls and summary.
try {
  const { createModel } = await import("./model.js");
  model = createModel($("#model-canvas"), { reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches });
  model.update(state.config);
} catch {
  show($("#model-canvas"), false);
  show($("#model-hint"), false);
  show($("#model-fallback"), true);
}

const getSnapshot = () => (model ? model.snapshot() : Promise.resolve(null));
