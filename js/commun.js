// Things shared by the admin page, the projected screen and the player page
import { db, ref, get, set, runTransaction, serverNow } from "./firebase.js";

// All the roles of the game
export const ROLES = {
  riche: { name: "Le Riche", text: "Tu commences avec 50 % d'argent en plus." },
  fauche: { name: "Le Fauché", text: "Tu commences avec moitié moins d'argent, mais ton score final est doublé." },
  malin: { name: "Le Malin", text: "2 fois, tu peux estimer l'objet en cours (à 20 % près)." },
  voyant: { name: "Le Voyant", text: "2 fois, tu sais si l'objet en cours vaut plus ou moins que l'enchère actuelle." },
  directeur: { name: "Le Directeur", text: "Tu connais tous les lots de la vente, dans l'ordre." },
  expert: { name: "L'Expert", text: "Tu reconnais les contrefaçons au premier coup d'œil." },
  initie: { name: "L'Initié", text: "Tu connais la valeur exacte d'un lot de la vente." },
  visionnaire: { name: "Le Visionnaire", text: "Tu sais quel lot est le plus précieux de la vente." },
  collectionneur: { name: "Le Collectionneur", text: "Un lot est ton coup de cœur : s'il est à toi à la fin, il vaut le double." },
  influenceur: { name: "L'Influenceur", text: "Tous les objets que tu achètes prennent 20 % de valeur en plus." },
  espion: { name: "L'Espion", text: "2 fois, tu peux voir l'argent qu'il reste à un joueur." },
  saboteur: { name: "Le Saboteur", text: "1 fois, tu peux empêcher un joueur d'enchérir pendant 15 secondes." },
  commere: { name: "La Commère", text: "2 fois, tu peux lancer une rumeur anonyme sur l'écran." },
  emprunteur: { name: "L'Emprunteur", text: "1 fois, tu peux emprunter 500 €. Tu devras en rendre 750 à la fin." },
  chanceux: { name: "Le Chanceux", text: "Tu paies tous tes achats 10 % moins cher." },
  assure: { name: "L'Assuré", text: "Si tu achètes une contrefaçon, tu es remboursé à la fin (une fois)." },
  anonyme: { name: "L'Anonyme", text: "Sur l'écran, tes enchères s'affichent sous le nom « Anonyme »." },
  flambeur: { name: "Le Flambeur", text: "1 fois, tu peux jouer un de tes objets à double ou rien." },
  faussaire: { name: "Le Faussaire", text: "1 fois, tu peux transformer en secret le lot en cours en contrefaçon (il vaudra 0 €)." },
  bluffeur: { name: "Le Bluffeur", text: "1 fois, tu peux retirer ta dernière enchère : le prix revient à l'offre d'avant." },
  associes: { name: "Les Associés", text: "Tu as un associé : à la fin, vous avez chacun la moyenne de vos deux scores." },
  rival: { name: "Le Rival", text: "Tu as un ennemi juré. Si tu finis devant lui, tu gagnes 300 €." },
  aventurier: { name: "L'Aventurier", text: "Tu as une mission secrète. Si tu la réussis, tu gagnes 300 €." },
  vereux: { name: "Le Commissaire véreux", text: "1 fois, tu peux choisir la mise à prix du prochain lot." },
  sosie: { name: "Le Sosie", text: "2 fois, ton enchère peut s'afficher sous le nom d'un autre joueur (c'est toi qui paies)." },
  marchand: { name: "Le Marchand", text: "1 fois, tu peux remettre en vente un objet acheté et empocher le nouveau prix." }
};

// Secret missions of L'Aventurier
export const MISSIONS = {
  mystere: "Remporter le lot mystère.",
  trois: "Remporter au moins 3 lots.",
  record: "Remporter le lot vendu le plus cher de la vente.",
  unique: "Remporter un seul lot, pas plus.",
  dernier: "Remporter le dernier lot de la vente.",
  econome: "Finir avec au moins la moitié de ton argent de départ, et au moins un lot."
};

// Ready-made sentences for La Commère (no free text, so nothing rude on the screen)
export const RUMEURS = [
  "Psst… cet objet est un faux !",
  "Psst… cet objet vaut une fortune !",
  "Quelqu'un ici connaît la vraie valeur de ce lot…",
  "Le prix a déjà dépassé sa vraie valeur !",
  "Le meneur bluffe complètement.",
  "Gardez votre argent pour un prochain lot…"
];

export const EMOJIS = ["🔥", "😮", "😂", "👏", "💸"];

export const TYPES = {
  anglaise: "Enchère anglaise",
  hollandaise: "Enchère hollandaise",
  scelle: "Enchère sous pli scellé"
};

export const DEFAULT_CONFIG = { startMoney: 1000, countdown: 15, dutchDuration: 30, sealedDuration: 30 };

// ---------- Small helpers ----------

export function euros(n) {
  return Math.round(n || 0).toLocaleString("fr-FR") + " €";
}

// Protect against names like "<b>" typed by players
export function escapeHtml(text) {
  return String(text ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

// Only replace the HTML when it really changed (keeps inputs and images stable)
export function setHtml(element, html) {
  if (element._lastHtml !== html) {
    element.innerHTML = html;
    element._lastHtml = html;
  }
}

export function shuffle(array) {
  const copy = array.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function randomItem(array) {
  return array[Math.floor(Math.random() * array.length)];
}

export function getConfig(config) {
  return { ...DEFAULT_CONFIG, ...(config || {}) };
}

// Lots as an array sorted by their order, each one with its id
export function sortLots(lots) {
  const list = [];
  for (const id in lots || {}) {
    list.push({ ...lots[id], id: id });
  }
  list.sort((a, b) => a.order - b.order);
  return list;
}

// Players that really exist (a deleted player can leave an "online" field behind)
export function realPlayers(players) {
  const list = [];
  for (const id in players || {}) {
    if (players[id].name) list.push({ ...players[id], id: id });
  }
  list.sort((a, b) => a.name.localeCompare(b.name));
  return list;
}

export function enabledRoles(roles) {
  return Object.keys(ROLES).filter((key) => !roles || roles[key] !== false);
}

// Name shown on the screen (L'Anonyme hides his name)
export function shownName(player) {
  if (!player) return "";
  return player.role === "anonyme" ? "Anonyme" : player.name;
}

// Title of a lot for the public (mystery lots are hidden until the end)
export function publicTitle(lot) {
  return lot.mystery ? "Lot mystère" : lot.name;
}

// A lot is fake if the admin said so, or if Le Faussaire touched it
export function isFake(lot) {
  return Boolean(lot.fake || lot.forgedBy);
}

// Current price of a Dutch auction: goes down from the start price to 0
export function dutchPrice(game, now) {
  const total = game.endsAt - game.startedAt;
  const left = Math.max(0, game.endsAt - now);
  return Math.round((game.startPrice * left) / total / 10) * 10;
}

// ---------- Roles ----------

// Data given to a player when he receives a role
export function rolePack(role, lots, startMoney) {
  let money = startMoney;
  if (role === "riche") money = Math.round(startMoney * 1.5);
  if (role === "fauche") money = Math.round(startMoney * 0.5);

  const data = {
    role: role,
    money: money,
    uses: null,
    notes: null,
    loan: null,
    blockedUntil: null,
    targetLot: null,
    targetPlayer: null,
    partner: null,
    mission: null
  };

  // Le Collectionneur and L'Initié get a secret lot (never the mystery one)
  const normalLots = lots.filter((lot) => !lot.mystery);
  if ((role === "collectionneur" || role === "initie") && normalLots.length > 0) {
    data.targetLot = randomItem(normalLots).id;
  }

  // L'Aventurier gets a mission (the mystery one only if there is a mystery lot)
  if (role === "aventurier") {
    let missions = Object.keys(MISSIONS);
    if (!lots.some((lot) => lot.mystery)) missions = missions.filter((m) => m !== "mystere");
    data.mission = randomItem(missions);
  }
  return data;
}

// Check the mission of L'Aventurier at the end of the game
function missionDone(player, lots, sales, startMoney) {
  const myLots = lots.filter((lot) => sales[lot.id] && sales[lot.id].playerId === player.id);
  const mission = player.mission;
  if (mission === "mystere") return myLots.some((lot) => lot.mystery);
  if (mission === "trois") return myLots.length >= 3;
  if (mission === "unique") return myLots.length === 1;
  if (mission === "dernier") return lots.length > 0 && myLots.some((lot) => lot.id === lots[lots.length - 1].id);
  if (mission === "econome") return myLots.length >= 1 && player.money >= startMoney / 2;
  if (mission === "record") {
    let bestId = null;
    let bestPrice = -1;
    for (const id in sales) {
      if (sales[id].price > bestPrice) {
        bestPrice = sales[id].price;
        bestId = id;
      }
    }
    return bestId !== null && sales[bestId].playerId === player.id;
  }
  return false;
}

// ---------- Scores ----------

// Real value of a sold lot for its buyer, with the role effects
export function lotResult(lot, sale, buyer) {
  let value = Number(lot.value) || 0;
  const notes = [];
  if (lot.forgedBy) {
    value = 0;
    notes.push("Falsifié en secret par le Faussaire !");
  }
  if (buyer && buyer.role === "collectionneur" && buyer.targetLot === lot.id) {
    value = value * 2;
    notes.push("Coup de cœur du Collectionneur : valeur ×2");
  }
  if (buyer && buyer.role === "influenceur") {
    value = Math.round(value * 1.2);
    notes.push("Effet Influenceur : +20 %");
  }
  if (sale.flip === "double") {
    value = value * 2;
    notes.push("Double ou rien du Flambeur : doublé !");
  }
  if (sale.flip === "rien") {
    value = 0;
    notes.push("Double ou rien du Flambeur : perdu…");
  }
  return { paid: sale.price, value: value, gain: value - sale.price, notes: notes };
}

// Final score = money left + value of the objects + role bonuses
export function computeScores(players, lots, sales, startMoney) {
  sales = sales || {};
  const list = [];

  // 1. Base score of each player
  for (const p of realPlayers(players)) {
    let objects = 0;
    let bonus = 0;
    let insured = false;
    const notes = [];
    for (const lot of lots) {
      const sale = sales[lot.id];
      if (!sale || sale.playerId !== p.id) continue;
      objects += lotResult(lot, sale, p).value;
      // L'Assuré gets back the price of his first fake
      if (p.role === "assure" && isFake(lot) && !insured) {
        bonus += sale.price;
        insured = true;
        notes.push("Remboursé de sa contrefaçon (+" + euros(sale.price) + ")");
      }
    }
    if (p.role === "emprunteur" && p.loan) {
      bonus -= 750;
      notes.push("Rembourse son emprunt (−750 €)");
    }
    if (p.role === "aventurier") {
      if (missionDone(p, lots, sales, startMoney)) {
        bonus += 300;
        notes.push("Mission réussie (+300 €)");
      } else {
        notes.push("Mission ratée");
      }
    }
    const money = p.money || 0;
    let score = money + objects + bonus;
    if (p.role === "fauche") {
      score = score * 2;
      notes.push("Score doublé (Fauché)");
    }
    list.push({ id: p.id, name: p.name, role: p.role, money: money, objects: objects, score: score, notes: notes, player: p });
  }

  // 2. Le Rival wins 300 € if he is ahead of his enemy
  const baseScore = {};
  for (const entry of list) baseScore[entry.id] = entry.score;
  for (const entry of list) {
    const enemy = entry.player.targetPlayer;
    if (entry.role === "rival" && enemy && baseScore[enemy] !== undefined) {
      if (entry.score > baseScore[enemy]) {
        entry.score += 300;
        entry.notes.push("A battu son ennemi juré (+300 €)");
      } else {
        entry.notes.push("Battu par son ennemi juré");
      }
    }
  }

  // 3. Les Associés share the average of their two scores
  const scoreNow = {};
  for (const entry of list) scoreNow[entry.id] = entry.score;
  for (const entry of list) {
    const partner = entry.player.partner;
    if (entry.role === "associes" && partner && scoreNow[partner] !== undefined) {
      entry.score = Math.round((scoreNow[entry.id] + scoreNow[partner]) / 2);
      entry.notes.push("Moyenne avec son associé");
    }
  }

  list.sort((a, b) => b.score - a.score);
  return list;
}

// ---------- End of a lot ----------

// Called often by the screen and the admin page.
// When the time is up, the lot is sold to the best bidder.
// The transaction makes sure it only happens once even if both pages try.
let finishing = false;

export async function finishLotIfNeeded(game, lots, players) {
  if (finishing) return;
  if (!game || game.status !== "auction") return;
  if (serverNow() < game.endsAt) return;
  const lot = lots[game.lotId];
  if (!lot) return;

  finishing = true;
  try {
    let winnerId = game.leaderId || null;
    let price = game.price || 0;

    // Sealed bid: the best secret offer wins (first one in case of a tie)
    if (game.type === "scelle") {
      const snap = await get(ref(db, "sealed/" + game.lotId));
      const offers = snap.val() || {};
      winnerId = null;
      price = 0;
      let bestTime = 0;
      for (const id in offers) {
        const offer = offers[id];
        const player = players[id];
        if (!player || offer.amount > player.money) continue;
        if (offer.amount > price || (offer.amount === price && offer.t < bestTime)) {
          winnerId = id;
          price = offer.amount;
          bestTime = offer.t;
        }
      }
    }

    const result = await runTransaction(ref(db, "game"), (current) => {
      if (!current || current.status !== "auction" || current.lotId !== game.lotId) return;
      current.status = "sold";
      current.leaderId = winnerId;
      current.price = winnerId ? price : 0;
      // Keep the name already shown (Le Sosie may have used a fake one)
      if (game.type === "scelle") {
        current.leaderName = winnerId ? shownName(players[winnerId]) : null;
      }
      current.done = current.done || {};
      current.done[game.lotId] = true;
      return current;
    });
    if (!result.committed) return;

    // Was this lot put back on sale by Le Marchand?
    const oldSaleSnap = await get(ref(db, "sales/" + game.lotId));
    const oldSale = oldSaleSnap.val();
    const resale = oldSale && oldSale.resale;

    if (!winnerId) {
      // Nobody bought it again: Le Marchand keeps his object
      if (resale) await set(ref(db, "sales/" + game.lotId + "/resale"), null);
      return;
    }

    // Le Chanceux pays 10 % less
    let paid = price;
    if (players[winnerId].role === "chanceux") paid = Math.round(price * 0.9);

    const sale = { playerId: winnerId, price: paid, t: serverNow() };
    if (resale) {
      sale.resoldFrom = oldSale.playerId;
      sale.firstPrice = oldSale.price;
    }
    await set(ref(db, "sales/" + game.lotId), sale);
    await runTransaction(ref(db, "players/" + winnerId + "/money"), (money) => (money || 0) - paid);

    // Le Marchand gets the new price
    if (resale) {
      await runTransaction(ref(db, "players/" + oldSale.playerId + "/money"), (money) => (money || 0) + price);
    }
  } finally {
    finishing = false;
  }
}

// ---------- Sounds (made with the Web Audio API, no files needed) ----------

let audio = null;

export function enableSound() {
  if (!audio) audio = new AudioContext();
  audio.resume();
}

function beep(frequency, duration, type, volume) {
  if (!audio) return;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(volume, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + duration);
  osc.connect(gain);
  gain.connect(audio.destination);
  osc.start();
  osc.stop(audio.currentTime + duration);
}

export function soundTick() {
  beep(1200, 0.05, "square", 0.12);
}

export function soundBid() {
  beep(660, 0.15, "triangle", 0.35);
}

export function soundRumor() {
  beep(880, 0.12, "sine", 0.3);
  setTimeout(() => beep(660, 0.2, "sine", 0.3), 130);
}

// A wooden "knock" for the gavel: a low note that drops fast
export function soundGavel() {
  if (!audio) return;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(220, audio.currentTime);
  osc.frequency.exponentialRampToValueAtTime(45, audio.currentTime + 0.18);
  gain.gain.setValueAtTime(1, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.4);
  osc.connect(gain);
  gain.connect(audio.destination);
  osc.start();
  osc.stop(audio.currentTime + 0.4);
}
