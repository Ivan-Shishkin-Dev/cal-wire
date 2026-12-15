// Connects the chat, saved profiles and guided setup to one design and canvas.
import { localQuestion, localReading, scopeText, priceQuestion, pricingReply } from "./conversation.js";
import { parseLength } from "./parse.js";
import { gaps, placement, travelNote } from "./placement.js";
import { createGuide, limits } from "./guide.js";
import { GATES, GATE_NAMES, WALLS, WALL_NAMES, formatFeet, drawable, summaryLines } from "./config.js";
import { emptyStore, parseStore, profileKey, profileNames, putProfile, restore } from "./profiles.js";
import { buildRequest, newRequestId, sendDesign } from "./send.js";
import { createSpeech } from "./speech.js";
import { createState, describeReason, reasons, removeSentence, replyLines, setControl, submitReading, submitSentence } from "./state.js";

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
let viewConfig;
let viewStep;
function draw(config, step = 3) {
  viewConfig = config;
  viewStep = step;
  $("#model-canvas").setAttribute("aria-label", (step === 0 ? "Frame preview. " : "") + summaryLines(config).join(". "));
  $("#scope").textContent = scopeText(config);
  show($("#scope"), !guiding || step === 1);
  showHint();
  try { model?.update(config, step); } catch { dropModel(); }
}
let holdingGate = false;
function showHint() {
  const hasGate = viewConfig.gate !== "none";
  const moving = hasGate && holdingGate;
  show($("#orbit-tip"), !moving);
  show($("#move-tip"), hasGate && !moving);
  show($("#zoom-tip"), !hasGate);
  show($("#gap-tip"), moving);
  if (moving) {
    const { left, right } = gaps(drawable(viewConfig));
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

function renderControls({ config }) {
  for (const name of ["system", "weave", "walls", "finish"]) field(name).value = String(config[name]);
  for (const name of ["width", "depth", "height", "gateWidth", "person"]) {
    if (document.activeElement !== field(name) && !field(name).hasAttribute("aria-invalid")) field(name).value = formatFeet(config[name]);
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
  show(field("ceiling").closest("label"), config.walls !== 1 || config.ceiling);
  syncPosition(config, config.gateWidth === drawable(config).gateWidth);
  for (const key of ["width", "depth", "height", "gateWidth", "person"]) {
    const input = field(key);
    const [min, max] = key === "person" ? [4, 7] : limits(config, key);
    const note = $("#note-" + key);
    input.setAttribute("aria-describedby", note.id);
    if (!input.hasAttribute("aria-invalid")) {
      note.textContent = config[key] < min || config[key] > max ? `Preview range: ${min}–${max} ft. Check with Cal Wire.` : "";
    }
  }
}

function renderSummary(current) {
  const lines = summaryLines(current.config);
  $("#quote-scope").textContent = scopeText(current.config);
  $("#quote-travel").textContent = travelNote(current.config);
  $("#summary").replaceChildren(...lines.map(line => {
    const item = document.createElement("li");
    item.textContent = line;
    return item;
  }));

  const why = reasons(current);
  show($("#special"), why.length > 0);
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

function render() {
  renderControls(state);
  renderSummary(state);
  if (!guiding) draw(state.config);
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

function update(next) {
  if (next === state) return;
  if (!pending && undo) { undo = null; undoButton.hidden = true; }
  state = next;
  requestId = undefined;
  render();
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
  chatLog.scrollTop = chatLog.scrollHeight;
  return item;
}

let undo;
const idea = $("#idea");
const mode = $("#mode");
const undoButton = $("#undo-chat");
const initialMode = assist ? "Design chat" : "Built-in commands";
mode.textContent = initialMode;
function busy(active) {
  pending = active;
  $("#start-guide").disabled = active;
  sayForm.querySelector("[type=submit]").disabled = active;
  $("#say-mic").disabled = active;
  undoButton.hidden = active || !undo;
}
function undoEdit() {
  if (!undo || pending) return;
  const previous = undo;
  showAll(previous.state, previous.chat);
  persist();
  mode.textContent = "Edit undone";
}
undoButton.addEventListener("click", undoEdit);

async function say(text) {
  const phrase = text.trim();
  if (!phrase || pending) return;
  show($("#starters"), false);
  if (/^(undo|undo (that|last change|the last change)|put it back)[.!]?$/i.test(phrase) && undo) return undoEdit();
  if (/^(reset|start over|reset (it|the design))[.!]?$/i.test(phrase)) return $("#reset-dialog").showModal();
  const said = submitSentence(state, phrase).sentences.at(-1);
  const mine = era;
  const original = state;
  busy(true);
  const bubbles = [addBubble("you", [said.text])];
  let reading = localQuestion(said.text, state.config);
  const ask = assist && !reading;
  if (ask) {
    mode.textContent = "Reading your request…";
    const waiting = addBubble("reply", ["Checking your layout…"]);
    const earlier = chat.slice(-10).map(message => ({ role: message.kind === "you" ? "user" : "assistant", text: message.lines.join(" ") }));
    reading = await assist(said.text, state.config, earlier);
    if (era !== mine) return;
    waiting.remove();
  }
  mode.textContent = ask ? (reading ? "AI response" : "AI unavailable · Built-in commands") : (assist ? "Design facts" : initialMode);
  reading ||= localReading(said.text, original.config);
  if (state !== original) {
    // A direct edit made while waiting takes precedence over a stale answer.
    reading = { patch: {}, unclear: [], reply: "You edited the model while I was working. I kept your latest changes. Try that request again." };
  }
  const before = state;
  const next = submitReading(state, said.text, { ...reading, notes: reading.notes ?? said.notes });
  const changed = Object.keys(next.config).some(key => before.config[key] !== next.config[key]);
  if (changed) undo = { state: before, chat: chat.slice() };
  update(next);
  const lines = reading.reply && !priceQuestion(said.text) ? [reading.reply] : replyLines(before, state);
  if (priceQuestion(said.text) && !changed) lines.splice(0, lines.length, scopeText(state.config));
  if (priceQuestion(said.text)) lines.push(pricingReply);
  bubbles.push(addBubble("reply", lines));
  const sentence = state.sentences.at(-1).id;
  for (const bubble of bubbles) bubble.dataset.sentence = sentence;
  chat.push({ kind: "you", lines: [said.text], sentence }, { kind: "reply", lines, sentence });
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
const syncPosition = placement($("#settings-position"), offset => update(setControl(state, "gateOffset", offset)));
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
  update(setControl(state, name, type === "checkbox" ? String(checked) : value));
});
controls.addEventListener("input", ({ target }) => {
  if (target.type !== "text") return;
  const { name, value } = target;
  const length = parseLength(value);
  const invalid = !Number.isFinite(length) || !length || /^\s*[-−]/.test(value);
  if (invalid || (name === "person" && (length < 4 || length > 7))) {
    target.setAttribute("aria-invalid", "true");
    $("#note-" + name).textContent = name === "person" ? "Use 4–7 ft for the person." : "Enter a length like 8 ft or 8 ft 6 in.";
    return;
  }
  target.removeAttribute("aria-invalid");
  update(setControl(state, name, value));
});
controls.addEventListener("focusout", ({ target }) => {
  if (target.type === "text" && !target.hasAttribute("aria-invalid")) target.value = formatFeet(state.config[target.name]);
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
function persist() {
  if (!store.current) return;
  store = putProfile(store, store.profiles[store.current].name, { state, chat });
  writeStore();
}
const profileName = () => (store.current ? store.profiles[store.current].name : "");

// Shows a whole chat and design at once: a saved one, or a fresh start.
function showAll(next, messages) {
  era++;
  undo = null;
  busy(false);
  mode.textContent = initialMode;
  idea.value = sayInput.value = "";
  state = next;
  chat = messages;
  requestId = undefined;
  chatLog.replaceChildren(greeting);
  show($("#starters"), !chat.length);
  for (const message of chat) addBubble(message.kind, message.lines).dataset.sentence = message.sentence;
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
  if (saved) showAll(saved.state, saved.chat);
  else if (!key || store.current) showAll(createState(), []);
  store = key ? putProfile(store, name, { state, chat }) : { ...store, current: null };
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

// Someone coming back gets the chat they left.
const returning = store.current ? restore(store.profiles[store.current]) : null;
if (returning) showAll(returning.state, returning.chat);
else {
  store = { ...store, current: null };
  render();
}
showProfile();

// Settings and the other panels open over the page, so the chat and model keep the screen.
for (const button of root.querySelectorAll("[data-opens]")) {
  const dialog = $("#" + button.dataset.opens);
  button.addEventListener("click", () => {
    if (dialog === welcome) fillWelcome();
    dialog.showModal();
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
if (!returning && !store.seen) {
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
  model = createModel($("#model-canvas"), {
    reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
    onView: markView,
    onSelect: active => { holdingGate = active; showHint(); },
    onGateMove: offset => guiding ? guide.moveGate(offset) : update(setControl(state, "gateOffset", offset)),
  });
  model.update(viewConfig, viewStep);
} catch {
  dropModel();
}
