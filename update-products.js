const fs = require("fs");
const path = require("path");
const cheerio = require("cheerio");

const BASE_URL = "https://global.ceskecukrovinky.sk";
const START_URL = "https://global.ceskecukrovinky.sk/2-vsechno";
const MIN_PRODUCTS = 100;

function supplierUrl(value, base = BASE_URL) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value, base);
    if (url.protocol === "https:" && url.origin === BASE_URL && !url.username && !url.password) {
      url.hash = "";
      return url.href;
    }
  } catch {}
  return "";
}

function validateCatalog(products, previous = []) {
  if (!Array.isArray(products) || !Array.isArray(previous)) throw new Error("Neplatny format katalogu");
  const minimum = Math.max(MIN_PRODUCTS, Math.ceil(previous.length * 0.9));
  if (products.length < minimum) throw new Error(`Neuplny katalog: ${products.length}, minimum ${minimum}. Povodny subor ostava.`);
  const ids = new Set(), urls = new Set(), supplierIds = new Set();
  for (const p of products) {
    if (!Number.isSafeInteger(p.id) || p.id < 1 || ids.has(p.id) || !p.name?.sk?.trim() ||
        !supplierUrl(p.url) || urls.has(p.url) ||
        !Number.isSafeInteger(p.supplierId) || p.supplierId <= 0 || supplierIds.has(p.supplierId) ||
        !["in","low","out","unknown"].includes(p.supplierStock) || !/^\d{4}-\d{2}-\d{2}$/.test(p.supplierCheckedOn || "") || !Array.isArray(p.images) || !p.images.length ||
        !p.images.every(x => typeof x === "string" && x.startsWith("https://") && supplierUrl(x)) ||
        !Number.isFinite(p.priceEUR) || p.priceEUR <= 0 || p.priceBasis !== "catalog" || !/^\d{4}-\d{2}-\d{2}$/.test(p.priceCheckedOn || "") || !Array.isArray(p.cat) ||
        !p.cat.every(c => typeof c === "string") ||
        !/^\d{4}-\d{2}-\d{2}$/.test(p.saleCheckedOn || "") ||
        (p.salePriceEUR !== null && (!Number.isFinite(p.salePriceEUR) || p.salePriceEUR <= 0 || p.salePriceEUR >= p.priceEUR))) {
      throw new Error(`Neplatny alebo duplicitny produkt: ${p.name?.sk || p.id}`);
    }
    ids.add(p.id); urls.add(p.url); supplierIds.add(p.supplierId);
  }
  return products;
}

function normalizeCategory(text) {
  const value = text.trim().toLowerCase();

  const map = {
    "želé": "zele",
    "zele": "zele",
    "pelendreky": "pelendreky",
    "pásky": "pasky",
    "pasky": "pasky",
    "lízanky": "lizanky",
    "lizanky": "lizanky",
    "cukríky": "cukriky",
    "cukriky": "cukriky",
    "čokoláda": "cokolada",
    "cokolada": "cokolada",
    "zdravá výživa": "zdrava_vyziva",
    "zdrava vyziva": "zdrava_vyziva",
    "mikuláš": "mikulas",
    "mikulas": "mikulas",
    "vianoce": "vanoce",
    "valentín": "valentyn",
    "valentin": "valentyn",
    "karnevaly": "karnevaly",
    "veľká noc": "velikonoce",
    "velka noc": "velikonoce",
    "kyslé": "kysle",
    "kysle": "kysle",
    "mix": "mix"
  };

  return map[value] || value.replace(/\s+/g, "_");
}

function extractPrice(text) {
  if (!text) return 0;

  const cleaned = text
    .replace(/\u00a0/g, " ")
    .replace(/€/g, "")
    .replace(/\s+/g, "")
    .replace(",", ".")
    .trim();

  const match = cleaned.match(/(\d+(?:\.\d+)?)/);
  if (!match) return 0;

  const price = Number(match[1]);
  return Number.isFinite(price) ? price : 0;
}

async function fetchHtml(url) {
  if (!supplierUrl(url)) throw new Error("Nepovolena URL");
  const res = await fetch(url, {
    signal: AbortSignal.timeout(20000),
    redirect: "error",
    headers: {
      "User-Agent": "Mozilla/5.0"
    }
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }

  return await res.text();
}

function fallbackCategoriesFromName(name) {
  const n = name.toLowerCase();
  const out = new Set();

  if (n.includes("želé") || n.includes("zele")) out.add("zele");
  if (n.includes("pelendrek")) out.add("pelendreky");
  if (n.includes("pásky") || n.includes("pasky")) out.add("pasky");
  if (n.includes("lízank") || n.includes("lizank")) out.add("lizanky");
  if (n.includes("čoko") || n.includes("čokol") || n.includes("cokol")) out.add("cokolada");
  if (n.includes("kysl")) out.add("kysle");
  if (n.includes("mix")) out.add("mix");
  if (n.includes("mikul")) out.add("mikulas");
  if (n.includes("viano")) out.add("vanoce");
  if (n.includes("valent")) out.add("valentyn");
  if (n.includes("karneval")) out.add("karnevaly");
  if (n.includes("veľkono") || n.includes("velkono")) out.add("velikonoce");

  return [...out];
}

function getImageUrl(imgEl) {
  if (!imgEl || !imgEl.length) return "";

  const img =
    imgEl.attr("data-full-size-image-url") ||
    imgEl.attr("data-src") ||
    imgEl.attr("src") ||
    imgEl.attr("data-lazyload") ||
    "";

  if (!img) return "";
  return supplierUrl(img);
}

// Keep the catalogue and current supplier promotion prices separate.
function getPricesFromCard(card) {
  function readPrice(el) {
    return extractPrice(el.attr("content") || el.attr("data-price-amount") || el.attr("value")) ||
      extractPrice(el.text().trim());
  }
  const regular = card.find(".product-price-and-shipping .regular-price, .regular-price").first();
  const hasDiscount = card.find(".product-flag.discount, .discount-price, .has-discount, .discount-percentage, .discount-amount").length > 0;
  let current = 0;
  for (const selector of [
    ".product-price-and-shipping .product-price",
    ".current-price .price",
    ".product-price",
    "[itemprop='price']",
    ".product-price-and-shipping .price",
    ".price"
  ]) {
    const el = card.find(selector).not(".regular-price").first();
    if (el.length && (current = readPrice(el)) > 0) break;
  }
  if (!current || (hasDiscount && !regular.length)) return {price:0,salePrice:null};
  if (!regular.length) return {price:current,salePrice:null};
  const price = readPrice(regular);
  if (!price || current > price) return {price:0,salePrice:null};
  return {price,salePrice:current < price ? current : null};
}
function getPriceFromCard(card) { return getPricesFromCard(card).price; }

function getNextPageUrl($) {
  const nextHref =
    $('a[rel="next"]').attr("href") ||
    $(".pagination-next a").attr("href") ||
    $("a.next").attr("href");

  if (!nextHref) return null;
  const next = supplierUrl(nextHref);
  if (!next) throw new Error("Nepovolena dalsia stranka");
  return next;
}

async function scrapePage(url) {
  return parsePage(await fetchHtml(url), url);
}

function parsePage(html, url = START_URL) {
  const $ = cheerio.load(html);

  const products = [];
  const totalText = $(".js-product-list-top").text();
  const total = Number(totalText.match(/z\s+(\d+)\s+položiek/i)?.[1]) || null;

  $(".product-miniature, .js-product-miniature").each((_, el) => {
    const card = $(el);

    const nameEl = card.find(".product-title a, h2 a, h3 a").first();
    const imgEl = card.find(".product-thumbnail-first, .product-thumbnail img").first();

    const name = nameEl.text().trim();
    const href = nameEl.attr("href") || "";
    const productUrl = href ? supplierUrl(href, url) : "";

    const imageUrl = getImageUrl(imgEl);
    const {price,salePrice} = getPricesFromCard(card);

    const supplierId = Number(card.attr("data-id-product"));
    const stockText = card.find(".product-availability").text().trim().toLowerCase();
    const supplierStock = stockText.includes("vypredané") ? "out" : stockText.includes("posledné") ? "low" : stockText.includes("skladom") ? "in" : "unknown";
    const category = normalizeCategory(card.find(".product-category-name").text());
    if (!name || !Number.isSafeInteger(supplierId) || supplierId <= 0 || !productUrl) throw new Error("Neuplna produktova karta");
    products.push({name,url:productUrl,image:imageUrl,price,salePrice,supplierId,supplierStock,category});
  });

  return {
    products,
    nextUrl: getNextPageUrl($), total
  };
}

async function main() {
  const all = [];
  const seen = new Set();
  const visited = new Set();
  const outputPath = path.join(process.cwd(), "products.json");
  const previous = JSON.parse(fs.readFileSync(outputPath, "utf8"));
  if (!Array.isArray(previous)) throw new Error("Neplatna zaloha katalogu");
  const oldBySupplierId = new Map(previous.map(p => [p.supplierId || Number(p.url.match(/\/(\d+)-[^/]+\.html$/)?.[1]), p]));
  const supplierCheckedOn = new Intl.DateTimeFormat("sv-SE", {timeZone:"Europe/Bratislava",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  let expectedTotal = null;
  let nextId = Math.max(0, ...previous.map(p => Number(p.id) || 0)) + 1;

  let url = START_URL;
  let page = 1;

  while (url && page <= 20) {
    if (visited.has(url)) throw new Error("Cyklus strankovania");
    visited.add(url);
    console.log(`Spracovávam stránku ${page}: ${url}`);

    const { products, nextUrl, total } = await scrapePage(url);
    if (total !== null) {
      if (expectedTotal !== null && expectedTotal !== total) throw new Error("Pocet ponuky sa pocas nacitavania zmenil");
      expectedTotal = total;
    }

    if (!products.length) throw new Error("Prazdna stranka dodavatela");

    for (const item of products) {
      if (!item.url) throw new Error(`Chyba URL: ${item.name}`);
      const key = item.supplierId;
      if (seen.has(key)) throw new Error("Duplicitne ID dodavatela: "+key);
      seen.add(key);
      const old = oldBySupplierId.get(key);
      const categories = [...new Set([...(old?.cat || []), item.category, ...fallbackCategoriesFromName(item.name)].filter(Boolean))];
      all.push({
        id: old?.id || nextId++,
        supplierId: key,
        name: { sk: item.name },
        images: item.image ? [item.image] : [],
        priceEUR: item.price,
        priceBasis: "catalog",
        priceCheckedOn: supplierCheckedOn,
        salePriceEUR: item.salePrice,
        saleCheckedOn: supplierCheckedOn,
        url: item.url,
        cat: categories,
        supplierStock: item.supplierStock,
        supplierCheckedOn
      });
    }

    url = nextUrl;
    page += 1;
  }

  if (url) throw new Error("Dosiahnuty limit stranok; katalog nie je kompletny");
  if (expectedTotal === null || expectedTotal !== all.length) throw new Error("Neovereny alebo nezhodny celkovy pocet dodavatela: "+expectedTotal+" vs "+all.length);
  validateCatalog(all, previous);
  const temporary = `${outputPath}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(all, null, 2) + "\n", "utf8");
  fs.renameSync(temporary, outputPath);

  console.log(`Hotovo. Uložených produktov: ${all.length}`);
}

module.exports = { validateCatalog, extractPrice, getPriceFromCard, getPricesFromCard, parsePage };

if (require.main === module) main().catch((err) => {
  console.error("Chyba:", err);
  process.exit(1);
});
