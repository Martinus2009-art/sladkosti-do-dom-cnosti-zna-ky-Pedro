const fs = require("fs");
const path = require("path");
const cheerio = require("cheerio");

const BASE_URL = "https://global.ceskecukrovinky.sk";
const START_URL = "https://global.ceskecukrovinky.sk/2-vsechno";
const MIN_PRODUCTS = 100;

function supplierUrl(value, base = BASE_URL) {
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
  const ids = new Set(), urls = new Set();
  for (const p of products) {
    if (!Number.isSafeInteger(p.id) || p.id < 1 || ids.has(p.id) || !p.name?.sk?.trim() ||
        !supplierUrl(p.url) || urls.has(p.url) || !Array.isArray(p.images) || !p.images.length ||
        !p.images.every(x => typeof x === "string" && x.startsWith("https://") && supplierUrl(x)) ||
        !Number.isFinite(p.priceEUR) || p.priceEUR <= 0 || !Array.isArray(p.cat) ||
        !p.cat.every(c => typeof c === "string")) {
      throw new Error(`Neplatny alebo duplicitny produkt: ${p.name?.sk || p.id}`);
    }
    ids.add(p.id); urls.add(p.url);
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

function getPriceFromCard(card) {
  const selectors = [
    ".product-price-and-shipping .price",
    ".current-price .price",
    ".price",
    "[itemprop='price']",
    ".discount-price",
    ".product-price"
  ];

  for (const selector of selectors) {
    const el = card.find(selector).first();
    if (!el.length) continue;

    const text = el.text().trim();
    const price = extractPrice(text);
    if (price > 0) return price;

    const attrPrice =
      el.attr("content") ||
      el.attr("data-price-amount") ||
      el.attr("value") ||
      "";

    const attrParsed = extractPrice(attrPrice);
    if (attrParsed > 0) return attrParsed;
  }

  return 0;
}

function getNextPageUrl($) {
  const nextHref =
    $('a[rel="next"]').attr("href") ||
    $(".pagination-next a").attr("href") ||
    $("a.next").attr("href");

  if (!nextHref) return null;
  return supplierUrl(nextHref);
}

async function getProductDetails(productUrl, productName) {
  const result = {
    price: 0,
    categories: fallbackCategoriesFromName(productName)
  };

  if (!productUrl) return result;

  try {
    const html = await fetchHtml(productUrl);
    const $ = cheerio.load(html);
    const categories = new Set();

    const priceSelectors = [
      ".product-prices .current-price .price",
      ".current-price .price",
      ".product-price",
      ".price",
      "[itemprop='price']",
      "meta[itemprop='price']"
    ];

    for (const selector of priceSelectors) {
      const el = $(selector).first();
      if (!el.length) continue;

      const text = el.text().trim();
      const price = extractPrice(text);
      if (price > 0) {
        result.price = price;
        break;
      }

      const attrPrice =
        el.attr("content") ||
        el.attr("data-price-amount") ||
        el.attr("value") ||
        "";

      const attrParsed = extractPrice(attrPrice);
      if (attrParsed > 0) {
        result.price = attrParsed;
        break;
      }
    }

    $(".breadcrumb a, nav.breadcrumb a").each((_, el) => {
      const text = $(el).text().trim();
      if (text) categories.add(normalizeCategory(text));
    });

    const fallback = fallbackCategoriesFromName(productName);
    fallback.forEach((c) => categories.add(c));

    result.categories = [...categories].filter(
      (c) =>
        c &&
        ![
          "domov",
          "home",
          "vsechno",
          "všetko",
          "novinky"
        ].includes(c)
    );

    return result;
  } catch {
    return result;
  }
}

async function scrapePage(url) {
  const html = await fetchHtml(url);
  const $ = cheerio.load(html);

  const products = [];

  $(".product-miniature, .js-product-miniature").each((_, el) => {
    const card = $(el);

    const nameEl = card.find(".product-title a, h2 a, h3 a").first();
    const imgEl = card.find("img").first();

    const name = nameEl.text().trim();
    const href = nameEl.attr("href") || "";
    const productUrl = href ? supplierUrl(href, url) : "";

    const imageUrl = getImageUrl(imgEl);
    const price = getPriceFromCard(card);

    if (name) {
      products.push({
        name,
        url: productUrl,
        image: imageUrl,
        price
      });
    }
  });

  return {
    products,
    nextUrl: getNextPageUrl($)
  };
}

async function main() {
  const all = [];
  const seen = new Set();
  const visited = new Set();
  const outputPath = path.join(process.cwd(), "products.json");
  const previous = JSON.parse(fs.readFileSync(outputPath, "utf8"));
  if (!Array.isArray(previous)) throw new Error("Neplatna zaloha katalogu");
  const oldIds = new Map(previous.map(p => [p.url, p.id]));
  let nextId = Math.max(0, ...previous.map(p => Number(p.id) || 0)) + 1;

  let url = START_URL;
  let page = 1;

  while (url && page <= 20) {
    if (visited.has(url)) throw new Error("Cyklus strankovania");
    visited.add(url);
    console.log(`Spracovávam stránku ${page}: ${url}`);

    const { products, nextUrl } = await scrapePage(url);

    if (!products.length) throw new Error("Prazdna stranka dodavatela");

    for (const item of products) {
      if (!item.url) throw new Error(`Chyba URL: ${item.name}`);
      const key = item.url;
      if (seen.has(key)) continue;
      seen.add(key);

      const details = await getProductDetails(item.url, item.name);

      const finalPrice =
        item.price > 0 ? item.price : details.price;

      all.push({
        id: oldIds.get(item.url) || nextId++,
        name: { sk: item.name },
        images: item.image ? [item.image] : [],
        priceEUR: finalPrice > 0 ? finalPrice : 0,
        url: item.url || "",
        cat: details.categories
      });
    }

    url = nextUrl;
    page += 1;
  }

  if (url) throw new Error("Dosiahnuty limit stranok; katalog nie je kompletny");
  validateCatalog(all, previous);
  const temporary = `${outputPath}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(all, null, 2) + "\n", "utf8");
  fs.renameSync(temporary, outputPath);

  console.log(`Hotovo. Uložených produktov: ${all.length}`);
}

module.exports = { validateCatalog, extractPrice, getPriceFromCard };

if (require.main === module) main().catch((err) => {
  console.error("Chyba:", err);
  process.exit(1);
});
