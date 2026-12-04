// Connects the design page to the designer's rules. This is the only
// designer module that touches the page.
import { GATES, GATE_NAMES, WALLS, WALL_NAMES, formatFeet, gateReach, summaryLines } from "./config.js";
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
  const reach = Math.floor(gateReach(config) * 2) / 2;
  const slider = field("gateOffset");
  slider.min = -reach;
  slider.max = reach;
  slider.value = config.gateOffset;
  show(slider.closest("label"), config.gate !== "none" && reach > 0);
}

function renderSummary(current) {
  const lines = summaryLines(current.config);
  $("#summary").replaceChildren(...lines.map(line => {
    const item = document.createElement("li");
    item.textContent = line;
    return item;
  }));
  $("#model-canvas").setAttribute("aria-label", lines.join(". "));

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

async function say(text) {
  // What the fixed rules make of it. Used as it is when Claude isn't there.
  const byRules = submitSentence(state, text);
  if (byRules === state) return;
  const said = byRules.sentences.at(-1);
  const mine = era;
  const bubbles = [addBubble("you", [said.text])];

  let reading = null;
  if (assist) {
    const waiting = addBubble("reply", ["…"]);
    waiting.classList.add("motion-safe:animate-pulse");
    waiting.setAttribute("aria-hidden", "true");
    // Claude gets the last few messages, so "the other side" means something.
    const earlier = chat.slice(-10).map(message => ({ role: message.kind === "you" ? "user" : "assistant", text: message.lines.join(" ") }));
    reading = await assist(said.text, state.config, earlier);
    // The chat was reset or swapped while waiting, so this answer has no home.
    if (era !== mine) return;
    waiting.remove();
  }
  // The design may have changed while waiting, so the answer goes on top of it.
  const before = state;
  update(reading ? submitReading(state, said.text, { ...reading, notes: said.notes }) : submitSentence(state, said.text));
  const lines = reading?.reply ? [reading.reply] : replyLines(before, state);
  bubbles.push(addBubble("reply", lines));
  const sentence = state.sentences.at(-1).id;
  for (const bubble of bubbles) bubble.dataset.sentence = sentence;
  chat.push({ kind: "you", lines: [said.text], sentence }, { kind: "reply", lines, sentence });
  persist();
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

// The gate slider moves the gate as it's dragged, not only when it's let go.
controls.addEventListener("input", event => {
  if (event.target.name === "gateOffset") update(setControl(state, "gateOffset", event.target.value));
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
  state = next;
  chat = messages;
  requestId = undefined;
  chatLog.replaceChildren(greeting);
  for (const message of chat) addBubble(message.kind, message.lines).dataset.sentence = message.sentence;
  render();
}
let filledName = "";
function showProfile() {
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

// A first visit starts with how it works.
if (!store.seen) {
  store = { ...store, seen: true };
  writeStore();
  fillWelcome();
  welcome.showModal();
}

// Back returns to the page the customer came from. Arriving from elsewhere,
// or by typing the address, it goes to the homepage.
$("#back").addEventListener("click", event => {
  if (!document.referrer.startsWith(location.origin + "/") || history.length < 2) return;
  event.preventDefault();
  history.back();
});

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
  model = createModel($("#model-canvas"), {
    reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
    onGateMove: offset => update(setControl(state, "gateOffset", offset)),
  });
  model.update(state.config);
} catch {
  dropModel();
}
