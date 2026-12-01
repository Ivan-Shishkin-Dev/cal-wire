import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

const products = JSON.parse(await readFile(new URL("./products.json", import.meta.url), "utf8"));
const shop = [
  ["basket-square", "Basket square weave", "1 × 1 in.", "Square"],
  ["diamond", "Diamond weave", "1½ × 1½ in.", "Diamond"],
  ["open-square-1", "Open weave", "1 × 1 in.", "Square"],
  ["open-square-2", "Open weave", "2 × 2 in.", "Square"],
  ["open-welded", "Open welded mesh", "2 × 2 in.", "Square"],
  ["open-rectangular", "Open woven mesh", "1 × 2 in.", "Rectangular"],
];
const steel = {
  slug: "structural-steel", title: "Structural steel fabrication", name: "Custom fabrication",
  text: "Custom steel window and door frames for architectural openings. Share your plans so Cal Wire can review frame dimensions, connections, and the surrounding construction.",
  specs: [["Window frames", "Identify opening sizes, glazing details, and finish requirements."],
    ["Door frames", "Provide clear openings, door handing, and adjacent wall details."],
    ["Connections", "Include drawings of connections and site conditions for review."]],
  planning: "Send the schedule of openings, frame quantities, and available elevations or sections."
};

const escape = value => String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const detailPath = p => p === steel ? "/structural-steel/" : "/products/" + p.slug + "/";
const quoteLink = slug => "/?product=" + encodeURIComponent(slug) + "#quote";
const shopLabel = item => item[1] + " (" + item[2] + ")";
const pdfLink = p => '<a href="/docs/' + p.doc + '.pdf">Customer package (PDF)</a>';

function card(p) {
  const route = detailPath(p);
  const media = p.photo ? '<img class="card-photo ' + p.photo.split(".")[0] + '" src="/img/' + p.photo + '" alt="' + escape(p.alt) + '" loading="lazy">' : '<div class="mesh-art" aria-hidden="true"></div>';
  const label = p.slug === "ta-50" ? "TA-50 product details" : p.slug === "guarding" ? "Browse guarding solutions" : "Product details";
  return `<article class="card" data-group="${p.category}">
    ${media}<div class="card-content"><p class="eyebrow">${escape(p.name)}</p><h3><a href="${route}">${escape(p.title)}</a></h3>
    <p>${escape(p.text)}</p><div class="card-links"><a href="${route}">${label}</a>
    ${p.doc ? pdfLink(p) : ""}${p.slug === "guarding" ? '<a href="/structural-steel/">Structural steel</a>' : ""}
    <a class="quote-link" data-product="${p.slug}" href="${quoteLink(p.slug)}">Request pricing</a></div></div></article>`;
}

function detail(p) {
  const photo = p.photo ? `<figure class="product-photo ${p.slug}"><img src="/img/${p.photo}" alt="${escape(p.alt)}"></figure>` : "";
  const specs = p.specs.map(([label, value]) => `<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`).join("");
  const extra = p.slug === "guarding" ? '<p><a class="text-link" href="/structural-steel/">Explore structural steel fabrication</a></p>' : "";
  return `<section class="product-intro"><div class="wrap product-layout ${photo ? "" : "text-only"}"><div>
    <a class="back-link" href="/#products">All products</a><p class="eyebrow">${escape(p.name)}</p>
    <h1>${escape(p.title)}</h1><p class="lead">${escape(p.text)}</p>
    <a class="button" href="${quoteLink(p.slug)}">Request pricing</a></div>${photo}</div></section>
    <div class="wrap detail-body"><section><h2>Product details</h2><dl class="specs">${specs}</dl>${extra}</section>
    <section class="planning"><h2>Planning your project</h2><p>${escape(p.planning)}</p>${p.doc ? pdfLink(p) : ""}</section></div>`;
}

function meshShop() {
  const rows = shop.map(item => `<tr><th scope="row">${escape(item[1])}</th><td>${item[2]}</td><td>${item[3]}</td><td><a href="${quoteLink(item[0])}" aria-label="Request pricing for ${escape(shopLabel(item))}">Request pricing</a></td></tr>`).join("");
  return `<section class="product-intro"><div class="wrap product-layout text-only"><div>
    <a class="back-link" href="/#products">All products</a><p class="eyebrow">Wire mesh sheets</p>
    <h1>Mesh shop</h1><p class="lead">Compare mesh patterns and opening sizes. Select a pattern to request pricing for your sheet dimensions and quantity.</p></div></div></section>
    <section class="wrap mesh-sheets"><h2>Sheet options</h2><table><thead><tr><th>Pattern</th><th>Opening</th><th>Shape</th><th><span class="sr-only">Pricing</span></th></tr></thead><tbody>${rows}</tbody></table></section>`;
}

export async function buildCatalog(output) {
  const homePath = join(output, "index.html");
  const template = await readFile(homePath, "utf8");
  const [beforeMain, rest] = template.split('<main id="main">');
  const footer = rest.slice(rest.indexOf("</main>"));
  const option = (slug, title) => `<option value="${escape(title)}" data-slug="${slug}">${escape(title)}</option>`;
  const options = [...products, steel].map(p => option(p.slug, p.title))
    .concat(shop.map(item => option(item[0], shopLabel(item))), ['<option>Other / not sure</option>']);
  await writeFile(homePath, template.replace("<!-- catalog cards -->", products.map(card).join("\n")).replace("<!-- quote options -->", options.join("\n")));

  async function writePage(route, title, description, content, productSlug) {
    const top = beforeMain.replace(/<title>.*?<\/title>/, "<title>" + escape(title) + " | Cal Wire</title>")
      .replace(/(<meta name="description" content=")[^"]*"/, "$1" + escape(description) + '"')
      .replace('<script src="/app.js" defer></script>', "");
    const homeNav = html => html.replace(/href="#(top|products|applications|resources|quote)"/g, (_, anchor) =>
      'href="' + (anchor === "quote" && productSlug ? quoteLink(productSlug) : "/#" + anchor) + '"');
    const dir = join(output, route.slice(1));
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "index.html"), homeNav(top) + '<main id="main">' + content + homeNav(footer));
  }

  for (const product of [...products, steel]) {
    await writePage(detailPath(product), product.title, product.text, detail(product), product.slug);
  }
  await writePage("/shop/", "Mesh shop", "Browse wire mesh sheet patterns and request pricing from Cal Wire.", meshShop());
}
