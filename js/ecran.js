// Projected screen: shows the current lot in big, then the final reveal
import { db, ref, onValue, onChildAdded, serverNow } from "./firebase.js";
import {
  ROLES, TYPES, EMOJIS, euros, ordinal, escapeHtml, setHtml, getConfig, sessionLots, realPlayers,
  shownName, publicTitle, dutchPrice, lotResult, computeScores, finishLotIfNeeded,
  enableSound, soundTick, soundBid, soundGavel, soundRumor
} from "./commun.js";
import { COMMENTS, pick } from "./commentaires.js";

const state = { game: {}, lots: {}, players: {}, sales: {}, bids: {}, sealed: {}, config: {} };
const $ = (id) => document.getElementById(id);
const openedAt = Date.now();

// Used to know what changed since last time (for sounds and animations)
let lastPrice = null;
let lastStatus = null;
let lastLotId = null;
let lastTickSecond = null;
let lastAnnonce = "";
let lastRevealStep = null;
let lastCatalogue = false;
let lastLeaderId = null;
let leaderBeforeLast = null;
let soundOn = false;

// Auction words shown at the very end of the reveal
const GLOSSARY = [
  ["Auction", "A public sale where the highest offer wins."],
  ["Auctioneer", "The person who runs the sale."],
  ["Lot", "An object (or a group of objects) put up for sale."],
  ["To bid / a bid", "To offer money for a lot / the offer itself."],
  ["Bidder", "A person who makes a bid."],
  ["To outbid", "To offer more than another bidder."],
  ["Starting price", "The price at which the bidding begins."],
  ["Reserve price", "The lowest price the seller will accept."],
  ["Hammer price", "The final price, when the gavel falls."],
  ["Gavel", "The small wooden hammer of the auctioneer."],
  ["Going once, going twice… sold!", "The last call before the sale."],
  ["Estimate", "An expert's guess of what a lot is worth."],
  ["Fake / forgery", "A copy that pretends to be the real thing."],
  ["English auction", "The price goes up until nobody bids more."],
  ["Dutch auction", "The price goes down until someone buys."],
  ["Sealed bid", "A secret offer, often in an envelope."]
];

// ---------- QR code to join ----------

const playerUrl = new URL("./", location.href).href;
new QRCode($("qr"), { text: playerUrl, width: 512, height: 512, colorDark: "#1b1712", colorLight: "#ffffff" });
$("url").textContent = playerUrl.replace(/^https?:\/\//, "");

// ---------- Sound and fullscreen ----------

$("btn-son").addEventListener("click", () => {
  enableSound();
  soundOn = true;
  // Warn if this browser has no English voice at all
  setTimeout(() => {
    if (window.speechSynthesis && !findEnglishVoice()) {
      $("voix-absente").classList.remove("cache");
      setTimeout(() => $("voix-absente").classList.add("cache"), 15000);
    }
  }, 2000);
  document.documentElement.requestFullscreen().catch(() => {});
  $("btn-son").classList.add("cache");
});

// ---------- Data from Firebase ----------

onValue(ref(db, "game"), (snap) => { state.game = snap.val() || {}; render(); });
onValue(ref(db, "lots"), (snap) => { state.lots = snap.val() || {}; render(); });
onValue(ref(db, "players"), (snap) => { state.players = snap.val() || {}; render(); });
onValue(ref(db, "sales"), (snap) => { state.sales = snap.val() || {}; render(); });
onValue(ref(db, "bids"), (snap) => { state.bids = snap.val() || {}; updateLive(); });
onValue(ref(db, "sealed"), (snap) => { state.sealed = snap.val() || {}; render(); });
onValue(ref(db, "config"), (snap) => { state.config = snap.val() || {}; render(); });

// Rumours from the Gossip
let rumorTimer = null;
onChildAdded(ref(db, "rumors"), (snap) => {
  const rumor = snap.val();
  if (!rumor || rumor.t < openedAt - 10000) return;
  const box = $("rumeur");
  box.innerHTML = "<small>A rumour is going around the room…</small>" + escapeHtml(rumor.text);
  box.classList.remove("cache");
  // restart the animation
  box.style.animation = "none";
  box.offsetHeight;
  box.style.animation = "";
  soundRumor();
  clearTimeout(rumorTimer);
  rumorTimer = setTimeout(() => box.classList.add("cache"), 6000);
});

// Emoji reactions sent by the players
onChildAdded(ref(db, "reactions"), (snap) => {
  const reaction = snap.val();
  if (!reaction || reaction.t < openedAt - 10000) return;
  if (!EMOJIS.includes(reaction.e)) return;
  if ($("reactions").children.length > 60) return;
  const span = document.createElement("span");
  span.className = "reaction";
  span.textContent = reaction.e;
  span.style.left = 3 + Math.random() * 92 + "%";
  $("reactions").appendChild(span);
  setTimeout(() => span.remove(), 3000);
});

// ---------- The auctioneer's voice ----------

// English voices that sound good, best first (Chrome, Edge, Mac, Windows)
const GOOD_VOICES = [
  "Google UK English Male", "Microsoft Ryan", "Daniel", "Microsoft George", "Google UK English Female",
  "Microsoft Libby", "Microsoft Sonia", "Serena", "Kate", "Microsoft Hazel", "Arthur", "Oliver",
  "Google US English", "Microsoft Guy", "Microsoft Aria", "Microsoft Jenny", "Samantha", "Alex",
  "Microsoft David", "Microsoft Zira"
];

let englishVoice = null;

function isEnglish(voice) {
  return voice.lang.replace("_", "-").toLowerCase().startsWith("en");
}

// Find the best English voice of this computer
function findEnglishVoice() {
  const english = speechSynthesis.getVoices().filter(isEnglish);
  for (const name of GOOD_VOICES) {
    // An "Enhanced", "Premium" or "Natural" version sounds even better
    const better = english.find((v) => v.name.includes(name) && /Enhanced|Premium|Natural/.test(v.name));
    const normal = english.find((v) => v.name.includes(name));
    if (better || normal) return better || normal;
  }
  // Otherwise any British voice, then any English voice
  return english.find((v) => v.lang.replace("_", "-").toLowerCase() === "en-gb") || english[0] || null;
}

// The list of voices loads late: at first it is empty, and the browser would use
// the default voice of the computer (French here). So we choose again when it arrives.
if (window.speechSynthesis) {
  englishVoice = findEnglishVoice();
  speechSynthesis.addEventListener("voiceschanged", () => {
    englishVoice = findEnglishVoice();
  });
}

// Read a sentence aloud in English (if the admin turned the voice on)
function speak(text) {
  if (!soundOn || !getConfig(state.config).voice || !window.speechSynthesis) return;
  speechSynthesis.cancel(); // never pile up sentences
  const words = new SpeechSynthesisUtterance(text);
  if (!englishVoice) englishVoice = findEnglishVoice();
  if (englishVoice) {
    words.voice = englishVoice;
    words.lang = englishVoice.lang;
  } else {
    words.lang = "en-GB";
  }
  speechSynthesis.speak(words);
}

// Show a sentence of the auctioneer during an auction, and read it aloud.
// before: words only said aloud, not shown (keeps the bubble short)
let crierTimer = null;
function crier(text, before) {
  const box = $("crieur");
  box.textContent = "“" + text + "”";
  box.classList.remove("cache");
  clearTimeout(crierTimer);
  crierTimer = setTimeout(() => box.classList.add("cache"), 5000);
  speak((before || "") + text);
}

// The Anonymous is called "our anonymous bidder"
function bidderName(name) {
  return name === "Anonymous" ? "our anonymous bidder" : name;
}

// Next round amount the auctioneer asks for: €71 -> €80, €620 -> €650
function nextBid(price) {
  const step = price >= 500 ? 50 : 10;
  return Math.floor(price / step) * step + step;
}

// What the auctioneer says when a lot starts
function introLine(g, lot) {
  const pos = lotPosition(g.lotId);
  const values = {
    number: pos.number,
    lot: lot.mystery ? pick(COMMENTS.mysteryName) : lot.name,
    start: euros(g.startPrice)
  };
  let list = COMMENTS.introEnglish;
  if (g.type === "hollandaise") list = COMMENTS.introDutch;
  if (g.type === "scelle") list = COMMENTS.introSealed;
  return pick(list, values);
}

// A few words said before the intro, for some lots
function introBefore(g) {
  const pos = lotPosition(g.lotId);
  if (state.sales[g.lotId] && state.sales[g.lotId].resale) return pick(COMMENTS.resale);
  if (pos.number === pos.total && pos.total > 1) return pick(COMMENTS.lastLot);
  if (pos.number === 1) return pick(COMMENTS.firstLot);
  return "";
}

// What the auctioneer says after a new bid (English auction)
function bidLine(g) {
  const values = { name: bidderName(g.leaderName), price: euros(g.price), next: euros(nextBid(g.price)) };
  let list = COMMENTS.bid;
  if (g.price < lastPrice) list = COMMENTS.retract;
  else if (!lastLeaderId) list = COMMENTS.firstBid;
  else if (g.leaderId === leaderBeforeLast && g.leaderId !== lastLeaderId) list = COMMENTS.comeback;
  else if (g.price - lastPrice >= 100 && g.price >= lastPrice * 1.3) list = COMMENTS.bigJump;
  else if (g.price - lastPrice < 10) list = COMMENTS.smallRaise;
  return pick(list, values);
}

// What the auctioneer says when the lot is sold (or not)
function soldLine(g) {
  if (!g.leaderId) {
    if (g.type === "hollandaise") return pick(COMMENTS.unsoldDutch);
    if (g.type === "scelle") return pick(COMMENTS.unsoldSealed);
    return pick(COMMENTS.unsold);
  }
  const values = { name: bidderName(g.leaderName), price: euros(g.price) };
  const otherPrices = Object.keys(state.sales).filter((id) => id !== g.lotId).map((id) => state.sales[id].price);
  if (otherPrices.length > 0 && g.price > Math.max(...otherPrices)) return pick(COMMENTS.soldRecord, values);
  if (g.type === "hollandaise") return pick(COMMENTS.soldDutch, values);
  if (g.type === "scelle") return pick(COMMENTS.soldSealed, values);
  if (g.price === g.startPrice) return pick(COMMENTS.soldAtStart, values);
  return pick(COMMENTS.sold, values);
}

// Little paper confetti for the winners
function confetti(count) {
  const colors = ["#c8331e", "#1b1712", "#d9b25a", "#e8e0d0"];
  for (let i = 0; i < count; i++) {
    const piece = document.createElement("span");
    piece.className = "confetti";
    piece.style.left = Math.random() * 100 + "%";
    piece.style.background = colors[i % colors.length];
    piece.style.animationDuration = 2 + Math.random() * 2.5 + "s";
    piece.style.animationDelay = Math.random() * 0.6 + "s";
    $("reactions").appendChild(piece);
    setTimeout(() => piece.remove(), 5500);
  }
}

// ---------- Rendering ----------

function render() {
  const status = state.game.status || "lobby";
  const catalogue = status === "lobby" && Boolean(state.game.showCatalogue);
  $("accueil").classList.toggle("cache", status !== "lobby" || catalogue);
  $("vue").classList.toggle("cache", status === "lobby" && !catalogue);
  if (status !== "auction") $("crieur").classList.add("cache");
  if (status === "lobby" && !catalogue) renderLobby();
  if (catalogue) renderCatalogue();
  if (status === "auction") renderAuction();
  if (status === "sold") renderSold();
  if (status === "reveal") renderReveal();
  playSounds();
  updateLive();
}

function header(right) {
  return `<header class="ecran-entete ligne-bas">
    <span class="italique">The Great Class Auction</span><span>${right}</span>
  </header>`;
}

function photo(lot, hideMystery) {
  if (hideMystery && lot.mystery) {
    return `<div class="ecran-photo"><span class="chiffre ecran-mystere">?</span></div>`;
  }
  if (!lot.image) return `<div class="ecran-photo"><span class="gris italique">no photo</span></div>`;
  return `<div class="ecran-photo"><img src="${escapeHtml(lot.image)}" alt=""></div>`;
}

function lotPosition(lotId) {
  const lots = sessionLots(state.lots, state.config);
  return { number: lots.findIndex((lot) => lot.id === lotId) + 1, total: lots.length };
}

function renderLobby() {
  const players = realPlayers(state.players);
  const start = getConfig(state.config).startMoney;
  $("nb-inscrits").textContent = players.length + (players.length === 1 ? " bidder" : " bidders") + " in the room";
  setHtml($("noms"), players.map((p) => `<span>${escapeHtml(p.name)}</span>`).join(""));
  $("regle").textContent = "Everyone gets " + euros(start) + " and a secret role. The goal: finish the sale with the biggest fortune (money + value of your objects).";
}

// All the lots of the sale, like a page of an auction catalogue
function renderCatalogue() {
  const lots = sessionLots(state.lots, state.config);
  const cards = lots.map((lot, i) => `<div class="catalogue-lot">
      ${photo(lot, true)}
      <div class="gris">Lot ${String(i + 1).padStart(2, "0")} · ${TYPES[lot.type] || ""}</div>
      <div class="italique">${escapeHtml(publicTitle(lot))}</div>
    </div>`);
  // More lots = more columns, so everything fits on the screen
  let columns = 4;
  if (lots.length > 12) columns = 6;
  if (lots.length > 24) columns = 8;
  // Photo height: the rows must fit in the screen
  const rows = Math.max(1, Math.ceil(lots.length / columns));
  const photoHeight = Math.min(30, Math.floor(75 / rows) - 6);
  const html = header("Catalogue of the sale · " + lots.length + " lots") + `
    <main class="catalogue ${columns > 4 ? "serre" : ""}" style="grid-template-columns: repeat(${columns}, minmax(0, 1fr)); --photo: ${photoHeight}vh;">${cards.join("")}</main>
    <footer class="ecran-pied"><span class="gris ecran-nb">Look closely… some of these objects may not be what they seem.</span></footer>`;
  setHtml($("vue"), html);
}

function renderAuction() {
  const g = state.game;
  const lot = state.lots[g.lotId];
  if (!lot) return;
  const pos = lotPosition(g.lotId);

  const tags = [];
  if (state.sales[g.lotId] && state.sales[g.lotId].resale) tags.push("put back on sale by a dealer");
  if (g.rigged) tags.push("rigged starting price!");

  const html = header(TYPES[g.type] + " · lot " + pos.number + " of " + pos.total) + `
    <main class="ecran-lot">
      ${photo(lot, true)}
      <div class="ecran-infos">
        <div class="chiffre ecran-numero">Lot ${String(pos.number).padStart(2, "0")}</div>
        <div class="italique ecran-nom">${escapeHtml(publicTitle(lot))}</div>
        ${lot.description && !lot.mystery ? `<div class="ecran-description">${escapeHtml(lot.description)}</div>` : ""}
        ${tags.length > 0 ? `<div class="rouge ecran-estimation">${tags.join(" · ")}</div>` : ""}
        <div id="label-prix" class="gris ecran-label"></div>
        <div id="prix" class="chiffre ecran-prix"></div>
        <div id="meneur" class="ecran-meneur"></div>
      </div>
      <div class="ecran-registre">
        <div id="registre-titre" class="ligne-bas" style="padding-bottom: 0.5vh;"></div>
        <div id="registre"></div>
      </div>
    </main>
    <footer class="ecran-pied">
      <span id="temps" class="chiffre rouge ecran-temps"></span>
      <span id="annonce" class="italique rouge ecran-annonce"></span>
      <div class="barre"><div id="barre"></div></div>
      <span id="nb" class="gris ecran-nb"></span>
    </footer>`;
  setHtml($("vue"), html);
}

// Last bids of the lot, newest first
function feedHtml(lotId) {
  const bids = Object.values(state.bids)
    .filter((bid) => bid.lotId === lotId)
    .sort((a, b) => b.t - a.t)
    .slice(0, 8);
  if (bids.length === 0) return `<div class="gris italique" style="margin-top: 1vh;">No bids yet.</div>`;
  return bids.map((bid, i) => {
    if (bid.retracted) {
      return `<div class="registre-ligne gris" style="text-decoration: line-through;"><span>${escapeHtml(bid.name)}</span><span>${euros(bid.amount)}</span></div>`;
    }
    return `<div class="registre-ligne ${i > 0 ? "gris" : ""}"><span>${escapeHtml(bid.name)}</span><span>${euros(bid.amount)}</span></div>`;
  }).join("");
}

// Parts of the auction view that change all the time
function updateLive() {
  const g = state.game;
  if (g.status !== "auction" || !$("prix")) return;
  const now = serverNow();
  const left = Math.max(0, g.endsAt - now);
  const seconds = Math.ceil(left / 1000);

  $("temps").textContent = String(seconds).padStart(2, "0");
  $("barre").style.width = Math.min(100, (left / g.duration) * 100) + "%";
  $("nb").textContent = realPlayers(state.players).length + " bidders";

  if (g.type === "anglaise") {
    $("label-prix").textContent = g.leaderId ? "Current bid" : "Starting price";
    $("prix").textContent = euros(g.price);
    setHtml($("meneur"), g.leaderId
      ? `<span class="rouge">${escapeHtml(g.leaderName)}</span> is leading`
      : "Waiting for the first bid…");
    let annonce = "";
    if (g.leaderId && left <= 5000) annonce = "Going once…";
    if (g.leaderId && left <= 3000) annonce = "Going twice…";
    $("annonce").textContent = annonce;
    if (annonce && annonce !== lastAnnonce) speak(pick(annonce === "Going once…" ? COMMENTS.goingOnce : COMMENTS.goingTwice));
    lastAnnonce = annonce;
    $("registre-titre").textContent = "Bid log";
    setHtml($("registre"), feedHtml(g.lotId));
  }

  if (g.type === "hollandaise") {
    $("label-prix").textContent = "The price is going down…";
    $("prix").textContent = euros(g.leaderId ? g.price : dutchPrice(g, now));
    $("meneur").textContent = "The first one to buy wins!";
    $("annonce").textContent = "";
    $("registre-titre").textContent = "Dutch auction";
    setHtml($("registre"), `<p class="gris">The price drops every second. Press “I'll buy it” before everyone else… but not too early!</p>`);
  }

  if (g.type === "scelle") {
    const count = Object.keys(state.sealed[g.lotId] || {}).length;
    $("label-prix").textContent = "Secret offers received";
    $("prix").textContent = count;
    $("meneur").textContent = "Starting price: " + euros(g.startPrice);
    const annonce = left <= 5000 ? "Last seconds!" : "";
    $("annonce").textContent = annonce;
    if (annonce && annonce !== lastAnnonce) speak(pick(COMMENTS.sealedLastSeconds));
    lastAnnonce = annonce;
    $("registre-titre").textContent = "Sealed bid";
    setHtml($("registre"), `<p class="gris">Everyone offers a price in secret. The best offer wins, and pays what it offered.</p>`);
  }

  // Tick sound during the last 5 seconds
  if (seconds <= 5 && seconds > 0 && seconds !== lastTickSecond) soundTick();
  lastTickSecond = seconds;
}

function renderSold() {
  const g = state.game;
  const lot = state.lots[g.lotId];
  if (!lot) return;
  const pos = lotPosition(g.lotId);

  let stamp = `<div class="tampon ecran-tampon"><div class="chiffre">Unsold</div></div>`;
  let record = "";
  if (g.leaderId) {
    stamp = `<div class="tampon ecran-tampon"><div class="chiffre">Sold</div><div class="italique" style="font-size: 0.45em;">to ${escapeHtml(g.leaderName)}</div></div>`;
    const otherPrices = Object.keys(state.sales).filter((id) => id !== g.lotId).map((id) => state.sales[id].price);
    if (otherPrices.length > 0 && g.price > Math.max(...otherPrices)) {
      record = `<div class="chiffre rouge ecran-record">New sale record!</div>`;
    }
  }

  // For a sealed bid, we show all the secret offers
  let offers = "";
  if (g.type === "scelle") {
    const list = Object.keys(state.sealed[g.lotId] || {})
      .map((id) => ({ name: shownName(state.players[id]), amount: state.sealed[g.lotId][id].amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 8);
    if (list.length > 0) {
      offers = `<div class="ecran-registre" style="margin-top: 3vh;"><div class="ligne-bas">The secret offers</div>` +
        list.map((o) => `<div class="registre-ligne"><span>${escapeHtml(o.name)}</span><span>${euros(o.amount)}</span></div>`).join("") +
        `</div>`;
    }
  }

  const html = header("Lot " + pos.number + " of " + pos.total) + `
    <main class="ecran-adjuge">
      ${photo(lot, true)}
      <div>
        <div class="italique ecran-nom">${escapeHtml(publicTitle(lot))}</div>
        <div class="chiffre ecran-prix">${g.leaderId ? euros(g.price) : "—"}</div>
        ${stamp}
        ${record}
        ${offers}
      </div>
    </main>
    <footer class="ecran-pied"><span class="gris ecran-nb">Next lot in a moment…</span></footer>`;
  setHtml($("vue"), html);
}

// ---------- Final reveal ----------

function renderReveal() {
  const lots = sessionLots(state.lots, state.config);
  const step = state.game.revealStep || 0;
  if (step < lots.length) renderRevealLot(lots[step], step, lots.length);
  else if (step === lots.length) renderRevealRoles();
  else if (step === lots.length + 1) renderPodium(lots);
  else renderGlossary();
}

function renderGlossary() {
  const items = GLOSSARY.map(([word, meaning]) => `<div><b>${word}</b>${meaning}</div>`);
  const html = header("Auction vocabulary") + `
    <main class="lexique">${items.join("")}</main>
    <footer class="ecran-pied"><span class="gris ecran-nb">Thank you for playing The Great Class Auction!</span></footer>`;
  setHtml($("vue"), html);
}

function renderRevealLot(lot, index, total) {
  const sale = state.sales[lot.id];
  const buyer = sale ? state.players[sale.playerId] : null;
  let body = "";
  let notes = [];

  if (sale && buyer) {
    const result = lotResult(lot, sale, buyer);
    notes = result.notes;
    if (sale.resoldFrom && state.players[sale.resoldFrom]) {
      notes.push("Resold by " + state.players[sale.resoldFrom].name + " (the Dealer), who had paid " + euros(sale.firstPrice));
    }
    const sign = result.gain >= 0 ? "+" : "−";
    body = `<div class="revel-chiffres">
      <div><div class="gris">Bought by</div><div class="italique" style="font-size: 2.6vw;">${escapeHtml(buyer.name)}</div></div>
      <div><div class="gris">Paid</div><div class="chiffre">${euros(result.paid)}</div></div>
      <div><div class="gris">Real value</div><div class="chiffre">${euros(result.value)}</div></div>
      <div><div class="gris">Result</div><div class="chiffre ${result.gain >= 0 ? "vert" : "rouge"}">${sign}${euros(Math.abs(result.gain))}</div></div>
    </div>`;
  } else {
    const value = lot.forgedBy ? 0 : lot.value;
    body = `<div style="font-size: 2.6vw; margin-top: 4vh;">Unsold… it was worth <span class="chiffre">${euros(value)}</span></div>`;
  }

  const flags = [];
  if (lot.mystery) flags.push("The mystery lot was…");
  if (lot.fake) flags.push("It was a fake!");

  const html = header("Reveal · lot " + (index + 1) + " of " + total) + `
    <main class="revel-lot">
      ${photo(lot, false)}
      <div class="ecran-infos">
        ${flags.map((f) => `<div class="chiffre rouge" style="font-size: 2.4vw;">${f}</div>`).join("")}
        <div class="italique ecran-nom">${escapeHtml(lot.name)}</div>
        ${body}
        ${notes.map((n) => `<div class="rouge italique" style="font-size: 1.8vw; margin-top: 2vh;">${escapeHtml(n)}</div>`).join("")}
      </div>
    </main>
    <footer class="ecran-pied"></footer>`;
  setHtml($("vue"), html);
}

function renderRevealRoles() {
  const players = realPlayers(state.players);
  const lines = players.map((p) => {
    const role = ROLES[p.role] ? ROLES[p.role].name : "no role";
    let extra = "";
    if (p.partner && state.players[p.partner]) extra = " with " + state.players[p.partner].name;
    if (p.targetPlayer && state.players[p.targetPlayer]) extra = " against " + state.players[p.targetPlayer].name;
    return `<div class="registre-ligne"><span>${escapeHtml(p.name)}</span><span class="italique">${escapeHtml(role + extra)}</span></div>`;
  });
  const html = header("Reveal · the secret roles") + `
    <main class="revel-roles">${lines.join("")}</main>
    <footer class="ecran-pied"></footer>`;
  setHtml($("vue"), html);
}

function renderPodium(lots) {
  const start = getConfig(state.config).startMoney;
  const scores = computeScores(state.players, lots, state.sales, start);

  function step(entry, place, height) {
    if (!entry) return "<div></div>";
    const role = ROLES[entry.role] ? ROLES[entry.role].name : "";
    return `<div>
      <div>${escapeHtml(entry.name)}</div>
      <div class="gris italique" style="font-size: 1.4vw;">${escapeHtml(role)}</div>
      <div class="marche ${place === 1 ? "premier" : ""}" style="height: ${height};">
        <span class="chiffre">${ordinal(place)} · ${euros(entry.score)}</span>
      </div>
    </div>`;
  }

  // Fun facts of the sale
  let best = null;
  let worst = null;
  let record = null;
  const spent = {};
  for (const lot of lots) {
    const sale = state.sales[lot.id];
    const buyer = sale ? state.players[sale.playerId] : null;
    if (!buyer) continue;
    const result = lotResult(lot, sale, buyer);
    if (!best || result.gain > best.gain) best = { gain: result.gain, name: buyer.name, lot: lot.name };
    if (!worst || result.gain < worst.gain) worst = { gain: result.gain, name: buyer.name, lot: lot.name };
    if (!record || sale.price > record.price) record = { price: sale.price, name: buyer.name, lot: lot.name };
    spent[buyer.name] = (spent[buyer.name] || 0) + sale.price;
  }
  let spender = null;
  for (const name in spent) {
    if (!spender || spent[name] > spender.amount) spender = { name: name, amount: spent[name] };
  }

  function fact(title, who, detail) {
    return `<div><div class="gris">${title}</div><div>${escapeHtml(who)}</div><div class="gris italique">${escapeHtml(detail)}</div></div>`;
  }
  const facts = [];
  if (best) facts.push(fact("Best deal", best.name, best.lot + " · +" + euros(best.gain)));
  if (worst && worst.gain < 0) facts.push(fact("Worst rip-off", worst.name, worst.lot + " · −" + euros(-worst.gain)));
  if (spender) facts.push(fact("Biggest spender", spender.name, euros(spender.amount) + " spent"));
  if (record) facts.push(fact("Sale record", record.name, record.lot + " · " + euros(record.price)));

  const others = scores.slice(3, 12)
    .map((entry, i) => `${ordinal(i + 4)} ${escapeHtml(entry.name)} ${euros(entry.score)}`)
    .join(" · ");

  const html = header("Final ranking") + `
    <main style="display: flex; flex-direction: column; justify-content: space-between; min-height: 0;">
      <div class="podium">
        ${step(scores[1], 2, "22vh")}
        ${step(scores[0], 1, "32vh")}
        ${step(scores[2], 3, "15vh")}
      </div>
      <div class="gris" style="font-size: 1.4vw; text-align: center;">${others}</div>
      <div class="stats">${facts.join("")}</div>
    </main>
    <footer class="ecran-pied"><span class="gris ecran-nb">Score = money left + real value of the objects + role bonuses</span></footer>`;
  if ($("vue")._lastHtml !== html) confetti(120);
  setHtml($("vue"), html);
}

// ---------- Sounds and little animations ----------

function playSounds() {
  const g = state.game;
  const lot = state.lots[g.lotId];

  // A new lot starts
  if (g.status === "auction" && lot && (lastStatus !== "auction" || g.lotId !== lastLotId)) {
    lastLeaderId = null;
    leaderBeforeLast = null;
    crier(introLine(g, lot), introBefore(g));
  }

  // A new bid (a first bid at the starting price does not change the price, so we also look at the leader)
  const newBid = g.status === "auction" && g.lotId === lastLotId && g.leaderId &&
    (g.price !== lastPrice || g.leaderId !== lastLeaderId);
  if (newBid && g.type === "anglaise") crier(bidLine(g));

  // The lot is sold
  if (g.status === "sold" && lastStatus === "auction") speak(soldLine(g));

  // The admin opens the catalogue
  const catalogue = (g.status || "lobby") === "lobby" && Boolean(g.showCatalogue);
  if (catalogue && !lastCatalogue) speak(pick(COMMENTS.catalogue));
  lastCatalogue = catalogue;

  // The reveal: the roles, then the winner
  const lots = sessionLots(state.lots, state.config);
  const step = g.status === "reveal" ? g.revealStep || 0 : null;
  if (step !== null && step !== lastRevealStep) {
    if (step === lots.length) speak(pick(COMMENTS.roles));
    if (step === lots.length + 1) {
      const scores = computeScores(state.players, lots, state.sales, getConfig(state.config).startMoney);
      if (scores.length > 0) speak(pick(COMMENTS.winner, { name: scores[0].name, score: euros(scores[0].score) }));
    }
  }
  lastRevealStep = step;

  if (newBid) {
    soundBid();
    const price = $("prix");
    if (price) {
      price.classList.remove("bump");
      price.offsetHeight;
      price.classList.add("bump");
    }
  }
  if (g.status === "sold" && lastStatus === "auction") {
    if (g.leaderId) {
      soundGavel();
      confetti(50);
    }
  }
  // Remember who led before, to spot a duel between two bidders
  if ((g.leaderId || null) !== lastLeaderId) {
    leaderBeforeLast = lastLeaderId;
    lastLeaderId = g.leaderId || null;
  }
  lastPrice = g.price;
  lastStatus = g.status;
  lastLotId = g.lotId;
}

// The screen also closes the lots when time is up (the admin page does it too)
setInterval(() => {
  finishLotIfNeeded(state.game, state.lots, state.players);
  updateLive();
}, 200);
