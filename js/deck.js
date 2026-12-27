/* =========================================================
 * UNO Role (By Mrfarid) - UNO No Mercy Deck Builder & Rules
 * Maps every card to PNG assets in assets/cards/
 * ========================================================= */
(function () {
  const COLORS = ["red", "yellow", "green", "blue"];
  const COLOR_LABELS = { red: "Merah", yellow: "Kuning", green: "Hijau", blue: "Biru", wild: "Wild / Hitam" };

  let uidCounter = 1;

  function makeCard(color, value, origin = "deck") {
    const sprite = color === "wild" ? value : `${color}_${value}`;
    return {
      uid: "c" + (uidCounter++),
      color,           // 'red' | 'yellow' | 'green' | 'blue' | 'wild'
      value,           // '0'-'9' | 'skip' | 'skip_all' | 'reverse' | 'draw2' | 'draw4' | 'discard_all' | 'wild' | 'wild_rev4' | 'wild_draw6' | 'wild_draw10' | 'wild_roulette'
      img: `assets/cards/${sprite}.png`,
      origin           // 'start' | 'deck' | 'gimmick'
    };
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function buildDeck() {
    const deck = [];
    for (const c of COLORS) {
      // Numbers 0-9 (x2 per color in No Mercy!)
      for (let n = 0; n <= 9; n++) {
        deck.push(makeCard(c, String(n)));
        deck.push(makeCard(c, String(n)));
      }
      // Action / Gimmick cards
      for (let i = 0; i < 3; i++) deck.push(makeCard(c, "skip"));
      for (let i = 0; i < 2; i++) deck.push(makeCard(c, "skip_all"));
      for (let i = 0; i < 3; i++) deck.push(makeCard(c, "reverse"));
      for (let i = 0; i < 2; i++) deck.push(makeCard(c, "draw2"));
      for (let i = 0; i < 2; i++) deck.push(makeCard(c, "draw4"));
      for (let i = 0; i < 3; i++) deck.push(makeCard(c, "discard_all"));
    }
    // Wild No Mercy cards
    for (let i = 0; i < 4; i++) deck.push(makeCard("wild", "wild"));
    for (let i = 0; i < 8; i++) deck.push(makeCard("wild", "wild_rev4"));
    for (let i = 0; i < 4; i++) deck.push(makeCard("wild", "wild_draw6"));
    for (let i = 0; i < 4; i++) deck.push(makeCard("wild", "wild_draw10"));
    for (let i = 0; i < 4; i++) deck.push(makeCard("wild", "wild_roulette"));
    return shuffle(deck);
  }

  function drawValueOf(card) {
    if (!card) return 0;
    if (card.value === "draw2") return 2;
    if (card.value === "draw4" || card.value === "wild_rev4") return 4;
    if (card.value === "wild_draw6") return 6;
    if (card.value === "wild_draw10") return 10;
    return 0;
  }

  function isGimmickCard(card) {
    if (!card) return false;
    return ["draw2", "draw4", "wild_rev4", "wild_draw6", "wild_draw10", "wild_roulette", "skip", "skip_all", "reverse", "discard_all"].includes(card.value);
  }

  function isDrawGimmick(card) {
    if (!card) return false;
    return drawValueOf(card) > 0 || card.value === "wild_roulette";
  }

  function canPlayCard(card, topCard, activeColor, pendingDraw, pendingMinValue, hackerActive) {
    if (!card || !topCard) return false;
    if (hackerActive) return true; // Hacker bypass!
    if (pendingDraw > 0) {
      const dv = drawValueOf(card);
      return dv > 0 && dv >= (pendingMinValue || 2);
    }
    if (card.color === "wild") return true;
    if (card.color === activeColor) return true;
    if (card.value === topCard.value) return true;
    return false;
  }

  function cardLabel(card) {
    if (!card) return "";
    const map = {
      skip: "Skip", skip_all: "Skip Everyone", reverse: "Reverse",
      draw2: "+2", draw4: "+4", discard_all: "Discard All",
      wild: "Wild", wild_rev4: "Wild Reverse +4", wild_draw6: "Wild +6",
      wild_draw10: "Wild +10", wild_roulette: "Color Roulette",
      "0": "0 (Pass All)", "7": "7 (Swap)"
    };
    const v = map[card.value] || card.value;
    if (card.color === "wild") return v;
    return `${COLOR_LABELS[card.color]} ${v}`;
  }

  const GHOUST_OPTIONS = [
    { value: "wild_draw10", color: "wild", label: "Wild +10", img: "assets/cards/wild_draw10.png" },
    { value: "wild_draw6",  color: "wild", label: "Wild +6",  img: "assets/cards/wild_draw6.png" },
    { value: "wild_rev4",   color: "wild", label: "Rev +4",   img: "assets/cards/wild_rev4.png" },
    { value: "wild_roulette", color: "wild", label: "Roulette", img: "assets/cards/wild_roulette.png" },
    { value: "draw4",       color: "red",  label: "Merah +4", img: "assets/cards/red_draw4.png" },
    { value: "draw2",       color: "blue", label: "Biru +2",  img: "assets/cards/blue_draw2.png" },
    { value: "skip_all",    color: "yellow", label: "Skip All", img: "assets/cards/yellow_skip_all.png" },
    { value: "discard_all", color: "green", label: "Discard All", img: "assets/cards/green_discard_all.png" }
  ];

  
  function sortHand(hand) {
    const colorOrder = { red: 0, yellow: 1, green: 2, blue: 3, wild: 4 };
    const valOrder = {
      '0': 0, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9,
      skip: 10, skip_all: 11, reverse: 12, draw2: 13, draw4: 14,
      discard_all: 15, wild: 16, wild_rev4: 17, wild_roulette: 18,
      wild_draw6: 19, wild_draw10: 20
    };
    return hand.sort((a, b) => {
      const ca = colorOrder[a.color] ?? 9, cb = colorOrder[b.color] ?? 9;
      if (ca !== cb) return ca - cb;
      const va = valOrder[a.value] ?? 50, vb = valOrder[b.value] ?? 50;
      if (va !== vb) return va - vb;
      return String(a.uid || '').localeCompare(String(b.uid || ''));
    });
  }

  // Muat semua gambar kartu setelah halaman siap, supaya tidak muncul telat saat main.
  window.addEventListener("load", () => setTimeout(() => {
    new Set(buildDeck().map(c => c.img)).forEach(src => { new Image().src = src; });
  }, 500));

  window.UnoDeck = {
    COLORS, COLOR_LABELS, GHOUST_OPTIONS,
    makeCard, shuffle, buildDeck, drawValueOf, isGimmickCard, isDrawGimmick, canPlayCard, cardLabel, sortHand
  };
})();
