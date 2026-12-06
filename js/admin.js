// Admin page: prepare the sale, then run it live
import { db, ref, onValue, update, push, remove, set, serverNow } from "./firebase.js";
import {
  ROLES, BASIC_ROLE, MISSIONS, TYPES, euros, escapeHtml, setHtml, shuffle, randomItem, getConfig,
  sortLots, lotSession, sessionLots, sessionList, realPlayers, enabledRoles, rolePack, isFake, dutchPrice, finishLotIfNeeded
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
    $("mdp-erreur").textContent = "Wrong password.";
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
onValue(ref(db, "config"), (snap) => { state.config = snap.val() || {}; fillConfigForm(); render(); });

function render() {
  renderSessions();
  renderRegie();
  renderPlayers();
  renderRoles();
  renderLots();
}

// ---------- Live control ----------

function lotNumber(lotId) {
  return sessionLots(state.lots, state.config).findIndex((lot) => lot.id === lotId) + 1;
}

// ---------- Sessions ----------

function renderSessions() {
  const playing = getConfig(state.config).session;
  const sessions = sessionList(state.lots);
  if (!sessions.includes(playing)) sessions.push(playing);
  sessions.sort((a, b) => a - b);
  const options = sessions.map((session) => {
    const count = sortLots(state.lots).filter((lot) => lotSession(lot) === session).length;
    return `<option value="${session}" ${session === playing ? "selected" : ""}>Session ${session} · ${count} lot(s)${session === playing ? " · being played" : ""}</option>`;
  });
  setHtml($("session-choix"), options.join(""));
}

$("btn-session").addEventListener("click", async () => {
  const session = Number($("session-choix").value);
  if (!confirm("Play session " + session + "? This starts a new game: money and roles are reset, the players stay.")) return;
  await update(ref(db, "config"), { session: session });
  await resetGame(true);
});

function realName(playerId) {
  const p = state.players[playerId];
  return p && p.name ? p.name : "?";
}

function renderRegie() {
  const g = state.game;
  const lots = sessionLots(state.lots, state.config);
  const players = realPlayers(state.players);
  const done = g.done || {};
  const nextLot = lots.find((lot) => !done[lot.id]);
  const status = g.status || "lobby";
  let etat = "";
  const buttons = [];

  if (status === "lobby") {
    etat = "<b>Session " + getConfig(state.config).session + " · waiting room</b> · " + players.length + " player(s) · " +
      (g.rolesGiven ? "roles dealt" : "<span class='rouge'>roles not dealt yet</span>");
    buttons.push(`<button data-action="roles">${g.rolesGiven ? "Deal the roles again" : "Deal the roles"}</button>`);
    buttons.push(`<button data-action="catalogue">${g.showCatalogue ? "Back to the waiting room on the screen" : "Show the catalogue on the screen"}</button>`);
  }

  if (status === "auction" || status === "sold") {
    const lot = state.lots[g.lotId] || {};
    etat = `<b>Lot ${lotNumber(g.lotId)} · ${escapeHtml(lot.name)}</b> · ${TYPES[g.type] || ""}` +
      `<br><span class="gris">Real value: ${euros(lot.value)}${isFake(lot) ? " · fake" : ""}${lot.mystery ? " · mystery lot" : ""}</span>`;
  }

  if (status === "auction") {
    buttons.push(`<button class="principal" data-action="adjuger">Sell now</button>`);
  }

  if ((status === "lobby" || status === "sold") && nextLot) {
    buttons.push(`<button class="principal" data-action="lancer" data-id="${nextLot.id}">Start lot ${lotNumber(nextLot.id)}: ${escapeHtml(nextLot.name)}</button>`);
  }

  if (status === "sold" || (status === "lobby" && Object.keys(done).length > 0)) {
    buttons.push(`<button data-action="revelation">Go to the reveal</button>`);
  }

  if (status === "reveal") {
    const step = g.revealStep || 0;
    let what = "the roles";
    if (step < lots.length) what = "lot " + (step + 1) + " of " + lots.length;
    if (step === lots.length + 1) what = "the final ranking";
    if (step > lots.length + 1) what = "the auction vocabulary";
    etat = "<b>Reveal</b> · on the screen: " + what;
    if (step > 0) buttons.push(`<button data-action="precedent">Previous step</button>`);
    if (step <= lots.length + 1) {
      let label = "Next lot";
      if (step === lots.length - 1) label = "Show the roles";
      if (step === lots.length) label = "Show the ranking";
      if (step === lots.length + 1) label = "Show the auction vocabulary";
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
    let who = g.leaderId ? realName(g.leaderId) : "nobody";
    if (g.leaderId && g.leaderName !== realName(g.leaderId)) who += " (shown as “" + g.leaderName + "”)";
    if (g.type === "scelle") who = Object.keys(state.sealed[g.lotId] || {}).length + " secret offer(s)";
    text = "Price: " + euros(price) + " · Leader: " + who + " · Time: " + left + " s";
    if (g.rigged) text += " · starting price rigged by the Crooked Auctioneer";
  }
  if (g.status === "sold") {
    text = g.leaderId ? "Sold to " + realName(g.leaderId) + " for " + euros(g.price) : "Unsold";
  }
  $("regie-live").textContent = text;
}

setInterval(tick, 200);

$("regie-boutons").addEventListener("click", (e) => {
  const button = e.target.closest("button[data-action]");
  if (!button) return;
  const action = button.dataset.action;
  if (action === "roles") distributeRoles();
  if (action === "catalogue") update(ref(db, "game"), { showCatalogue: !state.game.showCatalogue });
  if (action === "lancer") startLot(button.dataset.id);
  if (action === "adjuger") update(ref(db, "game"), { endsAt: serverNow() });
  if (action === "revelation") update(ref(db, "game"), { status: "reveal", revealStep: 0 });
  if (action === "suivant") update(ref(db, "game"), { revealStep: (state.game.revealStep || 0) + 1 });
  if (action === "precedent") update(ref(db, "game"), { revealStep: Math.max(0, (state.game.revealStep || 0) - 1) });
});

async function distributeRoles() {
  const players = realPlayers(state.players);
  if (players.length === 0) return alert("No player is connected.");
  const c = getConfig(state.config);
  const roles = enabledRoles(state.roles);
  if (roles.length === 0 && c.rolePercent > 0) return alert("Tick at least one special role in Setup.");

  const lots = sessionLots(state.lots, state.config);
  const start = c.startMoney;
  const ids = shuffle(players.map((p) => p.id));
  // Only some players get a special role (the slider), the others get the basic role
  const specialCount = Math.round((ids.length * c.rolePercent) / 100);
  const specialIds = ids.slice(0, specialCount);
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
    if (!specialIds.includes(id)) {
      give(id, BASIC_ROLE);
      continue;
    }
    // We take roles from a shuffled pool, so each role comes once before any double
    if (pool.length === 0) pool = shuffle(roles);
    let role = pool.pop();
    const partner = specialIds.find((other) => other !== id && !given[other]);
    // The Partners need a second free player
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

  // The Rival gets a secret enemy
  for (const id of ids) {
    if (given[id] !== "rival") continue;
    const others = ids.filter((other) => other !== id);
    if (others.length > 0) updates["players/" + id + "/targetPlayer"] = randomItem(others);
  }

  updates["game/rolesGiven"] = true;
  await update(ref(db), updates);
}

async function startLot(lotId) {
  if (!state.game.rolesGiven && !confirm("The roles have not been dealt. Start anyway?")) return;
  const lot = state.lots[lotId];
  const c = getConfig(state.config);
  const now = serverNow();

  // The first window of an English auction is longer, so people can look at the object
  let duration = c.countdown * 2 * 1000;
  if (lot.type === "hollandaise") duration = c.dutchDuration * 1000;
  if (lot.type === "scelle") duration = c.sealedDuration * 1000;

  // The Crooked Auctioneer may have chosen the start price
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
    nextStartPrice: null,
    showCatalogue: null
  });
}

// ---------- Players ----------

function roleDetails(p) {
  if (!p.role) return "<span class='gris'>no role yet</span>";
  let text = escapeHtml(ROLES[p.role] ? ROLES[p.role].name : p.role);
  if (p.partner) text += " <span class='gris'>with " + escapeHtml(realName(p.partner)) + "</span>";
  if (p.targetPlayer) text += " <span class='gris'>against " + escapeHtml(realName(p.targetPlayer)) + "</span>";
  if (p.mission) text += " <span class='gris'>· " + escapeHtml(MISSIONS[p.mission]) + "</span>";
  return text;
}

function renderPlayers() {
  const players = realPlayers(state.players);
  $("nb-joueurs").textContent = players.length;
  let html = "<table class='admin-table'><tr><th></th><th>Name</th><th>Role</th><th>Money</th><th>Lots</th><th></th></tr>";
  for (const p of players) {
    const count = Object.values(state.sales).filter((sale) => sale.playerId === p.id).length;
    html += `<tr>
      <td><span class="point ${p.online ? "en-ligne" : ""}"></span></td>
      <td>${escapeHtml(p.name)}</td>
      <td>${roleDetails(p)}</td>
      <td>${euros(p.money)}</td>
      <td>${count}</td>
      <td><button data-retirer="${p.id}">Remove</button></td>
    </tr>`;
  }
  html += "</table>";
  setHtml($("regie-joueurs"), html);
}

$("regie-joueurs").addEventListener("click", (e) => {
  const button = e.target.closest("button[data-retirer]");
  if (!button) return;
  const id = button.dataset.retirer;
  if (confirm("Remove " + realName(id) + " from the game?")) remove(ref(db, "players/" + id));
});

// ---------- Reset ----------

const PLAYER_GAME_FIELDS = ["role", "uses", "notes", "loan", "blockedUntil", "targetLot", "targetPlayer", "partner", "mission", "estimates"];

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
  // The Forger's marks are removed from the lots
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
  if (confirm("New game: money and roles are reset, the players and the lots stay. Continue?")) resetGame(true);
});

$("btn-effacer").addEventListener("click", () => {
  if (confirm("Erase everything: the players will have to join again. The lots stay. Continue?")) resetGame(false);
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
  $("cfg-pourcent").value = c.rolePercent;
  $("cfg-pourcent-texte").textContent = c.rolePercent + "%";
  $("cfg-voix").checked = c.voice;
}

// Show the slider value while it moves
$("cfg-pourcent").addEventListener("input", () => {
  $("cfg-pourcent-texte").textContent = $("cfg-pourcent").value + "%";
});

$("btn-config").addEventListener("click", async () => {
  await update(ref(db, "config"), {
    startMoney: Number($("cfg-argent").value) || 1000,
    countdown: Number($("cfg-chrono").value) || 15,
    dutchDuration: Number($("cfg-hollandaise").value) || 30,
    sealedDuration: Number($("cfg-scelle").value) || 30,
    rolePercent: Number($("cfg-pourcent").value),
    voice: $("cfg-voix").checked
  });
  $("config-ok").textContent = "Saved!";
  setTimeout(() => ($("config-ok").textContent = ""), 2000);
});

// ---------- Roles ----------

function renderRoles() {
  const on = enabledRoles(state.roles);
  let html = "";
  for (const key in ROLES) {
    if (key === BASIC_ROLE) continue;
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
  const all = sortLots(state.lots);
  if (all.length === 0) {
    setHtml($("liste-lots"), "<p class='gris'>No lots yet.</p>");
    return;
  }
  const playing = getConfig(state.config).session;
  let html = "";
  for (const session of sessionList(state.lots)) {
    const lots = all.filter((lot) => lotSession(lot) === session);
    html += `<h3>Session ${session} · ${lots.length} lot(s)${session === playing ? " <span class='rouge'>· being played</span>" : ""}</h3>`;
    html += lotsTable(lots);
  }
  setHtml($("liste-lots"), html);
}

function lotsTable(lots) {
  let html = "<table class='admin-table'><tr><th>No.</th><th></th><th>Object</th><th>Type</th><th>Start</th><th>Value</th><th></th></tr>";
  lots.forEach((lot, index) => {
    const tags = [];
    if (lot.fake) tags.push(lot.genuineValue ? "fake (looks like " + euros(lot.genuineValue) + ")" : "fake");
    if (lot.mystery) tags.push("mystery");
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
        <button data-modifier="${lot.id}">Edit</button>
        <button data-supprimer="${lot.id}">Delete</button>
      </td>
    </tr>`;
  });
  html += "</table>";
  return html;
}

// Swap the order of a lot with its neighbour in the same session
function moveLot(id, direction) {
  const lots = sortLots(state.lots).filter((lot) => lotSession(lot) === lotSession(state.lots[id]));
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
    if (confirm("Delete “" + lot.name + "”?")) remove(ref(db, "lots/" + button.dataset.supprimer));
  }
});

function editLot(id) {
  const lot = state.lots[id];
  editingId = id;
  $("form-lot-titre").textContent = "Edit “" + lot.name + "”";
  $("lot-nom").value = lot.name || "";
  $("lot-image").value = lot.image || "";
  $("lot-description").value = lot.description || "";
  $("lot-depart").value = lot.startPrice ?? "";
  $("lot-valeur").value = lot.value ?? "";
  $("lot-type").value = lot.type || "anglaise";
  $("lot-faux").checked = Boolean(lot.fake);
  $("lot-mystere").checked = Boolean(lot.mystery);
  $("lot-vraie-valeur").value = lot.genuineValue ?? "";
  $("lot-session").value = lotSession(lot);
  showPreview();
  $("form-lot-titre").scrollIntoView({ behavior: "smooth" });
}

function clearLotForm() {
  editingId = null;
  $("form-lot-titre").textContent = "Add a lot";
  for (const id of ["lot-nom", "lot-image", "lot-description", "lot-depart", "lot-valeur", "lot-vraie-valeur"]) {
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
    startPrice: Number($("lot-depart").value) || 0,
    value: Number($("lot-valeur").value) || 0,
    type: $("lot-type").value,
    fake: $("lot-faux").checked,
    mystery: $("lot-mystere").checked,
    genuineValue: Number($("lot-vraie-valeur").value) || 0,
    session: Number($("lot-session").value) || 1
  };
  if (!data.name) {
    $("lot-erreur").textContent = "The lot needs a name.";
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
    name: "Game Boy console (1989)", image: IMG + "Game-Boy-Original.jpg?width=800",
    description: "Nintendo's first handheld console, in working order.",
    startPrice: 20, value: 140, type: "anglaise"
  },
  {
    name: "Rolex Submariner watch", image: IMG + "Rolex_Submariner_Professional.JPG?width=800",
    description: "Swiss steel diving watch, with its original box.",
    startPrice: 100, value: 900, type: "anglaise"
  },
  {
    name: "Louis Vuitton bag", image: IMG + "Louis_Vuitton_Bucket_GM_Large_Shoulder_Bag_%E2%80%93_Preowned4u.jpg?width=800",
    description: "Monogram canvas bag, very good condition.",
    startPrice: 150, value: 0, fake: true, genuineValue: 750, type: "anglaise"
  },
  {
    name: "Fender Stratocaster guitar", image: IMG + "Fender_Stratocaster_004-2.jpg?width=800",
    description: "The electric guitar of rock legends.",
    startPrice: 1000, value: 650, type: "hollandaise"
  },
  {
    name: "Napoleon III gold coin (1863)", image: IMG + "Napoleon_III_20_francs_1863.png?width=800",
    description: "20-franc coin in solid gold.",
    startPrice: 50, value: 450, mystery: true, type: "anglaise"
  },
  {
    name: "Leica M3 camera", image: IMG + "Leica_M3_mg_3628.jpg?width=800",
    description: "German film camera from 1954.",
    startPrice: 100, value: 1100, type: "scelle"
  },
  {
    name: "Mona Lisa reproduction", image: IMG + "Mona_Lisa,_by_Leonardo_da_Vinci,_from_C2RMF_retouched.jpg?width=800",
    description: "Oil on canvas in a nice gilded frame.",
    startPrice: 50, value: 30, type: "anglaise"
  },
  {
    name: "Air Jordan 1 sneakers", image: IMG + "Air_Jordan_1_Banned.jpg?width=800",
    description: "Collector's edition, never worn.",
    startPrice: 50, value: 700, type: "anglaise"
  }
];

$("btn-exemples").addEventListener("click", async () => {
  let order = nextOrder();
  for (const lot of EXEMPLES) {
    const session = Number($("lot-session").value) || 1;
    await push(ref(db, "lots"), { fake: false, mystery: false, ...lot, session: session, order: order });
    order++;
  }
});
