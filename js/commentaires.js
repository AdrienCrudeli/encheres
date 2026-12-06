// Everything the auctioneer can say on the projected screen.
// Each moment has many sentences with the same meaning: one is picked at random.
// Words in {braces} are replaced: {name}, {price}, {next}, {start}, {number}, {lot}, {score}.

export const COMMENTS = {
  // ---------- A new lot starts ----------

  introEnglish: [
    "Lot {number}: {lot}. Who will start the bidding at {start}?",
    "Next up, lot {number}: {lot}. Starting at {start}. Any takers?",
    "Lot {number}, {lot}. I'll open the bidding at {start}.",
    "Ladies and gentlemen, lot {number}: {lot}. Do I hear {start}?",
    "Here we go, lot {number}: {lot}. Who'll give me {start}?",
    "Lot {number} now: {lot}. The bidding starts at {start}.",
    "Take a good look at lot {number}: {lot}. Starting price, {start}.",
    "Lot {number}, {lot}. A lovely piece. Who starts at {start}?",
    "And now, lot {number}: {lot}. Let's open at {start}.",
    "Lot {number}: {lot}. {start} to start. Phones ready!",
    "On to lot {number}: {lot}. Can I have {start}?",
    "Lot {number}, {lot}. Opening bid, {start}. Don't be shy!",
    "Let's move on. Lot {number}: {lot}, starting at {start}.",
    "Lot {number}: {lot}. Who wants to start us off at {start}?",
    "Lot {number}. {lot}. I'm looking for an opening bid of {start}.",
    "Lot {number}: {lot}. A fine object. Bidding starts at {start}.",
    "Our next lot, number {number}: {lot}. Who'll open at {start}?",
    "Lot {number}, {lot}. {start}, anyone? Come on, it's a steal!"
  ],

  introDutch: [
    "Lot {number}: {lot}. Dutch auction! The price starts at {start} and goes down. Who will stop it?",
    "Lot {number}, {lot}. This one is a Dutch auction: {start}, and falling…",
    "Dutch auction for lot {number}: {lot}. The price drops every second. Be brave!",
    "Lot {number}: {lot}. We start high, at {start}, and go down. First to buy wins!",
    "Lot {number}, {lot}. The clock is ticking and the price is falling. Who blinks first?",
    "Lot {number}: {lot}. Dutch auction from {start}. Wait too long and someone else gets it!",
    "Here's a Dutch auction: lot {number}, {lot}. Starting at {start}, going down…",
    "Lot {number}, {lot}. Watch the price fall from {start}. Press buy when you dare!",
    "Lot {number}: {lot}. Down, down, down from {start}. Who stops the price?",
    "Lot {number}, {lot}. A Dutch auction: nerves of steel required!",
    "Lot {number}: {lot}. The price goes down from {start}. Patience… or panic?",
    "Lot {number}, {lot}. Dutch auction! Every second, it gets cheaper. Every second, it gets riskier."
  ],

  introSealed: [
    "Lot {number}: {lot}. Sealed bids only: place your secret offers now!",
    "Lot {number}, {lot}. This one is a sealed-bid auction. One secret offer each!",
    "Lot {number}: {lot}. Put your offer in the envelope… nobody will see it!",
    "Sealed bids for lot {number}: {lot}. The best secret offer wins.",
    "Lot {number}, {lot}. Secret offers, please. Minimum {start}.",
    "Lot {number}: {lot}. Sealed envelopes only. Choose your price carefully!",
    "Lot {number}, {lot}. No shouting this time: secret offers only.",
    "Lot {number}: {lot}. One envelope, one offer. Highest bid takes it!",
    "Lot {number}, {lot}. Time for a sealed-bid auction. Keep your offer to yourself!",
    "Lot {number}: {lot}. Place your secret bid now. Starting price {start}.",
    "Lot {number}, {lot}. Sealed bids! You won't know what the others offer…",
    "Lot {number}: {lot}. Secret offers only. Bluff, guess, and hope!"
  ],

  // Said just before the intro, for some lots
  firstLot: [
    "Ladies and gentlemen, welcome to The Great Class Auction! ",
    "Let the sale begin! ",
    "Good afternoon, everyone, and welcome! ",
    "Phones ready? Let's begin! ",
    "Welcome, bidders! Let's get started. ",
    "And so it begins! "
  ],
  lastLot: [
    "And now, our very last lot! ",
    "Last chance of the day! ",
    "Last but not least! ",
    "Final lot of the sale, everyone! ",
    "This is it, the last lot! ",
    "We end with something special! "
  ],
  resale: [
    "This one is back on the market! ",
    "A familiar face… back on sale! ",
    "Sold once, and back again! ",
    "Second chance for this lot! ",
    "Back by popular demand! "
  ],

  // Name of a mystery lot in the intro
  mysteryName: [
    "a mystery lot",
    "a mysterious object",
    "a secret lot",
    "a complete mystery",
    "a surprise lot"
  ],

  // ---------- Bids (English auction) ----------

  firstBid: [
    "We have an opening bid! {price} from {name}.",
    "And we're off! {price}, {name}.",
    "{name} opens the bidding at {price}!",
    "First bid: {price}, from {name}. Thank you!",
    "{price} to start, from {name}. Who's next?",
    "There we go! {name} at {price}.",
    "{name} breaks the ice with {price}!",
    "An opening bid of {price}, {name}. Do I hear {next}?",
    "We're off to a start: {price} from {name}.",
    "{name} gets us going at {price}!",
    "Thank you, {name}! {price} is the opening bid.",
    "{price} on the table from {name}. Any advance?"
  ],

  bid: [
    "{price} from {name}! Do I hear {next}?",
    "I have {price}, {name} is leading. Any advance?",
    "{price}! Thank you, {name}. Who will go higher?",
    "{name} bids {price}! Who'll give me {next}?",
    "{price} now. The bid is with {name}.",
    "At {price}, it's {name}'s. Anyone else?",
    "Fresh bid: {price}, {name}!",
    "{name} takes the lead at {price}!",
    "We're at {price}, with {name}. Don't be shy!",
    "{price}… I'm looking for {next}.",
    "The bid stands at {price}. {name} leads.",
    "{price}, {name}! Do I see {next} anywhere?",
    "{name}, at {price}. Who's going to beat that?",
    "{price} from {name}. The room is getting warm!",
    "New bid! {price}, {name}.",
    "{price}, thank you {name}. Any more?",
    "{name} says {price}! Can I get {next}?",
    "{price}, with {name}. Come on, who's next?",
    "It's {name} at {price}. Keep them coming!",
    "{price}! {name} wants it. Do you?",
    "{name} jumps in at {price}!",
    "{price} is bid, by {name}. Any advance on {price}?",
    "I've got {price} from {name}. {next}, anyone?",
    "{name}, {price}. Excellent!",
    "{price}! Lovely, {name}. Who's next?",
    "Up to {price}, with {name}.",
    "{price}, {name}. It's not over yet!",
    "{name} raises to {price}!",
    "{price} from {name}. Do I hear more?",
    "And {name} goes to {price}!"
  ],

  // The new bid is much higher than the old one
  bigJump: [
    "Whoa! {price} from {name}! That's a big jump!",
    "{name} goes straight to {price}! Bold move!",
    "{price}! {name} means business!",
    "Wow, {name}! {price}, just like that!",
    "A huge bid from {name}: {price}!",
    "{name} isn't messing around: {price}!",
    "{price}! Did everyone see that? {name}!",
    "Big money from {name}: {price}!",
    "{name} leaps to {price}! Who can follow that?",
    "Now that's a bid! {price}, {name}!"
  ],

  // The new bid is only a few euros more
  smallRaise: [
    "Just a little more: {price}, {name}.",
    "{name} adds a tiny bit: {price}!",
    "{price}… one small step for {name}!",
    "A cheeky bid from {name}: {price}!",
    "{name} edges ahead at {price}.",
    "Only a few euros more, but {name} leads at {price}!",
    "{price}! {name}, master of the small raise.",
    "{name} squeezes in at {price}!"
  ],

  // The leader before the last one takes the lead again
  comeback: [
    "{name} is back! {price}!",
    "{name} won't give up: {price}!",
    "Here comes {name} again, at {price}!",
    "{name} fights back with {price}!",
    "It's a duel! {name}, {price}!",
    "{name} returns with {price}! What a battle!",
    "Back to {name} at {price}!",
    "{name} strikes back: {price}!",
    "Not so fast! {name} says {price}!",
    "{name} again! {price}! This is getting exciting!"
  ],

  // The price went down (a bid was taken back)
  retract: [
    "A bid has been withdrawn! We're back at {price}, with {name}.",
    "Oh! Someone took their bid back. {price}, {name}.",
    "Bid withdrawn! The price goes back to {price}.",
    "Change of heart in the room! Back to {price}.",
    "Hmm, a bid has vanished… {price} again, with {name}.",
    "Someone got cold feet! We're at {price} now."
  ],

  // ---------- End of the countdown ----------

  goingOnce: [
    "Going once…",
    "Going once!",
    "Going once, ladies and gentlemen…",
    "Fair warning… going once.",
    "Last chance… going once!",
    "All done? Going once…",
    "Going once… anyone else?",
    "Selling… going once.",
    "Going once… speak now!",
    "Going… once."
  ],

  goingTwice: [
    "Going twice…",
    "Going twice!",
    "Going twice… final warning!",
    "Going twice… last call!",
    "Going twice… are you sure?",
    "Twice…",
    "Going twice… now or never!",
    "Fair warning… going twice!",
    "Going twice… hammer's up!",
    "Going… twice."
  ],

  sealedLastSeconds: [
    "Last seconds to place your offers!",
    "Hurry! The envelopes close in five seconds!",
    "Final call for secret offers!",
    "Five seconds left! Seal your envelopes!",
    "Last chance to change your offer!",
    "Time's nearly up! Offers, please!",
    "Quick! The sealed bids close now!",
    "Five… four… get your offers in!"
  ],

  // ---------- The lot is sold ----------

  sold: [
    "Sold to {name} for {price}!",
    "Sold! {price}, to {name}.",
    "And it's yours, {name}! {price}.",
    "Sold, at {price}, to {name}. Congratulations!",
    "The hammer falls! {name}, for {price}.",
    "Gone! To {name}, for {price}.",
    "Sold to {name}! A fine purchase at {price}.",
    "{price}, sold! Well done, {name}.",
    "Sold! {name} takes it home for {price}.",
    "And that's a sale! {name}, {price}.",
    "Sold to the bidder {name}, for {price}!",
    "{name} wins it for {price}. Sold!",
    "Sold for {price}! Enjoy it, {name}.",
    "Sold! Congratulations, {name}. {price}.",
    "It's a deal! {price}, to {name}.",
    "Sold, {price}! {name}, it's all yours.",
    "Bang! Sold to {name} for {price}.",
    "Sold! {name}, at {price}. Next!",
    "{name} gets it! Sold for {price}.",
    "Sold, sold, sold! {name}, {price}."
  ],

  // Nobody bid more than the starting price
  soldAtStart: [
    "Sold at the starting price, {price}, to {name}. Nobody else wanted it?",
    "Only one bid! Sold to {name} for {price}.",
    "Sold for {price} to {name}. A bargain… or a trap?",
    "{name} gets it for just {price}. Sold!",
    "No competition! Sold to {name} for {price}.",
    "Sold to {name} at {price}. Quiet room today!",
    "Just {price}! Sold to {name}. Lucky?",
    "Sold to {name}, at the opening price of {price}."
  ],

  // Highest price of the sale so far
  soldRecord: [
    "Sold to {name} for {price}! A new record for the sale!",
    "{price}! That's our highest price today! Sold to {name}!",
    "A record! Sold to {name} for {price}!",
    "Sold for {price}, the most expensive lot so far! Congratulations, {name}!",
    "New record! {name} pays {price}. Sold!",
    "Historic! {price}, sold to {name}!",
    "Sold! {name} breaks the record with {price}!",
    "Record price! {price}, to {name}!"
  ],

  soldDutch: [
    "{name} stops the clock at {price}! Sold!",
    "{name} couldn't wait: sold for {price}!",
    "Stop! {name} buys it at {price}!",
    "Sold to {name} at {price}! Nerves of steel… or not?",
    "{name} pressed first! Sold for {price}.",
    "And {name} grabs it at {price}! Sold!",
    "Sold! {name} catches it at {price}.",
    "{name} jumps in at {price}. Sold!",
    "Too slow, everyone! {name} buys at {price}.",
    "Sold to {name} for {price}! Was it too early?"
  ],

  soldSealed: [
    "The envelopes are open… and the winner is {name}, with {price}!",
    "Highest secret offer: {price}, from {name}. Sold!",
    "Let's open the envelopes… {name} wins with {price}!",
    "And the best offer is… {price}, from {name}! Sold!",
    "Sold to {name}, with a secret offer of {price}!",
    "The secret is out: {name} offered {price}. Sold!",
    "Drumroll… {name} wins it for {price}!",
    "Envelopes open! {name}, {price}. Sold!",
    "{name} had the best offer: {price}. Congratulations!",
    "Sold to {name}, who secretly offered {price}!"
  ],

  unsold: [
    "No bids… the lot is unsold.",
    "Nobody? What a shame. Unsold!",
    "No takers today. We pass.",
    "Silence in the room… unsold.",
    "Not a single bid? Unsold!",
    "Unsold. Maybe next time!",
    "No interest? Then it stays with the seller.",
    "We'll have to pass on this one. Unsold.",
    "Nobody wants it? Unsold!",
    "The hammer falls… on nothing. Unsold.",
    "No bids, no sale. Moving on!",
    "Unsold! Tough crowd today."
  ],

  unsoldDutch: [
    "The price hit zero and nobody bought it. Unsold!",
    "All the way down to nothing… unsold!",
    "Nobody stopped the price! Unsold.",
    "Down to zero? Nobody? Unsold!",
    "The price fell and fell… and nobody pressed. Unsold.",
    "Too patient, everyone! Unsold."
  ],

  unsoldSealed: [
    "The envelopes are empty… unsold!",
    "No secret offers at all? Unsold.",
    "Not one valid offer! Unsold.",
    "Nothing in the envelopes… unsold!",
    "No offers, no sale. Unsold."
  ],

  // ---------- Catalogue and reveal ----------

  catalogue: [
    "Ladies and gentlemen, here is the catalogue of today's sale. Look closely!",
    "Here are today's lots. Take your time… and choose wisely!",
    "Welcome to the catalogue! Some of these treasures may not be what they seem…",
    "Feast your eyes on today's lots. Which one will be yours?",
    "Here is everything we're selling today. Plan your budget carefully!",
    "The catalogue of the sale! Look closely… there may be a fake or two.",
    "Today's treasures, ladies and gentlemen. Get ready to bid!",
    "Have a good look at the catalogue. The sale starts very soon!"
  ],

  roles: [
    "Now, let's reveal the secret roles!",
    "Time to find out who was who!",
    "And now… the secret roles! Any surprises?",
    "Let's see who was hiding what!",
    "The masks come off! Here are the secret roles.",
    "Who was bluffing? Let's reveal the roles!",
    "Here come the secret roles. Did you guess right?",
    "Secrets revealed! Here is everyone's role."
  ],

  winner: [
    "And the winner of The Great Class Auction is… {name}, with {score}!",
    "Congratulations to our champion, {name}, with a fortune of {score}!",
    "Ladies and gentlemen, the richest bidder in the room: {name}, with {score}!",
    "First place goes to {name}, with {score}! Well played!",
    "The winner is… {name}! {score}! A round of applause!",
    "And the best collector of the day is {name}, with {score}!",
    "{name} wins The Great Class Auction with {score}! Bravo!",
    "Our big winner: {name}, with a total of {score}!",
    "Top of the ranking: {name}, with {score}! Congratulations!",
    "What a sale! The winner is {name}, with {score}!",
    "Drumroll, please… {name} wins, with {score}!",
    "The champion of the auction room is {name}, with {score}!"
  ]
};

// Pick a random sentence of a list and fill in the {words}.
// The same sentence never comes twice in a row.
let lastLine = "";

export function pick(list, values) {
  let line = list[Math.floor(Math.random() * list.length)];
  if (line === lastLine && list.length > 1) {
    line = list[(list.indexOf(line) + 1) % list.length];
  }
  lastLine = line;
  for (const key in values || {}) {
    line = line.replaceAll("{" + key + "}", values[key]);
  }
  // "our anonymous bidder opens…" -> "Our anonymous bidder opens…"
  return line.charAt(0).toUpperCase() + line.slice(1);
}
