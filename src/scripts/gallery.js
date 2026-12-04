const items = [...document.querySelectorAll(".gallery li")];
const viewer = document.querySelector(".gallery-viewer");
const part = name => viewer.querySelector(".viewer-" + name);
let current;

const shown = () => items.filter(item => !item.hidden);

function show(item) {
  const list = shown();
  const link = item.querySelector("a");
  current = item;
  part("image").src = link.href;
  part("image").alt = link.querySelector("img").alt;
  part("caption").textContent = link.dataset.caption;
  part("count").textContent = "Photo " + (list.indexOf(item) + 1) + " of " + list.length;
}

function move(step) {
  const list = shown();
  show(list[(list.indexOf(current) + step + list.length) % list.length]);
}

for (const item of items) {
  item.querySelector("a").addEventListener("click", event => {
    // Let people open a photo in a new tab as usual.
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    show(item);
    viewer.showModal();
  });
}
part("close").addEventListener("click", () => viewer.close());
part("previous").addEventListener("click", () => move(-1));
part("next").addEventListener("click", () => move(1));
viewer.addEventListener("keydown", event => {
  if (event.key === "ArrowLeft") move(-1);
  if (event.key === "ArrowRight") move(1);
});
// Return to the photo the visitor was last looking at.
viewer.addEventListener("close", () => {
  part("image").removeAttribute("src");
  current?.querySelector("a").focus();
});

const buttons = [...document.querySelectorAll("[data-gallery-filter]")];
function applyFilter(button) {
  const group = button.dataset.galleryFilter;
  for (const item of items) item.hidden = group !== "all" && item.dataset.group !== group;
  for (const other of buttons) other.setAttribute("aria-pressed", String(other === button));
  const count = shown().length;
  document.querySelector("#gallery-count").textContent = count + (count === 1 ? " photo shown" : " photos shown");
}

for (const button of buttons) {
  button.addEventListener("click", () => applyFilter(button));
}

const initialGroup = new URLSearchParams(window.location.search).get("group");
const initialFilter = buttons.find(button => button.dataset.galleryFilter === initialGroup);
if (initialFilter) applyFilter(initialFilter);
