/* =========================================================
 * UNO Role (By Mrfarid) - 5-Tier AI Engine
 * Difficulties: easy, normal, hard, super_hard, impossible
 * ========================================================= */
(function () {
  const { COLORS, drawValueOf, canPlayCard } = window.UnoDeck;

  function pickMostFrequentColor(hand, avoidZero = false) {
    const counts = { red: 0, yellow: 0, green: 0, blue: 0 };
    for (const c of hand) {
      if (COLORS.includes(c.color)) counts[c.color] += 1;
    }
    let best = "red", max = -1;
    for (const col of COLORS) {
      if (counts[col] > max) { max = counts[col]; best = col; }
    }
    return best;
  }

  function thinkDelay(diff) {
    switch (diff) {
      case "easy": return 1500 + Math.random() * 1100;
      case "normal": return 1300 + Math.random() * 1000;
      case "hard": return 1100 + Math.random() * 900;
      case "super_hard": return 950 + Math.random() * 800;
      case "impossible": return 850 + Math.random() * 700;
      default: return 800;
    }
  }

  function pickCard(bot, state, diff) {
    const playable = bot.hand.filter(c =>
      canPlayCard(c, state.topCard, state.activeColor, state.pendingDraw, state.pendingMinValue, !!state.hackerFreeTurn)
    );
    if (!playable.length) return null;

    if (diff === "easy") {
      return playable[Math.floor(Math.random() * playable.length)];
    }

    // Score each legal card
    const nextIdx = state.getNextActiveIndex(state.turnIndex, state.direction);
    const nextP = state.players[nextIdx];
    const threatLow = nextP && nextP.hand.length <= 3;

    const scored = playable.map(card => {
      let score = 0;
      const dv = drawValueOf(card);
      const sameColorCount = bot.hand.filter(x => x.color === card.color).length;

      // Normal prefers matching colors and basic action cards
      if (COLORS.includes(card.color)) score += sameColorCount * 2;
      if (card.value === "discard_all") score += sameColorCount * 6;
      if (card.value === "skip_all") score += 9;
      if (card.value === "skip" || card.value === "reverse") score += 5;
      if (dv > 0) score += dv * (diff === "normal" ? 1.5 : 3.2);
      if (card.color === "wild") score -= 4; // save wilds when normal card works

      // Phamtom tries to steer towards exact 10 cards!
      if (bot.roleId === "phamtom") {
        const diff10 = Math.abs(bot.hand.length - 10);
        if (bot.hand.length === 11 && card.value !== "discard_all") score += 60;
        if (bot.hand.length > 10 && card.value === "discard_all") {
          const left = bot.hand.length - sameColorCount;
          if (left === 10) score += 120;
        }
        if (bot.hand.length < 10) score -= 5; // prefers drawing carefully
        score += (diff10 > 0 ? 1 : 0);
      }

      if (diff === "hard" || diff === "super_hard" || diff === "impossible") {
        if (threatLow && dv > 0) score += dv * 5;
        if (threatLow && (card.value === "skip" || card.value === "skip_all" || card.value === "wild_roulette")) score += 18;
        if (card.value === "7" && nextP) {
          const minOther = Math.min(...state.players.filter(p => !p.eliminated && p.id !== bot.id).map(p => p.hand.length));
          if (bot.hand.length - minOther >= 3) score += 35;
          else score -= 18;
        }
        if (card.value === "0") {
          // Only pass hands if bot has more cards than average
          const avg = state.players.filter(p => !p.eliminated).reduce((s, p) => s + p.hand.length, 0) / Math.max(1, state.players.filter(p => !p.eliminated).length);
          score += (bot.hand.length > avg + 1) ? 20 : -12;
        }
        if (!state.hackerFreeTurn && state.pendingDraw > 0 && dv > 0) {
          // Stack lower value first on Hard+, highest on Impossible when pushing Mercy knockout!
          score += (diff === "impossible") ? dv * 6 : -dv;
        }
        if (diff === "impossible" && nextP && nextP.hand.length + state.pendingDraw + dv >= state.mercyLimit) {
          score += 80; // Lethal Mercy KO!
        }
      }
      if (diff === "normal") score += Math.random() * 7;
      if (diff === "hard") score += Math.random() * 3;
      return { card, score };
    });

    scored.sort((a, b) => b.score - a.score);
    return scored[0].card;
  }

  function pickColor(bot, state, diff) {
    if (diff === "easy") return COLORS[Math.floor(Math.random() * COLORS.length)];
    if (diff === "impossible") {
      // Pick color we have most AND opponents lack (for roulette / block!)
      const scores = { red: 0, yellow: 0, green: 0, blue: 0 };
      const nextIdx = state.getNextActiveIndex(state.turnIndex, state.direction);
      const nextP = state.players[nextIdx];
      for (const col of COLORS) {
        scores[col] = bot.hand.filter(c => c.color === col).length * 3;
        if (nextP) {
          const oppHas = nextP.hand.filter(c => c.color === col).length;
          scores[col] += (oppHas === 0 ? 5 : -oppHas * 0.5);
        }
      }
      return COLORS.reduce((a, b) => scores[a] >= scores[b] ? a : b);
    }
    return pickMostFrequentColor(bot.hand);
  }

  function pickTarget(bot, state, diff, preferHighest = false) {
    const rivals = state.players.filter(p => !p.eliminated && p.id !== bot.id);
    if (!rivals.length) return null;
    if (diff === "easy") return rivals[Math.floor(Math.random() * rivals.length)];
    rivals.sort((a, b) => preferHighest ? (b.hand.length - a.hand.length) : (a.hand.length - b.hand.length));
    return rivals[0];
  }

  function pickGuessColor(target, state, diff) {
    const allOpts = ["red", "yellow", "green", "blue", "wild"];
    if (diff === "impossible") {
      // Perfect card-tracking / omniscient deduction
      const col = allOpts.find(c => target.hand.some(card => card.color === c));
      return col || "red";
    }
    if (diff === "super_hard") {
      if (Math.random() < 0.72) {
        const col = allOpts.find(c => target.hand.some(card => card.color === c));
        if (col) return col;
      }
    }
    if (diff === "hard" && Math.random() < 0.45) {
      const col = allOpts.find(c => target.hand.some(card => card.color === c));
      if (col) return col;
    }
    return COLORS[Math.floor(Math.random() * COLORS.length)];
  }

  function shouldUseSkill(bot, state, diff) {
    if (!bot.roleId || bot.roleCooldown > 0) return false;
    const r = window.UnoRoles.getRole(bot.roleId);
    if (r.type === "passive") return false;
    if (r.id === "ghoust" && !bot.ghoustUnlocked) return false;

    const chanceMap = { easy: 0.22, normal: 0.45, hard: 0.72, super_hard: 0.88, impossible: 1.0 };
    if (Math.random() > (chanceMap[diff] ?? 0.45)) return false;

    switch (r.id) {
      case "hacker":
        return !bot.hand.some(c => canPlayCard(c, state.topCard, state.activeColor, state.pendingDraw, state.pendingMinValue, false)) || bot.hand.length <= 2;
      case "shield":
        return !bot.shieldActive && (state.pendingDraw > 0 || diff === "hard" || diff === "super_hard" || diff === "impossible");
      case "nezam": {
        const col = pickMostFrequentColor(bot.hand);
        const cnt = bot.hand.filter(c => c.color === col).length;
        return cnt >= (diff === "easy" ? 2 : 3);
      }
      case "mayor": {
        const gCnt = bot.hand.filter(c => c.origin === "gimmick").length;
        return gCnt >= (diff === "impossible" ? 1 : 2);
      }
      case "spammer": {
        const cnt = bot.hand.filter(c => c.color === state.activeColor).length;
        return cnt >= 2 && state.pendingDraw === 0;
      }
      case "rewind": {
        const snap = state.snapshots[bot.id];
        const snapMe = snap && Array.isArray(snap.players) ? snap.players.find(x => x.id === bot.id) : null;
        return !!snapMe && bot.hand.length > snapMe.hand.length + 2;
      }
      case "andiko":
        return !bot.andikoCopied;
      case "whitejack":
      case "blackjack":
      case "purplejack":
        return bot.hand.length >= 2;
      case "bounty":
        return true;
      case "time_assasin":
        return state.players.some(p => !p.eliminated && p.id !== bot.id && p.hand.length <= 4);
      case "ghoust":
        return bot.hand.length >= 2;
      default:
        return false;
    }
  }

  window.UnoBotAI = { thinkDelay, pickCard, pickColor, pickTarget, pickGuessColor, shouldUseSkill, pickMostFrequentColor };
})();
