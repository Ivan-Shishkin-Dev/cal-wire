const MAX_PLAN = 5 * 1024 * 1024;
const REQUEST_LIMIT = MAX_PLAN + 32 * 1024;
const INBOX = "/quote-inbox";
const ID = /^\d{13}-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const fields = { name: 100, company: 100, email: 150, location: 120, product: 150, details: 1400 };

// Permanent redirects from the old cawire.com site to the closest page here.
// Write old paths in lowercase with no slash at the end.
const redirects = {
  "/about-us": "/",
  "/contact-us": "/#quote",
  "/resources": "/#resources",
  "/wire-mesh-products": "/#products",

  // Service pages
  "/service": "/#products",
  "/service/partition-walls": "/#products",
  "/service/partition-walls/heavy-duty-wire-mesh": "/products/type-333/",
  "/service/partition-walls/welded-wire-mesh": "/products/type-202/",
  "/service/partition-walls/welded-wire-panels": "/products/type-202/",
  "/service/partition-walls/woven-wire-mesh": "/products/type-101/",
  "/service/pallet-racking-protection": "/products/guarding/",
  "/service/window-guards": "/products/guarding/",
  "/service/wire-mesh-machine-guarding": "/products/guarding/",
  "/service/wire-mesh-lockers": "/products/stor-n-lock/",
  "/service/wire-mesh-lockers/specialty-lockers-ta-50": "/products/ta-50/",
  "/service/wire-mesh-lockers/wire-mesh-tenant-lockers": "/products/stor-n-lock/",
  "/service/wire-mesh-lockers/wire-storage-lockers": "/products/stor-n-lock/",
  "/service/wire-mesh-panels": "/shop/",
  "/service/wire-mesh-panels/stainless-steel-wire-mesh": "/shop/",
  "/service/wire-mesh-panels/wire-mesh-railing": "/products/mesh-infill/",
  "/service/wire-mesh-storage-cages": "/#products",

  // Older addresses that cawire.com was already redirecting
  "/cages-for-commercial-storage": "/#products",
  "/heavyduty-wire-mesh": "/products/type-333/",
  "/infill-panels": "/products/mesh-infill/",
  "/infillpanels": "/products/mesh-infill/",
  "/quality-machine-guarding": "/products/guarding/",
  "/safety-pallet-rack-backing": "/products/guarding/",
  "/specialty-lockersta-50": "/products/ta-50/",
  "/stainless-steel-wire-mesh": "/shop/",
  "/storage-tenant": "/products/stor-n-lock/",
  "/tenant-storage-systems": "/products/stor-n-lock/",
  "/welded-wire": "/products/type-202/",
  "/welded-wire-mesh": "/products/type-202/",
  "/window-guards": "/products/guarding/",
  "/wire-mesh": "/shop/",
  "/wire-mesh-pallet-rack-decking": "/products/guarding/",
  "/wire-mesh-panels": "/shop/",
  "/wire-mesh-tenant-lockers": "/products/stor-n-lock/",
  "/wire-mesh-welded-mesh-products": "/products/type-202/",
  "/wire-welded-mesh": "/products/type-202/",
  "/woven-wire-mesh": "/products/type-101/",

  // Old shop pages, in English and Spanish
  "/cart": "/shop/",
  "/carrito": "/shop/",
  "/checkout": "/shop/",
  "/finalizar-comprar": "/shop/",
  "/my-account": "/shop/",
  "/mi-cuenta": "/shop/",
  "/tienda": "/shop/",

  // Product PDFs
  "/wp-content/uploads/2020/03/101.pdf": "/docs/type-101.pdf",
  "/wp-content/uploads/2020/03/202specs.pdf": "/docs/type-202.pdf",
  "/wp-content/uploads/2020/03/type-202-web.pdf": "/docs/type-202.pdf",
  "/wp-content/uploads/2020/03/333.pdf": "/docs/type-333.pdf",
  "/wp-content/uploads/2020/03/333specs.pdf": "/docs/type-333.pdf",
  "/wp-content/uploads/2020/03/custom-infill-panels.pdf": "/docs/mesh-infill.pdf"
};

// Groups of old pages: shop products and categories, then blog archives.
const redirectGroups = [
  [/^\/(shop|product-category)\/./, "/shop/"],
  [/^\/(category|tag|author)\/./, "/blog/"],
  [/^\/blog\/page\/\d+$/, "/blog/"],
  [/^\/20\d\d(\/\d\d){0,2}$/, "/blog/"]
];

function redirect(request, url) {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const path = url.pathname.toLowerCase().replace(/\/+$/, "");
  const target = Object.hasOwn(redirects, path) ? redirects[path] : redirectGroups.find(([pattern]) => pattern.test(path))?.[1];
  if (!target) return null;
  const location = new URL(target, url.origin);
  location.search = url.search;
  return Response.redirect(location.href, 301);
}

// Show the site's own "not found" page, but keep the 404 status. Some hosts
// serve 404.html at /404, so try both.
async function serveAsset(request, env) {
  const response = await env.ASSETS.fetch(request);
  if (response.status !== 404 || (request.method !== "GET" && request.method !== "HEAD")) return response;
  for (const path of ["/404.html", "/404"]) {
    const page = await env.ASSETS.fetch(new Request(new URL(path, request.url), { method: request.method }));
    if (page.status === 200) return new Response(page.body, { status: 404, headers: page.headers });
  }
  return response;
}

function reply(message, status = 200) {
  return Response.json({ message }, { status, headers: { "Cache-Control": "no-store" } });
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}

function isStaff(request, env) {
  const email = request.headers.get("oai-authenticated-user-email")?.toLowerCase();
  return Boolean(email && (env.QUOTE_INBOX_READERS || "").toLowerCase().split(",").map(v => v.trim()).includes(email));
}

function keyFor(id) {
  // Reverse timestamp orders the inbox newest first with native bucket pagination.
  return "inquiries/" + (9999999999999 - Number(id.slice(0, 13))).toString().padStart(13, "0") + "/" + id;
}

async function readPlan(file) {
  if (!file || !file.size) return null;
  if (file.size > MAX_PLAN) throw new Error("Choose a plan under 5 MB.");
  const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const starts = signature => signature.every((n, i) => bytes[i] === n);
  const ext = starts([0x25,0x50,0x44,0x46,0x2d]) ? "pdf" : starts([0xff,0xd8,0xff]) ? "jpg" : starts([137,80,78,71,13,10,26,10]) ? "png" : "";
  if (!ext) throw new Error("Choose a PDF, JPG, or PNG plan.");
  return { file, filename: "project-plan." + ext };
}

const recipients = ["info@cawire.com", "jj@cawire.com"];

function asBase64(bytes) {
  const chunks = [];
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 8192)));
  }
  return btoa(chunks.join(""));
}

async function notifySales(env, id, data) {
  if (!env.GMAIL_CLIENT_ID || !env.GMAIL_CLIENT_SECRET || !env.GMAIL_REFRESH_TOKEN || !env.GMAIL_SENDER) return "unconfigured";
  const stateKey = "delivery/" + id;
  const claim = await env.QUOTES.put(stateKey, "sending", { onlyIf: { etagDoesNotMatch: "*" } });
  if (!claim) return "already processed";
  let attemptedSend = false;
  try {
    const auth = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({ client_id: env.GMAIL_CLIENT_ID, client_secret: env.GMAIL_CLIENT_SECRET,
        refresh_token: env.GMAIL_REFRESH_TOKEN, grant_type: "refresh_token" }),
      signal: AbortSignal.timeout(10000)
    });
    if (!auth.ok) throw new Error("Sender authorization failed");
    const { access_token } = await auth.json();
    const boundary = "cw_" + id;
    const text = ["Name: " + data.get("name"), "Company: " + data.get("company"), "Work email: " + data.get("email"),
      "Location: " + data.get("location"), "Product: " + data.get("product"), "", data.get("details"), "", "Reference: " + id].join("\r\n");
    const lines = ["From: " + env.GMAIL_SENDER, "To: " + recipients.join(", "), "Reply-To: " + data.get("email"),
      "Subject: Cal Wire project quote request", "MIME-Version: 1.0", 'Content-Type: multipart/mixed; boundary="' + boundary + '"',
      "", "--" + boundary, "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64",
      "", asBase64(new TextEncoder().encode(text)).match(/.{1,76}/g).join("\r\n")];
    const plan = data.get("plan");
    if (plan?.size) {
      lines.push("--" + boundary, "Content-Type: application/octet-stream",
        'Content-Disposition: attachment; filename="' + plan.name + '"', "Content-Transfer-Encoding: base64", "",
        asBase64(new Uint8Array(await plan.arrayBuffer())).match(/.{1,76}/g).join("\r\n"));
    }
    lines.push("--" + boundary + "--", "");
    const raw = asBase64(new TextEncoder().encode(lines.join("\r\n"))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    attemptedSend = true;
    const sent = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST", headers: { Authorization: "Bearer " + access_token, "Content-Type": "application/json" },
      body: JSON.stringify({ raw }), signal: AbortSignal.timeout(18000)
    });
    if (!sent.ok) {
      attemptedSend = sent.status >= 500;
      throw new Error("Message was not confirmed");
    }
    await env.QUOTES.put(stateKey, "accepted");
    return "accepted";
  } catch {
    // Preserve an uncertain send for reconciliation before anyone resends it.
    if (attemptedSend) await env.QUOTES.put(stateKey, "unconfirmed");
    else await env.QUOTES.delete(stateKey);
    return "pending";
  }
}

async function receive(request, env, ctx) {
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return reply("Please use the Cal Wire quote form.", 403);
  const length = Number(request.headers.get("Content-Length"));
  if (!length || length > REQUEST_LIMIT) return reply("The request is too large or incomplete.", 413);
  if (!request.headers.get("Content-Type")?.startsWith("multipart/form-data")) return reply("Use the project quote form.", 415);
  let data;
  try { data = await request.formData(); } catch { return reply("The request could not be read.", 400); }
  const clean = new FormData();
  for (const [field, max] of Object.entries(fields)) {
    const raw = data.get(field);
    if (typeof raw !== "string" && raw !== null) return reply("Check your project fields.", 422);
    const value = (raw || "").trim();
    if (value.length > max) return reply("Please shorten the " + field + " field.", 422);
    clean.set(field, value);
  }
  if (!clean.get("name") || !clean.get("details") || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean.get("email"))) {
    return reply("Enter your name, work email, and project details.", 422);
  }
  let plan;
  try { plan = await readPlan(data.get("plan")); } catch (err) { return reply(err.message, 422); }
  if (plan) clean.set("plan", plan.file, plan.filename);
  const id = data.get("requestId") || (Date.now() + "-" + crypto.randomUUID());
  if (!ID.test(id) || Math.abs(Date.now() - Number(id.slice(0,13))) > 7 * 86400000) return reply("Refresh the form and try again.", 422);
  const payload = new Response(clean);
  // One conditional object write commits the contact details and plan together.
  const saved = await env.QUOTES.put(keyFor(id), await payload.arrayBuffer(), {
    httpMetadata: { contentType: payload.headers.get("Content-Type") },
    customMetadata: { label: encodeURIComponent(clean.get("company") || clean.get("name")) },
    onlyIf: { etagDoesNotMatch: "*" }
  });
  if (saved) ctx.waitUntil(notifySales(env, id, clean));
  return Response.json({ reference: id }, { status: saved ? 201 : 200, headers: { "Cache-Control": "no-store" } });
}

function page(title, body) {
  return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + title + ' | Cal Wire</title><link rel="stylesheet" href="/style.css"><main class="wrap section staff"><a href="/">Cal Wire</a><h2>' + title + '</h2>' + body + '</main></html>', {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" }
  });
}

async function inbox(request, env, url) {
  if (!isStaff(request, env)) return reply("This inbox is restricted to Cal Wire staff.", 403);
  const retry = request.method === "POST" && url.pathname.endsWith("/notify");
  if (request.method !== "GET" && !retry) return reply("Use GET.", 405);
  if (retry && request.headers.get("Origin") !== url.origin) return reply("Open the staff inbox to send.", 403);
  if (url.pathname === INBOX) {
    const result = await env.QUOTES.list({ prefix: "inquiries/", cursor: url.searchParams.get("after") || undefined, limit: 50, include: ["customMetadata"] });
    const items = result.objects.map(item => {
      const id = item.key.split("/").pop();
      const label = decodeURIComponent(item.customMetadata?.label || "Quote request");
      return '<li><a href="' + INBOX + '/' + id + '">' + escapeHtml(label) + '</a> · ' + escapeHtml(item.uploaded.toISOString().slice(0, 10)) + '</li>';
    }).join("");
    const next = result.truncated ? '<a href="?after=' + encodeURIComponent(result.cursor) + '">Older requests</a>' : "";
    return page("Quote inbox", items ? "<ul>" + items + "</ul>" + next : "<p>No quote requests yet.</p>");
  }
  const [, , id, action, ...extra] = url.pathname.split("/");
  if (!ID.test(id) || extra.length || (action && action !== "plan" && !retry)) return reply("Request not found.", 404);
  const obj = await env.QUOTES.get(keyFor(id));
  if (!obj) return reply("Request not found.", 404);
  const data = await new Response(obj.body, { headers: { "Content-Type": obj.httpMetadata.contentType } }).formData();
  const plan = data.get("plan");
  if (retry) {
    await notifySales(env, id, data);
    return Response.redirect(url.origin + INBOX + "/" + id, 303);
  }
  if (action === "plan") {
    if (!plan) return reply("No plan attached.", 404);
    return new Response(plan, { headers: { "Content-Type": "application/octet-stream", "Content-Disposition": 'attachment; filename="' + plan.name + '"', "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  }
  const labels = { name: "Name", company: "Company", email: "Work email", location: "Project location", product: "Product or application", details: "Project details" };
  const rows = Object.entries(labels).filter(([k]) => data.get(k)).map(([k,label]) => "<dt>" + label + "</dt><dd>" + escapeHtml(data.get(k)) + "</dd>").join("");
  const deliveryRecord = await env.QUOTES.get("delivery/" + id);
  const delivery = deliveryRecord ? await deliveryRecord.text() : "pending";
  const ready = Boolean(env.GMAIL_CLIENT_ID && env.GMAIL_CLIENT_SECRET && env.GMAIL_REFRESH_TOKEN && env.GMAIL_SENDER);
  const deliveryInfo = delivery === "accepted" ? "Accepted by the email sender." : delivery === "pending"
    ? (ready ? "Pending delivery." : "Email delivery is waiting for sender setup.") : "Check the sending mailbox to confirm delivery.";
  const notifyButton = ready && delivery === "pending" ? '<form method="post" action="' + INBOX + '/' + id + '/notify"><button class="button">Send email notification</button></form>' : '';
  return page("Quote request", '<a href="/quote-inbox">All inquiries</a><dl>' + rows + '</dl>' + (plan ? '<a href="' + INBOX + '/' + id + '/plan">Download project plan</a>' : '') + '<p>' + deliveryInfo + '</p>' + notifyButton);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      if (url.pathname === "/api/quotes") return request.method === "POST" ? await receive(request, env, ctx) : reply("Use the quote form.", 405);
      if (url.pathname === INBOX || url.pathname.startsWith(INBOX + "/")) return await inbox(request, env, url);
      const moved = redirect(request, url);
      if (moved) return moved;
      return env.ASSETS ? await serveAsset(request, env) : new Response("Page not found", {status:404});
    } catch {
      return reply("The request could not be completed. Please try again or email info@cawire.com.", 503);
    }
  }
};
