// Connects the design page to the designer's rules. This is the only
// designer module that touches the page.
import { GATES, GATE_NAMES, WALLS, WALL_NAMES, formatFeet, summaryLines } from "./config.js";
import { buildRequest, newRequestId, sendDesign } from "./send.js";
import { createSpeech } from "./speech.js";
import { createState, describeReason, needsHelp, reasons, removeSentence, setControl, submitReading, submitSentence } from "./state.js";

const root = document.querySelector("#designer");
const $ = selector => root.querySelector(selector);
const sayForm = $("#say-form");
const sayInput = $("#say-input");
const controls = $("#controls");
const field = name => controls.elements[name];
const titles = JSON.parse(root.dataset.titles);

let state = createState();
let model = null;
// One ID per design, so sending the same design twice saves it once.
let requestId;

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
    item.className = "wrap-anywhere";
    item.textContent = sentenceCase(describeReason(reason));
    // A reason that came from the customer's words goes away with those words.
    if (reason.sentence) {
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "link ml-2 text-sm";
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", `Remove “${reason.words}”`);
      remove.addEventListener("click", () => {
        update(removeSentence(state, reason.sentence));
        sayInput.focus();
      });
      item.append(remove);
    }
    return item;
  }));
}

function render() {
  renderControls(state);
  renderSummary(state);
  try {
    model?.update(state.config);
  } catch {
    dropModel();
  }
}

// A browser that can't draw the model still gets everything else.
function dropModel() {
  model = null;
  show($("#model-canvas"), false);
  show($("#model-hint"), false);
  show($("#model-fallback"), true);
}

function update(next) {
  if (next === state) return;
  state = next;
  requestId = undefined;
  render();
}

// Local testing only: in the dev server, Claude can read a sentence the fixed
// rules couldn't. The build drops this, so the site never asks Claude.
const assist = import.meta.env.DEV ? (await import("./assist.js")).createAssist($("#say-status")) : null;

async function say(text) {
  const before = state;
  update(submitSentence(state, text));
  const mine = state;
  const sentence = mine.sentences.at(-1);
  if (!assist || mine === before || !needsHelp(sentence)) return;
  const reading = await assist(sentence.text, before.config);
  // If the design changed while waiting, the newer design wins.
  if (reading && state === mine) update(submitReading(before, sentence.text, { ...reading, notes: sentence.notes }));
}

sayForm.addEventListener("submit", event => {
  event.preventDefault();
  say(sayInput.value);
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

// Voice
const mic = $("#say-mic");
const sayNote = $("#say-note");
const VOICE_NOTE = "Your browser turns speech into text, and some browsers send the audio to their own speech service to do it. Cal Wire doesn’t record or store audio.";
const speech = createSpeech({
  onInterim: text => { sayInput.value = text; },
  onFinal: text => {
    sayInput.value = "";
    say(text);
  },
  onState: status => {
    mic.setAttribute("aria-pressed", String(status === "listening"));
    if (status === "listening") sayNote.textContent = VOICE_NOTE;
    else if (status === "denied") sayNote.textContent = "Microphone access is off. You can type instead.";
    else if (status === "error") sayNote.textContent = "We couldn’t hear that. Try again, or type instead.";
  },
});
if (speech.supported) {
  sayNote.textContent = VOICE_NOTE;
  show(mic, true);
  show(sayNote, true);
  mic.addEventListener("click", () => (mic.getAttribute("aria-pressed") === "true" ? speech.stop() : speech.start()));
}

// Sending
const sendForm = $("#send-form");
const sendStatus = $("#send-status");
const sendButton = sendForm.querySelector("button");
const getSnapshot = () => (model ? model.snapshot().catch(() => null) : Promise.resolve(null));
let sending = false;
sendForm.addEventListener("input", () => { requestId = undefined; });
sendForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (sending) return;
  sending = true;
  sendButton.disabled = true;
  sendStatus.textContent = "Sending your design…";
  try {
    requestId ||= newRequestId();
    const { email, name } = sendForm.elements;
    const data = buildRequest({ state, titles, email: email.value, name: name.value, snapshot: await getSnapshot(), requestId });
    // The ID stays until the design or the email changes, so pressing send
    // again gets the same reference back and doesn't save a second request.
    const { reference } = await sendDesign(data);
    sendStatus.textContent = `Cal Wire received your design. Reference: ${reference}.`;
  } catch {
    sendStatus.textContent = "We couldn’t send it. Email info@cawire.com or call 951.371.7730.";
  } finally {
    sending = false;
    sendButton.disabled = false;
  }
});

// The 3D model loads after the page works, so a browser that can't draw it
// still gets the text box, controls and summary.
try {
  const { createModel } = await import("./model.js");
  model = createModel($("#model-canvas"), { reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches });
  model.update(state.config);
} catch {
  dropModel();
}
