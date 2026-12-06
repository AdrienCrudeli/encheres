// Player page (on the phone): join, bid, use your role power
import { db, ref, onValue, set, update, push, get, runTransaction, onDisconnect, serverNow } from "./firebase.js";
import {
  ROLES, MISSIONS, RUMEURS, EMOJIS, TYPES, euros, escapeHtml, setHtml, getConfig, sortLots,
  realPlayers, enabledRoles, rolePack, randomItem, shownName, publicTitle, isFake, dutchPrice, computeScores
} from "./commun.js";

const state = { game: {}, lots: {}, players: {}, sales: {}, bids: {}, sealed: {}, config: {}, roles: null };
const $ = (id) => document.getElementById(id);

let myId = null;
let roleVisible = false;
let sosieTarget = ""; // player chosen by Le Sosie for his next bid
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
onValue(ref(db, "config"), (snap) => { state.config = snap.val() || {}; });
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
    $("erreur-connexion").textContent = "Entre ton prénom.";
    return;
  }
  const snap = await get(ref(db, "players/" + id));
  const existing = snap.val();
  const itIsMe = localStorage.getItem("encheres-id") === id;
  if (existing && existing.name && existing.online && !itIsMe) {
    $("erreur-connexion").textContent = "Ce prénom est déjà pris : ajoute l'initiale de ton nom.";
    return;
  }

  if (!existing || !existing.name) {
    const start = getConfig(state.config).startMoney;
    let data = { name: name, money: start, joinedAt: serverNow() };
    // Someone who arrives late gets a role straight away (not Les Associés, they need a pair)
    if (state.game.rolesGiven) {
      const roles = enabledRoles(state.roles).filter((r) => r !== "associes");
      if (roles.length > 0) {
        const role = randomItem(roles);
        data = { ...data, ...rolePack(role, sortLots(state.lots), start) };
        const others = realPlayers(state.players);
        if (role === "rival" && others.length > 0) data.targetPlayer = randomItem(others).id;
      }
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
  return sortLots(state.lots).findIndex((lot) => lot.id === lotId) + 1;
}

function lotLabel(lotId) {
  const lot = state.lots[lotId];
  return "le lot " + lotNumber(lotId) + " (" + publicTitle(lot) + ")";
}

// Value used by the info powers (a forged lot is worth nothing)
function baseValue(lot) {
  return lot.forgedBy ? 0 : Number(lot.value) || 0;
}

function isBlocked(p) {
  return (p.blockedUntil || 0) > serverNow();
}

function myLots() {
  return sortLots(state.lots).filter((lot) => state.sales[lot.id] && state.sales[lot.id].playerId === myId);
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
    html = `<span class="gris">Ton rôle secret arrive bientôt…</span>`;
  } else if (!roleVisible) {
    html = `<span class="gris">Ton rôle secret</span><br><span class="italique">Touche ici pour le voir</span> <span class="gris">(cache ton écran !)</span>`;
  } else {
    const role = ROLES[p.role];
    html = `<span class="gris">Ton rôle secret · touche pour le cacher</span><br>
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
  const lots = sortLots(state.lots);
  const name = (id) => escapeHtml(state.players[id] ? state.players[id].name : "?");

  if (p.role === "directeur") {
    const items = lots.map((lot) => `<li>${escapeHtml(lot.name)}${lot.mystery ? " <span class='gris'>(lot mystère)</span>" : ""}</li>`);
    return "<ol>" + items.join("") + "</ol>";
  }
  if (p.role === "initie" && state.lots[p.targetLot]) {
    const lot = state.lots[p.targetLot];
    return `<p>Tu sais que le lot ${lotNumber(p.targetLot)} (${escapeHtml(lot.name)}) vaut exactement <b>${euros(lot.value)}</b>.</p>`;
  }
  if (p.role === "collectionneur" && state.lots[p.targetLot]) {
    return `<p>Ton coup de cœur : le lot ${lotNumber(p.targetLot)} (${escapeHtml(state.lots[p.targetLot].name)}).</p>`;
  }
  if (p.role === "visionnaire" && lots.length > 0) {
    let best = lots[0];
    for (const lot of lots) if (Number(lot.value) > Number(best.value)) best = lot;
    return `<p>Le lot le plus précieux est le lot ${lotNumber(best.id)} (${escapeHtml(publicTitle(best))}).</p>`;
  }
  if (p.role === "associes" && p.partner) return `<p>Ton associé : <b>${name(p.partner)}</b>.</p>`;
  if (p.role === "rival" && p.targetPlayer) return `<p>Ton ennemi juré : <b>${name(p.targetPlayer)}</b>.</p>`;
  if (p.role === "aventurier" && p.mission) return `<p>Ta mission : <b>${MISSIONS[p.mission]}</b></p>`;
  return "";
}

function renderLot(p) {
  const g = state.game;
  const status = g.status || "lobby";
  let html = "";

  if (status === "lobby") {
    html = `<p class="italique gris" style="text-align: center;">La vente va bientôt commencer. Regarde l'écran !</p>`;
  }

  if ((status === "auction" || status === "sold") && state.lots[g.lotId]) {
    const lot = state.lots[g.lotId];
    // Le Directeur knows what the mystery lot is
    const hidden = lot.mystery && p.role !== "directeur";
    const picture = hidden || !lot.image
      ? `<div class="vignette chiffre">?</div>`
      : `<img src="${escapeHtml(lot.image)}" alt="">`;
    let estimate = "";
    if (!hidden && (lot.estimateLow || lot.estimateHigh)) {
      estimate = `<div class="gris" style="font-size: 13px;">Estimation ${euros(lot.estimateLow)} – ${euros(lot.estimateHigh)}</div>`;
    }
    html = `<div class="joueur-lot">${picture}<div>
      <div class="gris" style="font-size: 13px;">Lot ${lotNumber(g.lotId)} · ${TYPES[g.type] || ""}</div>
      <div class="italique" style="font-size: 18px;">${escapeHtml(hidden ? "Lot mystère" : lot.name)}</div>
      ${estimate}
    </div></div>`;

    if (p.role === "expert" && isFake(lot)) {
      html += `<p class="rouge">Ton œil d'expert ne te trompe pas : c'est une contrefaçon !</p>`;
    }

    if (status === "sold") {
      if (!g.leaderId) {
        html += `<p class="gris">Invendu.</p>`;
      } else if (g.leaderId === myId) {
        const sale = state.sales[g.lotId];
        const paid = sale && sale.playerId === myId ? sale.price : g.price;
        html += `<p class="chiffre rouge" style="font-size: 24px;">Adjugé ! Le lot est à toi pour ${euros(paid)}</p>`;
      } else {
        html += `<p>Adjugé à <b>${escapeHtml(g.leaderName)}</b> pour ${euros(g.price)}.</p>`;
      }
    }
  }

  if (status === "reveal") {
    html = `<p class="italique" style="text-align: center; font-size: 20px;">C'est l'heure des révélations : regarde l'écran !</p>`;
  }
  setHtml($("lot"), html);
}

// Parts that change every fraction of a second
function updateLive() {
  const p = me();
  if (!p || !p.name) return;
  const g = state.game;
  const now = serverNow();
  const inAuction = g.status === "auction";

  // Blocked by Le Saboteur
  const blockedLeft = (p.blockedUntil || 0) - now;
  $("bloque").classList.toggle("cache", blockedLeft <= 0);
  if (blockedLeft > 0) {
    $("bloque").textContent = "Un saboteur t'a bloqué ! Plus d'enchères pendant " + Math.ceil(blockedLeft / 1000) + " s.";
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
    if (!g.leaderId) $("meneur").textContent = "Mise à prix · " + seconds;
    else if (g.leaderId === myId) $("meneur").textContent = "C'est toi qui mènes ! · " + seconds;
    else $("meneur").textContent = g.leaderName + " mène · " + seconds;
    $("btn-encherir").textContent = "Enchérir " + euros(nextAmount());
    $("btn-encherir").disabled = g.leaderId === myId || isBlocked(p);
  }

  if (g.type === "hollandaise") {
    const price = g.leaderId ? g.price : dutchPrice(g, now);
    $("prix").textContent = euros(price);
    $("meneur").textContent = "Le prix baisse · " + seconds;
    $("btn-acheter").textContent = "J'achète à " + euros(price) + " !";
    $("btn-acheter").disabled = Boolean(g.leaderId) || price <= 0 || price > p.money || isBlocked(p);
  }

  if (g.type === "scelle") {
    $("prix").textContent = "?";
    $("meneur").textContent = "Mise à prix " + euros(g.startPrice) + " · " + seconds;
    const offers = state.sealed[g.lotId] || {};
    $("mon-offre").textContent = offers[myId] ? "Ton offre secrète : " + euros(offers[myId].amount) + " (tu peux la changer)" : "Tu n'as pas encore fait d'offre.";
  }
}

setInterval(updateLive, 200);

// ---------- English auction ----------

function minNext() {
  const g = state.game;
  return g.leaderId ? g.price + 10 : Math.max(g.startPrice, 10);
}

function nextAmount() {
  const typed = Math.round(Number($("montant").value));
  return typed > 0 ? typed : minNext();
}

document.querySelectorAll("[data-plus]").forEach((button) => {
  button.addEventListener("click", () => {
    const g = state.game;
    const base = g.leaderId ? g.price : g.startPrice;
    bid(base + Number(button.dataset.plus));
  });
});

$("btn-encherir").addEventListener("click", () => bid(nextAmount()));
$("montant").addEventListener("input", updateLive);

async function bid(amount) {
  const p = me();
  const g = state.game;
  if (g.status !== "auction" || g.type !== "anglaise") return;
  if (isBlocked(p)) return say("Tu es bloqué par un saboteur !");
  if (g.leaderId === myId) return say("C'est déjà toi qui mènes !");
  const min = g.leaderId ? g.price + 1 : g.startPrice;
  if (!(amount > 0) || amount < min) return say("Il faut proposer au moins " + euros(Math.max(min, 1)) + ".");
  if (amount > p.money) return say("Tu n'as pas assez d'argent (" + euros(p.money) + ").");

  // Le Sosie can show the name of another player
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
    // The countdown starts again (but never gets shorter)
    current.endsAt = Math.max(current.endsAt, now + countdown);
    current.duration = current.endsAt - now;
    return current;
  });
  if (!result.committed) return say("Trop tard : quelqu'un a été plus rapide !");

  await push(ref(db, "bids"), { lotId: lotId, playerId: myId, name: name, amount: amount, t: serverNow() });
  if (useSosie) {
    await useOnce("sosie");
    sosieTarget = "";
  }
  $("montant").value = "";
  say("");
}

// ---------- Dutch auction ----------

$("btn-acheter").addEventListener("click", async () => {
  const p = me();
  const g = state.game;
  if (g.status !== "auction" || g.type !== "hollandaise") return;
  if (isBlocked(p)) return say("Tu es bloqué par un saboteur !");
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
  if (!result.committed) say("Trop tard, ou pas assez d'argent !");
});

// ---------- Sealed bid ----------

$("btn-offre").addEventListener("click", async () => {
  const p = me();
  const g = state.game;
  if (g.status !== "auction" || g.type !== "scelle") return;
  const amount = Math.round(Number($("offre").value));
  if (!(amount >= Math.max(g.startPrice, 1))) return say("Il faut proposer au moins " + euros(Math.max(g.startPrice, 1)) + ".");
  if (amount > p.money) return say("Tu n'as pas assez d'argent (" + euros(p.money) + ").");
  if (serverNow() >= g.endsAt) return say("Trop tard, le pli est fermé !");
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
    html = powerButton("malin", "Estimer cet objet (" + left(2) + " restant)", !inAuction || left(2) <= 0);
  }
  if (p.role === "voyant") {
    html = powerButton("voyant", "Plus ou moins cher que l'enchère ? (" + left(2) + " restant)", !inAuction || left(2) <= 0);
  }
  if (p.role === "espion") {
    html = `<select id="pouvoir-cible">${playerOptions}</select>` +
      powerButton("espion", "Voir son argent (" + left(2) + " restant)", left(2) <= 0 || others.length === 0);
  }
  if (p.role === "saboteur") {
    html = `<select id="pouvoir-cible">${playerOptions}</select>` +
      powerButton("saboteur", "Le bloquer 15 secondes (" + left(1) + " restant)", left(1) <= 0 || others.length === 0 || !playing);
  }
  if (p.role === "commere") {
    const options = RUMEURS.map((r, i) => `<option value="${i}">${escapeHtml(r)}</option>`).join("");
    html = `<select id="pouvoir-rumeur">${options}</select>` +
      powerButton("commere", "Lancer la rumeur (" + left(2) + " restant)", left(2) <= 0 || !playing);
  }
  if (p.role === "emprunteur") {
    html = powerButton("emprunteur", p.loan ? "Emprunt déjà fait" : "Emprunter 500 € (à rendre 750 €)", Boolean(p.loan) || !playing);
  }
  if (p.role === "flambeur") {
    const lots = myLots().filter((l) => !state.sales[l.id].flip);
    const options = lots.map((l) => `<option value="${l.id}">${escapeHtml(publicTitle(l))}</option>`).join("");
    if (left(1) <= 0) html = `<p class="gris" style="margin: 0;">Pouvoir déjà utilisé.</p>`;
    else if (lots.length === 0) html = `<p class="gris" style="margin: 0;">Achète d'abord un objet.</p>`;
    else html = `<select id="pouvoir-lot">${options}</select>` + powerButton("flambeur", "Double ou rien !", !playing);
  }
  if (p.role === "faussaire") {
    html = powerButton("faussaire", "Falsifier ce lot en secret (" + left(1) + " restant)", !inAuction || left(1) <= 0 || Boolean(lot && lot.forgedBy));
  }
  if (p.role === "bluffeur") {
    const canRetract = inAuction && g.type === "anglaise" && g.leaderId === myId;
    html = powerButton("bluffeur", "Retirer ma dernière enchère (" + left(1) + " restant)", !canRetract || left(1) <= 0);
  }
  if (p.role === "vereux") {
    html = `<input id="pouvoir-prix" type="number" inputmode="numeric" min="0" placeholder="Mise à prix du prochain lot (€)">` +
      powerButton("vereux", "Truquer la mise à prix (" + left(1) + " restant)", left(1) <= 0 || !nextLotExists());
  }
  if (p.role === "sosie") {
    if (left(2) > 0) {
      const options = others.map((o) => `<option value="${o.id}" ${o.id === sosieTarget ? "selected" : ""}>${escapeHtml(o.name)}</option>`).join("");
      html = `<label class="gris" style="font-size: 13px;">Ta prochaine enchère s'affichera sous le nom de… (${left(2)} restant)</label>
        <select id="pouvoir-sosie"><option value="">Mon vrai nom</option>${options}</select>`;
    } else {
      html = `<p class="gris" style="margin: 0;">Tu as utilisé tes 2 déguisements.</p>`;
    }
  }
  if (p.role === "marchand") {
    const lots = myLots().filter((l) => !state.sales[l.id].resale && !(inAuction && l.id === g.lotId));
    const options = lots.map((l) => `<option value="${l.id}">${escapeHtml(publicTitle(l))}</option>`).join("");
    if (left(1) <= 0) html = `<p class="gris" style="margin: 0;">Pouvoir déjà utilisé.</p>`;
    else if (lots.length === 0) html = `<p class="gris" style="margin: 0;">Achète d'abord un objet.</p>`;
    else html = `<select id="pouvoir-lot">${options}</select>` + powerButton("marchand", "Le remettre en vente", !playing);
  }

  if (!html) return "";
  return `<div class="encadre"><h3>Ton pouvoir</h3><div class="colonne">${html}</div></div>`;
}

// Is there still a lot to sell after the current one?
function nextLotExists() {
  const g = state.game;
  const done = g.done || {};
  return sortLots(state.lots).some((lot) => !done[lot.id] && !(g.status === "auction" && lot.id === g.lotId));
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
    await addNote("Tu estimes que " + lotLabel(g.lotId) + " vaut environ " + euros(guess) + ".");
  }

  if (power === "voyant") {
    let price = g.leaderId ? g.price : g.startPrice;
    if (g.type === "hollandaise" && !g.leaderId) price = dutchPrice(g, now);
    const more = baseValue(lot) > price;
    await addNote("Ta vision : " + lotLabel(g.lotId) + " vaut " + (more ? "PLUS" : "MOINS") + " que " + euros(price) + ".");
  }

  if (power === "espion") {
    const target = state.players[$("pouvoir-cible").value];
    if (!target) return;
    await addNote("Il reste " + euros(target.money) + " à " + target.name + ".");
  }

  if (power === "saboteur") {
    const targetId = $("pouvoir-cible").value;
    if (!state.players[targetId]) return;
    await set(ref(db, "players/" + targetId + "/blockedUntil"), now + 15000);
    await addNote("Tu as bloqué " + state.players[targetId].name + " pendant 15 secondes.");
  }

  if (power === "commere") {
    const text = RUMEURS[Number($("pouvoir-rumeur").value)];
    await push(ref(db, "rumors"), { text: text, t: now });
    await addNote("Rumeur lancée : « " + text + " »");
  }

  if (power === "emprunteur") {
    if (p.loan) return;
    await runTransaction(ref(db, "players/" + myId + "/money"), (money) => (money || 0) + 500);
    await set(ref(db, "players/" + myId + "/loan"), true);
    await addNote("Tu as emprunté 500 €. Tu devras en rendre 750 à la fin.");
  }

  if (power === "flambeur") {
    const lotId = $("pouvoir-lot") ? $("pouvoir-lot").value : "";
    if (!state.sales[lotId]) return;
    const flip = Math.random() < 0.5 ? "double" : "rien";
    await set(ref(db, "sales/" + lotId + "/flip"), flip);
    await addNote("Double ou rien sur " + lotLabel(lotId) + " : " +
      (flip === "double" ? "GAGNÉ, sa valeur est doublée !" : "PERDU, il ne vaut plus rien…"));
  }

  if (power === "faussaire") {
    await set(ref(db, "lots/" + g.lotId + "/forgedBy"), myId);
    await addNote("Tu as falsifié " + lotLabel(g.lotId) + " : il ne vaut plus rien !");
  }

  if (power === "bluffeur") {
    const ok = await retractBid();
    if (!ok) return;
  }

  if (power === "vereux") {
    const price = Math.round(Number($("pouvoir-prix").value));
    if (!(price >= 0) || $("pouvoir-prix").value === "") return say("Entre une mise à prix.");
    await set(ref(db, "game/nextStartPrice"), price);
    await addNote("Le prochain lot partira à " + euros(price) + ".");
  }

  if (power === "marchand") {
    const lotId = $("pouvoir-lot") ? $("pouvoir-lot").value : "";
    if (!state.sales[lotId]) return;
    // The lot goes back into the list of lots to sell
    await update(ref(db), {
      ["sales/" + lotId + "/resale"]: true,
      ["game/done/" + lotId]: null
    });
    await addNote("Tu as remis en vente " + lotLabel(lotId) + ". Le nouveau prix sera pour toi !");
  }

  await useOnce(power);
}

// Le Bluffeur: the price goes back to the bid before his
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
  await addNote("Tu as retiré ton enchère de " + euros(mine.amount) + ".");
  return true;
}

// ---------- Notes, purchases, end ----------

function renderNotes(p) {
  const notes = Object.values(p.notes || {}).sort((a, b) => b.t - a.t);
  if (notes.length === 0) {
    setHtml($("carnet"), "");
    return;
  }
  setHtml($("carnet"), `<div class="encadre"><h3>Carnet secret</h3>${notes.map((n) => `<div class="registre-ligne"><span>${escapeHtml(n.text)}</span></div>`).join("")}</div>`);
}

function renderPurchases() {
  const lots = myLots();
  if (lots.length === 0) {
    setHtml($("achats"), "");
    return;
  }
  const lines = lots.map((lot) => {
    const sale = state.sales[lot.id];
    const tag = sale.resale ? " <span class='rouge'>(remis en vente)</span>" : "";
    return `<div class="registre-ligne"><span>${escapeHtml(publicTitle(lot))}${tag}</span><span>${euros(sale.price)}</span></div>`;
  });
  setHtml($("achats"), `<div class="encadre"><h3>Mes achats</h3>${lines.join("")}</div>`);
}

function renderEnd(p) {
  const g = state.game;
  const lots = sortLots(state.lots);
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
    <div class="gris">Ton classement</div>
    <div class="chiffre" style="font-size: 54px;">${rank + 1}${rank === 0 ? "er" : "e"} <span class="gris" style="font-size: 20px;">sur ${scores.length}</span></div>
    <div class="chiffre" style="font-size: 30px;">${euros(mine.score)}</div>
    <div class="gris">Argent ${euros(mine.money)} · objets ${euros(mine.objects)}</div>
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
