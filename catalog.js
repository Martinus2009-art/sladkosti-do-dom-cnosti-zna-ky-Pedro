"use strict";
const $ = id => document.getElementById(id);
const result = $("products"), info = $("info"), pager = $("pagination");
const search = $("search"), category = $("category"), stock = $("stock");
const PAGE_SIZE = 16;
let products = [], page = 1;
const labels = {
  "zele":"Želé","pelendreky":"Pelendreky","pasky":"Pásky","lizanky":"Lízanky","cokolada":"Čokoláda","kysle":"Kyslé","mix":"Mix","oplatky":"Oblátky","oblatky":"Oblátky","namíchej_si":"Namiešaj si","lékořice":"Sladké drievko","komprimát":"Komprimát","pendreky_a_pásky":"Pendreky a pásky","čokoládové_výrobky":"Čokoládové výrobky","čokoládové_tyčinky":"Čokoládové tyčinky","lízátka_a_bonbóny":"Lízanky a cukríky","směsi_a_suché_plody":"Zmesi a suché plody","solené_výrobky":"Solené výrobky","zdrava_vyziva":"Zdravá výživa","proteinové_tyčinky":"Proteínové tyčinky","fini_-_želé_a_pendreky":"FiNi želé a pendreky","lyo-sušené_ovoce":"Lyofilizované ovocie","sladkosti_na_akce":"Sladkosti na oslavy","vanoce":"Vianoce","dárkové_etikety":"Darčekové etikety","dárkové_produkty":"Darčekové produkty","novinky":"Novinky"
};
const label = key => Object.hasOwn(labels,key) ? labels[key] : key.replaceAll("_"," ");
const fold = value => String(value).normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase().trim();
const cats = p => Array.isArray(p.cat) ? p.cat.filter(c => typeof c === "string" && !["úvodná_stránka","home","domov"].includes(c)) : [];
function safeUrl(value) {
  try {
    const url = new URL(value);
    return url.origin === "https://global.ceskecukrovinky.sk" && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
function node(tag, className, value) {
  const el = document.createElement(tag);
  if(className) el.className = className;
  if(value !== undefined) el.textContent = value;
  return el;
}
function displayName(name) {
  return name.replace(/\([^)]*(?:EUR|€)[^)]*\)/giu," ")
    .replace(/\bAKCIA\s*-?\s*\d+\s*%/giu," ")
    .replace(/\bAKCIA\b/giu," ")
    .replace(/,?\s*Výhodnejšia cena\s*\d+[,.]\d+\s*EUR\s*\/\s*ks/giu,"")
    .replace(/\s*[–-]\s*1 medaila\s*\d+[,.]\d+\s*EUR/giu,"")
    .replace(/^\s*[–-]\s*/u,"").replace(/\s+,/g,",").replace(/,\s*$/u,"").replace(/\s+/g," ").trim();
}
function renderCard(p) {
  const card = node("article","card"), name = displayName(p.name.sk);
  const placeholder = () => node("div","placeholder","Fotografia nie je dostupná");
  const imgUrl = safeUrl(p.images?.[0]);
  if(imgUrl) {
    const img = node("img");
    img.alt = name; img.loading = "lazy"; img.decoding = "async"; img.referrerPolicy = "no-referrer";
    img.addEventListener("error", () => img.replaceWith(placeholder()), {once:true});
    img.src = imgUrl;
    card.append(img);
  } else card.append(placeholder());
  card.append(node("h3","",name),node("div","cats",cats(p).map(label).join(" · ")));
  const price = node("div","price");
  const valid = Number.isFinite(p.priceEUR) && p.priceEUR > 0;
  const hasSale = valid && Number.isFinite(p.salePriceEUR) && p.salePriceEUR > 0 && p.salePriceEUR < p.priceEUR;
  const money = value => new Intl.NumberFormat("sk-SK",{style:"currency",currency:"EUR"}).format(value);
  const date = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split("-").reverse().join(".") : "";
  if (valid) {
    price.append(node("small","","Bežná katalógová cena"),node("div",hasSale?"regular-price":"",money(p.priceEUR)));
    if (date(p.priceCheckedOn)) price.append(node("small","","Podklad: "+date(p.priceCheckedOn)));
    if (hasSale) {
      const offer = node("div","sale-price");
      offer.append(node("small","","Akciová cena u dodávateľa"),node("div","",money(p.salePriceEUR)));
      if (date(p.saleCheckedOn)) offer.append(node("small","","Overené: "+date(p.saleCheckedOn)));
      price.append(offer);
    }
  } else price.append(node("div","","Cena na vyžiadanie"));
  card.append(price);
  const stockNames = {in:"Uvádzané skladom",low:"Posledné kusy u dodávateľa",out:"Vypredané u dodávateľa",unknown:"Dostupnosť neoverená"};
  const status = Object.hasOwn(stockNames,p.supplierStock) ? p.supplierStock : "unknown";
  const checked = typeof p.supplierCheckedOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.supplierCheckedOn) ? p.supplierCheckedOn.split("-").reverse().join(".") : "";
  card.append(node("div","stock "+status,stockNames[status]+(checked?" · "+checked:"")));
  const url = safeUrl(p.url);
  if(url){const link=node("a","btn","Detail u dodávateľa");link.href=url;link.target="_blank";link.rel="noopener noreferrer";card.append(link);}
  return card;
}
function render() {
  const q = fold(search.value);
  const filtered = products.filter(p => (!category.value || cats(p).includes(category.value)) && (!stock.value || (stock.value==="available" ? ["in","low"].includes(p.supplierStock) : p.supplierStock==="out")) && (!q || fold([p.name.sk,...cats(p).map(label)].join(" ")).includes(q)));
  const maxPage = Math.max(1,Math.ceil(filtered.length/PAGE_SIZE));
  page = Math.min(page,maxPage);
  const start = (page-1)*PAGE_SIZE;
  result.replaceChildren(...filtered.slice(start,start+PAGE_SIZE).map(renderCard));
  info.textContent = filtered.length ? "Zobrazené "+(start+1)+"–"+Math.min(start+PAGE_SIZE,filtered.length)+" z "+filtered.length+" produktov" : "Nenašli sa žiadne produkty.";
  pager.replaceChildren();
  if(maxPage<=1) return;
  for(let i=1;i<=maxPage;i++){
    const button=node("button","",String(i));button.type="button";button.setAttribute("aria-label","Strana "+i);
    if(i===page)button.setAttribute("aria-current","page");
    button.addEventListener("click",()=>{page=i;render();$("catalogHeading").scrollIntoView({block:"start"});$("catalogHeading").setAttribute("tabindex","-1");$("catalogHeading").focus({preventScroll:true});});
    pager.append(button);
  }
}
async function init(){
  try{
    const response=await fetch("./products.json",{cache:"no-cache"});
    if(!response.ok)throw new Error("HTTP "+response.status);
    const data=await response.json();
    if(!Array.isArray(data)||!data.length)throw new Error("Prázdny katalóg");
    products=data.filter(p=>p&&typeof p.name?.sk==="string"&&p.name.sk.trim());
    if(!products.length)throw new Error("Neplatné dáta");
    const keys=[...new Set(products.flatMap(cats))].sort((a,b)=>label(a).localeCompare(label(b),"sk"));
    for(const key of keys){const option=node("option","",label(key));option.value=key;category.append(option);}
    search.disabled=false;category.disabled=false;stock.disabled=false;render();
  }catch(error){console.error(error);info.textContent="Katalóg sa nepodarilo načítať. Skúste obnoviť stránku alebo nás kontaktujte.";const retry=node("button","btn","Skúsiť znova");retry.type="button";retry.addEventListener("click",()=>location.reload());result.replaceChildren(retry);}
}
search.addEventListener("input",()=>{page=1;render();});
category.addEventListener("change",()=>{page=1;render();});
stock.addEventListener("change",()=>{page=1;render();});
init();
