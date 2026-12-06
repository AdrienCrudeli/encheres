// Admin page: prepare the sale, then run it live
import { db, ref, onValue, update, push, remove, set, serverNow } from "./firebase.js";
import {
  ROLES, MISSIONS, TYPES, euros, escapeHtml, setHtml, shuffle, randomItem, getConfig,
  sortLots, realPlayers, enabledRoles, rolePack, isFake, dutchPrice, finishLotIfNeeded
} from "./commun.js";

// Simple password for the admin page (change it here if you want)
const MOT_DE_PASSE = "marteau";

const state = { game: {}, lots: {}, players: {}, sales: {}, sealed: {}, config: {}, roles: null };
let editingId = null;

const $ = (id) => document.getElementById(id);

// ---------- Password ----------

function openAdmin() {
  $("mdp").classList.add("cache");
  $("admin").classList.remove("cache");
}

$("mdp-btn").addEventListener("click", () => {
  if ($("mdp-champ").value === MOT_DE_PASSE) {
    localStorage.setItem("encheres-admin", "ok");
    openAdmin();
  } else {
    $("mdp-erreur").textContent = "Mauvais mot de passe.";
  }
});

$("mdp-champ").addEventListener("keydown", (e) => {
  if (e.key === "Enter") $("mdp-btn").click();
});

if (localStorage.getItem("encheres-admin") === "ok") openAdmin();

// ---------- Tabs ----------

document.querySelectorAll("[data-onglet]").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll("[data-onglet]").forEach((b) => b.classList.remove("actif"));
    button.classList.add("actif");
    $("regie").classList.toggle("cache", button.dataset.onglet !== "regie");
    $("preparation").classList.toggle("cache", button.dataset.onglet !== "preparation");
  });
});

// ---------- Data from Firebase ----------

onValue(ref(db, "game"), (snap) => { state.game = snap.val() || {}; render(); });
onValue(ref(db, "lots"), (snap) => { state.lots = snap.val() || {}; render(); });
onValue(ref(db, "players"), (snap) => { state.players = snap.val() || {}; render(); });
onValue(ref(db, "sales"), (snap) => { state.sales = snap.val() || {}; render(); });
onValue(ref(db, "sealed"), (snap) => { state.sealed = snap.val() || {}; });
onValue(ref(db, "roles"), (snap) => { state.roles = snap.val(); render(); });
onValue(ref(db, "config"), (snap) => { state.config = snap.val() || {}; fillConfigForm(); });

function render() {
  renderRegie();
  renderPlayers();
  renderRoles();
  renderLots();
}

// ---------- Live control ----------

function lotNumber(lotId) {
  return sortLots(state.lots).findIndex((lot) => lot.id === lotId) + 1;
}

function realName(playerId) {
  const p = state.players[playerId];
  return p && p.name ? p.name : "?";
}

function renderRegie() {
  const g = state.game;
  const lots = sortLots(state.lots);
  const players = realPlayers(state.players);
  const done = g.done || {};
  const nextLot = lots.find((lot) => !done[lot.id]);
  const status = g.status || "lobby";
  let etat = "";
  const buttons = [];

  if (status === "lobby") {
    etat = "<b>Salle d'attente</b> · " + players.length + " joueur(s) · " +
      (g.rolesGiven ? "rôles distribués" : "<span class='rouge'>rôles pas encore distribués</span>");
    buttons.push(`<button data-action="roles">${g.rolesGiven ? "Redistribuer les rôles" : "Distribuer les rôles"}</button>`);
  }

  if (status === "auction" || status === "sold") {
    const lot = state.lots[g.lotId] || {};
    etat = `<b>Lot ${lotNumber(g.lotId)} · ${escapeHtml(lot.name)}</b> · ${TYPES[g.type] || ""}` +
      `<br><span class="gris">Valeur réelle : ${euros(lot.value)}${isFake(lot) ? " · contrefaçon" : ""}${lot.mystery ? " · lot mystère" : ""}</span>`;
  }

  if (status === "auction") {
    buttons.push(`<button class="principal" data-action="adjuger">Adjuger maintenant</button>`);
  }

  if ((status === "lobby" || status === "sold") && nextLot) {
    buttons.push(`<button class="principal" data-action="lancer" data-id="${nextLot.id}">Lancer le lot ${lotNumber(nextLot.id)} : ${escapeHtml(nextLot.name)}</button>`);
  }

  if (status === "sold" || (status === "lobby" && Object.keys(done).length > 0)) {
    buttons.push(`<button data-action="revelation">Passer à la révélation</button>`);
  }

  if (status === "reveal") {
    const step = g.revealStep || 0;
    let what = "les rôles";
    if (step < lots.length) what = "lot " + (step + 1) + " sur " + lots.length;
    if (step > lots.length) what = "le classement final";
    etat = "<b>Révélation</b> · à l'écran : " + what;
    if (step > 0) buttons.push(`<button data-action="precedent">Étape précédente</button>`);
    if (step <= lots.length) {
      let label = "Lot suivant";
      if (step === lots.length - 1) label = "Montrer les rôles";
      if (step === lots.length) label = "Montrer le classement";
      buttons.push(`<button class="principal" data-action="suivant">${label}</button>`);
    }
  }

  setHtml($("regie-etat"), etat);
  setHtml($("regie-boutons"), buttons.join(""));
}

// Live numbers, refreshed 5 times per second
function tick() {
  finishLotIfNeeded(state.game, state.lots, state.players);

  const g = state.game;
  let text = "";
  if (g.status === "auction") {
    const now = serverNow();
    const left = Math.max(0, Math.ceil((g.endsAt - now) / 1000));
    let price = g.price;
    if (g.type === "hollandaise" && !g.leaderId) price = dutchPrice(g, now);
    let who = g.leaderId ? realName(g.leaderId) : "personne";
    if (g.leaderId && g.leaderName !== realName(g.leaderId)) who += " (affiché « " + g.leaderName + " »)";
    if (g.type === "scelle") who = Object.keys(state.sealed[g.lotId] || {}).length + " offre(s) secrète(s)";
    text = "Prix : " + euros(price) + " · Meneur : " + who + " · Temps : " + left + " s";
    if (g.rigged) text += " · mise à prix truquée par le Commissaire véreux";
  }
  if (g.status === "sold") {
    text = g.leaderId ? "Adjugé à " + realName(g.leaderId) + " pour " + euros(g.price) : "Invendu";
  }
  $("regie-live").textContent = text;
}

setInterval(tick, 200);

$("regie-boutons").addEventListener("click", (e) => {
  const button = e.target.closest("button[data-action]");
  if (!button) return;
  const action = button.dataset.action;
  if (action === "roles") distributeRoles();
  if (action === "lancer") startLot(button.dataset.id);
  if (action === "adjuger") update(ref(db, "game"), { endsAt: serverNow() });
  if (action === "revelation") update(ref(db, "game"), { status: "reveal", revealStep: 0 });
  if (action === "suivant") update(ref(db, "game"), { revealStep: (state.game.revealStep || 0) + 1 });
  if (action === "precedent") update(ref(db, "game"), { revealStep: Math.max(0, (state.game.revealStep || 0) - 1) });
});

async function distributeRoles() {
  const players = realPlayers(state.players);
  if (players.length === 0) return alert("Aucun joueur n'est connecté.");
  const roles = enabledRoles(state.roles);
  if (roles.length === 0) return alert("Coche au moins un rôle dans Préparation.");

  const lots = sortLots(state.lots);
  const start = getConfig(state.config).startMoney;
  const ids = shuffle(players.map((p) => p.id));
  const given = {};
  const updates = {};
  let pool = [];

  function give(id, role) {
    given[id] = role;
    const pack = rolePack(role, lots, start);
    for (const key in pack) updates["players/" + id + "/" + key] = pack[key];
  }

  for (const id of ids) {
    if (given[id]) continue;
    // We take roles from a shuffled pool, so each role comes once before any double
    if (pool.length === 0) pool = shuffle(roles);
    let role = pool.pop();
    const partner = ids.find((other) => other !== id && !given[other]);
    // Les Associés need a second free player
    if (role === "associes" && !partner) {
      const others = roles.filter((r) => r !== "associes");
      role = others.length > 0 ? randomItem(others) : "malin";
    }
    give(id, role);
    if (role === "associes") {
      give(partner, "associes");
      updates["players/" + id + "/partner"] = partner;
      updates["players/" + partner + "/partner"] = id;
    }
  }

  // Le Rival gets a secret enemy
  for (const id of ids) {
    if (given[id] !== "rival") continue;
    const others = ids.filter((other) => other !== id);
    if (others.length > 0) updates["players/" + id + "/targetPlayer"] = randomItem(others);
  }

  updates["game/rolesGiven"] = true;
  await update(ref(db), updates);
}

async function startLot(lotId) {
  if (!state.game.rolesGiven && !confirm("Les rôles n'ont pas été distribués. Lancer quand même ?")) return;
  const lot = state.lots[lotId];
  const c = getConfig(state.config);
  const now = serverNow();

  // The first window of an English auction is longer, so people can look at the object
  let duration = c.countdown * 2 * 1000;
  if (lot.type === "hollandaise") duration = c.dutchDuration * 1000;
  if (lot.type === "scelle") duration = c.sealedDuration * 1000;

  // Le Commissaire véreux may have chosen the start price
  const rigged = state.game.nextStartPrice !== undefined && state.game.nextStartPrice !== null;
  const startPrice = rigged ? state.game.nextStartPrice : Number(lot.startPrice) || 0;

  await update(ref(db, "game"), {
    status: "auction",
    lotId: lotId,
    type: lot.type || "anglaise",
    startPrice: startPrice,
    price: startPrice,
    leaderId: null,
    leaderName: null,
    startedAt: now,
    endsAt: now + duration,
    duration: duration,
    rigged: rigged,
    nextStartPrice: null
  });
}

// ---------- Players ----------

function roleDetails(p) {
  if (!p.role) return "<span class='gris'>pas encore de rôle</span>";
  let text = escapeHtml(ROLES[p.role] ? ROLES[p.role].name : p.role);
  if (p.partner) text += " <span class='gris'>avec " + escapeHtml(realName(p.partner)) + "</span>";
  if (p.targetPlayer) text += " <span class='gris'>contre " + escapeHtml(realName(p.targetPlayer)) + "</span>";
  if (p.mission) text += " <span class='gris'>· " + escapeHtml(MISSIONS[p.mission]) + "</span>";
  return text;
}

function renderPlayers() {
  const players = realPlayers(state.players);
  $("nb-joueurs").textContent = players.length;
  let html = "<table class='admin-table'><tr><th></th><th>Nom</th><th>Rôle</th><th>Argent</th><th>Lots</th><th></th></tr>";
  for (const p of players) {
    const count = Object.values(state.sales).filter((sale) => sale.playerId === p.id).length;
    html += `<tr>
      <td><span class="point ${p.online ? "en-ligne" : ""}"></span></td>
      <td>${escapeHtml(p.name)}</td>
      <td>${roleDetails(p)}</td>
      <td>${euros(p.money)}</td>
      <td>${count}</td>
      <td><button data-retirer="${p.id}">Retirer</button></td>
    </tr>`;
  }
  html += "</table>";
  setHtml($("regie-joueurs"), html);
}

$("regie-joueurs").addEventListener("click", (e) => {
  const button = e.target.closest("button[data-retirer]");
  if (!button) return;
  const id = button.dataset.retirer;
  if (confirm("Retirer " + realName(id) + " de la partie ?")) remove(ref(db, "players/" + id));
});

// ---------- Reset ----------

const PLAYER_GAME_FIELDS = ["role", "uses", "notes", "loan", "blockedUntil", "targetLot", "targetPlayer", "partner", "mission"];

async function resetGame(keepPlayers) {
  const start = getConfig(state.config).startMoney;
  const updates = {
    sales: null,
    bids: null,
    sealed: null,
    reactions: null,
    rumors: null,
    game: { status: "lobby", rolesGiven: false }
  };
  // Le Faussaire's marks are removed from the lots
  for (const id in state.lots) updates["lots/" + id + "/forgedBy"] = null;

  if (keepPlayers) {
    for (const p of realPlayers(state.players)) {
      updates["players/" + p.id + "/money"] = start;
      for (const key of PLAYER_GAME_FIELDS) updates["players/" + p.id + "/" + key] = null;
    }
  } else {
    updates.players = null;
  }
  await update(ref(db), updates);
}

$("btn-nouvelle").addEventListener("click", () => {
  if (confirm("Nouvelle partie : l'argent et les rôles sont remis à zéro, les joueurs et les lots restent. Continuer ?")) resetGame(true);
});

$("btn-effacer").addEventListener("click", () => {
  if (confirm("Tout effacer : les joueurs devront se reconnecter. Les lots restent. Continuer ?")) resetGame(false);
});

// ---------- Settings ----------

function fillConfigForm() {
  // Do not overwrite what the admin is typing
  if ($("form-config").contains(document.activeElement)) return;
  const c = getConfig(state.config);
  $("cfg-argent").value = c.startMoney;
  $("cfg-chrono").value = c.countdown;
  $("cfg-hollandaise").value = c.dutchDuration;
  $("cfg-scelle").value = c.sealedDuration;
}

$("btn-config").addEventListener("click", async () => {
  await set(ref(db, "config"), {
    startMoney: Number($("cfg-argent").value) || 1000,
    countdown: Number($("cfg-chrono").value) || 15,
    dutchDuration: Number($("cfg-hollandaise").value) || 30,
    sealedDuration: Number($("cfg-scelle").value) || 30
  });
  $("config-ok").textContent = "Enregistré !";
  setTimeout(() => ($("config-ok").textContent = ""), 2000);
});

// ---------- Roles ----------

function renderRoles() {
  const on = enabledRoles(state.roles);
  let html = "";
  for (const key in ROLES) {
    html += `<label><input type="checkbox" data-role="${key}" ${on.includes(key) ? "checked" : ""}>
      <span><b>${ROLES[key].name}</b><br><span class="gris">${ROLES[key].text}</span></span></label>`;
  }
  setHtml($("roles-cases"), html);
}

$("roles-cases").addEventListener("change", (e) => {
  const box = e.target.closest("input[data-role]");
  if (box) set(ref(db, "roles/" + box.dataset.role), box.checked);
});

// ---------- Lots ----------

function renderLots() {
  const lots = sortLots(state.lots);
  if (lots.length === 0) {
    setHtml($("liste-lots"), "<p class='gris'>Aucun lot pour l'instant.</p>");
    return;
  }
  let html = "<table class='admin-table'><tr><th>N°</th><th></th><th>Objet</th><th>Type</th><th>Départ</th><th>Valeur</th><th></th></tr>";
  lots.forEach((lot, index) => {
    const tags = [];
    if (lot.fake) tags.push("contrefaçon");
    if (lot.mystery) tags.push("mystère");
    html += `<tr>
      <td>${index + 1}</td>
      <td>${lot.image ? `<img src="${escapeHtml(lot.image)}" alt="" style="width: 44px; height: 44px; object-fit: contain;">` : ""}</td>
      <td>${escapeHtml(lot.name)} <span class="rouge">${tags.join(", ")}</span></td>
      <td>${TYPES[lot.type] || ""}</td>
      <td>${euros(lot.startPrice)}</td>
      <td>${euros(lot.value)}</td>
      <td style="white-space: nowrap;">
        <button data-monter="${lot.id}">↑</button>
        <button data-descendre="${lot.id}">↓</button>
        <button data-modifier="${lot.id}">Modifier</button>
        <button data-supprimer="${lot.id}">Supprimer</button>
      </td>
    </tr>`;
  });
  html += "</table>";
  setHtml($("liste-lots"), html);
}

// Swap the order of a lot with its neighbour
function moveLot(id, direction) {
  const lots = sortLots(state.lots);
  const index = lots.findIndex((lot) => lot.id === id);
  const other = lots[index + direction];
  if (!other) return;
  update(ref(db, "lots"), {
    [id + "/order"]: other.order,
    [other.id + "/order"]: lots[index].order
  });
}

$("liste-lots").addEventListener("click", (e) => {
  const button = e.target.closest("button");
  if (!button) return;
  if (button.dataset.monter) moveLot(button.dataset.monter, -1);
  if (button.dataset.descendre) moveLot(button.dataset.descendre, 1);
  if (button.dataset.modifier) editLot(button.dataset.modifier);
  if (button.dataset.supprimer) {
    const lot = state.lots[button.dataset.supprimer];
    if (confirm("Supprimer « " + lot.name + " » ?")) remove(ref(db, "lots/" + button.dataset.supprimer));
  }
});

function editLot(id) {
  const lot = state.lots[id];
  editingId = id;
  $("form-lot-titre").textContent = "Modifier « " + lot.name + " »";
  $("lot-nom").value = lot.name || "";
  $("lot-image").value = lot.image || "";
  $("lot-description").value = lot.description || "";
  $("lot-est-basse").value = lot.estimateLow ?? "";
  $("lot-est-haute").value = lot.estimateHigh ?? "";
  $("lot-depart").value = lot.startPrice ?? "";
  $("lot-valeur").value = lot.value ?? "";
  $("lot-type").value = lot.type || "anglaise";
  $("lot-faux").checked = Boolean(lot.fake);
  $("lot-mystere").checked = Boolean(lot.mystery);
  showPreview();
  $("form-lot-titre").scrollIntoView({ behavior: "smooth" });
}

function clearLotForm() {
  editingId = null;
  $("form-lot-titre").textContent = "Ajouter un lot";
  for (const id of ["lot-nom", "lot-image", "lot-description", "lot-est-basse", "lot-est-haute", "lot-depart", "lot-valeur"]) {
    $(id).value = "";
  }
  $("lot-type").value = "anglaise";
  $("lot-faux").checked = false;
  $("lot-mystere").checked = false;
  $("lot-erreur").textContent = "";
  showPreview();
}

function showPreview() {
  const url = $("lot-image").value.trim();
  $("lot-apercu").classList.toggle("cache", !url);
  if (url) $("lot-apercu").src = url;
}

$("lot-image").addEventListener("input", showPreview);
$("btn-lot-annuler").addEventListener("click", clearLotForm);

$("btn-lot-enregistrer").addEventListener("click", async () => {
  const data = {
    name: $("lot-nom").value.trim(),
    image: $("lot-image").value.trim(),
    description: $("lot-description").value.trim(),
    estimateLow: Number($("lot-est-basse").value) || 0,
    estimateHigh: Number($("lot-est-haute").value) || 0,
    startPrice: Number($("lot-depart").value) || 0,
    value: Number($("lot-valeur").value) || 0,
    type: $("lot-type").value,
    fake: $("lot-faux").checked,
    mystery: $("lot-mystere").checked
  };
  if (!data.name) {
    $("lot-erreur").textContent = "Il faut au moins un nom.";
    return;
  }
  if (editingId) {
    await update(ref(db, "lots/" + editingId), data);
  } else {
    data.order = nextOrder();
    await push(ref(db, "lots"), data);
  }
  clearLotForm();
});

function nextOrder() {
  const lots = sortLots(state.lots);
  return lots.length > 0 ? lots[lots.length - 1].order + 1 : 1;
}

// ---------- Example lots ----------

const IMG = "https://commons.wikimedia.org/wiki/Special:FilePath/";

const EXEMPLES = [
  {
    name: "Console Game Boy (1989)", image: IMG + "Game-Boy-Original.jpg?width=800",
    description: "La première console portable de Nintendo, en état de marche.",
    estimateLow: 80, estimateHigh: 150, startPrice: 20, value: 140, type: "anglaise"
  },
  {
    name: "Montre Rolex Submariner", image: IMG + "Rolex_Submariner_Professional.JPG?width=800",
    description: "Montre de plongée suisse en acier, avec sa boîte d'origine.",
    estimateLow: 400, estimateHigh: 600, startPrice: 100, value: 900, type: "anglaise"
  },
  {
    name: "Sac Louis Vuitton", image: IMG + "Louis_Vuitton_Bucket_GM_Large_Shoulder_Bag_%E2%80%93_Preowned4u.jpg?width=800",
    description: "Sac en toile monogrammée, très bon état.",
    estimateLow: 600, estimateHigh: 900, startPrice: 150, value: 0, fake: true, type: "anglaise"
  },
  {
    name: "Guitare Fender Stratocaster", image: IMG + "Fender_Stratocaster_004-2.jpg?width=800",
    description: "La guitare électrique des légendes du rock.",
    estimateLow: 500, estimateHigh: 800, startPrice: 1000, value: 650, type: "hollandaise"
  },
  {
    name: "Pièce d'or Napoléon III (1863)", image: IMG + "Napoleon_III_20_francs_1863.png?width=800",
    description: "Pièce de 20 francs en or massif.",
    estimateLow: 300, estimateHigh: 500, startPrice: 50, value: 450, mystery: true, type: "anglaise"
  },
  {
    name: "Appareil photo Leica M3", image: IMG + "Leica_M3_mg_3628.jpg?width=800",
    description: "Appareil photo argentique allemand de 1954.",
    estimateLow: 600, estimateHigh: 900, startPrice: 100, value: 1100, type: "scelle"
  },
  {
    name: "Reproduction de La Joconde", image: IMG + "Mona_Lisa,_by_Leonardo_da_Vinci,_from_C2RMF_retouched.jpg?width=800",
    description: "Huile sur toile dans un beau cadre doré.",
    estimateLow: 150, estimateHigh: 300, startPrice: 50, value: 30, type: "anglaise"
  },
  {
    name: "Baskets Air Jordan 1", image: IMG + "Air_Jordan_1_Banned.jpg?width=800",
    description: "Édition collector, jamais portées.",
    estimateLow: 300, estimateHigh: 500, startPrice: 50, value: 700, type: "anglaise"
  }
];

$("btn-exemples").addEventListener("click", async () => {
  let order = nextOrder();
  for (const lot of EXEMPLES) {
    await push(ref(db, "lots"), { fake: false, mystery: false, ...lot, order: order });
    order++;
  }
});
