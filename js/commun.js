// Things shared by the admin page, the projected screen and the player page
import { db, ref, get, set, runTransaction, serverNow } from "./firebase.js";

// The basic role, given to players who do not get a special role
export const BASIC_ROLE = "encherisseur";

// All the roles of the game
export const ROLES = {
  encherisseur: { name: "The Bidder", text: "You have no power… but nobody knows that. Bluff!" },
  estimateur: { name: "The Appraiser", text: "You have an estimate for every lot, but it can be up to 40% wrong." },
  riche: { name: "The Millionaire", text: "You start with 50% more money." },
  fauche: { name: "The Underdog", text: "You start with half the money, but your final score is doubled." },
  malin: { name: "The Shrewd One", text: "Twice, you can estimate the current lot (within 20%)." },
  voyant: { name: "The Psychic", text: "Twice, you can find out if the current lot is worth more or less than the current bid." },
  directeur: { name: "The Director", text: "You know every lot of the sale, in order." },
  expert: { name: "The Expert", text: "You can spot a fake at first glance." },
  initie: { name: "The Insider", text: "You know the exact value of one lot of the sale." },
  visionnaire: { name: "The Visionary", text: "You know which lot is the most valuable of the sale." },
  collectionneur: { name: "The Collector", text: "One lot is your favourite: if you own it at the end, it is worth double." },
  influenceur: { name: "The Influencer", text: "Every object you buy is worth 20% more." },
  espion: { name: "The Spy", text: "Twice, you can see how much money another player has left." },
  saboteur: { name: "The Saboteur", text: "Once, you can stop a player from bidding for 15 seconds." },
  commere: { name: "The Gossip", text: "Twice, you can post an anonymous rumour on the screen." },
  emprunteur: { name: "The Borrower", text: "Once, you can borrow half of your starting money. At the end, you pay back 1.5 times what you borrowed." },
  chanceux: { name: "The Lucky One", text: "You pay 10% less for everything you buy." },
  assure: { name: "The Insured", text: "If you buy a fake, you get your money back at the end (once)." },
  anonyme: { name: "The Anonymous", text: "On the screen, your bids are shown as “Anonymous”." },
  flambeur: { name: "The Gambler", text: "Once, you can play one of your objects double or nothing." },
  faussaire: { name: "The Forger", text: "Once, you can secretly turn the current lot into a fake (it will be worth €0)." },
  bluffeur: { name: "The Bluffer", text: "Once, you can take back your last bid: the price goes back to the bid before." },
  associes: { name: "The Partners", text: "You have a partner: at the end, you both get the average of your two scores." },
  rival: { name: "The Rival", text: "You have a sworn enemy. If you finish ahead of them, you win a bonus (30% of the starting money)." },
  aventurier: { name: "The Adventurer", text: "You have a secret mission. If you complete it, you win a bonus (30% of the starting money)." },
  vereux: { name: "The Crooked Auctioneer", text: "Once, you can choose the starting price of the next lot." },
  sosie: { name: "The Impostor", text: "Twice, your bid can be shown under another player's name (you still pay)." },
  marchand: { name: "The Dealer", text: "Once, you can put an object you bought back on sale and keep the new price." },
  sniper: { name: "The Sniper", text: "Once, in the last 3 seconds of an English auction, you can snipe: you bid €1 more and the timer does not restart." }
};

// Secret missions of the Adventurer
export const MISSIONS = {
  mystere: "Win the mystery lot.",
  trois: "Win at least 3 lots.",
  record: "Win the lot sold for the highest price.",
  unique: "Win exactly one lot, no more.",
  dernier: "Win the last lot of the sale.",
  econome: "Finish with at least half of your starting money, and at least one lot."
};

// Ready-made sentences for the Gossip (no free text, so nothing rude on the screen)
export const RUMEURS = [
  "Psst… this object is a fake!",
  "Psst… this object is worth a fortune!",
  "Someone here knows the real value of this lot…",
  "The price is already higher than its real value!",
  "The leader is totally bluffing.",
  "Save your money for a later lot…"
];

export const EMOJIS = ["🔥", "😮", "😂", "👏", "💸"];

export const TYPES = {
  anglaise: "English auction",
  hollandaise: "Dutch auction",
  scelle: "Sealed-bid auction"
};

// rolePercent: share of players who get a special role (the others get the basic role)
// session: the session of lots being played
export const DEFAULT_CONFIG = { startMoney: 1000, countdown: 15, dutchDuration: 30, sealedDuration: 30, rolePercent: 100, session: 1 };

// ---------- Small helpers ----------

// 1000 -> "€1,000", 35700 -> "€35.7K", 2230000 -> "€2.23M", -160 -> "−€160"
// Big amounts are shortened so they fit on the screen
export function euros(n) {
  const rounded = Math.round(n || 0);
  const size = Math.abs(rounded);
  let text;
  if (size >= 1000000) text = Number((size / 1000000).toFixed(2)) + "M";
  else if (size >= 10000) text = Number((size / 1000).toFixed(1)) + "K";
  else text = size.toLocaleString("en-GB");
  text = "€" + text;
  return rounded < 0 ? "−" + text : text;
}

// 1 -> "1st", 2 -> "2nd", 3 -> "3rd", 4 -> "4th", 11 -> "11th"
export function ordinal(n) {
  if (n % 100 >= 11 && n % 100 <= 13) return n + "th";
  if (n % 10 === 1) return n + "st";
  if (n % 10 === 2) return n + "nd";
  if (n % 10 === 3) return n + "rd";
  return n + "th";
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

// Amounts that depend on the starting money of the session
export function bidStep(startMoney) {
  return Math.max(1, Math.round(startMoney / 100));
}

export function loanAmount(startMoney) {
  return Math.round(startMoney * 0.5);
}

export function bonusAmount(startMoney) {
  return Math.round(startMoney * 0.3);
}

// Automatic mode (for tests): time between a sale and the next lot
export const AUTO_DELAY = 5000;

// Bar at the bottom of the page that shrinks until the next lot starts
export function updateAutoBar(game) {
  const bar = document.getElementById("auto-barre");
  // An old copy of the page (browser cache) may not have the bar yet
  if (!bar) return;
  const left = (game.autoNextAt || 0) - serverNow();
  const show = game.status === "sold" && left > 0;
  bar.classList.toggle("cache", !show);
  if (show) bar.firstElementChild.style.width = Math.min(100, (left / AUTO_DELAY) * 100) + "%";
}

// Name of the session being played, like "Watches"
export function sessionName(sessions, config) {
  const number = getConfig(config).session;
  const session = (sessions || {})[number];
  return session && session.name ? session.name : "Session " + number;
}

// Session of a lot (old lots without a session are in session 1)
export function lotSession(lot) {
  return Number(lot.session) || 1;
}

// Only the lots of the session being played, sorted
export function sessionLots(lots, config) {
  const session = getConfig(config).session;
  return sortLots(lots).filter((lot) => lotSession(lot) === session);
}

// Numbers of all the sessions that have lots, sorted
export function sessionList(lots) {
  const list = [];
  for (const lot of sortLots(lots)) {
    if (!list.includes(lotSession(lot))) list.push(lotSession(lot));
  }
  list.sort((a, b) => a - b);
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

// Special roles ticked by the admin (the basic role is never in this list)
export function enabledRoles(roles) {
  return Object.keys(ROLES).filter((key) => key !== BASIC_ROLE && (!roles || roles[key] !== false));
}

// Name shown on the screen (the Anonymous hides their name)
export function shownName(player) {
  if (!player) return "";
  return player.role === "anonyme" ? "Anonymous" : player.name;
}

// Title of a lot for the public (mystery lots are hidden until the end)
export function publicTitle(lot) {
  return lot.mystery ? "Mystery lot" : lot.name;
}

// A lot is fake if the admin said so, or if the Forger touched it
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

// Data given to a player when they receive a role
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
    mission: null,
    estimates: null
  };

  // The Appraiser gets a guess for every lot, wrong by 40 % at most
  if (role === "estimateur") {
    data.estimates = {};
    for (const lot of lots) {
      // A fake fools the Appraiser: he estimates it as if it were genuine
      const value = lot.fake ? Number(lot.genuineValue) || 0 : Number(lot.value) || 0;
      const guess = value * (0.6 + Math.random() * 0.8);
      data.estimates[lot.id] = Math.round(guess / 10) * 10;
    }
  }

  // The Collector and the Insider get a secret lot (never the mystery one)
  const normalLots = lots.filter((lot) => !lot.mystery);
  if ((role === "collectionneur" || role === "initie") && normalLots.length > 0) {
    data.targetLot = randomItem(normalLots).id;
  }

  // The Adventurer gets a mission (the mystery one only if there is a mystery lot)
  if (role === "aventurier") {
    let missions = Object.keys(MISSIONS);
    if (!lots.some((lot) => lot.mystery)) missions = missions.filter((m) => m !== "mystere");
    data.mission = randomItem(missions);
  }
  return data;
}

// Check the mission of the Adventurer at the end of the game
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
    notes.push("Secretly forged by the Forger!");
  }
  if (buyer && buyer.role === "collectionneur" && buyer.targetLot === lot.id) {
    value = value * 2;
    notes.push("The Collector's favourite: value ×2");
  }
  if (buyer && buyer.role === "influenceur") {
    value = Math.round(value * 1.2);
    notes.push("Influencer effect: +20%");
  }
  if (sale.flip === "double") {
    value = value * 2;
    notes.push("Gambler's double or nothing: doubled!");
  }
  if (sale.flip === "rien") {
    value = 0;
    notes.push("Gambler's double or nothing: lost…");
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
      // The Insured gets back the price of their first fake
      if (p.role === "assure" && isFake(lot) && !insured) {
        bonus += sale.price;
        insured = true;
        notes.push("Refunded for a fake (+" + euros(sale.price) + ")");
      }
    }
    if (p.role === "emprunteur" && p.loan) {
      const payBack = Math.round(loanAmount(startMoney) * 1.5);
      bonus -= payBack;
      notes.push("Pays back the loan (−" + euros(payBack) + ")");
    }
    if (p.role === "aventurier") {
      if (missionDone(p, lots, sales, startMoney)) {
        bonus += bonusAmount(startMoney);
        notes.push("Mission complete (+" + euros(bonusAmount(startMoney)) + ")");
      } else {
        notes.push("Mission failed");
      }
    }
    const money = p.money || 0;
    let score = money + objects + bonus;
    if (p.role === "fauche") {
      score = score * 2;
      notes.push("Score doubled (Underdog)");
    }
    list.push({ id: p.id, name: p.name, role: p.role, money: money, objects: objects, score: score, notes: notes, player: p });
  }

  // 2. The Rival wins a bonus if they are ahead of their enemy
  const baseScore = {};
  for (const entry of list) baseScore[entry.id] = entry.score;
  for (const entry of list) {
    const enemy = entry.player.targetPlayer;
    if (entry.role === "rival" && enemy && baseScore[enemy] !== undefined) {
      if (entry.score > baseScore[enemy]) {
        entry.score += bonusAmount(startMoney);
        entry.notes.push("Beat their sworn enemy (+" + euros(bonusAmount(startMoney)) + ")");
      } else {
        entry.notes.push("Beaten by their sworn enemy");
      }
    }
  }

  // 3. The Partners share the average of their two scores
  const scoreNow = {};
  for (const entry of list) scoreNow[entry.id] = entry.score;
  for (const entry of list) {
    const partner = entry.player.partner;
    if (entry.role === "associes" && partner && scoreNow[partner] !== undefined) {
      entry.score = Math.round((scoreNow[entry.id] + scoreNow[partner]) / 2);
      entry.notes.push("Average with their partner");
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
      // Keep the name already shown (the Impostor may have used a fake one)
      if (game.type === "scelle") {
        current.leaderName = winnerId ? shownName(players[winnerId]) : null;
      }
      current.done = current.done || {};
      current.done[game.lotId] = true;
      return current;
    });
    if (!result.committed) return;

    // Was this lot put back on sale by the Dealer?
    const oldSaleSnap = await get(ref(db, "sales/" + game.lotId));
    const oldSale = oldSaleSnap.val();
    const resale = oldSale && oldSale.resale;

    if (!winnerId) {
      // Nobody bought it again: the Dealer keeps the object
      if (resale) await set(ref(db, "sales/" + game.lotId + "/resale"), null);
      return;
    }

    // The Lucky One pays 10% less
    let paid = price;
    if (players[winnerId].role === "chanceux") paid = Math.round(price * 0.9);

    const sale = { playerId: winnerId, price: paid, t: serverNow() };
    if (resale) {
      sale.resoldFrom = oldSale.playerId;
      sale.firstPrice = oldSale.price;
    }
    await set(ref(db, "sales/" + game.lotId), sale);
    await runTransaction(ref(db, "players/" + winnerId + "/money"), (money) => (money || 0) - paid);

    // The Dealer gets the new price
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
