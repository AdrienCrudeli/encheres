// Projected screen: shows the current lot in big, then the final reveal
import { db, ref, onValue, onChildAdded, serverNow } from "./firebase.js";
import {
  ROLES, TYPES, EMOJIS, euros, escapeHtml, setHtml, getConfig, sortLots, realPlayers,
  shownName, publicTitle, dutchPrice, lotResult, computeScores, finishLotIfNeeded,
  enableSound, soundTick, soundBid, soundGavel, soundRumor
} from "./commun.js";

const state = { game: {}, lots: {}, players: {}, sales: {}, bids: {}, sealed: {}, config: {} };
const $ = (id) => document.getElementById(id);
const openedAt = Date.now();

// Used to know what changed since last time (for sounds and animations)
let lastPrice = null;
let lastStatus = null;
let lastLotId = null;
let lastTickSecond = null;

// ---------- QR code to join ----------

const playerUrl = new URL("./", location.href).href;
new QRCode($("qr"), { text: playerUrl, width: 512, height: 512, colorDark: "#1b1712", colorLight: "#ffffff" });
$("url").textContent = playerUrl.replace(/^https?:\/\//, "");

// ---------- Sound and fullscreen ----------

$("btn-son").addEventListener("click", () => {
  enableSound();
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

// Rumors from La Commère
let rumorTimer = null;
onChildAdded(ref(db, "rumors"), (snap) => {
  const rumor = snap.val();
  if (!rumor || rumor.t < openedAt - 10000) return;
  const box = $("rumeur");
  box.innerHTML = "<small>Une rumeur circule dans la salle…</small>" + escapeHtml(rumor.text);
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
  $("accueil").classList.toggle("cache", status !== "lobby");
  $("vue").classList.toggle("cache", status === "lobby");
  if (status === "lobby") renderLobby();
  if (status === "auction") renderAuction();
  if (status === "sold") renderSold();
  if (status === "reveal") renderReveal();
  playSounds();
  updateLive();
}

function header(right) {
  return `<header class="ecran-entete ligne-bas">
    <span class="italique">Grande vente de la classe</span><span>${right}</span>
  </header>`;
}

function photo(lot, hideMystery) {
  if (hideMystery && lot.mystery) {
    return `<div class="ecran-photo"><span class="chiffre ecran-mystere">?</span></div>`;
  }
  if (!lot.image) return `<div class="ecran-photo"><span class="gris italique">pas de photo</span></div>`;
  return `<div class="ecran-photo"><img src="${escapeHtml(lot.image)}" alt=""></div>`;
}

function estimation(lot, hideMystery) {
  if (hideMystery && lot.mystery) return "Estimation : ???";
  if (!lot.estimateLow && !lot.estimateHigh) return "";
  return "Estimation " + euros(lot.estimateLow) + " – " + euros(lot.estimateHigh);
}

function lotPosition(lotId) {
  const lots = sortLots(state.lots);
  return { number: lots.findIndex((lot) => lot.id === lotId) + 1, total: lots.length };
}

function renderLobby() {
  const players = realPlayers(state.players);
  const start = getConfig(state.config).startMoney;
  $("nb-inscrits").textContent = players.length + (players.length > 1 ? " enchérisseurs" : " enchérisseur") + " dans la salle";
  setHtml($("noms"), players.map((p) => `<span>${escapeHtml(p.name)}</span>`).join(""));
  $("regle").textContent = "Chacun reçoit " + euros(start) + " et un rôle secret. Le but : finir la vente avec le plus gros patrimoine (argent + valeur des objets).";
}

function renderAuction() {
  const g = state.game;
  const lot = state.lots[g.lotId];
  if (!lot) return;
  const pos = lotPosition(g.lotId);

  const tags = [];
  if (state.sales[g.lotId] && state.sales[g.lotId].resale) tags.push("remis en vente par un marchand");
  if (g.rigged) tags.push("mise à prix truquée !");

  const html = header(TYPES[g.type] + " · lot " + pos.number + " sur " + pos.total) + `
    <main class="ecran-lot">
      ${photo(lot, true)}
      <div class="ecran-infos">
        <div class="chiffre ecran-numero">Lot ${String(pos.number).padStart(2, "0")}</div>
        <div class="italique ecran-nom">${escapeHtml(publicTitle(lot))}</div>
        ${lot.description && !lot.mystery ? `<div class="ecran-description">${escapeHtml(lot.description)}</div>` : ""}
        <div class="gris ecran-estimation">${estimation(lot, true)}</div>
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
  if (bids.length === 0) return `<div class="gris italique" style="margin-top: 1vh;">Aucune enchère pour l'instant.</div>`;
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
  $("nb").textContent = realPlayers(state.players).length + " enchérisseurs";

  if (g.type === "anglaise") {
    $("label-prix").textContent = g.leaderId ? "Enchère actuelle" : "Mise à prix";
    $("prix").textContent = euros(g.price);
    setHtml($("meneur"), g.leaderId
      ? `<span class="rouge">${escapeHtml(g.leaderName)}</span> mène l'enchère`
      : "En attente de la première enchère…");
    let annonce = "";
    if (g.leaderId && left <= 5000) annonce = "Une fois…";
    if (g.leaderId && left <= 3000) annonce = "Deux fois…";
    $("annonce").textContent = annonce;
    $("registre-titre").textContent = "Registre";
    setHtml($("registre"), feedHtml(g.lotId));
  }

  if (g.type === "hollandaise") {
    $("label-prix").textContent = "Le prix baisse…";
    $("prix").textContent = euros(g.leaderId ? g.price : dutchPrice(g, now));
    $("meneur").textContent = "Le premier qui achète l'emporte !";
    $("annonce").textContent = "";
    $("registre-titre").textContent = "Enchère hollandaise";
    setHtml($("registre"), `<p class="gris">Le prix descend toutes les secondes. Appuie sur « J'achète » avant les autres… mais pas trop tôt !</p>`);
  }

  if (g.type === "scelle") {
    const count = Object.keys(state.sealed[g.lotId] || {}).length;
    $("label-prix").textContent = "Offres secrètes reçues";
    $("prix").textContent = count;
    $("meneur").textContent = "Mise à prix : " + euros(g.startPrice);
    $("annonce").textContent = left <= 5000 ? "Dernières secondes !" : "";
    $("registre-titre").textContent = "Pli scellé";
    setHtml($("registre"), `<p class="gris">Chacun propose un prix en secret. La meilleure offre gagne, et paie ce qu'elle a proposé.</p>`);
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

  let stamp = `<div class="tampon ecran-tampon"><div class="chiffre">Invendu</div></div>`;
  let record = "";
  if (g.leaderId) {
    stamp = `<div class="tampon ecran-tampon"><div class="chiffre">Adjugé</div><div class="italique" style="font-size: 0.45em;">à ${escapeHtml(g.leaderName)}</div></div>`;
    const otherPrices = Object.keys(state.sales).filter((id) => id !== g.lotId).map((id) => state.sales[id].price);
    if (otherPrices.length > 0 && g.price > Math.max(...otherPrices)) {
      record = `<div class="chiffre rouge ecran-record">Nouveau record de la vente !</div>`;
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
      offers = `<div class="ecran-registre" style="margin-top: 3vh;"><div class="ligne-bas">Les offres secrètes</div>` +
        list.map((o) => `<div class="registre-ligne"><span>${escapeHtml(o.name)}</span><span>${euros(o.amount)}</span></div>`).join("") +
        `</div>`;
    }
  }

  const html = header("Lot " + pos.number + " sur " + pos.total) + `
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
    <footer class="ecran-pied"><span class="gris ecran-nb">Prochain lot dans un instant…</span></footer>`;
  setHtml($("vue"), html);
}

// ---------- Final reveal ----------

function renderReveal() {
  const lots = sortLots(state.lots);
  const step = state.game.revealStep || 0;
  if (step < lots.length) renderRevealLot(lots[step], step, lots.length);
  else if (step === lots.length) renderRevealRoles();
  else renderPodium(lots);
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
      notes.push("Revendu par " + state.players[sale.resoldFrom].name + " (le Marchand), qui l'avait payé " + euros(sale.firstPrice));
    }
    const sign = result.gain >= 0 ? "+" : "−";
    body = `<div class="revel-chiffres">
      <div><div class="gris">Acheté par</div><div class="italique" style="font-size: 2.6vw;">${escapeHtml(buyer.name)}</div></div>
      <div><div class="gris">Payé</div><div class="chiffre">${euros(result.paid)}</div></div>
      <div><div class="gris">Valeur réelle</div><div class="chiffre">${euros(result.value)}</div></div>
      <div><div class="gris">Résultat</div><div class="chiffre ${result.gain >= 0 ? "vert" : "rouge"}">${sign}${euros(Math.abs(result.gain))}</div></div>
    </div>`;
  } else {
    const value = lot.forgedBy ? 0 : lot.value;
    body = `<div style="font-size: 2.6vw; margin-top: 4vh;">Invendu… il valait <span class="chiffre">${euros(value)}</span></div>`;
  }

  const flags = [];
  if (lot.mystery) flags.push("Le lot mystère était…");
  if (lot.fake) flags.push("C'était une contrefaçon !");

  const html = header("Révélation · lot " + (index + 1) + " sur " + total) + `
    <main class="revel-lot">
      ${photo(lot, false)}
      <div class="ecran-infos">
        ${flags.map((f) => `<div class="chiffre rouge" style="font-size: 2.4vw;">${f}</div>`).join("")}
        <div class="italique ecran-nom">${escapeHtml(lot.name)}</div>
        <div class="gris ecran-estimation">${estimation(lot, false)}</div>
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
    const role = ROLES[p.role] ? ROLES[p.role].name : "sans rôle";
    let extra = "";
    if (p.partner && state.players[p.partner]) extra = " avec " + state.players[p.partner].name;
    if (p.targetPlayer && state.players[p.targetPlayer]) extra = " contre " + state.players[p.targetPlayer].name;
    return `<div class="registre-ligne"><span>${escapeHtml(p.name)}</span><span class="italique">${escapeHtml(role + extra)}</span></div>`;
  });
  const html = header("Révélation · les rôles secrets") + `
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
        <span class="chiffre">${place === 1 ? "1er" : place + "e"} · ${euros(entry.score)}</span>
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
  if (best) facts.push(fact("Meilleure affaire", best.name, best.lot + " · +" + euros(best.gain)));
  if (worst && worst.gain < 0) facts.push(fact("Pire arnaque", worst.name, worst.lot + " · −" + euros(-worst.gain)));
  if (spender) facts.push(fact("Plus gros dépensier", spender.name, euros(spender.amount) + " dépensés"));
  if (record) facts.push(fact("Record de la vente", record.name, record.lot + " · " + euros(record.price)));

  const others = scores.slice(3, 12)
    .map((entry, i) => `${i + 4}e ${escapeHtml(entry.name)} ${euros(entry.score)}`)
    .join(" · ");

  const html = header("Classement final") + `
    <main style="display: flex; flex-direction: column; justify-content: space-between; min-height: 0;">
      <div class="podium">
        ${step(scores[1], 2, "22vh")}
        ${step(scores[0], 1, "32vh")}
        ${step(scores[2], 3, "15vh")}
      </div>
      <div class="gris" style="font-size: 1.4vw; text-align: center;">${others}</div>
      <div class="stats">${facts.join("")}</div>
    </main>
    <footer class="ecran-pied"><span class="gris ecran-nb">Score = argent restant + valeur réelle des objets + bonus des rôles</span></footer>`;
  if ($("vue")._lastHtml !== html) confetti(120);
  setHtml($("vue"), html);
}

// ---------- Sounds and little animations ----------

function playSounds() {
  const g = state.game;
  if (g.status === "auction" && g.lotId === lastLotId && g.price !== lastPrice && g.leaderId) {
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
  lastPrice = g.price;
  lastStatus = g.status;
  lastLotId = g.lotId;
}

// The screen also closes the lots when time is up (the admin page does it too)
setInterval(() => {
  finishLotIfNeeded(state.game, state.lots, state.players);
  updateLive();
}, 200);
