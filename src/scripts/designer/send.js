// Sends a design to Cal Wire through the same Worker endpoint as the quote
// form, so it lands in the same inbox and email.
import { layoutLink } from "./layout.js";
import { detailsText } from "./state.js";

// The quote form's product names: "Woven wire partitions (square weave)".
export function productLabel(config, titles) {
  const title = titles[config.system];
  return config.system === "type-101" ? `${title} (${titles[config.weave]})` : title;
}

// Same shape as the quote form's request ID, which the Worker checks.
export const newRequestId = () => Date.now() + "-" + crypto.randomUUID();

export function buildRequest({ state, titles, email, name, snapshot, origin = globalThis.location?.origin, requestId = newRequestId() }) {
  const sender = String(email ?? "").trim();
  const data = new FormData();
  data.set("email", sender);
  // The Worker requires a name, so a design without one is filed under the email.
  data.set("name", String(name ?? "").trim() || sender);
  data.set("product", productLabel(state.config, titles));
  data.set("details", detailsText(state, origin ? layoutLink(state.config, origin) : ""));
  data.set("requestId", requestId);
  if (snapshot) data.set("plan", snapshot, "design-concept.png");
  return data;
}

export async function sendDesign(formData) {
  const response = await fetch("/api/quotes", { method: "POST", body: formData });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.reference) throw new Error("The design wasn't sent.");
  return result;
}
