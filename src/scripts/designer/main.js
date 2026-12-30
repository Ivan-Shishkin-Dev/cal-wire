// Connects the chat, saved profiles and guided setup to one design and canvas.
import { frameNote, heightNote } from "./frame.js";
import { layoutLink, readLayout, wallSchedule } from "./layout.js";
import { createHistory, historyCommand, comparison } from "./explore.js";
import { quickReading, finishTurn, resumeFocus } from "./turn.js";
import { chooseOption } from "./options.js";
import { editAccess } from "./access.js";
import { localReading, scopeText } from "./conversation.js";
import { parseLength } from "./parse.js";
import { gaps, placement, travelNote } from "./placement.js";
import { createGuide, limits } from "./guide.js";
import { applyPatch, gateConfig, gateList, gatePatch, GATES, GATE_NAMES, WALLS, WALL_NAMES, formatFeet, drawable, summaryLines } from "./config.js";
import { emptyStore, parseStore, profileKey, profileNames, putProfile, restore } from "./profiles.js";
import { buildRequest, newRequestId, sendDesign } from "./send.js";
import { createSpeech } from "./speech.js";
import { createState, describeReason, reasons, removeSentence, setControl, submitReading, submitSentence } from "./state.js";

const root = document.querySelector("#designer");
const $ = selector => root.querySelector(selector);
const sayForm = $("#say-form");
const sayInput = $("#say-input");
const chatLog = $("#chat-log");
const controls = $("#controls");
const field = name => controls.elements[name];
const titles = JSON.parse(root.dataset.titles);

let state = createState();
// The chat so far, as { kind, lines, sentence }. It's saved with the design.
let chat = [];
// Goes up when the chat is reset or another profile opens, so an answer that
// arrives late isn't added to the wrong chat.
let era = 0;
let model = null;
let guiding = false;
let pending = false;
const revisions = createHistory();
let comparing = false;
let options = [];
const snapshot = () => ({ state, chat: chat.slice(), activeGate, gateFocused, options });
let viewConfig;
let viewStep;
function draw(config, step = 3, retainAngle = false) {
  viewConfig = config;
  viewStep = step;
  const shown = drawable(config);
  const heightWarning = config.height === shown.height ? "" : ". " + heightNote(config);
  $("#model-canvas").setAttribute("aria-label", (step === 0 ? "Frame preview. " : "") + summaryLines(shown).join(". ") + heightWarning);
  $("#scope").textContent = scopeText(config);
  show($("#scope"), !guiding || step === 1);
  showHint();
  try { model?.update(config, step, {retainAngle,readOnly:comparing}); } catch { dropModel(); }
}
let holdingGate = false;
let activeGate = 0;
let gateFocused = false;
const gatePicker = $("#edit-gate");
const gateTabs = $("#gate-tabs");
function selectGate(index, face = true) {
  activeGate = index;
  gateFocused = true;
  setOptionsForChat([]);
  field("gateWidth").removeAttribute("aria-invalid");
  renderControls(state);
  if (face) model?.face(gateConfig(state.config, index).gateWall);
  persist();
}
gatePicker.addEventListener("change", () => selectGate(Number(gatePicker.value)));
[...gateTabs.children].forEach((button, i) => button.addEventListener("click", () => selectGate(i)));
$("#add-gate").addEventListener("click", () => {
  const config = state.config;
  const free = WALLS[config.walls].filter(w => !gateList(config).some(g => g.gateWall === w));
  const wall = free.includes("back") ? "back" : free[0];
  if (!wall) return;
  const result = editAccess(config, {}, [{ action:"add", wall, width:3, type:"swing" }]);
  activeGate = gateList(config).length;
  update({ ...state, config: applyPatch(config, result.patch) });
  field("gate").focus();
});
function showHint() {
  const hasGate = viewConfig.gate !== "none";
  const moving = hasGate && holdingGate;
  show($("#orbit-tip"), !moving);
  show($("#move-tip"), hasGate && !moving && !comparing);
  show($("#zoom-tip"), !hasGate);
  show($("#gap-tip"), moving);
  if (moving) {
    const { left, right } = gaps(drawable({ ...viewConfig, ...gateList(viewConfig).find(g => g.gateWall === holdingGate) }));
    $("#gap-tip").textContent = `Left ${left}   ·   Right ${right}`;
  }
}
const views = root.querySelectorAll("[data-view]");
function markView(view) {
  $("#move-tip").lastChild.textContent = view === "top" ? "Use 3D to move the gate" : "Drag the gate to move it";
  for (const button of views) button.setAttribute("aria-pressed", String(button.dataset.view === view));
}
for (const button of views) button.addEventListener("click", () => model?.fit(button.dataset.view));
$("#home-view").addEventListener("click", () => model?.fit());
// One ID per design, so sending the same design twice saves it once.
let requestId;

const sentenceCase = text => text.charAt(0).toUpperCase() + text.slice(1);

function setOptions(select, options, current) {
  select.replaceChildren(...options.map(([value, label]) => new Option(label, value, false, value === current)));
}

function show(element, visible) {
  element.hidden = !visible;
}

function renderControls({ config: full }) {
  const list = gateList(full);
  activeGate = Math.max(0, Math.min(activeGate, list.length - 1));
  const config = gateConfig(full, activeGate);
  const options = list.map((g, i) => [String(i), `Gate ${i+1} · ${WALL_NAMES[g.gateWall]}`]);
  setOptions(gatePicker, options, String(activeGate));
  show(gatePicker.closest("label"), list.length > 1);
  show(gateTabs, list.length > 1);
  [...gateTabs.children].forEach((button, index) => {
    show(button, index < list.length);
    if (!list[index]) return;
    button.textContent = `${index+1} · ${WALL_NAMES[list[index].gateWall]}`;
    button.setAttribute("aria-label", `View ${options[index][1]}`);
    button.setAttribute("aria-pressed", String(index === activeGate));
  });
  show($("#add-gate"), list.length > 0 && list.length < WALLS[full.walls].length);
  for (const option of field("walls").options) {
    option.disabled = list.length > 1 && list.some(g => !WALLS[option.value].includes(g.gateWall));
  }
  for (const name of ["system", "weave", "walls", "finish"]) field(name).value = String(config[name]);
  for (const name of ["width", "depth", "height", "gateWidth", "person"]) {
    if (document.activeElement !== field(name) && !field(name).hasAttribute("aria-invalid")) field(name).value = formatFeet(config[name]);
  }
  field("ceiling").checked = config.ceiling;
  setOptions(field("gate"), ["none", ...GATES[config.system]].map(type => [type, type === "none" && list.length > 1 ? "Remove this gate" : GATE_NAMES[type]]), config.gate);
  // A gate on a wall this layout doesn't have stays listed until it's moved.
  const gateWalls = [...new Set([...WALLS[config.walls], config.gateWall])];
  setOptions(field("gateWall"), gateWalls.filter(wall => !list.some((g, i) => i !== activeGate && g.gateWall === wall)).map(wall => [wall, WALL_NAMES[wall]]), config.gateWall);

  show(field("weave").closest("label"), config.system === "type-101");
  show(field("depth").closest("label"), config.walls !== 1);
  show(field("gateWidth").closest("label"), config.gate !== "none");
  show(field("gateWall").closest("label"), config.gate !== "none");
  show(field("ceiling").closest("label"), config.walls !== 1 || config.ceiling);
  syncPosition(config, config.gateWidth === drawable(config).gateWidth);
  for (const key of ["width", "depth", "height", "gateWidth", "person"]) {
    const input = field(key);
    const [min, max] = key === "person" ? [4, 7] : limits(config, key);
    const note = $("#note-" + key);
    input.setAttribute("aria-describedby", note.id);
    if (!input.hasAttribute("aria-invalid")) {
      note.classList.toggle("frame-info", key === "height" && !!frameNote(config));
      note.textContent = max < min ? "Use a wall at least 4 ft long to preview this gate."
        : config[key] < min || config[key] > max ? `Preview range: ${formatFeet(min)} to ${formatFeet(max)}. Check with Cal Wire.` : key === "height" ? frameNote(config) : "";
    }
  }
}

function renderLayout(config) {
  const link = layoutLink(config, location.origin);
  show($("#layout-tools"), !!link);
  $("#layout-copy").href = link;
  $("#copy-feedback").textContent = "";
  $("#manual-link").hidden = true;
  $("#quote-frame").textContent = heightNote(config);
  $("#wall-list").replaceChildren(...wallSchedule(config).map(({label,description}) => {
    const row = document.createElement("div");
    const name = document.createElement("dt");
    name.textContent = label;
    const detail = document.createElement("dd");
    detail.textContent = description;
    row.append(name,detail);
    return row;
  }));
}
$("#copy-link").addEventListener("click", async () => {
  const link = $("#layout-copy").href;
  try {
    await navigator.clipboard.writeText(link);
    $("#copy-feedback").textContent = "Layout link copied.";
  } catch {
    const field = $("#manual-link");
    field.value = link;
    field.hidden = false;
    field.select();
    $("#copy-feedback").textContent = "Copy the selected link.";
  }
});

function renderSummary(current) {
  const lines = summaryLines(current.config);
  $("#quote-scope").textContent = scopeText(current.config);
  $("#quote-travel").textContent = gateList(current.config).map(g => travelNote({ ...current.config, ...g })).find(Boolean) || "";
  $("#summary").replaceChildren(...lines.map(line => {
    const item = document.createElement("li");
    item.className = "py-1.5";
    item.textContent = line;
    return item;
  }));

  const why = reasons(current);
  const onlyGates = why.length === 1 && why[0].why === "multiple-gates";
  show($("#special"), why.length > 0 && !onlyGates);
  show($("#gate-review"), onlyGates);
  $("#gate-review").textContent = onlyGates ? describeReason(why[0]) + "." : "";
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
        chat = chat.filter(message => message.sentence !== reason.sentence);
        update(removeSentence(state, reason.sentence));
        for (const bubble of chatLog.querySelectorAll(`[data-sentence="${reason.sentence}"]`)) bubble.remove();
        sayInput.focus();
      });
      item.append(remove);
    }
    return item;
  }));
}

function render(retainAngle = false) {
  syncTrial();
  renderControls(state);
  renderSummary(state);
  if (!guiding) draw(comparing ? revisions.original.state.config : state.config,3,retainAngle);
}

// A browser that can't draw the model still gets everything else.
function dropModel() {
  model = null;
  show($("#model-canvas"), false);
  show($(".view-tools"), false);
  show($("#scope"), false);
  show($("#model-hint"), false);
  show($("#model-fallback"), true);
}

function update(next, fromChat = false) {
  if (next === state) return;
  // The history is scoped to chat. Direct changes during a trial remain
  // part of the same draft. Otherwise they establish a new baseline.
  if (!fromChat) {
    if (!revisions.original) revisions.clear();
    setOptionsForChat([]);
  }
  state = next;
  requestId = undefined;
  render(fromChat);
  persist();
}

// Local testing only: in the dev server, Claude answers the chat. The build
// drops this, so the built site reads every message with the fixed rules.
const assist = import.meta.env.DEV ? (await import("./assist.js")).assist : null;

// One chat bubble. Each carries its sentence's ID, so removing a sentence
// from the special-job notice takes its bubbles with it.
const BUBBLES = {
  you: ["You: ", "ml-auto max-w-[85%] wrap-anywhere rounded-2xl rounded-br-md bg-ink px-4 py-2.5 text-white"],
  reply: ["Cal Wire: ", "mr-auto max-w-[85%] wrap-anywhere rounded-2xl rounded-bl-md bg-raised px-4 py-2.5"],
};
function addBubble(kind, lines) {
  const [who, classes] = BUBBLES[kind];
  const item = document.createElement("li");
  item.className = classes;
  const speaker = document.createElement("span");
  speaker.className = "sr-only";
  speaker.textContent = who;
  item.append(speaker, ...lines.map((line, index) => {
    const part = document.createElement("p");
    if (index) part.className = "mt-2";
    part.textContent = line;
    return part;
  }));
  chatLog.append(item);
  followChat = true;
  chatLog.scrollTop = chatLog.scrollHeight;
  return item;
}

function setOptionsForChat(choices) {
  options = choices;
  chatLog.querySelector(".reply-choices")?.remove();
  if (!choices.length || !chat.length) return;
  const box = document.createElement("div");
  box.className = "reply-choices";
  for (const option of choices) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = option.label;
    if (option.label !== option.text) button.setAttribute("aria-label", option.label + ". " + option.text);
    button.addEventListener("click", () => {
      say(option.text);
      sayInput.focus({preventScroll:true});
    });
    box.append(button);
  }
  chatLog.lastElementChild.append(box);
  chatLog.scrollTop = chatLog.scrollHeight;
}

// Keep the newest reply readable as the phone keyboard or viewport
// changes size, without pulling a reader away from earlier messages.
let followChat = true;
chatLog.addEventListener("scroll", () => {
  followChat = chatLog.scrollHeight - chatLog.clientHeight - chatLog.scrollTop < 24;
});
new ResizeObserver(() => {
  if (followChat && chatLog.clientHeight) chatLog.scrollTop = chatLog.scrollHeight;
}).observe(chatLog);

const idea = $("#idea");
const mode = $("#mode");
const undoButton = $("#undo-chat");
const redoButton = $("#redo-chat");
const trial = $("#trial");
const compare = $("#compare");
const initialMode = assist ? "Design chat" : "Built-in commands";
mode.textContent = initialMode;
function syncTrial() {
  const base = revisions.original;
  root.toggleAttribute("data-trial", !!base);
  show(trial, !!base);
  $("#start-guide").disabled = pending || !!base;
  $("#edit-settings").disabled = comparing;
  $('[data-opens="send-dialog"]').disabled = pending || !!base;
  undoButton.hidden = pending || !!base || !revisions.canUndo;
  redoButton.hidden = pending || !revisions.canRedo;
  gateTabs.inert = comparing;
  gateTabs.hidden = comparing || gateList(state.config).length < 2;
  sayForm.inert = comparing;
  const actions = chatLog.querySelector(".reply-choices");
  if (actions) actions.inert = comparing || pending;
  if (!base) return;
  $("#trial-title").textContent = comparing ? "Original" : "Preview";
  $("#trial-delta").textContent = comparing ? "Your starting design" : comparison(base.state.config, state.config);
  compare.textContent = comparing ? "Show preview" : "Show original";
  compare.setAttribute("aria-pressed", String(comparing));
  for (const button of trial.querySelectorAll("button")) button.disabled = pending;
  $("#keep").disabled ||= comparing;
}

function busy(active) {
  pending = active;
  sayForm.querySelector("[type=submit]").disabled = active;
  $("#say-mic").disabled = active;
  show($("#stop-reply"), active);
  syncTrial();
}
function historyAction(action) {
  if (pending) return;
  const wasTrial = !!revisions.original;
  if (!settings.hidden) setSettings(false);
  comparing = false;
  if (action === "keep") {
    revisions.keep();
    syncTrial();
    mode.textContent = "Changes kept";
  } else {
    const destination = action === "undo" ? revisions.back(snapshot()) : revisions.forward(snapshot());
    if (!destination) {
      mode.textContent = action === "undo" ? "Nothing to undo" : "Nothing to redo";
      return;
    }
    showAll(destination.state, destination.chat, destination);
    mode.textContent = wasTrial ? "Original restored" : action === "undo" ? "Edit undone" : "Edit restored";
  }
  persist();
  sayInput.focus({ preventScroll:true });
}
compare.addEventListener("click", () => {
  if (!settings.hidden) setSettings(false);
  comparing = !comparing;
  syncTrial();
  draw(comparing ? revisions.original.state.config : state.config, 3, true);
});
$("#keep").addEventListener("click", () => historyAction("keep"));
$("#discard").addEventListener("click", () => historyAction("undo"));
undoButton.addEventListener("click", () => historyAction("undo"));
redoButton.addEventListener("click", () => historyAction("redo"));

function applyView(reading) {
  if (!reading.camera || !model) return;
  model.fit(reading.camera);
}

async function say(text) {
  const phrase = text.trim();
  if (!phrase || pending || comparing) return;
  const choice = chooseOption(phrase.toLowerCase().replace(/[?!.]+$/, ""), options);
  const answering = chat.at(-1)?.lines.at(-1)?.endsWith("?") && /^(yes|no|sure|yeah|yep|nope|do it)[.!]?$/i.test(phrase);
  const command = !choice && historyCommand(phrase, !!revisions.original && !answering);
  if (command) return historyAction(command);
  show($("#starters"), false);
  if (/^(reset|start over|reset (it|the design))[.!]?$/i.test(phrase)) return $("#reset-dialog").showModal();
  const said = submitSentence(state, phrase).sentences.at(-1);
  const mine = era;
  const original = state;
  busy(true);
  const bubbles = [addBubble("you", [said.text])];
  const view = { ...model?.context(), activeGate:activeGate+1, gateFocused, options,
    original: revisions.original?.state.config, previous: revisions.original ? undefined : revisions.previous?.state.config };
  let reading = quickReading(said.text, state.config, view);
  const ask = assist && !reading;
  if (ask) {
    mode.textContent = "Reading your request…";
    const waiting = addBubble("reply", ["Thinking…"]);
    waiting.classList.add("thinking");
    // Stop applying this turn immediately, even if a provider request is
    // already billable. Never retry or issue another request automatically.
    $("#stop-reply").onclick = () => {
      era++;
      $("#stop-reply").onclick = null;
      waiting.remove();
      bubbles[0].remove();
      if (!sayInput.value) sayInput.value = phrase;
      busy(false);
      mode.textContent = "Reply stopped";
      show($("#starters"), !chat.length);
      sayInput.focus({preventScroll:true});
    };
    const context = chat.length > 10 ? [...chat.slice(0,2), ...chat.slice(-8)] : chat;
    const earlier = context.map(message => ({ role: message.kind === "you" ? "user" : "assistant", text: message.lines.join(" ") }));
    reading = await assist(said.text, state.config, earlier, view);
    if (era !== mine) return;
    waiting.remove();
    $("#stop-reply").onclick = null;
  }
  mode.textContent = ask ? (reading ? "AI response" : "AI unavailable · Built-in commands") : assist ? "Design controls" : initialMode;
  reading ||= localReading(said.text, original.config, view);
  if (state !== original || activeGate + 1 !== view.activeGate) {
    mode.textContent = "Newer edits kept";
    // A direct edit made while waiting takes precedence over a stale answer.
    view.activeGate = activeGate + 1;
    view.gateFocused = gateFocused;
    reading = { patch: {}, unclear: [], informational:true, reply: "I kept your newer edits. You can send that request again." };
    if (!sayInput.value) sayInput.value = phrase;
  }
  if ((reading.motion || reading.camera) && !model) {
    reading = { ...reading, motion:null, camera:null, options:[], reply:Object.keys(reading.patch).length
      ? null : "The 3D view isn’t available right now. You can still edit your design." };
  }
  const result = finishTurn(state,said,reading,view);
  if (result.changed) revisions.record(snapshot(), result.trial);
  activeGate = result.activeGate;
  gateFocused = result.gateFocused;
  if (result.changed || reading.unclear.length || result.state.sentences.at(-1).notes.length) {
    update(result.state, true);
  } else {
    // A question needs no mesh rebuild, camera jump or lost manual zoom.
    state = result.state;
    if (reading.select || reading.focus) renderControls(state);
  }
  if (result.face && !reading.camera && (reading.select || !view.visibleWalls?.includes(result.face))) model?.face(result.face);
  applyView(reading);
  if (reading.motion) model.operate(reading.motion);
  const { lines } = result;
  bubbles.push(addBubble("reply", lines));
  const sentence = state.sentences.at(-1).id;
  for (const bubble of bubbles) bubble.dataset.sentence = sentence;
  chat.push({ kind: "you", lines: [said.text], sentence }, { kind: "reply", lines, sentence });
  setOptionsForChat(result.options);
  persist();
  busy(false);
}

for (const button of root.querySelectorAll("#starters button")) {
  button.addEventListener("click", () => {
    sayInput.value = button.textContent.trim();
    sayInput.focus();
  });
}
function submitMessage() {
  if (pending) return;
  const box = guiding ? idea : sayInput;
  const text = box.value.trim();
  if (!text) {
    box.focus();
    return;
  }
  if (guiding) {
    if (Object.keys(state.config).some(key => guide.config[key] !== state.config[key])) update({ ...state, config: guide.config });
    leaveGuide();
  }
  box.value = "";
  say(text);
  sayInput.focus({ preventScroll: true });
}
sayForm.addEventListener("submit", event => { event.preventDefault(); submitMessage(); });
$("#draw-idea").addEventListener("click", submitMessage);
for (const box of [sayInput, idea]) box.addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    submitMessage();
  }
});

// Settings occupy the same pane as chat. The model stays interactive.
const settings = $("#settings-panel");
let fieldStart;
function changeField(name, value, index = activeGate, from = state.config) {
  gateFocused = name.startsWith("gate");
  const list = gateList(from);
  if (!name.startsWith("gate") || list.length < 2) return update(setControl({ ...state,config:from }, name, value));
  if (name === "gate" && value === "none") list.splice(index, 1);
  else {
    const changed = setControl({ config: gateConfig(from, index) }, name, value);
    list[index] = gateList(changed.config)[0];
  }
  update({ ...state, config: applyPatch(from, gatePatch(list)) });
}
const syncPosition = placement($("#settings-position"), offset => changeField("gateOffset", offset));
function setSettings(open) {
  show(settings, open);
  show($("#conversation"), !open);
  root.toggleAttribute("data-settings", open);
  $("#edit-settings").setAttribute("aria-expanded", String(open));
  if (open) {
    renderControls(state);
    controls.scrollTop = 0;
    $("#settings-title").focus({ preventScroll: true });
  } else {
    for (const input of controls.querySelectorAll("[aria-invalid]")) input.removeAttribute("aria-invalid");
    $("#edit-settings").focus({ preventScroll: true });
    chatLog.scrollTop = chatLog.scrollHeight;
  }
}
controls.addEventListener("keydown", event => {
  if (event.key === "Enter" && event.target.type === "text") {
    event.preventDefault();
    if (!event.target.hasAttribute("aria-invalid")) event.target.blur();
  }
});
$("#edit-settings").addEventListener("click", () => setSettings(settings.hidden));
$("#close-settings").addEventListener("click", () => setSettings(false));
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && !settings.hidden && !root.querySelector("dialog[open]")) setSettings(false);
});
controls.addEventListener("submit", event => event.preventDefault());
controls.addEventListener("change", ({ target }) => {
  const { name, type, checked, value } = target;
  if (!name || type === "text") return;
  changeField(name, type === "checkbox" ? String(checked) : value);
});
// Typing "12" passes through "1". Recalculate from the starting sketch
// so a partial value never permanently clamps the nearest gate gap.
controls.addEventListener("focusin", ({ target }) => {
  if (target.type === "text") {
    fieldStart = state.config;
    target.select();
  }
});
controls.addEventListener("input", ({ target }) => {
  if (target.type !== "text") return;
  const { name, value } = target;
  const length = parseLength(value);
  const invalid = !Number.isFinite(length) || !length || /^\s*[-−]/.test(value);
  if (invalid || (name === "person" && (length < 4 || length > 7))) {
    target.setAttribute("aria-invalid", "true");
    $("#note-" + name).classList.remove("frame-info");
    $("#note-" + name).textContent = name === "person" ? "Use 4–7 ft for the person." : "Enter a length like 8 ft or 8 ft 6 in.";
    return;
  }
  target.removeAttribute("aria-invalid");
  const [lo,hi] = limits(gateConfig(state.config,activeGate),name);
  if (name !== "person" && (length < lo || length > hi)) {
    $("#note-" + name).classList.remove("frame-info");
    $("#note-" + name).textContent = hi < lo ? "Widen the wall to at least 4 ft first."
      : `Preview range: ${formatFeet(lo)} to ${formatFeet(hi)}. Cal Wire can review other sizes.`;
    // Don't replace the visible sketch with a clamped version while the
    // customer is still typing. An explicit out-of-range size is retained
    // as a special request on blur.
    target.dataset.pendingSize = "true";
    return;
  }
  delete target.dataset.pendingSize;
  changeField(name, value, activeGate, fieldStart);
});
controls.addEventListener("focusout", ({ target }) => {
  if (target.type === "text" && !target.hasAttribute("aria-invalid")) {
    if (target.dataset.pendingSize) changeField(target.name,target.value,activeGate,fieldStart);
    target.value = formatFeet(gateConfig(state.config,activeGate)[target.name]);
  }
  delete target.dataset.pendingSize;
  fieldStart = undefined;
});

// Saved chats. A name the visitor enters is a profile, and its chat and
// design are kept in this browser only. A browser that blocks storage just
// doesn't save.
const STORE_KEY = "calwire-designer";
const welcome = $("#welcome-dialog");
const welcomeForm = $("#welcome-form");
const greeting = chatLog.firstElementChild;
let store = emptyStore();
try {
  store = parseStore(localStorage.getItem(STORE_KEY));
} catch {}

function writeStore() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {}
}
function profileContents() {
  const wall = gateList(state.config)[activeGate]?.gateWall;
  return {state,chat,focus:{wall, gateFocused, offer:options.length > 0}};
}
function persist() {
  if (!store.current || revisions.original) return;
  store = putProfile(store, store.profiles[store.current].name, profileContents());
  writeStore();
}
const profileName = () => (store.current ? store.profiles[store.current].name : "");

// Shows a whole chat and design at once: a saved one, or a fresh start.
function showAll(next, messages, selection, savedFocus) {
  era++;
  comparing = false;
  $("#stop-reply").onclick = null;
  if (selection === undefined) revisions.clear();
  busy(false);
  mode.textContent = initialMode;
  if (selection === undefined) idea.value = sayInput.value = "";
  const focus = selection ?? resumeFocus({state:next,chat:messages,focus:savedFocus});
  gateFocused = focus.gateFocused;
  state = next;
  activeGate = focus.activeGate;
  chat = messages;
  requestId = undefined;
  chatLog.replaceChildren(greeting);
  show($("#starters"), !chat.length);
  for (const message of chat) addBubble(message.kind, message.lines).dataset.sentence = message.sentence;
  setOptionsForChat(focus.options);
  render();
}
let filledName = "";
function showProfile() {
  $("#intro-text").textContent = store.current
    ? `${profileName()}, your design is saved in this browser. Type or say what you’d like to change.`
    : "Tell me what you need to store or what you’d like to change.";
  $("#profile-button").textContent = store.current ? `Saved for ${profileName()}` : "Add your name to save this chat";
  // The send form starts with the profile's name, unless one was typed there.
  const sender = $("#send-form").elements.name;
  if (!sender.value || sender.value === filledName) sender.value = filledName = profileName();
}

function openProfile(name) {
  const key = profileKey(name);
  if (key === (store.current ?? "")) return;
  const saved = key ? restore(store.profiles[key]) : null;
  // A saved name brings its chat back. A new name keeps the chat on screen
  // when it had no name yet. Anything else starts fresh.
  $("#send-form").reset();
  $("#send-status").textContent = "";
  requestId = undefined;
  if (saved) showAll(saved.state, saved.chat, undefined, saved.focus);
  else if (!key || store.current) showAll(createState(), []);
  store = key ? putProfile(store, name, profileContents()) : { ...store, current: null };
  writeStore();
  showProfile();
}

function fillWelcome() {
  welcomeForm.elements.profile.value = profileName();
  const list = $("#saved-profiles");
  const names = profileNames(store);
  show(list, names.length > 0);
  list.replaceChildren(list.firstElementChild, ...names.map(name => {
    const pick = document.createElement("button");
    pick.type = "button";
    pick.className = "link";
    pick.textContent = name;
    pick.addEventListener("click", () => { welcomeForm.elements.profile.value = name; });
    return pick;
  }));
}
welcomeForm.addEventListener("submit", event => {
  event.preventDefault();
  openProfile(welcomeForm.elements.profile.value);
  welcome.close();
  if (guiding) leaveGuide();
});

// Reset asks first, then clears the chat and the design.
$("#reset-confirm").addEventListener("click", () => {
  showAll(createState(), []);
  persist();
  $("#reset-dialog").close();
  sayInput.focus();
});

// A linked layout starts a guest copy. Never autosave it over an active
// profile, or send the previous visitor’s conversation to the assistant.
const shared = readLayout(location.hash);
const brokenLink = !shared && location.hash.startsWith("#cw");
if (shared) store = { ...store, current:null };
// Someone coming back gets the chat they left.
const returning = store.current ? restore(store.profiles[store.current]) : null;
if (shared) showAll({ ...createState(), config:shared }, []);
else if (returning) showAll(returning.state, returning.chat, undefined, returning.focus);
else {
  store = { ...store, current: null };
  render();
}
showProfile();
if (shared) $("#intro-text").textContent = "You’re editing a copy of the shared layout. Add a name to save it on this device.";
if (brokenLink) {
  $("#link-alert").hidden = false;
  $("#link-alert").textContent = "This layout link is incomplete or unsupported. The shared design didn’t load.";
}

// Settings and the other panels open over the page, so the chat and model keep the screen.
for (const button of root.querySelectorAll("[data-opens]")) {
  const dialog = $("#" + button.dataset.opens);
  button.addEventListener("click", () => {
    if (dialog === welcome) fillWelcome();
    if (dialog.id === "send-dialog") renderLayout(state.config);
    dialog.showModal();
    if (dialog.id === "send-dialog") dialog.scrollTop = 0;
  });
  dialog.addEventListener("click", event => {
    if (event.target === dialog || event.target.closest("[data-close]")) dialog.close();
  });
}

// The guide shares the real canvas. Skipping leaves the original design intact.
function setGuide(active) {
  guiding = active;
  root.toggleAttribute("data-guiding", active);
  show($("#guide"), active);
  show($("#conversation"), !active);
  show($("#saved-entry"), active && profileNames(store).length > 0);
}
function leaveGuide() {
  setGuide(false);
  render();
  $("#start-guide").focus({ preventScroll: true });
  chatLog.scrollTop = chatLog.scrollHeight;
}
const guide = createGuide(root, {
  preview: draw,
  hasProfile: name => Object.hasOwn(store.profiles, profileKey(name)),
  cancel: leaveGuide,
  finish(config, name) {
    update({ ...state, config });
    if (name) openProfile(name);
    leaveGuide();
    model?.fit();
  },
});
function startGuide() {
  if (!settings.hidden) setSettings(false);
  setGuide(true);
  guide.start(state.config, !!store.current);
}
$("#start-guide").addEventListener("click", startGuide);
if (!shared && !brokenLink && !returning && !store.seen) {
  store = { ...store, seen: true };
  writeStore();
  startGuide();
}

// Back returns to the page the customer came from. Arriving from elsewhere,
// or by typing the address, it goes to the homepage.
$("#back").addEventListener("click", event => {
  if (!document.referrer.startsWith(location.origin + "/") || history.length < 2) return;
  event.preventDefault();
  history.back();
});

// Use the same recognition session for the first idea and subsequent edits.
const mic = $("#say-mic");
const ideaMic = $("#idea-mic");
const voiceNote = "Your browser may send audio to its speech service.";
const buttons = [mic, ideaMic];
let dictation;
const speech = createSpeech({
  onInterim(text) { if (dictation?.era === era) dictation.box.value = text; },
  onFinal(text) {
    if (dictation?.era !== era || !settings.hidden || dictation.box !== (guiding ? idea : sayInput)) return;
    dictation.box.value = text;
    submitMessage();
  },
  onState(status) {
    if (!dictation) return;
    const { button, note } = dictation;
    button.setAttribute("aria-pressed", String(status === "listening"));
    if (status === "listening") note.textContent = "Listening… " + voiceNote;
    if (status === "idle" && note.textContent.startsWith("Listening")) note.textContent = "";
    if (status === "denied") note.textContent = "Microphone access is off. Type instead.";
    if (status === "error") note.textContent = "We couldn’t hear that. Try again or type.";
  },
});
if (speech.supported) {
  ideaMic.append(mic.querySelector("svg").cloneNode(true));
  for (const button of buttons) {
    show(button, true);
    button.title = voiceNote;
    button.setAttribute("aria-description", voiceNote);
    button.addEventListener("click", () => {
      if (button.getAttribute("aria-pressed") === "true") return speech.stop();
      const note = button === mic ? $("#say-note") : $("#idea-note");
      show(note, true);
      dictation = { button, note, box: button === mic ? sayInput : idea, era };
      speech.start();
    });
  }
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
  if (sending || revisions.original || pending) return;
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
  model = createModel($("#model-canvas"), {
    reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
    onView: markView,
    onSelect: active => { holdingGate = active; showHint(); },
    onGatePress: wall => {
      if (comparing || guiding) return;
      const index = gateList(state.config).findIndex(g => g.gateWall === wall);
      if (index !== -1) selectGate(index,false);
    },
    onGateMove: (offset, wall) => {
      if (comparing) return;
      if (guiding) return guide.moveGate(offset, wall);
      activeGate = Math.max(0, gateList(state.config).findIndex(g => g.gateWall === wall));
      changeField("gateOffset", offset);
    },
  });
  model.update(viewConfig, viewStep);
} catch {
  dropModel();
}
