const productSelect = document.querySelector("#quote-product");
const filters = [...document.querySelectorAll("[data-filter]")];
const cards = [...document.querySelectorAll("#catalog .card")];

function selectProduct(slug) {
  const option = [...productSelect.options].find(item => item.dataset.slug === slug && slug);
  if (option) productSelect.value = option.value;
}
selectProduct(new URLSearchParams(location.search).get("product"));
for (const link of document.querySelectorAll(".quote-link")) {
  link.addEventListener("click", event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    selectProduct(link.dataset.product);
    location.hash = "quote";
  });
}

function filterProducts(category) {
  let visible = 0;
  for (const card of cards) {
    card.hidden = category !== "all" && category !== card.dataset.group;
    if (!card.hidden) visible++;
  }
  for (const button of filters) button.setAttribute("aria-pressed", String(button.dataset.filter === category));
  document.querySelector("#result-count").textContent = visible + (visible === 1 ? " product shown" : " products shown");
}
for (const button of filters) button.addEventListener("click", () => filterProducts(button.dataset.filter));
for (const link of document.querySelectorAll("[data-category]")) {
  link.addEventListener("click", () => filterProducts(link.dataset.category));
}

const form = document.querySelector("#quote-form");
const status = document.querySelector("#form-status");

let requestId;
form.addEventListener("input", () => { requestId = undefined; });
form.addEventListener("submit", async event => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  const submit = form.querySelector('button[type="submit"]');
  if (submit.disabled) return;
  const data = new FormData(form);
  const plan = data.get("plan");
  if (plan && plan.size > 5 * 1024 * 1024) {
    status.textContent = "Choose a plan under 5 MB.";
    return;
  }
  requestId ||= Date.now() + "-" + crypto.randomUUID();
  data.set("requestId", requestId);
  submit.disabled = true;
  form.setAttribute("aria-busy", "true");
  status.textContent = "Sending your request...";
  try {
    const response = await fetch(form.action, { method: "POST", body: data });
    const result = await response.json();
    if (!response.ok || !result.reference) throw new Error(result.message || "Please try again or email info@cawire.com.");
    form.reset();
    requestId = undefined;
    status.textContent = "Cal Wire received your quote request. Reference: " + result.reference + ".";
  } catch (error) {
    status.textContent = error instanceof TypeError ? "We could not confirm receipt. Please retry or email info@cawire.com." : error.message;
  } finally {
    submit.disabled = false;
    form.removeAttribute("aria-busy");
  }
});
