// Player page (on the phone): join, bid, use your role power
import { db, ref, onValue, set, update, push, get, runTransaction, onDisconnect, serverNow } from "./firebase.js";
import {
  ROLES, BASIC_ROLE, MISSIONS, RUMEURS, EMOJIS, TYPES, euros, ordinal, escapeHtml, setHtml, getConfig, sessionLots, bidStep, loanAmount, bonusAmount,
  realPlayers, enabledRoles, rolePack, randomItem, shownName, publicTitle, isFake, dutchPrice, computeScores, updateAutoBar
} from "./commun.js";

const state = { game: {}, lots: {}, players: {}, sales: {}, bids: {}, sealed: {}, config: {}, roles: null };
const $ = (id) => document.getElementById(id);

let myId = null;
let roleVisible = false;
let sosieTarget = ""; // player chosen by the Impostor for their next bid
let lastReaction = 0;
let lastLotId = null;

function me() {
  return myId ? state.players[myId] : null;
}

function say(text) {
  $("message").textContent = text;
}

// ---------- Data from Firebase ----------

onValue(ref(db, "game"), (snap) => { state.game = snap.val() || {}; render(); });
onValue(ref(db, "lots"), (snap) => { state.lots = snap.val() || {}; render(); });
onValue(ref(db, "sales"), (snap) => { state.sales = snap.val() || {}; render(); });
onValue(ref(db, "bids"), (snap) => { state.bids = snap.val() || {}; });
onValue(ref(db, "sealed"), (snap) => { state.sealed = snap.val() || {}; render(); });
onValue(ref(db, "config"), (snap) => { state.config = snap.val() || {}; render(); });
onValue(ref(db, "roles"), (snap) => { state.roles = snap.val(); });
onValue(ref(db, "players"), (snap) => {
  state.players = snap.val() || {};
  // The admin removed us: back to the join screen
  if (myId && !(me() && me().name)) {
    onDisconnect(ref(db, "players/" + myId + "/online")).cancel();
    localStorage.removeItem("encheres-id");
    myId = null;
    $("jeu").classList.add("cache");
    $("connexion").classList.remove("cache");
    return;
  }
  render();
});

// ---------- Join ----------

// "Léa" becomes "lea", used as the player id
function makeId(name) {
  return name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
}

// Mark the player as online, and offline when the phone disconnects
function goOnline() {
  const onlineRef = ref(db, "players/" + myId + "/online");
  onDisconnect(onlineRef).set(false);
  set(onlineRef, true);
}

onValue(ref(db, ".info/connected"), (snap) => {
  if (snap.val() === true && me() && me().name) goOnline();
});

function showGame() {
  $("connexion").classList.add("cache");
  $("jeu").classList.remove("cache");
  render();
}

async function join() {
  const name = $("nom").value.trim().slice(0, 20);
  const id = makeId(name);
  if (!id) {
    $("erreur-connexion").textContent = "Type your first name.";
    return;
  }
  const snap = await get(ref(db, "players/" + id));
  const existing = snap.val();
  const itIsMe = localStorage.getItem("encheres-id") === id;
  if (existing && existing.name && existing.online && !itIsMe) {
    $("erreur-connexion").textContent = "This name is already taken: add the first letter of your last name.";
    return;
  }

  if (!existing || !existing.name) {
    const config = getConfig(state.config);
    const start = config.startMoney;
    let data = { name: name, money: start, joinedAt: serverNow() };
    // Someone who arrives late gets a role straight away (not the Partners, they need a pair).
    // They get a special role with the same chance as the slider, otherwise the basic role.
    if (state.game.rolesGiven) {
      const roles = enabledRoles(state.roles).filter((r) => r !== "associes");
      let role = BASIC_ROLE;
      if (roles.length > 0 && Math.random() * 100 < config.rolePercent) role = randomItem(roles);
      data = { ...data, ...rolePack(role, sessionLots(state.lots, state.config), start) };
      const others = realPlayers(state.players);
      if (role === "rival" && others.length > 0) data.targetPlayer = randomItem(others).id;
    }
    await set(ref(db, "players/" + id), data);
  }

  localStorage.setItem("encheres-id", id);
  myId = id;
  goOnline();
  showGame();
}

$("btn-entrer").addEventListener("click", join);
$("nom").addEventListener("keydown", (e) => {
  if (e.key === "Enter") join();
});

// Come back automatically after a reload or when the phone wakes up
const savedId = localStorage.getItem("encheres-id");
if (savedId) {
  get(ref(db, "players/" + savedId)).then((snap) => {
    const player = snap.val();
    if (player && player.name) {
      myId = savedId;
      goOnline();
      showGame();
    }
  });
}

// ---------- Helpers ----------

function usesOf(p, key) {
  return (p.uses && p.uses[key]) || 0;
}

function useOnce(key) {
  return set(ref(db, "players/" + myId + "/uses/" + key), usesOf(me(), key) + 1);
}

function addNote(text) {
  return push(ref(db, "players/" + myId + "/notes"), { text: text, t: serverNow() });
}

function lotNumber(lotId) {
  return sessionLots(state.lots, state.config).findIndex((lot) => lot.id === lotId) + 1;
}

function lotLabel(lotId) {
  const lot = state.lots[lotId];
  return "lot " + lotNumber(lotId) + " (" + publicTitle(lot) + ")";
}

// Value used by the info powers (a forged lot is worth nothing)
function baseValue(lot) {
  return lot.forgedBy ? 0 : Number(lot.value) || 0;
}

function isBlocked(p) {
  return (p.blockedUntil || 0) > serverNow();
}

function myLots() {
  return sessionLots(state.lots, state.config).filter((lot) => state.sales[lot.id] && state.sales[lot.id].playerId === myId);
}

// ---------- Rendering ----------

function render() {
  const p = me();
  if (!p || !p.name) return;
  const g = state.game;

  // A new lot starts: clear the old message and inputs
  if (g.lotId !== lastLotId) {
    lastLotId = g.lotId;
    say("");
    $("montant").value = "";
    $("offre").value = "";
  }

  $("mon-nom").textContent = p.name;
  $("mon-argent").textContent = euros(p.money);
  renderRole(p);
  renderLot(p);
  setHtml($("pouvoirs"), powersHtml(p));
  renderNotes(p);
  renderPurchases();
  renderEnd(p);
  updateLive();
}

function renderRole(p) {
  let html;
  if (!p.role) {
    html = `<span class="gris">Your secret role is coming soon…</span>`;
  } else if (!roleVisible) {
    html = `<span class="gris">Your secret role</span><br><span class="italique">Tap here to see it</span> <span class="gris">(hide your screen!)</span>`;
  } else {
    const role = ROLES[p.role];
    html = `<span class="gris">Your secret role · tap to hide it</span><br>
      <span class="italique">${role.name}</span><br>${role.text}${roleSecret(p)}`;
  }
  setHtml($("carte-role"), html);
}

$("carte-role").addEventListener("click", () => {
  roleVisible = !roleVisible;
  render();
});

// Secret information given by some roles
function roleSecret(p) {
  const lots = sessionLots(state.lots, state.config);
  const name = (id) => escapeHtml(state.players[id] ? state.players[id].name : "?");

  if (p.role === "directeur") {
    const items = lots.map((lot) => `<li>${escapeHtml(lot.name)}${lot.mystery ? " <span class='gris'>(mystery lot)</span>" : ""}</li>`);
    return "<ol>" + items.join("") + "</ol>";
  }
  if (p.role === "estimateur" && p.estimates) {
    const items = lots
      .filter((lot) => p.estimates[lot.id] !== undefined)
      .map((lot) => `<li>Lot ${lotNumber(lot.id)} · ${escapeHtml(publicTitle(lot))}: about <b>${euros(p.estimates[lot.id])}</b></li>`);
    return "<ul>" + items.join("") + "</ul>";
  }
  if (p.role === "initie" && state.lots[p.targetLot]) {
    const lot = state.lots[p.targetLot];
    return `<p>You know that lot ${lotNumber(p.targetLot)} (${escapeHtml(lot.name)}) is worth exactly <b>${euros(lot.value)}</b>.</p>`;
  }
  if (p.role === "collectionneur" && state.lots[p.targetLot]) {
    return `<p>Your favourite: lot ${lotNumber(p.targetLot)} (${escapeHtml(state.lots[p.targetLot].name)}).</p>`;
  }
  if (p.role === "visionnaire" && lots.length > 0) {
    let best = lots[0];
    for (const lot of lots) if (Number(lot.value) > Number(best.value)) best = lot;
    return `<p>The most valuable lot is lot ${lotNumber(best.id)} (${escapeHtml(publicTitle(best))}).</p>`;
  }
  if (p.role === "associes" && p.partner) return `<p>Your partner: <b>${name(p.partner)}</b>.</p>`;
  const bonus = euros(bonusAmount(getConfig(state.config).startMoney));
  if (p.role === "rival" && p.targetPlayer) return `<p>Your sworn enemy: <b>${name(p.targetPlayer)}</b>. Bonus if you beat them: ${bonus}.</p>`;
  if (p.role === "aventurier" && p.mission) return `<p>Your mission: <b>${MISSIONS[p.mission]}</b> Bonus: ${bonus}.</p>`;
  return "";
}

function renderLot(p) {
  const g = state.game;
  const status = g.status || "lobby";
  let html = "";

  if (status === "lobby") {
    html = `<p class="italique gris" style="text-align: center;">The sale is about to begin. Look at the screen!</p>`;
  }

  if ((status === "auction" || status === "sold") && state.lots[g.lotId]) {
    const lot = state.lots[g.lotId];
    // The Director knows what the mystery lot is
    const hidden = lot.mystery && p.role !== "directeur";
    const picture = hidden || !lot.image
      ? `<div class="vignette chiffre">?</div>`
      : `<img src="${escapeHtml(lot.image)}" alt="">`;
    html = `<div class="joueur-lot">${picture}<div>
      <div class="gris" style="font-size: 13px;">Lot ${lotNumber(g.lotId)} · ${TYPES[g.type] || ""}</div>
      <div class="italique" style="font-size: 18px;">${escapeHtml(hidden ? "Mystery lot" : lot.name)}</div>
    </div></div>`;

    if (p.role === "expert" && isFake(lot)) {
      html += `<p class="rouge">Your expert eye never lies: this is a fake!</p>`;
    }

    if (status === "sold") {
      if (!g.leaderId) {
        html += `<p class="gris">Unsold.</p>`;
      } else if (g.leaderId === myId) {
        const sale = state.sales[g.lotId];
        const paid = sale && sale.playerId === myId ? sale.price : g.price;
        html += `<p class="chiffre rouge" style="font-size: 24px;">Sold! The lot is yours for ${euros(paid)}</p>`;
      } else {
        html += `<p>Sold to <b>${escapeHtml(g.leaderName)}</b> for ${euros(g.price)}.</p>`;
      }
    }
  }

  if (status === "reveal") {
    html = `<p class="italique" style="text-align: center; font-size: 20px;">Time for the big reveal: look at the screen!</p>`;
  }
  setHtml($("lot"), html);
}

// Parts that change every fraction of a second
function updateLive() {
  updateAutoBar(state.game);
  const p = me();
  if (!p || !p.name) return;
  const g = state.game;
  const now = serverNow();
  const inAuction = g.status === "auction";

  // Blocked by the Saboteur
  const blockedLeft = (p.blockedUntil || 0) - now;
  $("bloque").classList.toggle("cache", blockedLeft <= 0);
  if (blockedLeft > 0) {
    $("bloque").textContent = "A saboteur blocked you! No bidding for " + Math.ceil(blockedLeft / 1000) + " s.";
  }

  // The Sniper's button only works in the last 3 seconds of an English auction
  const snipeButton = document.querySelector('[data-pouvoir="sniper"]');
  if (snipeButton) {
    const timeLeft = (g.endsAt || 0) - now;
    const canSnipe = inAuction && g.type === "anglaise" && g.leaderId !== myId && timeLeft > 0 && timeLeft <= 3000 &&
      !isBlocked(p) && snipeAmount() <= p.money;
    snipeButton.disabled = !canSnipe;
    snipeButton.textContent = canSnipe ? "SNIPE! Bid " + euros(snipeAmount()) : "Snipe (last 3 seconds only)";
  }

  $("live").classList.toggle("cache", !inAuction);
  $("actions-anglaise").classList.toggle("cache", !(inAuction && g.type === "anglaise"));
  $("actions-hollandaise").classList.toggle("cache", !(inAuction && g.type === "hollandaise"));
  $("actions-scelle").classList.toggle("cache", !(inAuction && g.type === "scelle"));
  if (!inAuction) return;

  const left = Math.max(0, g.endsAt - now);
  const seconds = Math.ceil(left / 1000) + " s";
  $("barre").style.width = Math.min(100, (left / g.duration) * 100) + "%";

  if (g.type === "anglaise") {
    $("prix").textContent = euros(g.price);
    document.querySelectorAll("[data-plus]").forEach((button) => {
      button.textContent = "+" + euros(step() * Number(button.dataset.plus));
    });
    if (!g.leaderId) $("meneur").textContent = "Starting price · " + seconds;
    else if (g.leaderId === myId) $("meneur").textContent = "You are leading! · " + seconds;
    else $("meneur").textContent = g.leaderName + " is leading · " + seconds;
    $("btn-encherir").textContent = "Bid " + euros(nextAmount());
    $("btn-encherir").disabled = g.leaderId === myId || isBlocked(p);
  }

  if (g.type === "hollandaise") {
    const price = g.leaderId ? g.price : dutchPrice(g, now);
    $("prix").textContent = euros(price);
    $("meneur").textContent = "The price is going down · " + seconds;
    $("btn-acheter").textContent = "I'll buy it for " + euros(price) + "!";
    $("btn-acheter").disabled = Boolean(g.leaderId) || price <= 0 || price > p.money || isBlocked(p);
  }

  if (g.type === "scelle") {
    $("prix").textContent = "?";
    $("meneur").textContent = "Starting price " + euros(g.startPrice) + " · " + seconds;
    const offers = state.sealed[g.lotId] || {};
    $("mon-offre").textContent = offers[myId] ? "Your secret offer: " + euros(offers[myId].amount) + " (you can change it)" : "You have not made an offer yet.";
  }
}

setInterval(updateLive, 200);

// ---------- English auction ----------

// Size of a bid step: 1% of the starting money (€10 for €1,000)
function step() {
  return bidStep(getConfig(state.config).startMoney);
}

function minNext() {
  const g = state.game;
  return g.leaderId ? g.price + step() : Math.max(g.startPrice, step());
}

function nextAmount() {
  const typed = Math.round(Number($("montant").value));
  return typed > 0 ? typed : minNext();
}

document.querySelectorAll("[data-plus]").forEach((button) => {
  button.addEventListener("click", () => {
    const g = state.game;
    const base = g.leaderId ? g.price : g.startPrice;
    bid(base + step() * Number(button.dataset.plus));
  });
});

$("btn-encherir").addEventListener("click", () => bid(nextAmount()));
$("montant").addEventListener("input", updateLive);

// snipe: bid of the Sniper, the timer does not restart
async function bid(amount, snipe) {
  const p = me();
  const g = state.game;
  if (g.status !== "auction" || g.type !== "anglaise") return;
  if (isBlocked(p)) return say("You are blocked by a saboteur!");
  if (g.leaderId === myId) return say("You are already leading!");
  const min = g.leaderId ? g.price + 1 : g.startPrice;
  if (!(amount > 0) || amount < min) return say("You must offer at least " + euros(Math.max(min, 1)) + ".");
  if (amount > p.money) return say("You do not have enough money (" + euros(p.money) + ").");

  // The Impostor can show the name of another player
  let name = shownName(p);
  const useSosie = p.role === "sosie" && sosieTarget && state.players[sosieTarget] && usesOf(p, "sosie") < 2;
  if (useSosie) name = shownName(state.players[sosieTarget]);

  const countdown = getConfig(state.config).countdown * 1000;
  const lotId = g.lotId;
  const result = await runTransaction(ref(db, "game"), (current) => {
    if (!current || current.status !== "auction" || current.lotId !== lotId) return;
    const now = serverNow();
    if (now >= current.endsAt || current.leaderId === myId) return;
    const minNow = current.leaderId ? current.price + 1 : current.startPrice;
    if (amount < minNow) return;
    current.price = amount;
    current.leaderId = myId;
    current.leaderName = name;
    // The countdown starts again (but never gets shorter), except for a snipe
    if (!snipe) {
      current.endsAt = Math.max(current.endsAt, now + countdown);
      current.duration = current.endsAt - now;
    }
    return current;
  });
  if (!result.committed) return say("Too late: someone was faster!");

  await push(ref(db, "bids"), { lotId: lotId, playerId: myId, name: name, amount: amount, t: serverNow() });
  if (useSosie) {
    await useOnce("sosie");
    sosieTarget = "";
  }
  $("montant").value = "";
  say("");
  return true;
}

// The Sniper bids just €1 more than the current price
function snipeAmount() {
  const g = state.game;
  return g.leaderId ? g.price + 1 : g.startPrice;
}

// ---------- Dutch auction ----------

$("btn-acheter").addEventListener("click", async () => {
  const p = me();
  const g = state.game;
  if (g.status !== "auction" || g.type !== "hollandaise") return;
  if (isBlocked(p)) return say("You are blocked by a saboteur!");
  const lotId = g.lotId;
  const result = await runTransaction(ref(db, "game"), (current) => {
    if (!current || current.status !== "auction" || current.lotId !== lotId || current.leaderId) return;
    const now = serverNow();
    if (now >= current.endsAt) return;
    const price = dutchPrice(current, now);
    if (price <= 0 || price > p.money) return;
    current.price = price;
    current.leaderId = myId;
    current.leaderName = shownName(p);
    current.endsAt = now; // sold right now
    return current;
  });
  if (!result.committed) say("Too late, or not enough money!");
});

// ---------- Sealed bid ----------

$("btn-offre").addEventListener("click", async () => {
  const p = me();
  const g = state.game;
  if (g.status !== "auction" || g.type !== "scelle") return;
  const amount = Math.round(Number($("offre").value));
  if (!(amount >= Math.max(g.startPrice, 1))) return say("You must offer at least " + euros(Math.max(g.startPrice, 1)) + ".");
  if (amount > p.money) return say("You do not have enough money (" + euros(p.money) + ").");
  if (serverNow() >= g.endsAt) return say("Too late, the envelope is closed!");
  await set(ref(db, "sealed/" + g.lotId + "/" + myId), { amount: amount, t: serverNow() });
  $("offre").value = "";
  say("");
});

// ---------- Role powers ----------

function powerButton(power, label, disabled) {
  return `<button data-pouvoir="${power}" ${disabled ? "disabled" : ""}>${label}</button>`;
}

function powersHtml(p) {
  const g = state.game;
  const inAuction = g.status === "auction";
  const lot = inAuction ? state.lots[g.lotId] : null;
  const playing = g.status !== "reveal";
  const others = realPlayers(state.players).filter((o) => o.id !== myId);
  const playerOptions = others.map((o) => `<option value="${o.id}">${escapeHtml(o.name)}</option>`).join("");
  const left = (max) => max - usesOf(p, p.role);
  let html = "";

  if (p.role === "malin") {
    html = powerButton("malin", "Estimate this object (" + left(2) + " left)", !inAuction || left(2) <= 0);
  }
  if (p.role === "voyant") {
    html = powerButton("voyant", "Worth more or less than the bid? (" + left(2) + " left)", !inAuction || left(2) <= 0);
  }
  if (p.role === "espion") {
    html = `<select id="pouvoir-cible">${playerOptions}</select>` +
      powerButton("espion", "See their money (" + left(2) + " left)", left(2) <= 0 || others.length === 0);
  }
  if (p.role === "saboteur") {
    html = `<select id="pouvoir-cible">${playerOptions}</select>` +
      powerButton("saboteur", "Block them for 15 seconds (" + left(1) + " left)", left(1) <= 0 || others.length === 0 || !playing);
  }
  if (p.role === "commere") {
    const options = RUMEURS.map((r, i) => `<option value="${i}">${escapeHtml(r)}</option>`).join("");
    html = `<select id="pouvoir-rumeur">${options}</select>` +
      powerButton("commere", "Post the rumour (" + left(2) + " left)", left(2) <= 0 || !playing);
  }
  if (p.role === "emprunteur") {
    const loan = loanAmount(getConfig(state.config).startMoney);
    const label = "Borrow " + euros(loan) + " (pay back " + euros(loan * 1.5) + ")";
    html = powerButton("emprunteur", p.loan ? "Loan already taken" : label, Boolean(p.loan) || !playing);
  }
  if (p.role === "flambeur") {
    const lots = myLots().filter((l) => !state.sales[l.id].flip);
    const options = lots.map((l) => `<option value="${l.id}">${escapeHtml(publicTitle(l))}</option>`).join("");
    if (left(1) <= 0) html = `<p class="gris" style="margin: 0;">Power already used.</p>`;
    else if (lots.length === 0) html = `<p class="gris" style="margin: 0;">Buy an object first.</p>`;
    else html = `<select id="pouvoir-lot">${options}</select>` + powerButton("flambeur", "Double or nothing!", !playing);
  }
  if (p.role === "faussaire") {
    html = powerButton("faussaire", "Secretly forge this lot (" + left(1) + " left)", !inAuction || left(1) <= 0 || Boolean(lot && lot.forgedBy));
  }
  if (p.role === "bluffeur") {
    const canRetract = inAuction && g.type === "anglaise" && g.leaderId === myId;
    html = powerButton("bluffeur", "Take back my last bid (" + left(1) + " left)", !canRetract || left(1) <= 0);
  }
  if (p.role === "vereux") {
    html = `<input id="pouvoir-prix" type="number" inputmode="numeric" min="0" placeholder="Starting price of the next lot (€)">` +
      powerButton("vereux", "Rig the starting price (" + left(1) + " left)", left(1) <= 0 || !nextLotExists());
  }
  if (p.role === "sosie") {
    if (left(2) > 0) {
      const options = others.map((o) => `<option value="${o.id}" ${o.id === sosieTarget ? "selected" : ""}>${escapeHtml(o.name)}</option>`).join("");
      html = `<label class="gris" style="font-size: 13px;">Your next bid will be shown under the name of… (${left(2)} left)</label>
        <select id="pouvoir-sosie"><option value="">My real name</option>${options}</select>`;
    } else {
      html = `<p class="gris" style="margin: 0;">You have used your 2 disguises.</p>`;
    }
  }
  if (p.role === "marchand") {
    const lots = myLots().filter((l) => !state.sales[l.id].resale && !(inAuction && l.id === g.lotId));
    const options = lots.map((l) => `<option value="${l.id}">${escapeHtml(publicTitle(l))}</option>`).join("");
    if (left(1) <= 0) html = `<p class="gris" style="margin: 0;">Power already used.</p>`;
    else if (lots.length === 0) html = `<p class="gris" style="margin: 0;">Buy an object first.</p>`;
    else html = `<select id="pouvoir-lot">${options}</select>` + powerButton("marchand", "Put it back on sale", !playing);
  }

  if (p.role === "sniper") {
    if (left(1) <= 0) html = `<p class="gris" style="margin: 0;">Power already used.</p>`;
    else html = powerButton("sniper", "Snipe (last 3 seconds only)", true);
  }

  if (!html) return "";
  return `<div class="encadre"><h3>Your power</h3><div class="colonne">${html}</div></div>`;
}

// Is there still a lot to sell after the current one?
function nextLotExists() {
  const g = state.game;
  const done = g.done || {};
  return sessionLots(state.lots, state.config).some((lot) => !done[lot.id] && !(g.status === "auction" && lot.id === g.lotId));
}

$("pouvoirs").addEventListener("change", (e) => {
  if (e.target.id === "pouvoir-sosie") {
    sosieTarget = e.target.value;
    render();
  }
});

$("pouvoirs").addEventListener("click", async (e) => {
  const button = e.target.closest("button[data-pouvoir]");
  if (!button || button.disabled) return;
  button.disabled = true;
  await usePower(button.dataset.pouvoir);
  // Force the power box to be rebuilt (the button was disabled by hand)
  $("pouvoirs")._lastHtml = null;
  render();
});

async function usePower(power) {
  const p = me();
  const g = state.game;
  const now = serverNow();
  const lot = state.lots[g.lotId];
  const inAuction = g.status === "auction" && lot;

  // These powers only work on the lot being sold right now
  if (["malin", "voyant", "faussaire"].includes(power) && !inAuction) return;

  if (power === "malin") {
    // A guess that can be wrong by 20 % at most
    const guess = Math.round((baseValue(lot) * (0.8 + Math.random() * 0.4)) / 10) * 10;
    await addNote("You think " + lotLabel(g.lotId) + " is worth about " + euros(guess) + ".");
  }

  if (power === "voyant") {
    let price = g.leaderId ? g.price : g.startPrice;
    if (g.type === "hollandaise" && !g.leaderId) price = dutchPrice(g, now);
    const more = baseValue(lot) > price;
    await addNote("Your vision: " + lotLabel(g.lotId) + " is worth " + (more ? "MORE" : "LESS") + " than " + euros(price) + ".");
  }

  if (power === "espion") {
    const target = state.players[$("pouvoir-cible").value];
    if (!target) return;
    await addNote(target.name + " has " + euros(target.money) + " left.");
  }

  if (power === "saboteur") {
    const targetId = $("pouvoir-cible").value;
    if (!state.players[targetId]) return;
    await set(ref(db, "players/" + targetId + "/blockedUntil"), now + 15000);
    await addNote("You blocked " + state.players[targetId].name + " for 15 seconds.");
  }

  if (power === "commere") {
    const text = RUMEURS[Number($("pouvoir-rumeur").value)];
    await push(ref(db, "rumors"), { text: text, t: now });
    await addNote("Rumour posted: “" + text + "”");
  }

  if (power === "emprunteur") {
    if (p.loan) return;
    const loan = loanAmount(getConfig(state.config).startMoney);
    await runTransaction(ref(db, "players/" + myId + "/money"), (money) => (money || 0) + loan);
    await set(ref(db, "players/" + myId + "/loan"), true);
    await addNote("You borrowed " + euros(loan) + ". You will have to pay back " + euros(loan * 1.5) + " at the end.");
  }

  if (power === "flambeur") {
    const lotId = $("pouvoir-lot") ? $("pouvoir-lot").value : "";
    if (!state.sales[lotId]) return;
    const flip = Math.random() < 0.5 ? "double" : "rien";
    await set(ref(db, "sales/" + lotId + "/flip"), flip);
    await addNote("Double or nothing on " + lotLabel(lotId) + ": " +
      (flip === "double" ? "WON, its value is doubled!" : "LOST, it is now worth nothing…"));
  }

  if (power === "faussaire") {
    await set(ref(db, "lots/" + g.lotId + "/forgedBy"), myId);
    await addNote("You forged " + lotLabel(g.lotId) + ": it is now worth nothing!");
  }

  if (power === "bluffeur") {
    const ok = await retractBid();
    if (!ok) return;
  }

  if (power === "sniper") {
    const amount = snipeAmount();
    const ok = await bid(amount, true);
    if (!ok) return;
    await addNote("You sniped lot " + lotNumber(g.lotId) + " for " + euros(amount) + ".");
  }

  if (power === "vereux") {
    const price = Math.round(Number($("pouvoir-prix").value));
    if (!(price >= 0) || $("pouvoir-prix").value === "") return say("Type a starting price.");
    await set(ref(db, "game/nextStartPrice"), price);
    await addNote("The next lot will start at " + euros(price) + ".");
  }

  if (power === "marchand") {
    const lotId = $("pouvoir-lot") ? $("pouvoir-lot").value : "";
    if (!state.sales[lotId]) return;
    // The lot goes back into the list of lots to sell
    await update(ref(db), {
      ["sales/" + lotId + "/resale"]: true,
      ["game/done/" + lotId]: null
    });
    await addNote("You put " + lotLabel(lotId) + " back on sale. The new price will be yours!");
  }

  await useOnce(power);
}

// The Bluffer: the price goes back to the bid before theirs
async function retractBid() {
  const g = state.game;
  if (g.status !== "auction" || g.type !== "anglaise" || g.leaderId !== myId) return false;
  const lotBids = Object.keys(state.bids)
    .map((key) => ({ ...state.bids[key], key: key }))
    .filter((b) => b.lotId === g.lotId && !b.retracted)
    .sort((a, b) => a.t - b.t);
  const mine = lotBids.filter((b) => b.playerId === myId).pop();
  if (!mine) return false;
  const previous = lotBids.filter((b) => b.t < mine.t && b.playerId !== myId).pop();

  const result = await runTransaction(ref(db, "game"), (current) => {
    if (!current || current.status !== "auction" || current.lotId !== g.lotId || current.leaderId !== myId) return;
    if (previous) {
      current.price = previous.amount;
      current.leaderId = previous.playerId;
      current.leaderName = previous.name;
    } else {
      current.price = current.startPrice;
      current.leaderId = null;
      current.leaderName = null;
    }
    return current;
  });
  if (!result.committed) return false;
  await set(ref(db, "bids/" + mine.key + "/retracted"), true);
  await addNote("You took back your bid of " + euros(mine.amount) + ".");
  return true;
}

// ---------- Notes, purchases, end ----------

function renderNotes(p) {
  const notes = Object.values(p.notes || {}).sort((a, b) => b.t - a.t);
  if (notes.length === 0) {
    setHtml($("carnet"), "");
    return;
  }
  setHtml($("carnet"), `<div class="encadre"><h3>Secret notebook</h3>${notes.map((n) => `<div class="registre-ligne"><span>${escapeHtml(n.text)}</span></div>`).join("")}</div>`);
}

function renderPurchases() {
  const lots = myLots();
  if (lots.length === 0) {
    setHtml($("achats"), "");
    return;
  }
  const lines = lots.map((lot) => {
    const sale = state.sales[lot.id];
    const tag = sale.resale ? " <span class='rouge'>(back on sale)</span>" : "";
    return `<div class="registre-ligne"><span>${escapeHtml(publicTitle(lot))}${tag}</span><span>${euros(sale.price)}</span></div>`;
  });
  setHtml($("achats"), `<div class="encadre"><h3>My purchases</h3>${lines.join("")}</div>`);
}

function renderEnd(p) {
  const g = state.game;
  const lots = sessionLots(state.lots, state.config);
  // Only once the final ranking is on the screen
  if (g.status !== "reveal" || (g.revealStep || 0) <= lots.length) {
    setHtml($("fin"), "");
    return;
  }
  const scores = computeScores(state.players, lots, state.sales, getConfig(state.config).startMoney);
  const rank = scores.findIndex((s) => s.id === myId);
  const mine = scores[rank];
  if (!mine) return;
  const notes = mine.notes.map((n) => `<div class="gris">${escapeHtml(n)}</div>`).join("");
  setHtml($("fin"), `<div class="encadre" style="text-align: center;">
    <div class="gris">Your rank</div>
    <div class="chiffre" style="font-size: 54px;">${ordinal(rank + 1)} <span class="gris" style="font-size: 20px;">of ${scores.length}</span></div>
    <div class="chiffre" style="font-size: 30px;">${euros(mine.score)}</div>
    <div class="gris">Money ${euros(mine.money)} · objects ${euros(mine.objects)}</div>
    ${notes}
  </div>`);
}

// ---------- Reactions ----------

$("reactions").addEventListener("click", (e) => {
  const button = e.target.closest("button[data-emoji]");
  if (!button || !EMOJIS.includes(button.dataset.emoji)) return;
  // One reaction per second at most
  if (Date.now() - lastReaction < 1000) return;
  lastReaction = Date.now();
  push(ref(db, "reactions"), { e: button.dataset.emoji, t: serverNow() });
});
