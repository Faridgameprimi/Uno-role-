/* =========================================================
 * UNO Role (By Mrfarid) - 5-Tier AI Engine
 * Difficulties: easy, normal, hard, super_hard, impossible
 * ========================================================= */
(function () {
  const { COLORS, GHOUST_OPTIONS, drawValueOf, canPlayCard } = window.UnoDeck;

  function pickMostFrequentColor(hand) {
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

  function pickColorByCardCount(state, bot = null, allowWild = false, targetHandLen = 0) {
    // Fair probability counting using only publicly discarded cards + bot's own hand
    const remaining = { red: 35, yellow: 35, green: 35, blue: 35, wild: 24 };
    const discard = Array.isArray(state.discardPile) ? state.discardPile : [];
    for (const c of discard) {
      if (remaining[c.color] !== undefined) remaining[c.color] = Math.max(0, remaining[c.color] - 1);
    }
    if (bot && Array.isArray(bot.hand)) {
      for (const c of bot.hand) {
        if (remaining[c.color] !== undefined) remaining[c.color] = Math.max(0, remaining[c.color] - 1);
      }
    }
    const opts = (allowWild && targetHandLen >= 4 && remaining.wild >= 10) ? [...COLORS, "wild"] : [...COLORS];
    const total = opts.reduce((s, col) => s + Math.max(0.5, remaining[col]), 0);
    let r = Math.random() * total;
    for (const col of opts) {
      r -= Math.max(0.5, remaining[col]);
      if (r <= 0) return col;
    }
    return opts.reduce((a, b) => remaining[a] >= remaining[b] ? a : b);
  }

  function thinkDelay(diff) {
    switch (diff) {
      case "easy": return 950 + Math.random() * 450;
      case "normal": return 800 + Math.random() * 350;
      case "hard": return 680 + Math.random() * 280;
      case "super_hard": return 580 + Math.random() * 220;
      case "impossible": return 500 + Math.random() * 180;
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

      // Phamtom steers toward exact 10 cards (win active starting Round 2)
      if (bot.roleId === "phamtom") {
        const activeNow = state.roundNumber >= 2;
        const diff10 = Math.abs(bot.hand.length - 10);
        if (bot.hand.length === 11 && card.value !== "discard_all") score += activeNow ? 60 : 18;
        if (bot.hand.length > 10 && card.value === "discard_all") {
          const left = bot.hand.length - sameColorCount;
          if (left === 10) score += activeNow ? 120 : 28;
        }
        if (bot.hand.length < 10) score -= activeNow ? 5 : 2;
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
          const aliveCount = Math.max(1, state.players.filter(p => !p.eliminated).length);
          const avg = state.players.filter(p => !p.eliminated).reduce((s, p) => s + p.hand.length, 0) / aliveCount;
          score += (bot.hand.length > avg + 1) ? 20 : -12;
        }
        if (!state.hackerFreeTurn && state.pendingDraw > 0 && dv > 0) {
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

  function pickTarget(bot, state, diff, preferHighest = false, filterFn = null) {
    const rivals = state.players.filter(p => !p.eliminated && p.id !== bot.id && (!filterFn || filterFn(p)));
    if (!rivals.length) return null;
    if (diff === "easy") return rivals[Math.floor(Math.random() * rivals.length)];
    rivals.sort((a, b) => preferHighest ? (b.hand.length - a.hand.length) : (a.hand.length - b.hand.length));
    return rivals[0];
  }

  function pickGuessColor(target, state, diff, bot = null) {
    const allOpts = ["red", "yellow", "green", "blue", "wild"];
    const present = allOpts.filter(c => target.hand.some(card => card.color === c));

    if (diff === "impossible") {
      // Omniscient boss mode: picks randomly among colors target actually holds
      if (present.length) return present[Math.floor(Math.random() * present.length)];
      return "red";
    }
    if (diff === "super_hard") {
      // Reduced intuition peek (38%) + fair card-counting fallback
      if (present.length && Math.random() < 0.38) {
        return present[Math.floor(Math.random() * present.length)];
      }
      return pickColorByCardCount(state, bot, true, target.hand.length);
    }
    if (diff === "hard") {
      // 100% fair card-counting from discard pile + own hand (zero peeking!)
      return pickColorByCardCount(state, bot, true, target.hand.length);
    }
    if (diff === "normal" && target.hand.length >= 5 && Math.random() < 0.16) {
      return "wild";
    }
    return COLORS[Math.floor(Math.random() * COLORS.length)];
  }

  function pickGhoustOption(bot, state, diff) {
    if (!GHOUST_OPTIONS.length) return null;
    if (diff === "easy") {
      return GHOUST_OPTIONS[Math.floor(Math.random() * GHOUST_OPTIONS.length)];
    }

    const byValue = (v) => GHOUST_OPTIONS.find(o => o.value === v);
    const nextIdx = state.getNextActiveIndex(state.turnIndex, state.direction);
    const nextP = state.players[nextIdx];
    const threatLow = nextP && nextP.hand.length <= 3;

    // Under an active draw stack: forge the strongest stack-answering card
    if (state.pendingDraw > 0) {
      if (state.pendingMinValue <= 4 && diff !== "impossible" && Math.random() < 0.35) {
        return byValue("wild_rev4") || byValue("draw4") || GHOUST_OPTIONS[0];
      }
      return byValue("wild_draw10") || byValue("wild_draw6") || GHOUST_OPTIONS[0];
    }

    // Green Discard All synergy if bot holds >= 3 green cards (and isn't Phamtom trying to stay at 10)
    const greenCount = bot.hand.filter(c => c.color === "green").length;
    if (greenCount >= 3 && bot.roleId !== "phamtom" && Math.random() < 0.72) {
      return byValue("discard_all");
    }

    // Push lethal KO or stop an UNO threat
    if (threatLow) {
      const pool = [byValue("wild_draw10"), byValue("wild_draw6"), byValue("wild_roulette"), byValue("skip_all")].filter(Boolean);
      return pool[Math.floor(Math.random() * pool.length)];
    }

    // Match existing color counts for color-utility options (Red +4, Blue +2, Yellow Skip All)
    const redCount = bot.hand.filter(c => c.color === "red").length;
    const blueCount = bot.hand.filter(c => c.color === "blue").length;
    const yellowCount = bot.hand.filter(c => c.color === "yellow").length;
    const weighted = [
      { opt: byValue("wild_draw10"), w: diff === "impossible" ? 4 : 2 },
      { opt: byValue("wild_draw6"), w: 2 },
      { opt: byValue("wild_rev4"), w: 2 },
      { opt: byValue("wild_roulette"), w: 2 },
      { opt: byValue("draw4"), w: redCount >= 2 ? 3 : 1 },
      { opt: byValue("draw2"), w: blueCount >= 2 ? 2 : 1 },
      { opt: byValue("skip_all"), w: yellowCount >= 2 || bot.hand.length <= 3 ? 3 : 1 },
      { opt: byValue("discard_all"), w: greenCount >= 2 ? 3 : 1 }
    ].filter(x => x.opt);

    const total = weighted.reduce((s, x) => s + x.w, 0);
    let r = Math.random() * total;
    for (const x of weighted) {
      r -= x.w;
      if (r <= 0) return x.opt;
    }
    return weighted[0].opt;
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
        return !state.hackerFreeTurn && (!bot.hand.some(c => canPlayCard(c, state.topCard, state.activeColor, state.pendingDraw, state.pendingMinValue, false)) || bot.hand.length <= 2);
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
        return !bot.andikoCopied && state.players.some(op =>
          !op.eliminated && op.id !== bot.id && op.roleId && op.roleId !== "andiko" &&
          !(window.UnoRoles.getRole(op.roleId).requiresWin && !bot.ghoustUnlocked)
        );
      case "whitejack":
      case "blackjack":
      case "purplejack":
        return bot.hand.length >= 2;
      case "bounty":
        return true;
      case "time_assasin": {
        const targetCount = Math.min(state.startCards, Math.max(1, state.mercyLimit - 1));
        return state.players.some(p => !p.eliminated && p.id !== bot.id && p.hand.length < targetCount && p.hand.length <= 4);
      }
      case "ghoust":
        return bot.hand.length >= 2;
      default:
        return false;
    }
  }

  window.UnoBotAI = {
    thinkDelay,
    pickCard,
    pickColor,
    pickTarget,
    pickGuessColor,
    pickGhoustOption,
    shouldUseSkill,
    pickMostFrequentColor
  };
})();
