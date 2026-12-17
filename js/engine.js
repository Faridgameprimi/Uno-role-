/* =========================================================
 * UNO Role (By Mrfarid) - Core Tabletop Game Engine
 * Supports both UNO No Mercy & UNO Role (15 Roles)
 * ========================================================= */
(function () {
  const { COLORS, COLOR_LABELS, GHOUST_OPTIONS, buildDeck, drawValueOf, isDrawGimmick, canPlayCard, cardLabel, makeCard, shuffle } = window.UnoDeck;
  const { getRole, randomRole } = window.UnoRoles;
  const AI = window.UnoBotAI;

  const BOT_PROFILES = [
    { name: "Bot Kuro",  avatar: "🤖" },
    { name: "Bot Sena",  avatar: "🦊" },
    { name: "Bot Vex",   avatar: "🐺" }
  ];

  const DIFF_LABELS = {
    easy: "Easy", normal: "Normal", hard: "Hard",
    super_hard: "Super Hard", impossible: "Impossible"
  };

  function el(id) { return document.getElementById(id); }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function hashString(str) {
    let h = 2166136261;
    const s = String(str || "");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function cloneStateForRewind(state) {
    return {
      players: state.players.map(p => ({
        id: p.id,
        hand: p.hand.map(c => ({ ...c })),
        eliminated: p.eliminated,
        shieldActive: p.shieldActive,
        roleId: p.roleId,
        roleCooldown: p.roleCooldown,
        andikoCopied: p.andikoCopied
      })),
      drawPile: state.drawPile.map(c => ({ ...c })),
      discardPile: state.discardPile.map(c => ({ ...c })),
      topCard: state.topCard ? { ...state.topCard } : null,
      activeColor: state.activeColor,
      direction: state.direction,
      pendingDraw: state.pendingDraw,
      pendingMinValue: state.pendingMinValue,
      lastAttackerIdx: state.lastAttackerIdx,
      bountyTargetId: state.bountyTargetId,
      bountyOwnerId: state.bountyOwnerId,
      hackerFreeTurn: state.hackerFreeTurn,
      turnIndex: state.turnIndex,
      roundNumber: state.roundNumber,
      turnStepsInRound: state.turnStepsInRound,
      jokerCooldownMap: { ...state.jokerCooldownMap }
    };
  }

  function cardStrengthForGhoust(card) {
    if (card.color === "wild") {
      if (card.value === "wild") return 60;
      if (card.value === "wild_rev4") return 80;
      if (card.value === "wild_roulette") return 85;
      if (card.value === "wild_draw6") return 90;
      if (card.value === "wild_draw10") return 100;
      return 75;
    }
    if (card.value === "draw4") return 50;
    if (card.value === "draw2") return 40;
    if (card.value === "discard_all") return 35;
    if (card.value === "skip_all") return 30;
    if (card.value === "skip" || card.value === "reverse") return 20;
    if (card.value === "7" || card.value === "0") return 15;
    return 10;
  }

  function pickWeakestIndices(hand, count = 1) {
    if (!hand.length || count <= 0) return [];
    const counts = { red: 0, yellow: 0, green: 0, blue: 0 };
    for (const c of hand) {
      if (COLORS.includes(c.color)) counts[c.color] += 1;
    }
    const candidates = hand.map((c, idx) => ({
      idx,
      isWild: c.color === "wild",
      strength: cardStrengthForGhoust(c),
      colorCount: COLORS.includes(c.color) ? counts[c.color] : 99,
      numVal: /^\d$/.test(String(c.value)) ? Number(c.value) : 0
    }));
    candidates.sort((a, b) =>
      (Number(a.isWild) - Number(b.isWild)) ||
      (a.strength - b.strength) ||
      (a.colorCount - b.colorCount) ||
      (b.numVal - a.numVal)
    );
    return candidates.slice(0, Math.min(count, candidates.length)).map(x => x.idx);
  }

  function pickWeakestCardIndexForGhoust(hand) {
    const idxs = pickWeakestIndices(hand, 1);
    return idxs.length ? idxs[0] : -1;
  }

  function pickRandomIndices(len, count) {
    if (len <= 0 || count <= 0) return [];
    const arr = Array.from({ length: len }, (_, i) => i);
    shuffle(arr);
    return arr.slice(0, Math.min(count, len));
  }

  function extractCardsByIndices(hand, indices) {
    const desc = [...indices].sort((a, b) => b - a);
    const taken = [];
    for (const i of desc) {
      if (i >= 0 && i < hand.length) taken.push(hand.splice(i, 1)[0]);
    }
    return taken;
  }

  function showToast(msg, kind = "") {
    const box = el("toast-container");
    if (!box) return;
    const t = document.createElement("div");
    t.className = "toast " + kind;
    t.textContent = msg;
    box.appendChild(t);
    setTimeout(() => { t.style.opacity = "0"; t.style.transform = "translateX(20px)"; }, 2800);
    setTimeout(() => t.remove(), 3200);
  }

  function showCallout(title, sub = "", ms = 1550) {
    const c = el("action-callout");
    if (!c) return;
    c.querySelector("strong").textContent = title;
    c.querySelector("span").textContent = sub;
    c.classList.add("show");
    clearTimeout(c._t);
    c._t = setTimeout(() => c.classList.remove("show"), ms);
  }

  function flashFX(cls, shake = false) {
    const fx = el("fx-overlay");
    if (fx) {
      fx.className = "fx-overlay";
      void fx.offsetWidth;
      fx.classList.add(cls);
    }
    if (shake) {
      const tbl = el("table-felt");
      if (tbl) {
        tbl.classList.remove("shake-table");
        void tbl.offsetWidth;
        tbl.classList.add("shake-table");
      }
    }
  }

  function getSeatRect(playerId) {
    if (playerId === 0) {
      const hand = el("player-hand");
      return hand ? hand.getBoundingClientRect() : { left: window.innerWidth / 2, top: window.innerHeight - 100, width: 80, height: 120 };
    }
    const card = el("bot-panel-" + playerId);
    return card ? card.getBoundingClientRect() : { left: window.innerWidth / 2, top: 80, width: 80, height: 80 };
  }

  function flyCard(imgSrc, fromRect, toRect, duration = 380) {
    return new Promise(resolve => {
      if (!fromRect || !toRect) { resolve(); return; }
      const clone = document.createElement("div");
      clone.className = "flying-card";
      const im = document.createElement("img");
      im.src = imgSrc;
      clone.appendChild(im);
      document.body.appendChild(clone);

      const sx = fromRect.left + fromRect.width / 2 - 39;
      const sy = fromRect.top + fromRect.height / 2 - 58;
      const ex = toRect.left + toRect.width / 2 - 39;
      const ey = toRect.top + toRect.height / 2 - 58;
      const rot = (Math.random() - 0.5) * 26;

      clone.style.transform = `translate(${sx}px, ${sy}px) scale(0.92)`;
      clone.style.transitionDuration = duration + "ms";
      clone.getBoundingClientRect();
      requestAnimationFrame(() => {
        clone.style.transform = `translate(${ex}px, ${ey}px) rotate(${rot}deg) scale(1)`;
      });
      setTimeout(() => {
        clone.style.opacity = "0";
        setTimeout(() => { clone.remove(); resolve(); }, 100);
      }, duration);
    });
  }

  function launchConfetti(durationMs = 4200) {
    const canvas = el("confetti-canvas");
    if (!canvas) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const ctx = canvas.getContext("2d");
    const cols = ["#f6c445", "#ef4755", "#2ecc71", "#3498db", "#b678ff", "#ffffff"];
    const parts = Array.from({ length: 130 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * canvas.height * 0.4,
      vx: (Math.random() - 0.5) * 5,
      vy: 2.5 + Math.random() * 5,
      r: 5 + Math.random() * 6,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.2,
      col: cols[Math.floor(Math.random() * cols.length)]
    }));
    const end = performance.now() + durationMs;
    function frame(now) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const p of parts) {
        p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.col;
        ctx.fillRect(-p.r / 2, -p.r / 2, p.r, p.r * 0.6);
        ctx.restore();
      }
      if (now < end) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    requestAnimationFrame(frame);
  }

  function createGame(mode) {
    const settings = UnoStorage.getSettings();
    const user = UnoStorage.getCurrentUser();
    const isRoleMode = mode === "uno_role";

    const state = {
      mode,
      isRoleMode,
      difficulty: settings.difficulty || "normal",
      startCards: Number(settings.startCards) || 7,
      mercyLimit: Number(settings.mercyLimit) || 24,
      turnTimerMax: Number(settings.turnTimer) || 25,
      skillTimerMax: Number(settings.skillTimer) || 15,
      botCount: Math.max(1, Math.min(3, Number(settings.botCount) || 3)),
      drawUntilPlayable: settings.drawUntilPlayable !== false,

      players: [],
      drawPile: [],
      discardPile: [],
      topCard: null,
      activeColor: "red",
      direction: 1,
      turnIndex: 0,
      roundNumber: 1,
      turnStepsInRound: 0,
      pendingDraw: 0,
      pendingMinValue: 0,
      lastAttackerIdx: null,
      bountyTargetId: null,
      bountyOwnerId: null,
      hackerFreeTurn: false,
      busy: false,
      gameOver: false,
      startedAt: Date.now(),
      skillsUsedByHuman: 0,
      snapshots: {},
      jokerCooldownMap: {},
      lastLog: "Bersiap membagikan kartu...",
      actionLog: [],

      // Timers
      turnLeft: 0,
      turnInterval: null,
      skillLeft: 0,
      skillInterval: null,
      botTimeout: null,
      pendingSkillResolver: null,

      getNextActiveIndex(fromIdx, dir = 1) {
        const n = this.players.length;
        let idx = fromIdx;
        for (let step = 0; step < n; step++) {
          idx = (idx + dir + n) % n;
          if (!this.players[idx].eliminated) return idx;
        }
        return fromIdx;
      }
    };

    function activePlayers() {
      return state.players.filter(p => !p.eliminated);
    }

    function renderLogModal() {
      const box = el("log-list");
      if (!box) return;
      if (!state.actionLog.length) {
        box.innerHTML = `<div class="log-empty">Belum ada catatan aksi.</div>`;
        return;
      }
      box.innerHTML = state.actionLog.map(entry => `
        <div class="log-item">
          <span class="log-round">P${entry.round}</span>
          <span class="log-text">${escapeHtml(entry.text)}</span>
        </div>
      `).join("");
    }

    function setLog(txt) {
      state.lastLog = txt;
      const node = el("last-log");
      if (node) node.textContent = txt;
      if (txt && txt !== state.actionLog[0]?.text) {
        state.actionLog.unshift({ round: state.roundNumber, text: txt });
        if (state.actionLog.length > 15) state.actionLog.length = 15;
        if (el("log-modal")?.classList.contains("open")) renderLogModal();
      }
    }

    function drawFromDeck(origin = "deck") {
      if (state.drawPile.length === 0) {
        if (state.discardPile.length <= 1) {
          // Emergency deck refill
          const extra = buildDeck();
          state.drawPile.push(...extra);
        } else {
          const top = state.discardPile.pop();
          state.drawPile = shuffle(state.discardPile.map(c => ({ ...c, origin: "deck" })));
          state.discardPile = [top];
          UnoAudio.play("shuffle");
          setLog("Deck habis! Discard pile dikocok ulang.");
        }
      }
      const c = state.drawPile.pop();
      c.origin = origin;
      return c;
    }

    function initPlayers() {
      state.players = [];
      const savedRole = isRoleMode ? getRole(settings.selectedRole || "hacker") : null;
      const humanRoleId = isRoleMode
        ? (savedRole.requiresWin && !UnoStorage.hasWonEver() ? "hacker" : savedRole.id)
        : null;
      state.players.push({
        id: 0,
        name: user.displayName || "Kamu",
        avatar: user.avatar || "👑",
        isBot: false,
        roleId: humanRoleId,
        roleCooldown: 0,
        shieldActive: false,
        eliminated: false,
        andikoCopied: false,
        ghoustUnlocked: UnoStorage.hasWonEver(),
        hand: []
      });

      const usedRoles = humanRoleId ? [humanRoleId] : [];
      for (let i = 0; i < state.botCount; i++) {
        const bp = BOT_PROFILES[i] || { name: "Bot " + (i + 1), avatar: "🤖" };
        let bRole = null;
        if (isRoleMode) {
          bRole = randomRole(usedRoles).id;
          usedRoles.push(bRole);
        }
        state.players.push({
          id: i + 1,
          name: bp.name,
          avatar: bp.avatar,
          isBot: true,
          roleId: bRole,
          roleCooldown: 0,
          shieldActive: false,
          eliminated: false,
          andikoCopied: false,
          ghoustUnlocked: ["hard", "super_hard", "impossible"].includes(state.difficulty),
          hand: []
        });
      }
    }

    /* ---------------- TIMERS ---------------- */
    function stopTurnTimer() {
      if (state.turnInterval) { clearInterval(state.turnInterval); state.turnInterval = null; }
      const box = el("turn-timer-box");
      if (box) box.classList.remove("urgent");
    }

    function updateTurnTimerUI() {
      const num = el("turn-timer-num");
      const fg = el("turn-timer-fg");
      const box = el("turn-timer-box");
      if (num) num.textContent = Math.max(0, state.turnLeft);
      if (fg) {
        const circ = 2 * Math.PI * 11;
        const pct = Math.max(0, state.turnLeft / state.turnTimerMax);
        fg.setAttribute("stroke-dasharray", circ.toFixed(1));
        fg.setAttribute("stroke-dashoffset", (circ * (1 - pct)).toFixed(1));
        fg.style.stroke = state.turnLeft <= 5 ? "#ef4755" : state.turnLeft <= 10 ? "#ffb22a" : "#f6c445";
      }
      if (box) box.classList.toggle("urgent", state.turnLeft <= 5 && state.turnLeft > 0);
    }

    function startTurnTimer() {
      stopTurnTimer();
      state.turnLeft = state.turnTimerMax;
      updateTurnTimerUI();
      state.turnInterval = setInterval(() => {
        if (state.gameOver || state.turnIndex !== 0 || state.pendingSkillResolver) return;
        state.turnLeft -= 1;
        updateTurnTimerUI();
        if (state.turnLeft <= 5 && state.turnLeft > 2) UnoAudio.play("tick");
        if (state.turnLeft <= 2 && state.turnLeft > 0) UnoAudio.play("urgent");
        if (state.turnLeft <= 0) {
          stopTurnTimer();
          handleTurnTimeout();
        }
      }, 1000);
    }

    function stopSkillTimer() {
      if (state.skillInterval) { clearInterval(state.skillInterval); state.skillInterval = null; }
    }

    function startSkillTimer(barEl, onTimeout) {
      stopSkillTimer();
      state.skillLeft = state.skillTimerMax;
      const tick = () => {
        if (!barEl) return;
        const pct = Math.max(0, (state.skillLeft / state.skillTimerMax) * 100);
        barEl.style.width = pct + "%";
        barEl.classList.toggle("urgent", state.skillLeft <= 4);
      };
      tick();
      state.skillInterval = setInterval(() => {
        if (state.gameOver) { stopSkillTimer(); return; }
        state.skillLeft -= 1;
        tick();
        if (state.skillLeft <= 3 && state.skillLeft > 0) UnoAudio.play("urgent");
        if (state.skillLeft <= 0) {
          stopSkillTimer();
          onTimeout();
        }
      }, 1000);
    }

    async function handleTurnTimeout() {
      if (state.busy || state.gameOver || state.turnIndex !== 0) return;
      const me = state.players[0];
      showToast("Waktu habis! Aksi otomatis dijalankan.", "danger");
      const legal = me.hand.filter(c =>
        canPlayCard(c, state.topCard, state.activeColor, state.pendingDraw, state.pendingMinValue, state.hackerFreeTurn)
      );
      if (legal.length) {
        const chosen = legal[0];
        const autoColor = chosen.color === "wild" ? AI.pickMostFrequentColor(me.hand) : chosen.color;
        await playCard(0, chosen.uid, autoColor, true);
      } else {
        await humanDrawAction(true);
      }
    }

    /* ---------------- PROMPT MODALS (With Skill Timer!) ---------------- */
    function openChoiceModal({ title, desc, bodyHTML, onBind, onTimeoutValue }) {
      return new Promise(resolve => {
        const backdrop = el("choice-modal");
        const titleEl = el("choice-title");
        const descEl = el("choice-desc");
        const bodyEl = el("choice-body");
        const barEl = el("skill-timer-bar");
        const cancelBtn = el("choice-cancel");

        titleEl.textContent = title;
        descEl.textContent = desc || "";
        bodyEl.innerHTML = bodyHTML;
        backdrop.classList.add("open");

        let done = false;
        const finish = (val) => {
          if (done) return;
          done = true;
          stopSkillTimer();
          state.pendingSkillResolver = null;
          backdrop.classList.remove("open");
          resolve(val);
        };
        state.pendingSkillResolver = finish;

        cancelBtn.onclick = () => finish(null);
        onBind(bodyEl, finish);
        startSkillTimer(barEl, () => {
          showToast("Timer skill habis!", "danger");
          finish(typeof onTimeoutValue === "function" ? onTimeoutValue() : onTimeoutValue);
        });
      });
    }

    function promptColor(title = "Pilih Warna", includeWild = false, allowNull = false) {
      const opts = includeWild ? [...COLORS, "wild"] : [...COLORS];
      return openChoiceModal({
        title,
        desc: "Tentukan warna sebelum Timer Skill habis.",
        bodyHTML: `<div class="color-pick-grid">${opts.map(c =>
          `<button class="color-btn ${c}" data-col="${c}">${COLOR_LABELS[c]}</button>`
        ).join("")}</div>`,
        onBind(body, done) {
          el("choice-cancel").style.display = allowNull ? "inline-flex" : "none";
          body.querySelectorAll("[data-col]").forEach(b => {
            b.onclick = () => { UnoAudio.play("click"); done(b.dataset.col); };
          });
        },
        onTimeoutValue: allowNull ? null : AI.pickMostFrequentColor(state.players[0].hand)
      });
    }

    function promptTarget(title, desc, filterFn = null, allowNull = true) {
      const list = state.players.filter(p => !p.eliminated && p.id !== 0 && (!filterFn || filterFn(p)));
      if (!list.length) return Promise.resolve(null);
      return openChoiceModal({
        title, desc,
        bodyHTML: `<div class="target-list">${list.map(p => {
          const rTag = state.isRoleMode && p.roleId ? ` • ${getRole(p.roleId).name}` : "";
          return `<button class="target-btn" data-pid="${p.id}">
            <span>${p.avatar} ${p.name}${rTag}</span>
            <span style="color:var(--gold-bright)">${p.hand.length} Kartu</span>
          </button>`;
        }).join("")}</div>`,
        onBind(body, done) {
          el("choice-cancel").style.display = allowNull ? "inline-flex" : "none";
          body.querySelectorAll("[data-pid]").forEach(b => {
            b.onclick = () => { UnoAudio.play("click"); done(Number(b.dataset.pid)); };
          });
        },
        onTimeoutValue: allowNull ? null : list[0].id
      });
    }

    function promptShieldReaction(attackDesc) {
      return openChoiceModal({
        title: "🛡️ Aktifkan Shield?",
        desc: `Kamu akan terkena ${attackDesc}. Pantulkan kembali ke penyerang?`,
        bodyHTML: `<div class="color-pick-grid">
          <button class="color-btn blue" data-ans="yes">Pantulkan! (CD 2)</button>
          <button class="color-btn red" data-ans="no">Terima Serangan</button>
        </div>`,
        onBind(body, done) {
          el("choice-cancel").style.display = "none";
          body.querySelectorAll("[data-ans]").forEach(b => {
            b.onclick = () => done(b.dataset.ans === "yes");
          });
        },
        onTimeoutValue: false
      });
    }

    function promptGhoustCard() {
      return openChoiceModal({
        title: "👻 Ghoust — Kontrol Kartu Gimmick!",
        desc: "Pilih kartu gimmick OP untuk menggantikan 1 kartu biasa di tanganmu:",
        bodyHTML: `<div class="ghoust-grid">${GHOUST_OPTIONS.map((o, i) =>
          `<button class="ghoust-opt" data-idx="${i}"><img src="${o.img}" alt="${o.label}"><span>${o.label}</span></button>`
        ).join("")}</div>`,
        onBind(body, done) {
          el("choice-cancel").style.display = "inline-flex";
          body.querySelectorAll("[data-idx]").forEach(b => {
            b.onclick = () => done(GHOUST_OPTIONS[Number(b.dataset.idx)]);
          });
        },
        onTimeoutValue: null
      });
    }

    /* ---------------- CHECK WIN / MERCY / PHAMTOM / JOKER ---------------- */
    function checkGlobalConditions() {
      if (state.gameOver) return true;

      // 1) Mercy Knockout check
      for (const p of state.players) {
        if (!p.eliminated && p.hand.length >= state.mercyLimit) {
          p.eliminated = true;
          flashFX("flash-danger", true);
          UnoAudio.play("gimmick");
          // Put their cards back into draw reserve
          state.drawPile.unshift(...p.hand.map(c => ({ ...c, origin: "deck" })));
          p.hand = [];
          setLog(`💀 ${p.name} KNOCKOUT! Mencapai batas ${state.mercyLimit} kartu!`);
          showCallout(`💀 ${p.name} GUGUR!`, `Melewati batas ${state.mercyLimit} kartu`, 1800);
          if (p.id === 0) {
            finishGame(state.players.find(x => !x.eliminated) || null, "Mercy Rule Knockout — kartumu mencapai limit!", true);
            return true;
          }
        }
      }

      // 2) Last player standing
      const alive = activePlayers();
      if (alive.length === 1) {
        finishGame(alive[0], "Semua lawan gugur oleh aturan Mercy Limit!");
        return true;
      }

      // 3) Phamtom Passive: Exact 10 cards wins immediately!
      if (state.isRoleMode) {
        for (const p of alive) {
          if (p.roleId === "phamtom" && state.roundNumber >= 2 && p.hand.length === 10) {
            showCallout(`👻 PHAMTOM WIN!`, `${p.name} punya tepat 10 kartu!`, 2000);
            finishGame(p, `${p.name} menang dengan Passive Phamtom (tepat 10 kartu)!`);
            return true;
          }
        }
      }

      // 4) Empty hand victory
      for (const p of alive) {
        if (p.hand.length === 0) {
          finishGame(p, `${p.name} berhasil menghabiskan semua kartu!`);
          return true;
        }
      }

      // 5) Joker Passive: Swap whenever another player hits EXACTLY 1 card!
      if (state.isRoleMode) {
        for (const joker of alive) {
          if (joker.roleId !== "joker") continue;
          const victim = alive.find(x => x.id !== joker.id && x.hand.length === 1);
          if (victim) {
            const key = `${joker.id}_${victim.id}_${victim.hand[0].uid}`;
            if (state.jokerCooldownMap[key]) continue;
            state.jokerCooldownMap[key] = true;
            // Perform dramatic swap!
            const tmp = joker.hand;
            joker.hand = victim.hand;
            victim.hand = tmp;
            UnoAudio.play("skill");
            flashFX("flash-rewind", true);
            flyCard("assets/cards/back.png", getSeatRect(joker.id), getSeatRect(victim.id), 450);
            flyCard("assets/cards/back.png", getSeatRect(victim.id), getSeatRect(joker.id), 450);
            setLog(`🃏 JOKER! ${joker.name} menukar tangan dengan ${victim.name} yang sisa 1 kartu!`);
            showCallout("🃏 JOKER SWAP!", `${joker.name} ⇄ ${victim.name}`, 1800);
            break;
          }
        }
      }

      // UNO alert audio for 1 card left
      if (state.players[state.turnIndex] && state.players[state.turnIndex].hand.length === 1) {
        UnoAudio.setFastMode(true);
      } else {
        const anyUno = alive.some(p => p.hand.length === 1);
        UnoAudio.setFastMode(anyUno);
      }

      return false;
    }

    function finishGame(winner, reason, humanKnockedOut = false) {
      if (state.gameOver) return;
      state.gameOver = true;
      stopTurnTimer();
      stopSkillTimer();
      clearTimeout(state.botTimeout);
      UnoAudio.setFastMode(false);

      const human = state.players[0];
      const won = winner && winner.id === 0;
      const durationSec = Math.max(1, Math.round((Date.now() - state.startedAt) / 1000));

      UnoAudio.play(won ? "win" : "lose");
      if (won) launchConfetti(4800);

      const saved = UnoStorage.recordMatch({
        mode: state.mode,
        difficulty: state.difficulty,
        roleId: human.roleId,
        won,
        knockedOut: humanKnockedOut,
        cardsLeft: human.hand.length,
        durationSec,
        skillsUsed: state.skillsUsedByHuman,
        reason
      });

      const unlockedGhoustNow = won && state.players[0].ghoustUnlocked === false;
      renderAll();

      const ov = el("gameover-modal");
      if (!ov) return;
      el("go-title").textContent = won ? "🏆 KAMU MENANG!" : (humanKnockedOut ? "💀 MERCY KNOCKOUT!" : "😢 KAMU KALAH");
      el("go-title").style.color = won ? "var(--gold-bright)" : "#ff7e88";
      el("go-sub").textContent = reason + (unlockedGhoustNow ? " • Role GHOUST kini TERBUKA! 👻" : "");

      const rankRows = [...state.players].sort((a, b) => {
        if (winner && a.id === winner.id) return -1;
        if (winner && b.id === winner.id) return 1;
        if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
        return a.hand.length - b.hand.length;
      }).map((p, i) => `<tr>
        <td>#${i + 1}</td>
        <td>${escapeHtml(p.avatar)} ${escapeHtml(p.name)}</td>
        ${state.isRoleMode ? `<td>${p.roleId ? escapeHtml(getRole(p.roleId).name) : "-"}</td>` : ""}
        <td>${p.eliminated ? '<span class="badge-lose">KO</span>' : p.hand.length + ' kartu'}</td>
      </tr>`).join("");

      el("go-stats").innerHTML = `
        <div class="stat-box"><strong>${durationSec}s</strong><span>Durasi</span></div>
        <div class="stat-box"><strong>${state.roundNumber}</strong><span>Pusingan</span></div>
        <div class="stat-box"><strong>${human.hand.length}</strong><span>Sisa Kartu</span></div>
        <div class="stat-box"><strong>${saved ? saved.stats.wins : 0}</strong><span>Total Menang</span></div>
      `;
      el("go-ranks").innerHTML = rankRows;
      ov.classList.add("open");
    }

    /* ---------------- PENALTY RESOLUTION (With Bounty + Shield!) ---------------- */
    async function tryShieldReflect(victimIdx, attackerIdx, attackDesc, highThreat = false) {
      if (!state.isRoleMode || attackerIdx === null || attackerIdx === undefined || attackerIdx === victimIdx) {
        return false;
      }
      const victim = state.players[victimIdx];
      const atk = state.players[attackerIdx];
      if (!victim || !atk || atk.eliminated) return false;

      if (victim.shieldActive) {
        victim.shieldActive = false;
        return true;
      }
      if (victim.roleId === "shield" && victim.roleCooldown === 0) {
        if (victim.isBot) {
          if (["hard", "super_hard", "impossible"].includes(state.difficulty) || (state.difficulty === "normal" && highThreat)) {
            victim.roleCooldown = 2;
            return true;
          }
        } else {
          const ans = await promptShieldReaction(attackDesc);
          if (ans) {
            victim.roleCooldown = 2;
            state.skillsUsedByHuman++;
            return true;
          }
        }
      }
      return false;
    }

    async function resolveDrawPenalty(targetIdx, count, attackerIdx, label = "serangan gimmick") {
      let victimIdx = targetIdx;

      // 1) Bounty redirect: if someone is locked and isn't eliminated, redirect draw penalty there!
      if (state.isRoleMode && state.bountyTargetId !== null && state.bountyTargetId !== victimIdx) {
        const bp = state.players.find(p => p.id === state.bountyTargetId && !p.eliminated);
        if (bp) {
          victimIdx = bp.id;
          setLog(`🎯 BOUNTY! Efek +${count} dialihkan ke ${bp.name}!`);
          showCallout("🎯 BOUNTY REDIRECT!", `+${count} dialihkan ke ${bp.name}`, 1500);
          UnoAudio.play("lock");
        }
      }

      let victim = state.players[victimIdx];

      // 2) Shield Check (manual active OR human reaction prompt OR smart bot reaction)
      const reflected = await tryShieldReflect(victimIdx, attackerIdx, `+${count} (${label})`, count >= 4);
      if (reflected) {
        flashFX("flash-shield");
        UnoAudio.play("shield");
        const atk = state.players[attackerIdx];
        setLog(`🛡️ SHIELD! ${victim.name} memantulkan +${count} kembali ke ${atk.name}!`);
        showCallout("🛡️ SHIELD REFLECT!", `+${count} memantul ke ${atk.name}!`, 1700);
        victimIdx = attackerIdx;
        victim = atk;
      }

      // Draw cards with animation
      const drawRect = el("draw-pile-btn")?.getBoundingClientRect();
      const seatRect = getSeatRect(victim.id);
      const animMax = Math.min(count, 6);
      for (let i = 0; i < count; i++) {
        const card = drawFromDeck("gimmick");
        victim.hand.push(card);
        if (i < animMax) {
          UnoAudio.play("draw");
          flyCard("assets/cards/back.png", drawRect, seatRect, 260);
          await sleep(65);
        }
      }
      flashFX("flash-danger", count >= 6);
      setLog(`${victim.name} mengambil +${count} kartu dari ${label}!`);
      renderAll();
      return { victimIdx, reflected };
    }

    async function resolveColorRoulette(victimIdx, targetColor, attackerIdx) {
      let idx = victimIdx;
      // Bounty redirect
      if (state.isRoleMode && state.bountyTargetId !== null && state.bountyTargetId !== idx) {
        const bp = state.players.find(p => p.id === state.bountyTargetId && !p.eliminated);
        if (bp) {
          idx = bp.id;
          setLog(`🎯 BOUNTY! Color Roulette dialihkan ke ${bp.name}!`);
          showCallout("🎯 BOUNTY REDIRECT!", `Color Roulette dialihkan ke ${bp.name}`, 1500);
          UnoAudio.play("lock");
        }
      }
      let victim = state.players[idx];
      // Shield reflect (manual active OR human reaction prompt OR smart bot reaction)
      const reflected = await tryShieldReflect(idx, attackerIdx, `Color Roulette (${COLOR_LABELS[targetColor]})`, true);
      if (reflected) {
        const prevVictim = victim;
        const atk = state.players[attackerIdx];
        flashFX("flash-shield");
        UnoAudio.play("shield");
        setLog(`🛡️ SHIELD! ${prevVictim.name} memantulkan Color Roulette kembali ke ${atk.name}!`);
        showCallout("🛡️ SHIELD REFLECT!", `Color Roulette memantul ke ${atk.name}!`, 1700);
        idx = attackerIdx;
        victim = atk;
      }

      let pulled = 0;
      const drawRect = el("draw-pile-btn")?.getBoundingClientRect();
      const seatRect = getSeatRect(victim.id);
      while (victim.hand.length < state.mercyLimit && pulled < 14) {
        const c = drawFromDeck("gimmick");
        victim.hand.push(c);
        pulled++;
        if (pulled <= 6) {
          UnoAudio.play("draw");
          flyCard(c.img, drawRect, seatRect, 240);
          await sleep(80);
        }
        if (c.color === targetColor) break;
      }
      setLog(`🎡 Color Roulette (${COLOR_LABELS[targetColor]}): ${victim.name} tarik ${pulled} kartu!`);
      showCallout(`🎡 ROULETTE: ${COLOR_LABELS[targetColor].toUpperCase()}`, `${victim.name} tarik ${pulled} kartu`, 1700);
      renderAll();
      return reflected;
    }

    function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

    /* ---------------- ADVANCE TURN ---------------- */
    function decrementCooldownOnTurnStart(p) {
      if (p.roleCooldown > 0) p.roleCooldown -= 1;
      if (state.bountyOwnerId === p.id) {
        state.bountyTargetId = null;
        state.bountyOwnerId = null;
      }
      state.hackerFreeTurn = false;
      // Save Rewind snapshot for this player
      state.snapshots[p.id] = cloneStateForRewind(state);
    }

    function advanceTurn(skipCount = 0) {
      if (state.gameOver) return;
      const aliveCount = Math.max(1, activePlayers().length);
      const steps = 1 + Math.max(0, skipCount);
      let nextIdx = state.getNextActiveIndex(state.turnIndex, state.direction);
      for (let i = 0; i < skipCount; i++) {
        nextIdx = state.getNextActiveIndex(nextIdx, state.direction);
      }
      state.turnStepsInRound += steps;
      while (state.turnStepsInRound >= aliveCount) {
        state.turnStepsInRound -= aliveCount;
        state.roundNumber += 1;
      }
      state.turnIndex = nextIdx;
      const curr = state.players[state.turnIndex];
      decrementCooldownOnTurnStart(curr);
      renderAll();

      if (curr.isBot) {
        scheduleBotTurn();
      } else {
        startTurnTimer();
      }
    }

    /* ---------------- PLAY CARD ---------------- */
    async function playCard(playerIdx, cardUid, chosenColor = null, fromTimeout = false) {
      if (state.busy || state.gameOver || playerIdx !== state.turnIndex) return;
      const p = state.players[playerIdx];
      const idx = p.hand.findIndex(c => c.uid === cardUid);
      if (idx === -1) return;
      const card = p.hand[idx];

      const isHackerBypass = state.hackerFreeTurn;
      if (!canPlayCard(card, state.topCard, state.activeColor, state.pendingDraw, state.pendingMinValue, isHackerBypass)) {
        if (!p.isBot) UnoAudio.play("error");
        return;
      }

      // If wild card and human hasn't picked color yet
      if (card.color === "wild" && !chosenColor && !isHackerBypass) {
        if (!p.isBot) {
          stopTurnTimer();
          const col = await promptColor(card.value === "wild_roulette" ? "🎡 Roulette — Pilih Warna" : "Pilih Warna Wild", false, false);
          chosenColor = col || "red";
        } else {
          chosenColor = AI.pickColor(p, state, state.difficulty);
        }
      }

      state.busy = true;
      stopTurnTimer();

      // Remove from hand & animate to discard
      p.hand.splice(idx, 1);
      const discardRect = el("discard-pile")?.getBoundingClientRect();
      await flyCard(card.img, getSeatRect(p.id), discardRect, 340);

      state.discardPile.push(card);
      state.topCard = card;
      state.activeColor = card.color === "wild" ? (chosenColor || state.activeColor || "red") : card.color;
      UnoAudio.play(isDrawGimmick(card) ? "gimmick" : "place");

      if (p.hand.length === 1) {
        UnoAudio.play("uno");
        showCallout("🔥 UNO!", `${p.name} tersisa 1 kartu!`, 1300);
      }

      let extraSkips = 0;
      let keepTurn = false;

      if (isHackerBypass) {
        state.hackerFreeTurn = false;
        state.pendingDraw = 0;
        state.pendingMinValue = 0;
        setLog(`💻 HACKER! ${p.name} letak ${cardLabel(card)} (gimmick nonaktif).`);
      } else {
        const dv = drawValueOf(card);
        if (dv > 0) {
          state.pendingDraw += dv;
          state.pendingMinValue = dv;
          state.lastAttackerIdx = playerIdx;
          if (card.value === "wild_rev4") {
            state.direction *= -1;
            if (activePlayers().length === 2) extraSkips = 0;
            showCallout("⇄ REVERSE +4!", `Stack sekarang +${state.pendingDraw}`, 1400);
          } else {
            showCallout(`+${dv}!`, `Stack total: +${state.pendingDraw}`, 1200);
          }
          flashFX("flash-danger", dv >= 6);
          setLog(`${p.name} mainkan ${cardLabel(card)} (Stack: +${state.pendingDraw})`);
        } else if (card.value === "skip") {
          extraSkips = 1;
          setLog(`⛔ ${p.name} mainkan ${cardLabel(card)} — giliran berikutnya dilewati!`);
        } else if (card.value === "skip_all") {
          keepTurn = true;
          setLog(`🔁 ${p.name} mainkan SKIP EVERYONE — main lagi!`);
          showCallout("SKIP EVERYONE!", `${p.name} dapat giliran lagi!`, 1350);
        } else if (card.value === "reverse") {
          if (activePlayers().length === 2) {
            keepTurn = true;
            setLog(`⇄ ${p.name} Reverse (2 pemain = main lagi!)`);
          } else {
            state.direction *= -1;
            setLog(`⇄ ${p.name} membalik arah permainan!`);
          }
        } else if (card.value === "discard_all") {
          const same = p.hand.filter(c => c.color === card.color);
          p.hand = p.hand.filter(c => c.color !== card.color);
          state.discardPile.push(...same);
          if (same.length > 0) flashFX("flash-fire");
          UnoAudio.play("burn");
          setLog(`🗑️ ${p.name} Discard All ${COLOR_LABELS[card.color]} (+${same.length} kartu dibuang)!`);
          showCallout("DISCARD ALL!", `${same.length + 1} kartu ${COLOR_LABELS[card.color]} dibuang!`, 1450);
        } else if (card.value === "0") {
          // Pass ALL hands in direction of play!
          const alive = activePlayers();
          if (alive.length >= 2) {
            const ordered = alive.map(x => x.hand);
            if (state.direction === 1) {
              const last = ordered.pop();
              ordered.unshift(last);
            } else {
              const first = ordered.shift();
              ordered.push(first);
            }
            alive.forEach((x, i) => { x.hand = ordered[i]; });
            flashFX("flash-rewind");
            UnoAudio.play("skill");
            setLog(`🔄 0 PASS ALL! Semua tangan berpindah searah permainan!`);
            showCallout("0 • PASS ALL!", "Semua kartu berpindah ke pemain sebelah!", 1600);
          }
        } else if (card.value === "7") {
          // Swap hands with chosen player
          let targetId = null;
          if (!p.isBot) {
            targetId = await promptTarget("7 • Swap Hands", "Pilih pemain untuk bertukar seluruh kartumu:", null, false);
          } else {
            const t = AI.pickTarget(p, state, state.difficulty, false);
            targetId = t ? t.id : null;
          }
          if (targetId !== null) {
            const tp = state.players.find(x => x.id === targetId && !x.eliminated);
            if (tp) {
              const tmp = p.hand; p.hand = tp.hand; tp.hand = tmp;
              flyCard("assets/cards/back.png", getSeatRect(p.id), getSeatRect(tp.id), 380);
              flyCard("assets/cards/back.png", getSeatRect(tp.id), getSeatRect(p.id), 380);
              UnoAudio.play("skill");
              setLog(`🔃 7 SWAP! ${p.name} bertukar tangan dengan ${tp.name}!`);
              showCallout("7 • SWAP HANDS!", `${p.name} ⇄ ${tp.name}`, 1550);
            }
          }
        } else if (card.value === "wild_roulette") {
          const nextIdx = state.getNextActiveIndex(playerIdx, state.direction);
          const reflected = await resolveColorRoulette(nextIdx, state.activeColor, playerIdx);
          extraSkips = reflected ? 0 : 1; // Victim loses turn unless reflected back to attacker!
        } else {
          setLog(`${p.name} meletakkan ${cardLabel(card)}.`);
        }
      }

      renderAll();
      if (checkGlobalConditions()) { state.busy = false; return; }

      state.busy = false;
      if (keepTurn) {
        if (p.isBot) scheduleBotTurn();
        else startTurnTimer();
      } else {
        advanceTurn(extraSkips);
      }
    }

    /* ---------------- DRAW ACTION ---------------- */
    async function humanDrawAction(fromTimeout = false) {
      if (state.busy || state.gameOver || state.turnIndex !== 0) return;
      state.busy = true;
      stopTurnTimer();
      await performDrawFor(0);
      state.busy = false;
    }

    async function performDrawFor(playerIdx) {
      const p = state.players[playerIdx];
      if (state.pendingDraw > 0) {
        const amt = state.pendingDraw;
        state.pendingDraw = 0;
        state.pendingMinValue = 0;
        await resolveDrawPenalty(playerIdx, amt, state.lastAttackerIdx, "stack kartu tambah");
        if (checkGlobalConditions()) return;
        advanceTurn(0);
        return;
      }

      // Normal draw (No Mercy: draw until playable, cap at 8 per click so UI stays crisp!)
      const drawRect = el("draw-pile-btn")?.getBoundingClientRect();
      const seatRect = getSeatRect(p.id);
      let drawn = 0;
      const maxPull = state.drawUntilPlayable ? 8 : 1;
      let foundPlayable = false;
      while (drawn < maxPull && p.hand.length < state.mercyLimit) {
        const c = drawFromDeck("deck");
        p.hand.push(c);
        drawn++;
        UnoAudio.play("draw");
        flyCard(p.isBot ? "assets/cards/back.png" : c.img, drawRect, seatRect, 240);
        await sleep(75);
        if (canPlayCard(c, state.topCard, state.activeColor, 0, 0, !!state.hackerFreeTurn)) {
          foundPlayable = true;
          break;
        }
      }
      setLog(`${p.name} mengambil ${drawn} kartu dari deck.`);
      renderAll();
      if (checkGlobalConditions()) return;

      if (!p.isBot && foundPlayable) {
        // Human gets to play the drawn card immediately!
        showToast("Kartu cocok ditemukan! Silakan mainkan.", "info");
        startTurnTimer();
      } else {
        advanceTurn(0);
      }
    }

    /* ---------------- ALL 15 ROLE SKILL EXECUTION ---------------- */
    async function activateSkill(playerIdx, autoParams = null) {
      if (!state.isRoleMode || state.busy || state.gameOver || playerIdx !== state.turnIndex) return;
      const p = state.players[playerIdx];
      if (!p.roleId) return;
      const role = getRole(p.roleId);

      if (role.type === "passive") {
        if (!p.isBot) showToast(`${role.name} adalah skill Passive (aktif otomatis)!`, "info");
        return;
      }
      if (p.roleCooldown > 0) {
        if (!p.isBot) showToast(`${role.name} cooldown: sisa ${p.roleCooldown} pusingan.`, "danger");
        return;
      }
      if (role.id === "ghoust" && !p.ghoustUnlocked) {
        if (!p.isBot) showToast("🔒 Menang minimal 1 match dulu untuk membuka skill Ghoust!", "danger");
        return;
      }

      const isHuman = !p.isBot;
      if (isHuman) stopTurnTimer();
      state.busy = true;
      let consumed = false;
      let endTurnNow = false;

      switch (role.id) {
        case "hacker": {
          state.hackerFreeTurn = true;
          UnoAudio.play("hack");
          flashFX("flash-hack");
          showCallout("💻 HACKER AKTIF!", "Bebas letak kartu apa saja! (Gimmick nonaktif)", 1600);
          setLog(`💻 ${p.name} mengaktifkan HACKER bypass!`);
          consumed = true;
          break;
        }
        case "shield": {
          p.shieldActive = true;
          UnoAudio.play("shield");
          flashFX("flash-shield");
          showCallout("🛡️ SHIELD AKTIF!", "Serangan gimmick berikutnya akan dipantulkan!", 1600);
          setLog(`🛡️ ${p.name} memasang perisai SHIELD!`);
          consumed = true;
          break;
        }
        case "nezam": {
          let col = autoParams?.color || (isHuman ? await promptColor("🔥 Nezam — Bakar 1 Warna", false, true) : AI.pickMostFrequentColor(p.hand));
          if (!col) break;
          const burned = p.hand.filter(c => c.color === col);
          if (!burned.length) {
            if (isHuman) showToast(`Tidak ada kartu warna ${COLOR_LABELS[col]} di tangan!`, "danger");
            break;
          }
          p.hand = p.hand.filter(c => c.color !== col);
          state.discardPile.push(...burned);
          flashFX("flash-fire", true);
          UnoAudio.play("burn");
          showCallout("🔥 NEZAM INFERNO!", `${burned.length} kartu ${COLOR_LABELS[col]} dibakar!`, 1700);
          setLog(`🔥 ${p.name} membakar ${burned.length} kartu ${COLOR_LABELS[col]}!`);
          consumed = true;
          break;
        }
        case "mayor": {
          const gm = p.hand.filter(c => c.origin === "gimmick");
          if (!gm.length) {
            if (isHuman) showToast("Belum ada kartu berasal dari gimmick musuh ('G')!", "danger");
            break;
          }
          p.hand = p.hand.filter(c => c.origin !== "gimmick");
          state.discardPile.push(...gm);
          flashFX("flash-shield");
          UnoAudio.play("burn");
          showCallout("👑 MAYOR VAULT!", `${gm.length} kartu gimmick musuh dibuang!`, 1700);
          setLog(`👑 ${p.name} membuang ${gm.length} kartu akibat gimmick musuh!`);
          consumed = true;
          break;
        }
        case "ghoust": {
          const choice = autoParams?.ghoustOpt || (isHuman ? await promptGhoustCard() : AI.pickGhoustOption(p, state, state.difficulty));
          if (!choice) break;
          // Replace weakest non-wild card (fall back to weakest wild, or add forged card if hand empty)
          const rIdx = pickWeakestCardIndexForGhoust(p.hand);
          const replacedLabel = rIdx >= 0 ? cardLabel(p.hand[rIdx]) : null;
          const forged = makeCard(choice.color, choice.value, "deck");
          if (rIdx >= 0) p.hand[rIdx] = forged;
          else p.hand.push(forged);
          flashFX("flash-rewind", true);
          UnoAudio.play("hack");
          showCallout("👻 GHOUST TROLL!", `${p.name} mencetak ${choice.label}!`, 1750);
          setLog(replacedLabel
            ? `👻 ${p.name} menggunakan GHOUST: ${replacedLabel} → ${choice.label}!`
            : `👻 ${p.name} menggunakan GHOUST untuk mencetak ${choice.label}!`);
          consumed = true;
          break;
        }
        case "spammer": {
          if (state.pendingDraw > 0) {
            if (isHuman) showToast("Tidak bisa memakai Spammer saat ada stack serangan aktif!", "danger");
            break;
          }
          const targetColor = state.topCard?.color === "wild"
            ? (autoParams?.color || (isHuman ? await promptColor("⚡ Spammer — Pilih Warna Spam", false, true) : AI.pickMostFrequentColor(p.hand)))
            : state.activeColor;
          if (!targetColor) break;
          const pack = p.hand.filter(c => c.color === targetColor);
          if (!pack.length) {
            if (isHuman) showToast(`Tidak ada kartu ${COLOR_LABELS[targetColor]} untuk di-spam!`, "danger");
            break;
          }
          p.hand = p.hand.filter(c => c.color !== targetColor);
          const last = pack[pack.length - 1];
          state.discardPile.push(...pack);
          state.topCard = last;
          state.activeColor = targetColor;
          flashFX("flash-fire", true);
          UnoAudio.play("gimmick");
          showCallout("⚡ SPAMMER BLITZ!", `${pack.length} kartu ${COLOR_LABELS[targetColor]} dilempar sekaligus!`, 1700);
          setLog(`⚡ ${p.name} spam ${pack.length} kartu ${COLOR_LABELS[targetColor]} (gimmick nonaktif)!`);
          consumed = true;
          endTurnNow = true;
          break;
        }
        case "rewind": {
          const snap = state.snapshots[p.id];
          if (!snap) {
            if (isHuman) showToast("Belum ada snapshot pusingan sebelumnya!", "danger");
            break;
          }
          snap.players.forEach(sp => {
            const target = state.players.find(x => x.id === sp.id);
            if (target) {
              target.hand = sp.hand.map(c => ({ ...c }));
              target.eliminated = sp.eliminated;
              target.shieldActive = sp.shieldActive;
              if (target.id !== p.id) {
                if (sp.roleId !== undefined) target.roleId = sp.roleId;
                if (typeof sp.roleCooldown === "number") target.roleCooldown = sp.roleCooldown;
                if (typeof sp.andikoCopied === "boolean") target.andikoCopied = sp.andikoCopied;
              }
            }
          });
          if (Array.isArray(snap.drawPile)) state.drawPile = snap.drawPile.map(c => ({ ...c }));
          if (Array.isArray(snap.discardPile)) state.discardPile = snap.discardPile.map(c => ({ ...c }));
          state.topCard = snap.topCard ? { ...snap.topCard } : null;
          state.activeColor = snap.activeColor;
          state.direction = snap.direction;
          state.pendingDraw = snap.pendingDraw;
          state.pendingMinValue = snap.pendingMinValue;
          state.lastAttackerIdx = snap.lastAttackerIdx ?? null;
          state.bountyTargetId = snap.bountyTargetId ?? null;
          state.bountyOwnerId = snap.bountyOwnerId ?? null;
          state.hackerFreeTurn = false;
          if (typeof snap.roundNumber === "number") state.roundNumber = snap.roundNumber;
          if (typeof snap.turnStepsInRound === "number") state.turnStepsInRound = snap.turnStepsInRound;
          if (snap.jokerCooldownMap) state.jokerCooldownMap = { ...snap.jokerCooldownMap };
          flashFX("flash-rewind", true);
          UnoAudio.play("rewind");
          showCallout("⏪ REWIND!", "Waktu diputar kembali ke pusingan sebelumnya!", 1800);
          setLog(`⏪ ${p.name} memutar balik waktu meja!`);
          consumed = true;
          break;
        }
        case "andiko": {
          const canCopy = (x) => {
            if (!x || x.eliminated || x.id === p.id || !x.roleId || x.roleId === "andiko") return false;
            const tr = getRole(x.roleId);
            if (tr.requiresWin && !p.ghoustUnlocked) return false;
            return true;
          };
          const available = state.players.filter(canCopy);
          if (!available.length) {
            if (isHuman) showToast("Tidak ada role lawan yang bisa disalin (Ghoust masih terkunci atau sama).", "danger");
            break;
          }
          const targetId = autoParams?.targetId ?? (isHuman
            ? await promptTarget("🪞 Andiko — Copy Role", "Pilih pemain (role aktif mulai CD setengah):", canCopy)
            : AI.pickTarget(p, state, state.difficulty, false, canCopy)?.id);
          if (targetId === null || targetId === undefined) break;
          const tp = state.players.find(x => x.id === targetId && canCopy(x));
          if (!tp) break;
          const copiedRole = getRole(tp.roleId);
          const initCd = copiedRole.cooldown > 0 ? Math.ceil(copiedRole.cooldown / 2) : 0;
          p.roleId = tp.roleId;
          p.andikoCopied = true;
          p.roleCooldown = initCd;
          UnoAudio.play("skill");
          flashFX("flash-shield");
          const cdNote = initCd > 0 ? ` (CD awal ${initCd}p)` : "";
          showCallout("🪞 ANDIKO COPY!", `${p.name} menyalin ${copiedRole.name}${cdNote}!`, 1800);
          setLog(`🪞 ${p.name} (Andiko) berubah menjadi ${copiedRole.name}${cdNote}!`);
          if (isHuman) state.skillsUsedByHuman++;
          consumed = false; // Don't overwrite half-cooldown with full cooldown!
          break;
        }
        case "whitejack":
        case "blackjack":
        case "purplejack": {
          const targetId = autoParams?.targetId ?? (isHuman ? await promptTarget(`${role.name} — Pilih Target`, "Pilih pemain yang akan ditebak kartunya:") : AI.pickTarget(p, state, state.difficulty, false)?.id);
          if (targetId === null || targetId === undefined) break;
          const tp = state.players.find(x => x.id === targetId && !x.eliminated);
          if (!tp) break;
          const guess = autoParams?.color || (isHuman
            ? await promptColor(`${role.name} — Teka Warna di Tangan ${tp.name}`, true, true)
            : AI.pickGuessColor(tp, state, state.difficulty, p));
          if (!guess) break;
          const hit = tp.hand.some(c => c.color === guess);
          UnoAudio.play(hit ? "skill" : "error");
          const drawRect = el("draw-pile-btn")?.getBoundingClientRect();
          if (role.id === "whitejack") {
            if (hit) {
              const dropIdxs = pickWeakestIndices(p.hand, Math.min(4, p.hand.length));
              const drop = extractCardsByIndices(p.hand, dropIdxs);
              state.discardPile.push(...drop);
              flashFX("flash-shield");
              showCallout("⚪ WHITEJACK BENAR!", `${p.name} buang ${drop.length} kartu terlemah!`, 1700);
              setLog(`⚪ ${p.name} tebak BENAR (${COLOR_LABELS[guess]}) di ${tp.name}! Buang ${drop.length} kartu terlemah.`);
            } else {
              for (let i = 0; i < 4; i++) {
                p.hand.push(drawFromDeck("gimmick"));
                flyCard("assets/cards/back.png", drawRect, getSeatRect(p.id), 250);
              }
              flashFX("flash-danger");
              showCallout("⚪ WHITEJACK SALAH!", `${p.name} tambah 4 kartu!`, 1700);
              setLog(`⚪ ${p.name} tebak SALAH (${COLOR_LABELS[guess]}) di ${tp.name}! +4 kartu.`);
            }
          } else if (role.id === "blackjack") {
            if (hit) {
              const res = await resolveDrawPenalty(tp.id, 4, p.id, "Blackjack (tebakan benar)");
              if (!res.reflected && res.victimIdx === tp.id) {
                showCallout("⚫ BLACKJACK BENAR!", `${tp.name} tambah 4 kartu!`, 1700);
              }
            } else {
              for (let i = 0; i < 4; i++) {
                p.hand.push(drawFromDeck("gimmick"));
                flyCard("assets/cards/back.png", drawRect, getSeatRect(p.id), 250);
              }
              flashFX("flash-danger");
              showCallout("⚫ BLACKJACK SALAH!", `${p.name} kena +4 kartu!`, 1700);
              setLog(`⚫ ${p.name} tebak SALAH (${COLOR_LABELS[guess]}) di ${tp.name}! +4 kartu.`);
            }
          } else { // purplejack
            if (hit) {
              let victimIdx = tp.id;
              if (state.isRoleMode && state.bountyTargetId !== null && state.bountyTargetId !== victimIdx) {
                const bp = state.players.find(x => x.id === state.bountyTargetId && !x.eliminated);
                if (bp) {
                  victimIdx = bp.id;
                  setLog(`🎯 BOUNTY! Kiriman Purplejack dialihkan ke ${bp.name}!`);
                  showCallout("🎯 BOUNTY REDIRECT!", `Purplejack dialihkan ke ${bp.name}`, 1500);
                  UnoAudio.play("lock");
                }
              }
              const victim = state.players[victimIdx];
              const reflected = await tryShieldReflect(victimIdx, p.id, "Purplejack (beri 4 kartu)", true);
              if (reflected) {
                const giveIdxs = pickWeakestIndices(victim.hand, Math.min(4, victim.hand.length));
                const give = extractCardsByIndices(victim.hand, giveIdxs).map(c => ({ ...c, origin: "gimmick" }));
                p.hand.push(...give);
                flyCard("assets/cards/back.png", getSeatRect(victim.id), getSeatRect(p.id), 380);
                flashFX("flash-shield");
                UnoAudio.play("shield");
                showCallout("🛡️ SHIELD REFLECT!", `Purplejack memantul! ${p.name} terima ${give.length} kartu!`, 1750);
                setLog(`🛡️ SHIELD! ${victim.name} memantulkan Purplejack — mengirim ${give.length} kartu terlemah ke ${p.name}!`);
              } else {
                const giveIdxs = pickWeakestIndices(p.hand, Math.min(4, p.hand.length));
                const give = extractCardsByIndices(p.hand, giveIdxs).map(c => ({ ...c, origin: "gimmick" }));
                victim.hand.push(...give);
                flyCard("assets/cards/back.png", getSeatRect(p.id), getSeatRect(victim.id), 380);
                const redirNote = victim.id !== tp.id ? ` (Bounty → ${victim.name})` : "";
                showCallout("🟣 PURPLEJACK BENAR!", `${p.name} beri ${give.length} kartu terlemah ke ${victim.name}!`, 1700);
                setLog(`🟣 ${p.name} tebak BENAR (${COLOR_LABELS[guess]}) di ${tp.name}${redirNote}! Memberikan ${give.length} kartu terlemah ke ${victim.name}.`);
              }
            } else {
              const randIdxs = pickRandomIndices(tp.hand.length, Math.min(4, tp.hand.length));
              const take = extractCardsByIndices(tp.hand, randIdxs).map(c => ({ ...c, origin: "gimmick" }));
              while (take.length < 4) take.push(drawFromDeck("gimmick"));
              p.hand.push(...take);
              flyCard("assets/cards/back.png", getSeatRect(tp.id), getSeatRect(p.id), 380);
              flashFX("flash-danger");
              showCallout("🟣 PURPLEJACK SALAH!", `${p.name} ambil 4 kartu acak dari ${tp.name}!`, 1700);
              setLog(`🟣 ${p.name} tebak SALAH (${COLOR_LABELS[guess]}) di ${tp.name}! Mengambil 4 kartu acak.`);
            }
          }
          consumed = true;
          break;
        }
        case "bounty": {
          const targetId = autoParams?.targetId ?? (isHuman ? await promptTarget("🎯 Bounty — Lock Player", "Semua gimmick tambah akan dialihkan ke target ini:") : AI.pickTarget(p, state, state.difficulty, false)?.id);
          if (targetId === null || targetId === undefined) break;
          const tp = state.players.find(x => x.id === targetId && !x.eliminated);
          if (!tp) break;
          state.bountyTargetId = tp.id;
          state.bountyOwnerId = p.id;
          UnoAudio.play("lock");
          showCallout("🎯 BOUNTY LOCKED!", `${tp.name} terkunci! Semua +kartu dialihkan ke dia!`, 1800);
          setLog(`🎯 ${p.name} mengunci ${tp.name} dengan BOUNTY!`);
          consumed = true;
          break;
        }
        case "time_assasin": {
          const targetCount = Math.min(state.startCards, Math.max(1, state.mercyLimit - 1));
          const victims = state.players.filter(op => !op.eliminated && op.id !== p.id && op.hand.length < targetCount);
          if (!victims.length) {
            if (isHuman) showToast(`Tidak ada lawan di bawah ${targetCount} kartu!`, "danger");
            break;
          }
          flashFX("flash-rewind", true);
          UnoAudio.play("rewind");
          for (const op of victims) {
            state.drawPile.unshift(...op.hand.map(c => ({ ...c, origin: "deck" })));
            shuffle(state.drawPile);
            op.hand = [];
            for (let i = 0; i < targetCount; i++) op.hand.push(drawFromDeck("start"));
          }
          showCallout("⏳ TIME ASSASIN!", `${victims.length} lawan di-reset ke ${targetCount} kartu!`, 2000);
          setLog(`⏳ ${p.name} mereset ${victims.length} lawan (di bawah ${targetCount}) ke ${targetCount} kartu!`);
          consumed = true;
          break;
        }
      }

      if (consumed) {
        p.roleCooldown = role.cooldown;
        if (isHuman) state.skillsUsedByHuman++;
      }

      renderAll();
      if (checkGlobalConditions()) { state.busy = false; return; }
      state.busy = false;

      if (endTurnNow) {
        advanceTurn(0);
      } else if (isHuman) {
        startTurnTimer();
      }
    }

    /* ---------------- BOT TURN CONTROLLER ---------------- */
    function scheduleBotTurn() {
      clearTimeout(state.botTimeout);
      if (state.gameOver) return;
      const bot = state.players[state.turnIndex];
      if (!bot || !bot.isBot || bot.eliminated) return;

      state.botTimeout = setTimeout(async () => {
        if (state.gameOver || state.turnIndex !== bot.id || bot.eliminated) return;

        // Consider using role skill first
        if (state.isRoleMode && AI.shouldUseSkill(bot, state, state.difficulty)) {
          await activateSkill(bot.id);
          if (state.gameOver || state.turnIndex !== bot.id) return;
          await sleep(480);
        }

        const chosen = AI.pickCard(bot, state, state.difficulty);
        if (chosen) {
          const col = chosen.color === "wild" ? AI.pickColor(bot, state, state.difficulty) : chosen.color;
          await playCard(bot.id, chosen.uid, col);
        } else {
          state.busy = true;
          await performDrawFor(bot.id);
          state.busy = false;
        }
      }, AI.thinkDelay(state.difficulty));
    }

    /* ---------------- RENDERING ---------------- */
    function renderAll() {
      // HUD pills
      const roundEl = el("hud-round");
      if (roundEl) roundEl.textContent = `Pusingan ${state.roundNumber}`;
      const diffEl = el("hud-diff");
      if (diffEl) diffEl.textContent = `Bot: ${DIFF_LABELS[state.difficulty] || state.difficulty}`;
      const mercyEl = el("hud-mercy");
      if (mercyEl) mercyEl.textContent = `Limit: ${state.mercyLimit}`;

      // Center Ring & Piles
      const ring = el("center-ring");
      if (ring) {
        ring.className = "center-ring color-" + state.activeColor;
      }
      const dirBadge = el("dir-badge");
      if (dirBadge) dirBadge.textContent = state.direction === 1 ? "↻ Searah Jarum Jam" : "↺ Berlawanan Arah";
      const cp = el("active-color-pill");
      if (cp) {
        cp.className = "active-color-pill " + state.activeColor;
        cp.textContent = COLOR_LABELS[state.activeColor] || state.activeColor;
      }
      const dc = el("deck-count-tag");
      if (dc) dc.textContent = state.drawPile.length;

      const dp = el("discard-pile");
      if (dp) {
        const recent = state.discardPile.slice(-3);
        dp.innerHTML = recent.map((c, idx) => {
          const rot = idx === recent.length - 1 ? ((hashString(c.uid) % 13) - 6) : ((idx - 1) * 9);
          return `<img src="${c.img}" alt="${cardLabel(c)}" style="transform: rotate(${rot}deg); z-index:${idx + 1}">`;
        }).join("");
      }

      const stackB = el("stack-banner");
      if (stackB) {
        stackB.classList.toggle("show", state.pendingDraw > 0);
        stackB.textContent = `⚠️ STACK +${state.pendingDraw}!`;
      }

      const drawBtn = el("draw-pile-btn");
      if (drawBtn) drawBtn.disabled = state.busy || state.gameOver || state.turnIndex !== 0;

      // Render Bot Seats (top / left / right layout depending on botCount)
      const seatTop = el("seat-top");
      const seatLeft = el("seat-left");
      const seatRight = el("seat-right");
      if (seatTop) seatTop.innerHTML = "";
      if (seatLeft) seatLeft.innerHTML = "";
      if (seatRight) seatRight.innerHTML = "";

      const bots = state.players.slice(1);
      const seatMap = bots.length === 1 ? [seatTop] : bots.length === 2 ? [seatLeft, seatRight] : [seatLeft, seatTop, seatRight];

      bots.forEach((b, i) => {
        const slot = seatMap[i];
        if (!slot) return;
        const isTurn = state.turnIndex === b.id && !state.gameOver;
        const isLocked = state.bountyTargetId === b.id;
        const cls = ["bot-panel",
          isTurn ? "active-turn" : "",
          b.eliminated ? "eliminated" : "",
          isLocked ? "locked" : "",
          b.shieldActive ? "shielded" : ""
        ].filter(Boolean).join(" ");

        const roleHtml = state.isRoleMode && b.roleId ? `
          <div class="bot-role-row">
            <img src="${getRole(b.roleId).image}" alt="${getRole(b.roleId).name}">
            <span>${getRole(b.roleId).name}${b.roleCooldown > 0 ? ` (${b.roleCooldown}p)` : ""}</span>
          </div>` : "";

        const tags = [];
        if (b.eliminated) tags.push(`<span class="mini-tag out">KO</span>`);
        if (!b.eliminated && b.hand.length === 1) tags.push(`<span class="mini-tag uno">UNO!</span>`);
        if (isLocked) tags.push(`<span class="mini-tag lock">LOCKED</span>`);
        if (b.shieldActive) tags.push(`<span class="mini-tag shield">SHIELD</span>`);

        const backCount = Math.min(b.hand.length, 6);
        const backs = Array.from({ length: backCount }, () => `<img class="mini-back" src="assets/cards/back.png" alt="">`).join("");

        slot.innerHTML = `
          <div class="${cls}" id="bot-panel-${b.id}">
            <div class="bot-top">
              <div class="bot-avatar">${escapeHtml(b.avatar)}</div>
              <div class="bot-meta">
                <strong>${escapeHtml(b.name)}</strong>
                <small>${b.eliminated ? "Knockout" : (isTurn ? "Sedang berpikir..." : "Menunggu")}</small>
              </div>
              <div class="bot-count ${b.hand.length >= state.mercyLimit - 5 ? "danger" : ""}">${b.hand.length}</div>
            </div>
            <div class="mini-hand-stack">${backs}</div>
            ${roleHtml}
            ${tags.length ? `<div class="bot-status-tags">${tags.join("")}</div>` : ""}
          </div>
        `;
      });

      // Player Role Dock
      const me = state.players[0];
      const dock = el("role-dock");
      if (dock && state.isRoleMode && me.roleId) {
        const role = getRole(me.roleId);
        const lockedGhoust = role.id === "ghoust" && !me.ghoustUnlocked;
        const spammerBlocked = role.id === "spammer" && state.pendingDraw > 0;
        const canUse = !state.busy && !state.gameOver && state.turnIndex === 0 && role.type !== "passive" && me.roleCooldown === 0 && !lockedGhoust && !spammerBlocked;
        let subText;
        if (role.type === "passive") {
          subText = role.id === "phamtom"
            ? (state.roundNumber < 2 ? `Target 10 (${me.hand.length}/10 • aktif P2)` : `Target 10 (${me.hand.length}/10)`)
            : "Auto-Swap UNO 1";
        } else if (lockedGhoust) {
          subText = "Menang 1x dulu!";
        } else if (state.hackerFreeTurn) {
          subText = "AKTIF: Bebas!";
        } else if (me.shieldActive) {
          subText = "SHIELD Siap!";
        } else if (me.roleCooldown > 0) {
          subText = `Cooldown: ${me.roleCooldown}p`;
        } else if (spammerBlocked) {
          subText = "Tak bisa saat stack!";
        } else {
          subText = "Siap dipakai!";
        }

        const dockStates = ["role-dock"];
        if (state.hackerFreeTurn) dockStates.push("state-hacker");
        else if (me.shieldActive) dockStates.push("state-shield");
        else if (lockedGhoust) dockStates.push("state-locked");
        else if (role.type === "passive") dockStates.push("state-passive");
        else if (me.roleCooldown > 0 || spammerBlocked) dockStates.push("state-cooldown");
        else if (canUse) dockStates.push("state-ready");
        if (state.bountyTargetId === 0) dockStates.push("state-bounty");
        dock.className = dockStates.join(" ");

        dock.innerHTML = `
          <img src="${role.image}" alt="${escapeHtml(role.name)}" title="Lihat detail ${escapeHtml(role.name)}" id="role-info-img">
          <div class="rd-info">
            <strong>${escapeHtml(role.name)}${state.bountyTargetId === 0 ? " 🔒" : ""}</strong>
            <small>${subText}</small>
          </div>
          ${role.type !== "passive" ? `<button class="btn btn-sm ${canUse ? "btn-gold" : "btn-outline"}" id="btn-use-skill" ${canUse ? "" : "disabled"}>Skill</button>` : ""}
        `;
        const btnSk = el("btn-use-skill");
        if (btnSk) btnSk.onclick = () => activateSkill(0);
        const rImg = el("role-info-img");
        if (rImg) rImg.onclick = () => showRoleInfo(role);
      }

      // Player card count & UNO indicator
      const myCnt = el("player-count-pill");
      if (myCnt) {
        myCnt.textContent = `Kartumu: ${me.hand.length} / ${state.mercyLimit}`;
        myCnt.className = "hud-pill " + (me.hand.length >= state.mercyLimit - 5 ? "danger" : (me.hand.length === 1 ? "gold" : ""));
      }

      // Turn label
      const turnLbl = el("turn-indicator");
      if (turnLbl) {
        const cur = state.players[state.turnIndex];
        turnLbl.textContent = state.turnIndex === 0 ? "GILIRANMU!" : `Giliran ${cur?.name || ""}`;
        turnLbl.style.color = state.turnIndex === 0 ? "var(--gold-bright)" : "var(--muted)";
      }

      // Player Hand Fan
      const handEl = el("player-hand");
      if (handEl) {
        const n = me.hand.length;
        updateHandLayout(n, handEl);
        handEl.innerHTML = "";
        me.hand.forEach((c, i) => {
          const playable = state.turnIndex === 0 && !state.busy && !state.gameOver &&
            canPlayCard(c, state.topCard, state.activeColor, state.pendingDraw, state.pendingMinValue, state.hackerFreeTurn);
          const wrap = document.createElement("div");
          const tilt = n <= 10 ? (i - (n - 1) / 2) * 2.2 : (i - (n - 1) / 2) * 0.9;
          wrap.className = "uno-card " + (state.hackerFreeTurn && state.turnIndex === 0 ? "hacker-mode" : (playable ? "playable" : "dimmed"));
          wrap.style.transform = `rotate(${tilt}deg)`;
          wrap.style.zIndex = i + 1;
          wrap.title = cardLabel(c) + (c.origin === "gimmick" ? " (Dari gimmick musuh)" : "");
          wrap.innerHTML = `<img src="${c.img}" alt="${cardLabel(c)}">${c.origin === "gimmick" ? '<span class="origin-badge">G</span>' : ""}`;
          wrap.onclick = () => {
            if (state.turnIndex !== 0 || state.busy || state.gameOver) return;
            if (!playable) {
              UnoAudio.play("error");
              showToast(state.pendingDraw > 0 ? `Harus tumpuk +${state.pendingMinValue}+ atau tarik +${state.pendingDraw}!` : "Kartu tidak cocok warna/angka!", "danger");
              return;
            }
            playCard(0, c.uid);
          };
          handEl.appendChild(wrap);
        });
      }
    }

    function updateHandLayout(nOverride = null, handNode = null) {
      const handEl = handNode || el("player-hand");
      if (!handEl) return;
      const n = nOverride !== null ? nOverride : (state.players[0]?.hand?.length || 0);
      if (n <= 1) {
        handEl.style.setProperty("--overlap", "0px");
        return;
      }
      const vw = window.innerWidth;
      const cw = vw <= 600 ? 58 : vw <= 900 ? 66 : 84;
      const containerW = Math.max(240, handEl.clientWidth || vw - 36);
      const pad = vw <= 600 ? 24 : 36;
      const idealStep = (containerW - pad - cw) / (n - 1);
      const minStep = vw <= 600 ? 22 : 24;
      const maxStep = cw - 12;
      const step = Math.max(minStep, Math.min(maxStep, idealStep));
      handEl.style.setProperty("--overlap", Math.round(step - cw) + "px");
    }

    function showRoleInfo(role) {
      const m = el("role-info-modal");
      if (!m) return;
      el("ri-img").src = role.image;
      el("ri-name").textContent = role.name;
      el("ri-cd").textContent = `Cooldown: ${role.cdLabel}`;
      el("ri-desc").textContent = role.desc;
      m.classList.add("open");
    }

    /* ---------------- START MATCH ---------------- */
    async function start() {
      state.busy = true;
      state.gameOver = false;
      state.startedAt = Date.now();
      state.roundNumber = 1;
      state.turnStepsInRound = 0;
      state.pendingDraw = 0;
      state.pendingMinValue = 0;
      state.lastAttackerIdx = null;
      state.direction = 1;
      state.bountyTargetId = null;
      state.bountyOwnerId = null;
      state.hackerFreeTurn = false;
      state.skillsUsedByHuman = 0;
      state.snapshots = {};
      state.jokerCooldownMap = {};
      state.actionLog = [];

      initPlayers();
      state.drawPile = buildDeck();
      state.discardPile = [];

      // Pick a plain number starter card (1-6, 8-9) so Turn 1 never opens on a gimmick/swap/pass-all
      let starterIdx = state.drawPile.findIndex(c => c.color !== "wild" && /^[1-689]$/.test(String(c.value)));
      if (starterIdx === -1) starterIdx = state.drawPile.findIndex(c => c.color !== "wild" && !isDrawGimmick(c));
      if (starterIdx === -1) starterIdx = 0;
      const starter = state.drawPile.splice(starterIdx, 1)[0];
      state.discardPile.push(starter);
      state.topCard = starter;
      state.activeColor = starter.color === "wild" ? "red" : starter.color;

      renderAll();
      UnoAudio.play("shuffle");
      setLog("Membagikan kartu ke semua pemain...");

      // Animated sequential dealing (fast & crisp even for 24 cards!)
      const drawRect = el("draw-pile-btn")?.getBoundingClientRect();
      const visualRounds = Math.min(state.startCards, 6);
      for (let r = 0; r < state.startCards; r++) {
        for (const p of state.players) {
          const c = drawFromDeck("start");
          p.hand.push(c);
          if (r < visualRounds) {
            UnoAudio.play("deal");
            flyCard("assets/cards/back.png", drawRect, getSeatRect(p.id), 220);
          }
        }
        if (r < visualRounds) {
          renderAll();
          await sleep(60);
        }
      }

      // Snap initial rewind snapshot for everyone
      state.players.forEach(p => { state.snapshots[p.id] = cloneStateForRewind(state); });
      state.turnIndex = 0;
      setLog(`Permainan dimulai! Kartu meja: ${cardLabel(state.topCard)}.`);
      state.busy = false;
      renderAll();
      showCallout(state.isRoleMode ? "UNO ROLE DIMULAI!" : "UNO NO MERCY DIMULAI!", `Kartu awal: ${state.startCards} • Limit kalah: ${state.mercyLimit}`, 1700);
      startTurnTimer();
    }

    // Bind static controls
    const drawBtn = el("draw-pile-btn");
    if (drawBtn) drawBtn.onclick = () => humanDrawAction(false);

    const sortBtn = el("btn-sort-hand");
    if (sortBtn) sortBtn.onclick = () => {
      const order = { red: 0, yellow: 1, green: 2, blue: 3, wild: 4 };
      state.players[0].hand.sort((a, b) => (order[a.color] - order[b.color]) || String(a.value).localeCompare(String(b.value)));
      UnoAudio.play("click");
      renderAll();
    };

    const logBtn = el("btn-open-log");
    const logModal = el("log-modal");
    const logClose = el("log-close");
    if (logBtn && logModal) {
      logBtn.onclick = () => {
        renderLogModal();
        logModal.classList.add("open");
      };
    }
    if (logClose && logModal) {
      logClose.onclick = () => logModal.classList.remove("open");
    }
    if (logModal) {
      logModal.addEventListener("click", (e) => {
        if (e.target === logModal) logModal.classList.remove("open");
      });
    }

    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (logModal?.classList.contains("open")) { logModal.classList.remove("open"); return; }
      const riModal = el("role-info-modal");
      if (riModal?.classList.contains("open")) { riModal.classList.remove("open"); return; }
      const rsModal = el("role-switch-modal");
      if (rsModal?.classList.contains("open")) { rsModal.classList.remove("open"); return; }
      const chModal = el("choice-modal");
      const chCancel = el("choice-cancel");
      if (chModal?.classList.contains("open") && chCancel && chCancel.style.display !== "none") {
        chCancel.click();
      }
    });

    let resizeTimer = null;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (!state.gameOver) updateHandLayout();
      }, 120);
    });

    return { start, state, showRoleInfo };
  }

  window.UnoEngine = { createGame, showToast, showCallout };
})();
