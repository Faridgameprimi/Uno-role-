/* =========================================================
 * UNO Role (By Mrfarid) - Core Tabletop Game Engine
 * Supports both UNO No Mercy & UNO Role (15 Roles)
 * ========================================================= */
(function () {
  const { COLORS, COLOR_LABELS, GHOUST_OPTIONS, buildDeck, drawValueOf, isDrawGimmick, canPlayCard, cardLabel, makeCard, shuffle } = window.UnoDeck;
  const { getRole, randomRole } = window.UnoRoles;
  const AI = window.UnoBotAI;

  const BOT_PROFILES = [
    { name: "Bot Kuro", avatar: "♠" },
    { name: "Bot Sena", avatar: "♥" },
    { name: "Bot Vex", avatar: "♦" }
  ];

  const DIFF_LABELS = {
    easy: "Easy", normal: "Normal", hard: "Hard",
    super_hard: "Super Hard", impossible: "Impossible"
  };

  function el(id) { return document.getElementById(id); }

  function cloneStateForRewind(state) {
    return {
      players: state.players.map(p => ({
        id: p.id,
        hand: p.hand.map(c => ({ ...c })),
        eliminated: p.eliminated,
        shieldActive: p.shieldActive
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

  function pickWeakestCardIndexForGhoust(hand) {
    if (!hand.length) return -1;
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
    const nonWild = candidates.filter(x => !x.isWild);
    const pool = nonWild.length ? nonWild : candidates;
    pool.sort((a, b) =>
      (a.strength - b.strength) ||
      (a.colorCount - b.colorCount) ||
      (b.numVal - a.numVal)
    );
    return pool[0].idx;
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

  function getSeatRect(playerId, localIndex = 0) {
    if (playerId === localIndex) {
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
    let settings = UnoStorage.getSettings();
    const user = UnoStorage.getCurrentUser();
    const isRoleMode = mode === "uno_role";
    const mpHandoff = UnoStorage.getMpHandoff();
    const requestedRoomCode = new URLSearchParams(location.search).get('room');
    const isMultiplayer = !!(requestedRoomCode && mpHandoff && String(mpHandoff.roomCode || '').toUpperCase() === requestedRoomCode.toUpperCase());
    if (isMultiplayer) settings = Object.assign({}, settings, mpHandoff.settings);
    const localClientId = UnoStorage.getClientId();
    const mpRoster = isMultiplayer && Array.isArray(mpHandoff.players)
      ? [...mpHandoff.players].sort((a, b) => (a.seat_index ?? 0) - (b.seat_index ?? 0)) : [];
    const detectedLocalIndex = mpRoster.findIndex(p => p.client_id === localClientId);
    const localPlayerIndex = detectedLocalIndex >= 0 ? detectedLocalIndex : 0;
    const mpIsHost = !!(isMultiplayer && (mpHandoff.hostClientId || mpHandoff.host_client_id) === localClientId);

    const state = {
      mode,
      isRoleMode,
      difficulty: settings.difficulty || "normal",
      startCards: Number(settings.startCards) || 7,
      mercyLimit: Number(settings.mercyLimit) || 25,
      turnTimerMax: Number(settings.turnTimer || settings.turnSeconds) || 20,
      skillTimerMax: Number(settings.skillTimer) || 15,
      botCount: Math.max(1, Math.min(3, Number(settings.botCount) || 3)),
      drawUntilPlayable: settings.drawUntilPlayable !== false,
      isMultiplayer,
      multiplayerRole: isMultiplayer ? (mpIsHost ? 'host' : 'client') : 'solo',
      localPlayerIndex,
      roomCode: isMultiplayer ? requestedRoomCode.toUpperCase() : null,
      mpHostClientId: isMultiplayer ? (mpHandoff.hostClientId || mpHandoff.host_client_id || null) : null,
      mpHandoff: isMultiplayer ? mpHandoff : null,
      mpSend: null,
      mpRequestChoice: null,
      mpResolveChoice: null,
      mpLastSeq: 0,
      mpPrivateHand: null,
      mpGameOverShown: false,
      mpResultRecorded: false,
      mpActionCounter: 0,
      mpPendingActionId: null,
      mpPendingActionTimer: null,
      promptPlayerIdx: null,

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
      winnerIds: [],
      spectating: false,
      startedAt: Date.now(),
      skillsUsedByHuman: 0,
      snapshots: {},
      jokerCooldownMap: {},
      lastLog: "Bersiap membagikan kartu...",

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
          if (!this.players[idx].eliminated && !this.players[idx].finished) return idx;
        }
        return fromIdx;
      }
    };

    function activePlayers() {
      return state.players.filter(p => !p.eliminated && !p.finished);
    }

    function setLog(txt) {
      state.lastLog = txt;
      const node = el("last-log");
      if (node) node.textContent = txt;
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
          setLog("Deck habis. Discard pile dikocok ulang.");
        }
      }
      const c = state.drawPile.pop();
      c.origin = origin;
      return c;
    }

    function initPlayers() {
      state.players = [];
      if (state.isMultiplayer) {
        const usedRoles = [];
        mpRoster.forEach((rp, idx) => {
          let roleId = isRoleMode ? (rp.role_id || 'hacker') : null;
          const role = roleId ? getRole(roleId) : null;
          // Ghoust is only offered by the lobby selector to profiles that unlocked it.
          // room_players has no unlock column, so preserve a valid selected Ghoust role.
          const ghoustUnlocked = !!(rp.ghoust_unlocked || (rp.wins || 0) > 0 || rp.ghoustUnlocked || roleId === 'ghoust');
          if (role?.requiresWin && !ghoustUnlocked) roleId = 'hacker';
          if (roleId && usedRoles.includes(roleId)) {
            roleId = isRoleMode ? randomRole(usedRoles).id : null;
          }
          if (roleId) usedRoles.push(roleId);
          state.players.push({
            id: idx,
            name: rp.display_name || 'Pemain',
            avatar: rp.avatar || 'role:hacker',
            isBot: false,
            clientId: rp.client_id || null,
            userId: rp.user_id || null,
            seatIndex: rp.seat_index ?? idx,
            roleId,
            roleCooldown: 0,
            shieldActive: false,
            eliminated: false,
            andikoCopied: false,
            ghoustUnlocked,
            hand: []
          });
        });
        const maxPlayers = Math.max(state.players.length, Number(state.mpHandoff?.maxPlayers) || Number(settings.botCount) + 1);
        const fillBots = !!(state.mpHandoff?.fillBots ?? state.mpHandoff?.settings?.fillBots);
        while (fillBots && state.players.length < maxPlayers && state.players.length < 4) {
          const idx = state.players.length;
          const bp = BOT_PROFILES[(idx - mpRoster.length) % BOT_PROFILES.length] || { name: `Bot ${idx}`, avatar: '♣' };
          const bRole = isRoleMode ? randomRole(usedRoles).id : null;
          if (bRole) usedRoles.push(bRole);
          state.players.push({
            id: idx, name: bp.name, avatar: bp.avatar, isBot: true, clientId: null, userId: null,
            seatIndex: idx, roleId: bRole, roleCooldown: 0, shieldActive: false, eliminated: false,
            andikoCopied: false, ghoustUnlocked: ['hard', 'super_hard', 'impossible'].includes(state.difficulty), hand: []
          });
        }
        state.localPlayerIndex = Math.max(0, state.players.findIndex(p => p.clientId === localClientId));
        return;
      }
      const savedRole = isRoleMode ? (settings.selectedRole === "random" ? randomRole([]) : getRole(settings.selectedRole || "hacker")) : null;
      const humanRoleId = isRoleMode
        ? (savedRole.requiresWin && !UnoStorage.hasWonEver() ? "hacker" : savedRole.id)
        : null;
      state.players.push({
        id: 0,
        name: user.displayName || "Kamu",
        avatar: user.avatar || "★",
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
        const bp = BOT_PROFILES[i] || { name: "Bot " + (i + 1), avatar: "♣" };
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
        const circ = 2 * Math.PI * Number(fg.getAttribute("r") || 14);
        const pct = Math.max(0, state.turnLeft / state.turnTimerMax);
        fg.setAttribute("stroke-dasharray", circ.toFixed(1));
        fg.setAttribute("stroke-dashoffset", (circ * (1 - pct)).toFixed(1));
        fg.style.stroke = state.turnLeft <= 5 ? "#f08a82" : state.turnLeft <= 10 ? "#e0ac23" : "#f2eee8";
      }
      if (box) box.classList.toggle("urgent", state.turnLeft <= 5 && state.turnLeft > 0);
    }

    function startTurnTimer() {
      stopTurnTimer();
      state.turnLeft = state.turnTimerMax;
      updateTurnTimerUI();
      state.turnInterval = setInterval(() => {
        const active = state.players[state.turnIndex];
        if (state.gameOver || state.busy || state.pendingSkillResolver || (state.multiplayerRole === 'client') || (active && active.isBot)) return;
        state.turnLeft -= 1;
        updateTurnTimerUI();
        if (state.turnLeft <= 5 && state.turnLeft > 2) UnoAudio.play("tick");
        if (state.turnLeft <= 2 && state.turnLeft > 0) UnoAudio.play("urgent");
        if (state.multiplayerRole === 'host') publishMultiplayerState();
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
      if (state.busy || state.gameOver) return;
      const activeIndex = state.turnIndex;
      const me = state.players[activeIndex];
      if (!me || me.isBot) return;
      showToast("Waktu habis. Aksi otomatis dijalankan.", "danger");
      const legal = me.hand.filter(c =>
        canPlayCard(c, state.topCard, state.activeColor, state.pendingDraw, state.pendingMinValue, state.hackerFreeTurn)
      );
      if (legal.length) {
        const chosen = legal[0];
        const autoColor = chosen.color === "wild" ? AI.pickMostFrequentColor(me.hand) : chosen.color;
        const target = String(chosen.value) === '7' ? AI.pickTarget(me, state, state.difficulty, false)?.id : null;
        await playCard(activeIndex, chosen.uid, autoColor, true, { targetId: target });
      } else {
        state.busy = true;
        await performDrawFor(activeIndex);
        state.busy = false;
        renderAll();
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
          showToast("Timer skill habis", "danger");
          finish(typeof onTimeoutValue === "function" ? onTimeoutValue() : onTimeoutValue);
        });
      });
    }

    function promptColor(title = "Pilih Warna", includeWild = false, allowNull = false) {
      const ownerIdx = state.promptPlayerIdx ?? state.localPlayerIndex;
      if (state.multiplayerRole === 'host' && ownerIdx !== state.localPlayerIndex && state.mpRequestChoice) {
        return state.mpRequestChoice(ownerIdx, { type: 'color', title, includeWild, allowNull });
      }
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
        onTimeoutValue: allowNull ? null : AI.pickMostFrequentColor((state.players[ownerIdx] || state.players[0]).hand)
      });
    }

    function promptTarget(title, desc, filterFn = null, allowNull = true) {
      const ownerIdx = state.promptPlayerIdx ?? state.localPlayerIndex;
      const list = state.players.filter(p => !p.eliminated && p.id !== ownerIdx && (!filterFn || filterFn(p)));
      if (state.multiplayerRole === 'host' && ownerIdx !== state.localPlayerIndex && state.mpRequestChoice) {
        return state.mpRequestChoice(ownerIdx, { type: 'target', title, desc, allowNull, targets: list.map(p => ({ id: p.id, name: p.name, roleId: p.roleId, handCount: p.hand.length })) });
      }
      if (!list.length) return Promise.resolve(null);
      return openChoiceModal({
        title, desc,
        bodyHTML: `<div class="target-list">${list.map(p => {
          const rTag = state.isRoleMode && p.roleId ? ` • ${getRole(p.roleId).name}` : "";
          return `<button class="target-btn" data-pid="${p.id}">
            <span>${window.UnoRank.renderAvatarInner(p.avatar, p.name)} ${window.UnoRank.escapeHtml(p.name)}${window.UnoRank.escapeHtml(rTag)}</span>
            <span style="color:var(--brass-bright)">${p.hand.length} Kartu</span>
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
      const ownerIdx = state.promptPlayerIdx ?? state.localPlayerIndex;
      if (state.multiplayerRole === 'host' && ownerIdx !== state.localPlayerIndex && state.mpRequestChoice) {
        return state.mpRequestChoice(ownerIdx, { type: 'shield', title: 'Aktifkan Shield?', desc: `Kamu akan terkena ${attackDesc}. Pantulkan kembali ke penyerang?` });
      }
      return openChoiceModal({
        title: "Aktifkan Shield?",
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
      const ownerIdx = state.promptPlayerIdx ?? state.localPlayerIndex;
      if (state.multiplayerRole === 'host' && ownerIdx !== state.localPlayerIndex && state.mpRequestChoice) {
        return state.mpRequestChoice(ownerIdx, { type: 'ghoust', title: 'Ghoust — Pilih Kartu Gimmick', options: GHOUST_OPTIONS });
      }
      return openChoiceModal({
        title: "Ghoust — Kontrol Kartu Gimmick",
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

    function showSpectatorMode(result = 'out') {
      if (state.spectating) return;
      state.spectating = true;
      let banner = document.getElementById('uno-spectator-banner');
      if (!banner) {
        banner = document.createElement('div'); banner.id = 'uno-spectator-banner';
        banner.className = 'spectator-banner';
        document.body.appendChild(banner);
      }
      banner.innerHTML = `<span>${result === 'win' ? 'Kamu sudah menang. Sekarang kamu boleh menonton pemain yang masih bertanding.' : 'Kamu sudah keluar dari permainan. Sekarang kamu boleh menonton pemain yang masih bertanding.'}</span><button type="button" class="btn btn-brass btn-sm">Keluar</button>`;
      banner.querySelector('button').onclick = async () => {
        try { if (state.roomCode && window.UnoBackend?.leaveRoom) await window.UnoBackend.leaveRoom(state.roomCode); } catch (_) {}
        location.href = 'index.html';
      };
    }

    function markPlayerFinished(player, reason) {
      if (!player || player.eliminated || player.finished) return false;
      player.finished = true; player.eliminated = true;
      state.winnerIds = Array.isArray(state.winnerIds) ? state.winnerIds : [];
      if (!state.winnerIds.includes(player.id)) state.winnerIds.push(player.id);
      player.finishPlace = state.winnerIds.length;
      if (player.id === state.localPlayerIndex) showSpectatorMode('win');
      setLog(`${player.name} berhasil menang dan sekarang menjadi penonton. ${reason || ''}`);
      return true;
    }

    /* ---------------- CHECK WIN / MERCY / PHAMTOM / JOKER ---------------- */
    function checkGlobalConditions() {
      if (state.gameOver) return true;

      // Knockout players become spectators; the remaining players continue.
      for (const p of state.players) {
        if (!p.eliminated && !p.finished && p.hand.length >= state.mercyLimit) {
          p.eliminated = true;
          if (state.bountyTargetId === p.id || state.bountyOwnerId === p.id) { state.bountyTargetId = null; state.bountyOwnerId = null; }
          state.drawPile.unshift(...p.hand.map(c => ({ ...c, origin: "deck" })));
          p.hand = [];
          setLog(`${p.name} KNOCKOUT. Mencapai batas ${state.mercyLimit} kartu`);
          if (p.id === state.localPlayerIndex) showSpectatorMode('out');
        }
      }

      let alive = activePlayers();
      if (alive.length <= 1) {
        const last = alive[0] || null;
        const priorWinner = state.players.find(p => p.finished);
        finishGame(priorWinner || last, alive.length ? "Pemain terakhir bertahan setelah semua pemain lain gugur." : "Semua pemain telah menyelesaikan permainan.");
        return true;
      }

      // Passive Phamtom and empty-hand wins are recorded independently.
      if (state.isRoleMode) {
        for (const p of [...alive]) {
          if (p.roleId === "phamtom" && p.hand.length === 10) {
            showCallout(`PHAMTOM WIN`, `${p.name} punya tepat 10 kartu`, 2000);
            markPlayerFinished(p, 'Passive Phamtom.');
          }
        }
      }
      for (const p of [...activePlayers()]) {
        if (p.hand.length === 0) markPlayerFinished(p, 'Berhasil menghabiskan semua kartu.');
      }
      alive = activePlayers();
      if (alive.length <= 1) {
        finishGame(state.players.find(p => p.finished) || alive[0] || null, "Semua pemenang telah ditentukan.");
        return true;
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
            flyCard("assets/cards/back.png", getSeatRect(joker.id, state.localPlayerIndex), getSeatRect(victim.id, state.localPlayerIndex), 450);
            flyCard("assets/cards/back.png", getSeatRect(victim.id, state.localPlayerIndex), getSeatRect(joker.id, state.localPlayerIndex), 450);
            setLog(`JOKER! ${joker.name} menukar tangan dengan ${victim.name} yang sisa 1 kartu`);
            showCallout("JOKER SWAP", `${joker.name} ⇄ ${victim.name}`, 1800);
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
      // Persist a terminal room status so stale room_players memberships can
      // be safely released when this account creates/joins its next room.
      if (state.multiplayerRole === 'host' && state.roomCode && window.UnoBackend?.updateRoomStatus) {
        window.UnoBackend.updateRoomStatus(state.roomCode, 'finished').catch(err => {
          console.warn('Gagal menandai room selesai:', err);
        });
      }
      stopTurnTimer();
      stopSkillTimer();
      clearTimeout(state.botTimeout);
      UnoAudio.setFastMode(false);

      const human = state.players[state.localPlayerIndex] || state.players[0];
      const won = (state.winnerIds || []).includes(state.localPlayerIndex) || !!(winner && winner.id === state.localPlayerIndex);
      state.winnerId = winner ? winner.id : null;
      state.winnerIds = Array.isArray(state.winnerIds) ? state.winnerIds : [];
      if (winner && !state.winnerIds.includes(winner.id)) state.winnerIds.push(winner.id);
      state.gameOverReason = reason;
      const durationSec = Math.max(1, Math.round((Date.now() - state.startedAt) / 1000));

      UnoAudio.play(won ? "win" : "lose");
      if (won) launchConfetti(4800);

      const hasRoomParam = new URLSearchParams(location.search).has('room');
      const handoff = hasRoomParam ? UnoStorage.getMpHandoff() : null;
      const matchType = handoff ? (handoff.isRanked ? "pvp_ranked" : "pvp_casual") : "solo";
      const placement = [...state.players].sort((a, b) => {
        if (winner && a.id === winner.id) return -1;
        if (winner && b.id === winner.id) return 1;
        if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
        return a.hand.length - b.hand.length;
      }).findIndex(p => p.id === state.localPlayerIndex) + 1;
      const oppElos = handoff && Array.isArray(handoff.players)
        ? handoff.players.filter(p => p.client_id !== UnoStorage.getClientId()).map(p => p.elo || 1000)
        : [];
      const saved = UnoStorage.getCurrentUser ? UnoStorage.getCurrentUser() : UnoStorage.getLocalProfile();
      if (window.UnoBackend && typeof window.UnoBackend.recordMatchResult === "function") {
        window.UnoBackend.recordMatchResult({
          mode: state.mode,
          matchType,
          difficulty: state.difficulty,
          roleId: human.roleId,
          roomCode: handoff ? handoff.roomCode : null,
          placement,
          playerCount: state.players.length,
          won,
          knockedOut: humanKnockedOut || (!!human.eliminated && !human.finished),
          cardsLeft: human.hand.length,
          durationSec,
          skillsUsed: state.skillsUsedByHuman,
          opponentElos: oppElos,
          reason
        }).then(res => {
          const statsBox = el("go-stats");
          if (statsBox && res && res.profile) {
            const prof = res.profile;
            const eloVal = matchType === "pvp_ranked" ? prof.elo : prof.solo_elo;
            const eloTag = matchType === "pvp_ranked" ? "PvP Elo" : (matchType === "pvp_casual" ? "Casual" : "Solo Elo");
            const dSign = (res.elo_delta || 0) >= 0 ? "+" : "";
            const tier = window.UnoRank ? window.UnoRank.getTier(eloVal) : { name: "Bronze", color: "#DFA84B" };
            const lvBadge = res.leveled_up ? ` • NAIK LV ${res.new_level}` : "";
            const oldBar = statsBox.parentNode.querySelector('.elo-result-bar'); if (oldBar) oldBar.remove();
            const elBar = document.createElement("div");
            elBar.className = 'elo-result-bar';
            elBar.innerHTML = `<strong style="color:${tier.color}">${tier.name}</strong> · ${eloTag} ${eloVal} (${matchType === "pvp_casual" ? "±0" : dSign + (res.elo_delta || 0)}) · <span style="color:var(--brass-bright)">+${res.xp_gained || 0} XP</span>${lvBadge}`;
            statsBox.after(elBar);
            const winsNode = statsBox.querySelector('.stat-row:last-child strong');
            if (winsNode && res.profile.wins !== undefined) winsNode.textContent = String(res.profile.wins);
          }
        }).catch(() => {});
      }

      const unlockedGhoustNow = won && human.ghoustUnlocked === false;
      renderAll();

      const ov = el("gameover-modal");
      if (!ov) return;
      el("go-title").textContent = won ? "KAMU MENANG" : (humanKnockedOut ? "MERCY KNOCKOUT" : (state.isMultiplayer ? "MATCH SELESAI" : "KAMU KALAH"));
      el("go-title").style.color = won ? "var(--brass-bright)" : "#ff7e88";
      el("go-sub").textContent = reason + (unlockedGhoustNow ? " • Role GHOUST kini TERBUKA! " : "");

      const rankRows = [...state.players].sort((a, b) => {
        const aWon = (state.winnerIds || []).includes(a.id) || (winner && a.id === winner.id);
        const bWon = (state.winnerIds || []).includes(b.id) || (winner && b.id === winner.id);
        if (aWon !== bWon) return aWon ? -1 : 1;
        if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
        return a.hand.length - b.hand.length;
      }).map((p, i) => `<tr>
        <td>#${i + 1}</td>
        <td>${window.UnoRank.renderAvatarInner(p.avatar, p.name)} ${window.UnoRank.escapeHtml(p.name)}</td>
        <td>${state.isRoleMode && p.roleId ? getRole(p.roleId).name : "-"}</td>
        <td>${(state.winnerIds || []).includes(p.id) || (winner && p.id === winner.id) ? '<span class="badge-win">MENANG</span>' : (p.eliminated ? '<span class="badge-lose">KO</span>' : p.hand.length + ' kartu')}</td>
      </tr>`).join("");

      el("go-stats").innerHTML = `
        <div class="stat-box stat-row"><strong>${durationSec}s</strong><span>Durasi</span></div>
        <div class="stat-box stat-row"><strong>${state.roundNumber}</strong><span>Pusingan</span></div>
        <div class="stat-box stat-row"><strong>${human.hand.length}</strong><span>Sisa Kartu</span></div>
        <div class="stat-box stat-row"><strong>${Number(saved?.wins || saved?.stats?.wins || 0)}</strong><span>Total Menang</span></div>
      `;
      el("go-ranks").innerHTML = `<table><tbody>${rankRows}</tbody></table>`;
      ov.classList.add("open");
    }

    /* ---------------- PENALTY RESOLUTION (With Bounty + Shield!) ---------------- */
    async function tryShieldReflect(victimIdx, attackerIdx, attackDesc, highThreat = false) {
      if (!state.isRoleMode || attackerIdx === null || attackerIdx === undefined || attackerIdx === victimIdx) {
        return false;
      }
      const victim = state.players[victimIdx];
      const atk = state.players[attackerIdx];
      if (!victim || !atk) return false;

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
          const prevPromptOwner = state.promptPlayerIdx;
          state.promptPlayerIdx = victimIdx;
          const ans = await promptShieldReaction(attackDesc);
          state.promptPlayerIdx = prevPromptOwner;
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
          setLog(`BOUNTY. Efek +${count} dialihkan ke ${bp.name}`);
          showCallout("BOUNTY REDIRECT", `+${count} dialihkan ke ${bp.name}`, 1500);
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
        setLog(`SHIELD! ${victim.name} memantulkan +${count} kembali ke ${atk.name}`);
        showCallout("SHIELD REFLECT", `+${count} memantul ke ${atk.name}`, 1700);
        victimIdx = attackerIdx;
        victim = atk;
      }

      // Draw cards with animation
      const drawRect = el("draw-pile-btn")?.getBoundingClientRect();
      const seatRect = getSeatRect(victim.id, state.localPlayerIndex);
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
      setLog(`${victim.name} mengambil +${count} kartu dari ${label}`);
      renderAll();
    }

    async function resolveColorRoulette(victimIdx, targetColor, attackerIdx) {
      let idx = victimIdx;
      // Bounty redirect
      if (state.isRoleMode && state.bountyTargetId !== null && state.bountyTargetId !== idx) {
        const bp = state.players.find(p => p.id === state.bountyTargetId && !p.eliminated);
        if (bp) {
          idx = bp.id;
          setLog(`BOUNTY. Color Roulette dialihkan ke ${bp.name}`);
          showCallout("BOUNTY REDIRECT", `Color Roulette dialihkan ke ${bp.name}`, 1500);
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
        setLog(`SHIELD! ${prevVictim.name} memantulkan Color Roulette kembali ke ${atk.name}`);
        showCallout("SHIELD REFLECT", `Color Roulette memantul ke ${atk.name}`, 1700);
        idx = attackerIdx;
        victim = atk;
      }

      let pulled = 0;
      const drawRect = el("draw-pile-btn")?.getBoundingClientRect();
      const seatRect = getSeatRect(victim.id, state.localPlayerIndex);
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
      setLog(`Color Roulette (${COLOR_LABELS[targetColor]}): ${victim.name} tarik ${pulled} kartu`);
      showCallout(`ROULETTE: ${COLOR_LABELS[targetColor].toUpperCase()}`, `${victim.name} tarik ${pulled} kartu`, 1700);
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
      let didNewRound = false;
      while (state.turnStepsInRound >= aliveCount) {
        state.turnStepsInRound -= aliveCount;
        state.roundNumber += 1;
        didNewRound = true;
      }
      if (didNewRound && !state.gameOver) {
        const sCfg = UnoStorage.getSettings();
        if (sCfg.autoSortEveryRound !== false) {
          state.players.forEach(pl => {
            if (pl && !pl.eliminated && pl.hand && pl.hand.length > 1) {
              UnoDeck.sortHand(pl.hand);
            }
          });
          setTimeout(() => {
            const handEl = el("player-hand");
            if (handEl) {
              handEl.classList.remove("hand-sorted");
              void handEl.offsetWidth;
              handEl.classList.add("hand-sorted");
              Array.from(handEl.children).forEach((cardEl, i) => {
                cardEl.style.animationDelay = (Math.min(i, 12) * 28) + "ms";
              });
              setTimeout(() => handEl.classList.remove("hand-sorted"), 720);
            }
            UnoAudio.sfx("sort");
            showToast(`Pusingan ${state.roundNumber} — kartu dirapikan otomatis`, "info");
          }, 120);
        }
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
    async function playCard(playerIdx, cardUid, chosenColor = null, fromTimeout = false, autoParams = null) {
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
        state.busy = true; // lock input while color choice is pending
        if (!p.isBot) {
          stopTurnTimer();
          const prevPromptOwner = state.promptPlayerIdx;
          state.promptPlayerIdx = playerIdx;
          const col = await promptColor(card.value === "wild_roulette" ? "Roulette — Pilih Warna" : "Pilih Warna Wild", false, false);
          state.promptPlayerIdx = prevPromptOwner;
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
      await flyCard(card.img, getSeatRect(p.id, state.localPlayerIndex), discardRect, 340);

      state.discardPile.push(card);
      state.topCard = card;
      state.activeColor = card.color === "wild" ? (chosenColor || state.activeColor || "red") : card.color;
      UnoAudio.play(isDrawGimmick(card) ? "gimmick" : "place");

      if (p.hand.length === 1) {
        UnoAudio.play("uno");
        showCallout("UNO", `${p.name} tersisa 1 kartu`, 1300);
      }

      let extraSkips = 0;
      let keepTurn = false;

      if (isHackerBypass) {
        state.hackerFreeTurn = false;
        state.pendingDraw = 0;
        state.pendingMinValue = 0;
        state.lastAttackerIdx = null;
        setLog(`HACKER! ${p.name} letak ${cardLabel(card)} (gimmick nonaktif).`);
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
            showCallout(`+${dv}`, `Stack total: +${state.pendingDraw}`, 1200);
          }
          flashFX("flash-danger", dv >= 6);
          setLog(`${p.name} mainkan ${cardLabel(card)} (Stack: +${state.pendingDraw})`);
        } else if (card.value === "skip") {
          extraSkips = 1;
          setLog(`${p.name} mainkan ${cardLabel(card)} — giliran berikutnya dilewati`);
        } else if (card.value === "skip_all") {
          keepTurn = true;
          setLog(`${p.name} mainkan SKIP EVERYONE — main lagi`);
          showCallout("SKIP EVERYONE", `${p.name} dapat giliran lagi`, 1350);
        } else if (card.value === "reverse") {
          if (activePlayers().length === 2) {
            keepTurn = true;
            setLog(`⇄ ${p.name} Reverse (2 pemain = main lagi!)`);
          } else {
            state.direction *= -1;
            setLog(`⇄ ${p.name} membalik arah permainan`);
          }
        } else if (card.value === "discard_all") {
          const same = p.hand.filter(c => c.color === card.color);
          p.hand = p.hand.filter(c => c.color !== card.color);
          state.discardPile.push(...same);
          if (same.length > 0) flashFX("flash-fire");
          UnoAudio.play("burn");
          setLog(`${p.name} Discard All ${COLOR_LABELS[card.color]} (+${same.length} kartu dibuang)`);
          showCallout("DISCARD ALL", `${same.length + 1} kartu ${COLOR_LABELS[card.color]} dibuang`, 1450);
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
            setLog(`0 PASS ALL. Semua tangan berpindah searah permainan`);
            showCallout("0 • PASS ALL", "Semua kartu berpindah ke pemain sebelah", 1600);
          }
        } else if (card.value === "7") {
          // Swap hands with chosen player
          let targetId = autoParams?.targetId ?? null;
          if (targetId === null && !p.isBot) {
            if (fromTimeout) targetId = AI.pickTarget(p, state, state.difficulty, false)?.id ?? null;
            else {
              const prevPromptOwner = state.promptPlayerIdx;
              state.promptPlayerIdx = playerIdx;
              targetId = await promptTarget("7 • Swap Hands", "Pilih pemain untuk bertukar seluruh kartumu:", null, false);
              state.promptPlayerIdx = prevPromptOwner;
            }
          } else if (targetId === null) {
            const t = AI.pickTarget(p, state, state.difficulty, false);
            targetId = t ? t.id : null;
          }
          if (targetId !== null) {
            const tp = state.players.find(x => x.id === targetId && !x.eliminated);
            if (tp) {
              const tmp = p.hand; p.hand = tp.hand; tp.hand = tmp;
              flyCard("assets/cards/back.png", getSeatRect(p.id, state.localPlayerIndex), getSeatRect(tp.id, state.localPlayerIndex), 380);
              flyCard("assets/cards/back.png", getSeatRect(tp.id, state.localPlayerIndex), getSeatRect(p.id, state.localPlayerIndex), 380);
              UnoAudio.play("skill");
              setLog(`7 SWAP! ${p.name} bertukar tangan dengan ${tp.name}`);
              showCallout("7 • SWAP HANDS", `${p.name} ⇄ ${tp.name}`, 1550);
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
      renderAll();
      if (p.eliminated) {
        advanceTurn(0); // habis/KO di giliran sendiri: jangan menunggu pemain yang sudah keluar
      } else if (keepTurn) {
        if (p.isBot) scheduleBotTurn();
        else startTurnTimer();
      } else {
        advanceTurn(extraSkips);
      }
    }

    /* ---------------- DRAW ACTION ---------------- */
    async function humanDrawAction(fromTimeout = false) {
      if (state.busy || state.gameOver || state.turnIndex !== state.localPlayerIndex) return;
      state.busy = true;
      stopTurnTimer();
      await performDrawFor(state.localPlayerIndex);
      state.busy = false;
      renderAll();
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

      // Universal draw rule: take exactly one card, then the turn passes.
      // Shared by UNO Role, UNO No Mercy, solo/bot and multiplayer matches.
      const drawRect = el("draw-pile-btn")?.getBoundingClientRect();
      const seatRect = getSeatRect(p.id, state.localPlayerIndex);
      if (p.hand.length < state.mercyLimit) {
        const c = drawFromDeck("deck");
        p.hand.push(c);
        UnoAudio.play("draw");
        flyCard(p.isBot ? "assets/cards/back.png" : c.img, drawRect, seatRect, 240);
        await sleep(75);
      }
      setLog(`${p.name} mengambil 1 kartu dari deck. Giliran diteruskan.`);
      renderAll();
      if (checkGlobalConditions()) return;
      advanceTurn(0);
    }

    /* ---------------- ALL 15 ROLE SKILL EXECUTION ---------------- */
    async function activateSkill(playerIdx, autoParams = null) {
      if (!state.isRoleMode || state.busy || state.gameOver || playerIdx !== state.turnIndex) return;
      const p = state.players[playerIdx];
      if (!p.roleId) return;
      const role = getRole(p.roleId);

      if (role.type === "passive") {
        if (!p.isBot) showToast(`${role.name} adalah skill Passive (aktif otomatis)`, "info");
        return;
      }
      if (p.roleCooldown > 0) {
        if (!p.isBot) showToast(`${role.name} cooldown: sisa ${p.roleCooldown} pusingan.`, "danger");
        return;
      }
      if (role.id === "ghoust" && !p.ghoustUnlocked) {
        if (!p.isBot) showToast("Menang minimal 1 match dulu untuk membuka skill Ghoust", "danger");
        return;
      }

      const isHuman = !p.isBot;
      const previousPromptOwner = state.promptPlayerIdx;
      state.promptPlayerIdx = playerIdx;
      if (isHuman) stopTurnTimer();
      state.busy = true;
      let consumed = false;
      let endTurnNow = false;
      let skipNextTurn = false;

      if (role.isCustom) {
        switch (role.customEffect) {
          case 'draw_one': p.hand.push(drawFromDeck('deck')); showCallout('ROLE KUSTOM', `${p.name} mengambil 1 kartu.`, 1400); setLog(`${p.name} menggunakan ${role.name}: +1 kartu.`); consumed = true; break;
          case 'skip_next': showCallout('ROLE KUSTOM', 'Giliran lawan berikutnya dilewati.', 1400); setLog(`${p.name} menggunakan ${role.name}: skip lawan berikutnya.`); consumed = true; endTurnNow = true; skipNextTurn = true; break;
          case 'reverse': state.direction *= -1; showCallout('ROLE KUSTOM', 'Arah permainan dibalik.', 1400); setLog(`${p.name} menggunakan ${role.name}: reverse.`); consumed = true; break;
          case 'shield_once': p.shieldActive = true; showCallout('ROLE KUSTOM', 'Shield aktif untuk serangan berikutnya.', 1400); setLog(`${p.name} menggunakan ${role.name}: shield.`); consumed = true; break;
          default: if (isHuman) showToast('Role ini hanya deskriptif dan belum memiliki efek aktif.', 'info'); break;
        }
      } else switch (role.id) {
        case "hacker": {
          state.hackerFreeTurn = true;
          UnoAudio.play("hack");
          flashFX("flash-hack");
          showCallout("HACKER AKTIF", "Bebas letak kartu apa saja! (Gimmick nonaktif)", 1600);
          setLog(`${p.name} mengaktifkan HACKER bypass`);
          consumed = true;
          break;
        }
        case "shield": {
          p.shieldActive = true;
          UnoAudio.play("shield");
          flashFX("flash-shield");
          showCallout("SHIELD AKTIF", "Serangan gimmick berikutnya akan dipantulkan", 1600);
          setLog(`${p.name} memasang perisai SHIELD`);
          consumed = true;
          break;
        }
        case "nezam": {
          let col = autoParams?.color || (isHuman ? await promptColor("Nezam — Bakar 1 Warna", false, true) : AI.pickMostFrequentColor(p.hand));
          if (!col) break;
          const burned = p.hand.filter(c => c.color === col);
          if (!burned.length) {
            if (isHuman) showToast(`Tidak ada kartu warna ${COLOR_LABELS[col]} di tangan`, "danger");
            break;
          }
          p.hand = p.hand.filter(c => c.color !== col);
          state.discardPile.push(...burned);
          flashFX("flash-fire", true);
          UnoAudio.play("burn");
          showCallout("NEZAM INFERNO", `${burned.length} kartu ${COLOR_LABELS[col]} dibakar`, 1700);
          setLog(`${p.name} membakar ${burned.length} kartu ${COLOR_LABELS[col]}`);
          consumed = true;
          break;
        }
        case "mayor": {
          const gm = p.hand.filter(c => c.origin === "gimmick");
          if (!gm.length) {
            if (isHuman) showToast("Belum ada kartu berasal dari gimmick musuh ('G')", "danger");
            break;
          }
          p.hand = p.hand.filter(c => c.origin !== "gimmick");
          state.discardPile.push(...gm);
          flashFX("flash-shield");
          UnoAudio.play("burn");
          showCallout("MAYOR VAULT", `${gm.length} kartu gimmick musuh dibuang`, 1700);
          setLog(`${p.name} membuang ${gm.length} kartu akibat gimmick musuh`);
          consumed = true;
          break;
        }
        case "ghoust": {
          const choice = autoParams?.ghoustOpt || (isHuman ? await promptGhoustCard() : GHOUST_OPTIONS[Math.floor(Math.random() * 4)]);
          if (!choice) break;
          // Replace weakest non-wild card (fall back to weakest wild, or add forged card if hand empty)
          const rIdx = pickWeakestCardIndexForGhoust(p.hand);
          const replacedLabel = rIdx >= 0 ? cardLabel(p.hand[rIdx]) : null;
          const forged = makeCard(choice.color, choice.value, "deck");
          if (rIdx >= 0) p.hand[rIdx] = forged;
          else p.hand.push(forged);
          flashFX("flash-rewind", true);
          UnoAudio.play("hack");
          showCallout("GHOUST TROLL", `${p.name} mencetak ${choice.label}`, 1750);
          setLog(replacedLabel
            ? `${p.name} menggunakan GHOUST: ${replacedLabel} → ${choice.label}`
            : `${p.name} menggunakan GHOUST untuk mencetak ${choice.label}`);
          consumed = true;
          break;
        }
        case "spammer": {
          if (state.pendingDraw > 0) { if (isHuman) showToast('Spammer tidak boleh membatalkan stack +kartu.', 'danger'); break; }
          const targetColor = state.topCard?.color === "wild"
            ? state.activeColor
            : state.activeColor;
          if (!targetColor) break;
          const pack = p.hand.filter(c => c.color === targetColor);
          if (!pack.length) {
            if (isHuman) showToast(`Tidak ada kartu ${COLOR_LABELS[targetColor]} untuk di-spam`, "danger");
            break;
          }
          p.hand = p.hand.filter(c => c.color !== targetColor);
          const last = pack[pack.length - 1];
          state.discardPile.push(...pack);
          state.topCard = last;
          state.activeColor = targetColor;
          state.pendingDraw = 0;
          state.pendingMinValue = 0;
          flashFX("flash-fire", true);
          UnoAudio.play("gimmick");
          showCallout("SPAMMER BLITZ", `${pack.length} kartu ${COLOR_LABELS[targetColor]} dilempar sekaligus`, 1700);
          setLog(`${p.name} spam ${pack.length} kartu ${COLOR_LABELS[targetColor]} (gimmick nonaktif)`);
          consumed = true;
          endTurnNow = true;
          break;
        }
        case "rewind": {
          const snap = state.snapshots[p.id];
          if (!snap) {
            if (isHuman) showToast("Belum ada snapshot pusingan sebelumnya", "danger");
            break;
          }
          snap.players.forEach(sp => {
            const target = state.players.find(x => x.id === sp.id);
            if (target && !target.finished) {
              target.hand = sp.hand.map(c => ({ ...c }));
              target.eliminated = sp.eliminated;
              target.shieldActive = sp.shieldActive;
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
          showCallout("REWIND", "Waktu diputar kembali ke pusingan sebelumnya", 1800);
          setLog(`${p.name} memutar balik waktu meja`);
          consumed = true;
          break;
        }
        case "andiko": {
          const targetId = autoParams?.targetId ?? (isHuman ? await promptTarget("Andiko — Copy Role", "Pilih pemain yang ingin disalin role-nya:") : AI.pickTarget(p, state, state.difficulty, false)?.id);
          if (targetId === null || targetId === undefined) break;
          const tp = state.players.find(x => x.id === targetId && x.roleId && x.id !== p.id && x.roleId !== 'andiko');
          if (!tp) { if (isHuman) showToast('Andiko tidak boleh menyalin sesama Andiko atau dirinya sendiri.', 'danger'); break; }
          p.roleId = tp.roleId;
          p.andikoCopied = true;
          p.ghoustUnlocked = p.ghoustUnlocked || tp.ghoustUnlocked;
          p.roleCooldown = 0;
          UnoAudio.play("skill");
          flashFX("flash-shield");
          showCallout("ANDIKO COPY", `${p.name} menyalin role ${getRole(tp.roleId).name}`, 1800);
          setLog(`${p.name} (Andiko) berubah menjadi ${getRole(tp.roleId).name}`);
          if (isHuman) state.skillsUsedByHuman++;
          consumed = false; // Don't apply old cooldown; now owns new role!
          break;
        }
        case "whitejack":
        case "blackjack":
        case "purplejack": {
          const targetId = autoParams?.targetId ?? (isHuman ? await promptTarget(`${role.name} — Pilih Target`, "Pilih pemain yang akan ditebak kartunya:") : AI.pickTarget(p, state, state.difficulty, false)?.id);
          if (targetId === null || targetId === undefined) break;
          const tp = state.players.find(x => x.id === targetId && !x.eliminated);
          if (!tp) break;
          const guess = autoParams?.color || (isHuman ? await promptColor(`${role.name} — Teka Warna di Tangan ${tp.name}`, true, true) : AI.pickGuessColor(tp, state, state.difficulty));
          if (!guess) break;
          const hit = tp.hand.some(c => c.color === guess);
          UnoAudio.play(hit ? "skill" : "error");
          if (role.id === "whitejack") {
            if (hit) {
              const drop = p.hand.splice(0, Math.min(4, p.hand.length));
              state.discardPile.push(...drop);
              showCallout("WHITEJACK BENAR", `${p.name} buang ${drop.length} kartu`, 1700);
              setLog(`${p.name} tebak BENAR (${COLOR_LABELS[guess]}) di ${tp.name}. Buang ${drop.length} kartu.`);
            } else {
              for (let i = 0; i < 4; i++) p.hand.push(drawFromDeck("gimmick"));
              showCallout("WHITEJACK SALAH", `${p.name} tambah 4 kartu`, 1700);
              setLog(`${p.name} tebak SALAH (${COLOR_LABELS[guess]}) di ${tp.name}! +4 kartu.`);
            }
          } else if (role.id === "blackjack") {
            if (hit) {
              await resolveDrawPenalty(tp.id, 4, p.id, "Blackjack (tebakan benar)");
              showCallout("BLACKJACK BENAR", `${tp.name} tambah 4 kartu`, 1700);
            } else {
              for (let i = 0; i < 4; i++) p.hand.push(drawFromDeck("gimmick"));
              showCallout("BLACKJACK SALAH", `${p.name} kena +4 kartu`, 1700);
              setLog(`${p.name} tebak SALAH di ${tp.name}! +4 kartu.`);
            }
          } else { // purplejack
            if (hit) {
              const give = p.hand.splice(0, Math.min(4, p.hand.length)).map(c => ({ ...c, origin: "gimmick" }));
              tp.hand.push(...give);
              showCallout("PURPLEJACK BENAR", `${p.name} beri ${give.length} kartu ke ${tp.name}`, 1700);
              setLog(`${p.name} tebak BENAR. Memberikan ${give.length} kartu ke ${tp.name}.`);
            } else {
              const take = tp.hand.splice(0, Math.min(4, tp.hand.length)).map(c => ({ ...c, origin: "gimmick" }));
              while (take.length < 4) take.push(drawFromDeck("gimmick"));
              p.hand.push(...take);
              showCallout("PURPLEJACK SALAH", `${p.name} terima 4 kartu dari ${tp.name}`, 1700);
              setLog(`${p.name} tebak SALAH. Mengambil 4 kartu dari ${tp.name}.`);
            }
          }
          consumed = true;
          break;
        }
        case "bounty": {
          const targetId = autoParams?.targetId ?? (isHuman ? await promptTarget("Bounty — Lock Player", "Semua gimmick tambah akan dialihkan ke target ini:") : AI.pickTarget(p, state, state.difficulty, false)?.id);
          if (targetId === null || targetId === undefined) break;
          const tp = state.players.find(x => x.id === targetId && !x.eliminated);
          if (!tp) break;
          state.bountyTargetId = tp.id;
          state.bountyOwnerId = p.id;
          UnoAudio.play("lock");
          showCallout("BOUNTY LOCKED", `${tp.name} terkunci. Semua +kartu dialihkan ke dia`, 1800);
          setLog(`${p.name} mengunci ${tp.name} dengan BOUNTY`);
          consumed = true;
          break;
        }
        case "time_assasin": {
          flashFX("flash-rewind", true);
          UnoAudio.play("rewind");
          for (const op of state.players) {
            if (op.eliminated || op.id === p.id) continue;
            state.drawPile.unshift(...op.hand.map(c => ({ ...c, origin: "deck" })));
            shuffle(state.drawPile);
            op.hand = [];
            for (let i = 0; i < state.startCards; i++) op.hand.push(drawFromDeck("start"));
          }
          showCallout("TIME ASSASIN", `Semua lawan di-reset ke ${state.startCards} kartu`, 2000);
          setLog(`${p.name} mereset kartu semua lawan ke ${state.startCards}`);
          consumed = true;
          break;
        }
      }

      if (consumed) {
        p.roleCooldown = role.cooldown;
        if (isHuman) state.skillsUsedByHuman++;
      }

      state.promptPlayerIdx = previousPromptOwner;
      renderAll();
      if (checkGlobalConditions()) { state.busy = false; return; }
      state.busy = false;
      renderAll();

      if (endTurnNow || p.eliminated) {
        advanceTurn(skipNextTurn ? 1 : 0);
      } else if (isHuman && (state.multiplayerRole === 'host' || playerIdx === state.localPlayerIndex)) {
        startTurnTimer();
      }
    }

    /* ---------------- BOT TURN CONTROLLER ---------------- */
    function scheduleBotTurn() {
      clearTimeout(state.botTimeout);
      if (state.gameOver) return;
      const bot = state.players[state.turnIndex];
      if (!bot || !bot.isBot || bot.eliminated || bot.finished) return;

      state.botTimeout = setTimeout(async () => {
        if (state.gameOver || state.players[state.turnIndex] !== bot || bot.eliminated || bot.finished) return;

        // Consider using role skill first
        if (state.isRoleMode && AI.shouldUseSkill(bot, state, state.difficulty)) {
          await activateSkill(bot.id);
          if (state.gameOver || state.players[state.turnIndex] !== bot || bot.eliminated) return;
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
    // Tulis DOM hanya kalau isinya berubah, supaya gambar tidak dibuat ulang tiap render.
    function setHTML(node, html) {
      if (!node || node._html === html) return false;
      node._html = html;
      const next = document.createElement("template");
      next.innerHTML = html;
      morph(node, next.content);
      return true;
    }

    // Ubah teks/atribut di elemen lama; ganti elemen hanya kalau strukturnya beda.
    function morph(from, to) {
      const a = Array.from(from.childNodes), b = Array.from(to.childNodes);
      if (a.length !== b.length) return from.replaceChildren(...b);
      a.forEach((x, i) => {
        const y = b[i];
        if (x.nodeName !== y.nodeName) return x.replaceWith(y);
        if (x.nodeType !== 1) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; return; }
        Array.from(x.attributes).forEach(at => { if (!y.hasAttribute(at.name)) x.removeAttribute(at.name); });
        Array.from(y.attributes).forEach(at => { if (x.getAttribute(at.name) !== at.value) x.setAttribute(at.name, at.value); });
        morph(x, y);
      });
    }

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
        setHTML(dp, recent.map((c, idx) => {
          const rot = idx === recent.length - 1 ? ((c.uid.charCodeAt(1) % 10) - 5) : ((idx - 1) * 9);
          return `<img src="${c.img}" alt="${cardLabel(c)}" style="transform: rotate(${rot}deg); z-index:${idx + 1}">`;
        }).join(""));
      }

      const stackB = el("stack-banner");
      if (stackB) {
        stackB.classList.toggle("show", state.pendingDraw > 0);
        stackB.textContent = `STACK +${state.pendingDraw}`;
      }

      const drawBtn = el("draw-pile-btn");
      if (drawBtn) drawBtn.disabled = state.busy || state.gameOver || state.turnIndex !== state.localPlayerIndex || state.multiplayerRole === 'client' && !state.players.length;

      // Render Bot Seats (top / left / right layout depending on botCount)
      const seatTop = el("seat-top");
      const seatLeft = el("seat-left");
      const seatRight = el("seat-right");

      const others = state.players.filter(p => p.id !== state.localPlayerIndex);
      const seatMap = others.length === 1 ? [seatTop] : others.length === 2 ? [seatLeft, seatRight] : [seatLeft, seatTop, seatRight];

      [seatTop, seatLeft, seatRight].forEach(s => { if (!seatMap.includes(s)) setHTML(s, ""); });
      others.forEach((b, i) => {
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
            <span>${getRole(b.roleId).name}</span>
          </div>` : "";

        const tags = [];
        if (b.eliminated) tags.push(b.finished ? `<span class="mini-tag shield">MENANG</span>` : `<span class="mini-tag out">KO</span>`);
        if (!b.eliminated && b.hand.length === 1) tags.push(`<span class="mini-tag uno">UNO</span>`);
        if (isLocked) tags.push(`<span class="mini-tag lock">LOCKED</span>`);
        if (b.shieldActive) tags.push(`<span class="mini-tag shield">SHIELD</span>`);

        const backCount = Math.min(b.hand.length, 6);
        const backs = Array.from({ length: backCount }, () => `<img class="mini-back" src="assets/cards/back.png" alt="">`).join("");

        setHTML(slot, `
          <div class="${cls}" id="bot-panel-${b.id}">
            <div class="bot-top">
              <div class="bot-avatar">${window.UnoRank.renderAvatarInner(b.avatar, b.name)}</div>
              <div class="bot-meta">
                <strong>${window.UnoRank.escapeHtml(b.name)}</strong>
                <small>${b.finished ? "Menang" : b.eliminated ? "Knockout" : (isTurn ? "Sedang berpikir..." : "Menunggu")}</small>
              </div>
              <div class="bot-count ${b.hand.length >= state.mercyLimit - 5 ? "danger" : ""}">${b.hand.length}</div>
            </div>
            <div class="mini-hand-stack">${backs}</div>
            ${roleHtml}
            ${tags.length ? `<div class="bot-status-tags">${tags.join("")}</div>` : ""}
          </div>
        `);
      });

      // Player Role Dock
      const me = state.players[state.localPlayerIndex] || state.players[0];
      const dock = el("role-dock");
      if (dock && state.isRoleMode && me.roleId) {
        const role = getRole(me.roleId);
        const lockedGhoust = role.id === "ghoust" && !me.ghoustUnlocked;
        const canUse = !state.busy && !state.gameOver && state.turnIndex === state.localPlayerIndex && role.type !== "passive" && me.roleCooldown === 0 && !lockedGhoust;
        let subText = role.type === "passive"
          ? (role.id === "phamtom" ? `Target 10 (${me.hand.length}/10)` : "Auto-Swap UNO 1")
          : (lockedGhoust ? "Menang 1x dulu" : (me.roleCooldown > 0 ? `Cooldown: ${me.roleCooldown}p` : (state.hackerFreeTurn ? "AKTIF: Bebas" : (me.shieldActive ? "SHIELD Siap" : "Siap dipakai"))));

        setHTML(dock, `
          <img src="${role.image}" alt="${role.name}" title="Lihat detail ${role.name}" id="role-info-img">
          <div class="rd-info">
            <strong>${role.name}${state.bountyTargetId === me.id ? " " : ""}</strong>
            <small>${subText}</small>
          </div>
          ${role.type !== "passive" ? `<button class="btn btn-sm ${canUse ? "btn-gold" : "btn-outline"}" id="btn-use-skill" ${canUse ? "" : "disabled"}>Skill</button>` : ""}
        `);
        const btnSk = el("btn-use-skill");
        if (btnSk) btnSk.onclick = () => requestSkill();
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
        turnLbl.textContent = state.turnIndex === state.localPlayerIndex ? "Giliranmu" : `Giliran ${cur?.name || ""}`;
        turnLbl.style.color = state.turnIndex === state.localPlayerIndex ? "var(--brass-bright)" : "var(--muted)";
      }

      el("player-hand")?.parentElement.classList.toggle("my-turn", state.turnIndex === state.localPlayerIndex && !state.gameOver);

      // Player Hand Fan
      const handEl = el("player-hand");
      if (handEl) {
        // Desktop mouse wheel: translate vertical wheel movement into
        // horizontal hand scrolling, without interfering with card clicks.
        if (!handEl.dataset.wheelScrollBound) {
          handEl.dataset.wheelScrollBound = "1";
          handEl.addEventListener("wheel", (event) => {
            const maxScroll = handEl.scrollWidth - handEl.clientWidth;
            if (maxScroll <= 2) return;
            const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
            if (!delta) return;
            event.preventDefault();
            handEl.scrollLeft += delta;
          }, { passive: false });
        }
        const n = me.hand.length;
        // Keep cards side-by-side: negative overlap caused later cards to cover
        // earlier hitboxes on touch screens, making some cards impossible to tap.
        handEl.style.setProperty("--hand-count", String(n));
        // Pakai ulang elemen kartu yang sudah ada (posisi scroll juga tidak lompat).
        const old = new Map(Array.from(handEl.children, node => [node.dataset.key, node]));
        const cards = me.hand.map(c => {
          const playable = state.turnIndex === state.localPlayerIndex && !state.busy && !state.gameOver &&
            canPlayCard(c, state.topCard, state.activeColor, state.pendingDraw, state.pendingMinValue, state.hackerFreeTurn);
          const key = `${c.uid}|${c.img}|${c.origin}`;
          let wrap = old.get(key);
          old.delete(key);
          if (!wrap) {
            wrap = document.createElement("div");
            wrap.dataset.key = key;
            wrap.innerHTML = `<img src="${c.img}" alt="${cardLabel(c)}">${c.origin === "gimmick" ? '<span class="origin-badge">G</span>' : ""}`;
          }
          wrap.className = "uno-card " + (state.hackerFreeTurn && state.turnIndex === state.localPlayerIndex ? "hacker-mode" : (playable ? "playable" : "dimmed"));
          wrap.title = cardLabel(c) + (c.origin === "gimmick" ? " (Dari gimmick musuh)" : "");
          wrap.onclick = () => {
            if (state.turnIndex !== state.localPlayerIndex || state.busy || state.gameOver) return;
            if (!playable) {
              UnoAudio.play("error");
              showToast(state.pendingDraw > 0 ? `Harus tumpuk +${state.pendingMinValue}+ atau tarik +${state.pendingDraw}` : "Kartu tidak cocok warna/angka", "danger");
              return;
            }
            requestPlayCard(c.uid);
          };
          return wrap;
        });
        if (cards.length !== handEl.children.length || cards.some((node, i) => node !== handEl.children[i])) handEl.replaceChildren(...cards);
      }
      if (state.multiplayerRole === 'host' && (!state.busy || state.gameOver)) publishMultiplayerState();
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

    function sendMultiplayerAction(action) {
      if (state.multiplayerRole === 'client' && typeof state.mpSend === 'function') {
        if (state.busy || state.gameOver) return false;
        const actionId = `${state.roomCode}_${Date.now().toString(36)}_${++state.mpActionCounter}`;
        state.mpPendingActionId = actionId;
        state.mpSend({ type: 'mp_action', actionId, action: Object.assign({ playerIndex: state.localPlayerIndex }, action) });
        state.busy = true;
        clearTimeout(state.mpPendingActionTimer);
        state.mpPendingActionTimer = setTimeout(() => {
          if (state.mpPendingActionId !== actionId) return;
          state.mpPendingActionId = null;
          state.busy = false;
          renderAll();
          showToast('Sambungan host lambat. Aksi boleh dicuba semula.', 'danger');
        }, 22000);
        renderAll();
        return true;
      }
      return false;
    }

    function acknowledgeMultiplayerAction(actionId, accepted) {
      if (state.multiplayerRole !== 'client' || !state.mpPendingActionId || actionId !== state.mpPendingActionId) return;
      clearTimeout(state.mpPendingActionTimer);
      state.mpPendingActionTimer = null;
      state.mpPendingActionId = null;
      state.busy = false;
      renderAll();
      if (accepted === false) showToast('Aksi tidak diterima oleh host. Cuba semula pada giliranmu.', 'danger');
    }

    async function requestPlayCard(cardUid) {
      if (state.multiplayerRole !== 'client') return playCard(state.localPlayerIndex, cardUid);
      if (state.busy || state.gameOver || state.turnIndex !== state.localPlayerIndex) return;
      const me = state.players[state.localPlayerIndex];
      const card = me?.hand.find(c => c.uid === cardUid);
      if (!card || !canPlayCard(card, state.topCard, state.activeColor, state.pendingDraw, state.pendingMinValue, state.hackerFreeTurn)) return;
      let chosenColor = null, targetId = null;
      const prevPromptOwner = state.promptPlayerIdx;
      state.promptPlayerIdx = state.localPlayerIndex;
      if (card.color === 'wild' && !state.hackerFreeTurn) chosenColor = await promptColor(card.value === 'wild_roulette' ? 'Roulette — Pilih Warna' : 'Pilih Warna Wild', false, false);
      if (String(card.value) === '7') targetId = await promptTarget('7 • Swap Hands', 'Pilih pemain untuk bertukar seluruh kartumu:', null, false);
      state.promptPlayerIdx = prevPromptOwner;
      if (chosenColor === null && card.color === 'wild' && !state.hackerFreeTurn) return;
      sendMultiplayerAction({ action: 'play', cardUid, chosenColor, targetId });
    }

    async function requestSkill() {
      const idx = state.localPlayerIndex;
      if (state.multiplayerRole !== 'client') return activateSkill(idx);
      if (state.busy || state.gameOver || state.turnIndex !== idx) return;
      const me = state.players[idx];
      if (!me?.roleId) return;
      const role = getRole(me.roleId);
      const params = {};
      const prevPromptOwner = state.promptPlayerIdx;
      state.promptPlayerIdx = idx;
      if (role.id === 'nezam') params.color = await promptColor('Nezam — Bakar 1 Warna', false, true);
      else if (role.id === 'ghoust') params.ghoustOpt = await promptGhoustCard();
      else if (role.id === 'andiko') params.targetId = await promptTarget('Andiko — Copy Role', 'Pilih pemain yang ingin disalin role-nya:', p => !!p.roleId && p.roleId !== 'andiko', false);
      else if (['whitejack','blackjack','purplejack'].includes(role.id)) {
        params.targetId = await promptTarget(`${role.name} — Pilih Target`, 'Pilih pemain yang akan ditebak kartunya:', null, false);
        const target = state.players.find(p => p.id === params.targetId);
        if (target) params.color = await promptColor(`${role.name} — Teka Warna di Tangan ${target.name}`, true, true);
      } else if (role.id === 'bounty') params.targetId = await promptTarget('Bounty — Lock Player', 'Semua gimmick tambah akan dialihkan ke target ini:', null, false);
      state.promptPlayerIdx = prevPromptOwner;
      if (['nezam','ghoust','andiko','whitejack','blackjack','purplejack','bounty'].includes(role.id) && Object.values(params).some(v => v === null || v === undefined)) return;
      sendMultiplayerAction({ action: 'skill', params });
    }

    function requestDraw() {
      if (state.multiplayerRole === 'client') return sendMultiplayerAction({ action: 'draw' });
      return humanDrawAction(false);
    }

    function makePublicSnapshot() {
      return {
        players: state.players.map(p => ({ id: p.id, name: p.name, avatar: p.avatar, isBot: !!p.isBot, clientId: p.clientId || null,
          roleId: p.roleId, roleCooldown: p.roleCooldown, shieldActive: p.shieldActive, eliminated: p.eliminated, finished: !!p.finished, finishPlace: p.finishPlace || null,
          andikoCopied: p.andikoCopied, ghoustUnlocked: p.ghoustUnlocked, handCount: p.hand.length })),
        drawCount: state.drawPile.length, discardPile: state.discardPile.map(c => ({ ...c })), topCard: state.topCard ? { ...state.topCard } : null,
        activeColor: state.activeColor, direction: state.direction, turnIndex: state.turnIndex, roundNumber: state.roundNumber,
        turnStepsInRound: state.turnStepsInRound, pendingDraw: state.pendingDraw, pendingMinValue: state.pendingMinValue,
        lastAttackerIdx: state.lastAttackerIdx, bountyTargetId: state.bountyTargetId, bountyOwnerId: state.bountyOwnerId,
        hackerFreeTurn: state.hackerFreeTurn, busy: state.busy, gameOver: state.gameOver, winnerId: state.winnerId ?? null,
        gameOverReason: state.gameOverReason || '', winnerIds: state.winnerIds || [], turnLeft: state.turnLeft, lastLog: state.lastLog,
        mercyLimit: state.mercyLimit, startCards: state.startCards, startedAt: state.startedAt, skillsUsedByHuman: state.skillsUsedByHuman
      };
    }

    function publishMultiplayerState() {
      if (state.multiplayerRole !== 'host' || typeof state.mpSend !== 'function' || !state.players.length) return;
      state.mpLastSeq += 1;
      const seq = state.mpLastSeq;
      state.mpSend({ type: 'mp_state', seq, snapshot: makePublicSnapshot() });
      state.players.forEach(p => {
        if (!p.clientId) return;
        state.mpSend({ type: 'mp_private', seq, to: p.clientId, hand: p.hand.map(c => ({ ...c })) });
      });
    }

    function applyMultiplayerSnapshot(snapshot, seq) {
      if (state.multiplayerRole !== 'client' || !snapshot || (seq && seq < state.mpLastSeq)) return;
      if (seq) state.mpLastSeq = seq;
      state.players = (snapshot.players || []).map(p => {
        const existing = state.players[p.id];
        const hand = p.id === state.localPlayerIndex && existing?.hand?.length === p.handCount
          ? existing.hand : Array.from({ length: p.handCount || 0 }, (_, i) => ({ uid: `hidden_${p.id}_${i}`, color: 'wild', value: 'hidden', img: 'assets/cards/back.png', origin: 'deck' }));
        return Object.assign({}, p, { id: p.id, hand, isBot: !!p.isBot });
      });
      state.drawPile = Array.from({ length: snapshot.drawCount || 0 }, () => ({}));
      state.discardPile = (snapshot.discardPile || []).map(c => ({ ...c }));
      state.topCard = snapshot.topCard ? { ...snapshot.topCard } : null;
      ['activeColor','direction','turnIndex','roundNumber','turnStepsInRound','pendingDraw','pendingMinValue','lastAttackerIdx',
       'bountyTargetId','bountyOwnerId','hackerFreeTurn','busy','gameOver','winnerId','winnerIds','gameOverReason','turnLeft','lastLog','mercyLimit','startCards','startedAt','skillsUsedByHuman']
        .forEach(k => { if (snapshot[k] !== undefined) state[k] = snapshot[k]; });
      const log = el('last-log'); if (log) log.textContent = state.lastLog || '';
      renderAll();
      updateTurnTimerUI();
      const localState = state.players[state.localPlayerIndex];
      if (localState && (localState.eliminated || localState.finished) && !state.gameOver) showSpectatorMode(localState.finished ? 'win' : 'out');
      if (state.gameOver) showMultiplayerGameOver();
      else {
        state.mpGameOverShown = false;
        state.mpResultRecorded = false;
        const gameOverModal = el('gameover-modal');
        if (gameOverModal) gameOverModal.classList.remove('open');
      }
    }

    function applyPrivateHand(seq, hand) {
      if (state.multiplayerRole !== 'client' || (seq && seq < state.mpLastSeq) || !Array.isArray(hand)) return;
      if (seq) state.mpLastSeq = seq;
      const me = state.players[state.localPlayerIndex];
      if (!me) return;
      me.hand = hand.map(c => ({ ...c }));
      renderAll();
    }

    function showMultiplayerGameOver() {
      if (state.mpGameOverShown || !state.gameOver) return;
      state.mpGameOverShown = true;
      const winner = state.players.find(p => p.id === state.winnerId);
      const me = state.players[state.localPlayerIndex];
      const won = (state.winnerIds || []).includes(state.localPlayerIndex) || (!!winner && winner.id === state.localPlayerIndex);
      const ov = el('gameover-modal');
      if (!ov) return;
      el('go-title').textContent = won ? 'KAMU MENANG' : 'MATCH SELESAI';
      el('go-title').style.color = won ? 'var(--brass-bright)' : '#ff7e88';
      el('go-sub').textContent = state.gameOverReason || 'Permainan selesai.';
      const ranked = [...state.players].sort((a,b) => ((state.winnerIds || [state.winnerId]).includes(a.id) ? 0 : 1) - ((state.winnerIds || [state.winnerId]).includes(b.id) ? 0 : 1) || (a.finishPlace || 99) - (b.finishPlace || 99) || (a.eliminated !== b.eliminated ? (a.eliminated ? 1 : -1) : a.hand.length - b.hand.length));
      el('go-ranks').innerHTML = `<table><tbody>${ranked.map((p,i)=>`<tr><td>#${i+1}</td><td>${window.UnoRank.renderAvatarInner(p.avatar,p.name)} ${window.UnoRank.escapeHtml(p.name)}</td><td>${state.isRoleMode && p.roleId ? getRole(p.roleId).name : '-'}</td><td>${(state.winnerIds || []).includes(p.id) ? '<span class="badge-win">MENANG</span>' : (p.eliminated ? '<span class="badge-lose">KO</span>' : p.hand.length+' kartu')}</td></tr>`).join('')}</tbody></table>`;
      el('go-stats').innerHTML = `<div class="stat-box stat-row"><strong>${me?.hand.length || 0}</strong><span>Sisa Kartu</span></div>`;
      if (!state.mpResultRecorded && window.UnoBackend?.recordMatchResult && me) {
        state.mpResultRecorded = true;
        const handoff = state.mpHandoff || {};
        const placement = ranked.findIndex(p => p.id === state.localPlayerIndex) + 1;
        const won = (state.winnerIds || [state.winnerId]).includes(state.localPlayerIndex);
        const durationSec = Math.max(1, Math.round((Date.now() - (state.startedAt || Date.now())) / 1000));
        const oppElos = (handoff.players || []).filter(p => p.client_id !== localClientId).map(p => p.elo || 1000);
        window.UnoBackend.recordMatchResult({
          mode: state.mode, matchType: handoff.isRanked ? 'pvp_ranked' : 'pvp_casual',
          difficulty: state.difficulty, roleId: me.roleId, roomCode: state.roomCode,
          placement, playerCount: state.players.length, won, knockedOut: !!me.eliminated && !me.finished,
          cardsLeft: me.hand.length, durationSec, skillsUsed: state.skillsUsedByHuman,
          opponentElos: oppElos, reason: state.gameOverReason || 'Match selesai.'
        }).then(res => {
          const statsBox = el('go-stats');
          if (!statsBox || !res?.profile) return;
          const profile = res.profile;
          const elo = handoff.isRanked ? profile.elo : profile.solo_elo;
          const sign = (res.elo_delta || 0) >= 0 ? '+' : '';
          const tier = window.UnoRank.getTier(elo);
          const bar = document.createElement('div');
          bar.className = 'elo-result-bar';
          bar.innerHTML = `<strong style="color:${tier.color}">${tier.name}</strong> · ${handoff.isRanked ? 'PvP Elo' : 'Casual'} ${elo} (${handoff.isRanked ? sign + (res.elo_delta || 0) : '±0'}) · <span style="color:var(--brass-bright)">+${res.xp_gained || 0} XP</span>`;
          statsBox.after(bar);
        }).catch(() => {});
      }
      ov.classList.add('open');
    }

    function forfeitMultiplayerPlayer(clientId, reason = 'Keluar dari match') {
      if (state.multiplayerRole !== 'host' || state.gameOver) return false;
      const idx = state.players.findIndex(p => p.clientId === clientId);
      if (idx < 0 || idx === state.localPlayerIndex || state.players[idx].eliminated) return false;
      const player = state.players[idx];
      player.eliminated = true;
      player.hand = [];
      player.disconnected = true;
      setLog(`${player.name} ${reason} dan dinyatakan kalah.`);
      const alive = activePlayers();
      if (alive.length <= 1) {
        finishGame(state.players.find(p => p.finished) || alive[0] || null, `${player.name} keluar dari permainan`, false);
      } else if (state.turnIndex === idx) {
        advanceTurn();
      } else {
        renderAll();
      }
      return true;
    }

    const mpActionWindows = new Map();
    async function handleMultiplayerAction(payload, senderClientId) {
      if (state.multiplayerRole !== 'host' || !payload || typeof payload !== 'object' ||
          typeof senderClientId !== 'string' || senderClientId.length > 128) return false;
      // Reject malformed or abusive action bursts before they reach game logic.
      const now = Date.now();
      const recent = (mpActionWindows.get(senderClientId) || []).filter(ts => now - ts < 2000);
      if (recent.length >= 8) return false;
      recent.push(now);
      mpActionWindows.set(senderClientId, recent);
      if (JSON.stringify(payload).length > 4096) return false;
      const idx = state.players.findIndex(p => p.clientId === senderClientId);
      if (idx < 0 || idx === state.localPlayerIndex) return false;
      if (payload.action === 'restart' && state.gameOver) { startNewGame(); return true; }
      if (state.gameOver || idx !== state.turnIndex || payload.playerIndex !== idx) return false;
      const p = state.players[idx];
      if (!p || p.isBot || p.eliminated || state.busy) return false;
      if (payload.action === 'play') {
        const card = p.hand.find(c => c.uid === payload.cardUid);
        if (!card || !canPlayCard(card, state.topCard, state.activeColor, state.pendingDraw, state.pendingMinValue, state.hackerFreeTurn)) return false;
        if (String(card.value) === '7' && payload.targetId !== null && payload.targetId !== undefined) {
          const target = state.players.find(player => player.id === Number(payload.targetId) && !player.eliminated && player.id !== idx);
          if (!target) return false;
        }
        if (card.color === 'wild' && payload.chosenColor && !COLORS.includes(payload.chosenColor)) return false;
        await playCard(idx, payload.cardUid, payload.chosenColor || null, false, { targetId: payload.targetId });
        return true;
      }
      if (payload.action === 'draw') {
        state.busy = true; stopTurnTimer(); await performDrawFor(idx); state.busy = false; renderAll(); return true;
      }
      if (payload.action === 'skill') {
        if (!state.isRoleMode || !p.roleId) return false;
        const role = getRole(p.roleId);
        const params = payload.params || {};
        if (role.type === 'passive' || p.roleCooldown > 0 || (role.id === 'ghoust' && !p.ghoustUnlocked)) return false;
        const targetRoles = ['andiko', 'whitejack', 'blackjack', 'purplejack', 'bounty'];
        if (targetRoles.includes(role.id)) {
          const target = state.players.find(player => player.id === Number(params.targetId) && !player.eliminated && player.id !== idx);
          if (!target) return false;
          if (role.id === 'andiko' && (!target.roleId || target.roleId === 'andiko')) return false;
          if (['whitejack','blackjack','purplejack'].includes(role.id) && !(COLORS.includes(params.color) || params.color === 'wild')) return false;
        }
        if (role.id === 'nezam' && !COLORS.includes(params.color)) return false;
        if (role.id === 'ghoust') {
          const option = GHOUST_OPTIONS.find(choice => choice.value === params.ghoustOpt?.value);
          if (!option) return false;
          params.ghoustOpt = option;
        }
        await activateSkill(idx, params);
        return true;
      }
      return false;
    }

    function resolveMultiplayerChoice(requestId, value) {
      if (typeof state.mpResolveChoice === 'function') state.mpResolveChoice(requestId, value);
    }

    function waitForMultiplayer() {
      state.busy = true; state.players = mpRoster.map((p,i) => ({ id:i, name:p.display_name || 'Pemain', avatar:p.avatar || 'role:hacker',
        clientId:p.client_id || null, isBot:false, roleId:isRoleMode ? (p.role_id || 'hacker') : null, roleCooldown:0, shieldActive:false,
        eliminated:false, andikoCopied:false, ghoustUnlocked:!!(p.ghoust_unlocked || p.role_id === 'ghoust'), hand:[] }));
      state.localPlayerIndex = Math.max(0, state.players.findIndex(p => p.clientId === localClientId));
      setLog('Menyambungkan meja permainan dan menunggu state daripada host...');
      renderAll();
    }

    /* ---------------- START MATCH ---------------- */
    async function start() {
      state.mpGameOverShown = false;
      state.mpResultRecorded = false;
      state.mpPendingActionId = null;
      clearTimeout(state.mpPendingActionTimer);
      const requestedRoom = new URLSearchParams(location.search).get('room');
      if (requestedRoom && !state.isMultiplayer) {
        showToast('Data sesi multiplayer tidak valid. Kembali ke lobby dan gabung semula.', 'danger');
        setLog('Data room tidak valid. Sila kembali ke lobby.'); renderAll(); return;
      }
      if (state.multiplayerRole === 'client') { waitForMultiplayer(); return; }
      state.busy = true;
      state.gameOver = false;
      state.spectating = false; state.winnerIds = [];
      document.getElementById('uno-spectator-banner')?.remove();
      state.startedAt = Date.now();
      state.roundNumber = 1;
      state.turnStepsInRound = 0;
      state.pendingDraw = 0;
      state.pendingMinValue = 0;
      state.direction = 1;
      state.bountyTargetId = null;
      state.bountyOwnerId = null;
      state.hackerFreeTurn = false;
      state.skillsUsedByHuman = 0;
      state.snapshots = {};
      state.jokerCooldownMap = {};

      initPlayers();
      state.drawPile = buildDeck();
      state.discardPile = [];

      // Pick first non-wild starter card
      let starterIdx = state.drawPile.findIndex(c => c.color !== "wild" && !isDrawGimmick(c));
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
            flyCard("assets/cards/back.png", drawRect, getSeatRect(p.id, state.localPlayerIndex), 220);
          }
        }
        if (r < visualRounds) {
          renderAll();
          await sleep(60);
        }
      }

      // Snap initial rewind snapshot for everyone
      state.players.forEach(p => { state.snapshots[p.id] = cloneStateForRewind(state); });
      state.turnIndex = state.localPlayerIndex;
      setLog(`Permainan dimulai. Kartu meja: ${cardLabel(state.topCard)}.`);
      state.busy = false;
      renderAll();
      showCallout(state.isRoleMode ? "UNO ROLE DIMULAI" : "UNO NO MERCY DIMULAI", `Kartu awal: ${state.startCards} • Limit kalah: ${state.mercyLimit}`, 1700);
      startTurnTimer();
    }

    function startNewGame(roleId) {
      if (state.multiplayerRole === 'client') {
        if (state.mpSend) state.mpSend({ type: 'mp_action', action: { action: 'restart', playerIndex: state.localPlayerIndex } });
        return;
      }
      if (roleId && state.multiplayerRole !== 'host') {
        settings.selectedRole = roleId;
        UnoStorage.saveSettings({ selectedRole: roleId });
      }
      stopTurnTimer();
      stopSkillTimer();
      clearTimeout(state.botTimeout);
      state.busy = false;
      state.gameOver = false;
      const overlay = el("gameover-modal");
      if (overlay) overlay.classList.remove("open");
      const oldBar = el("go-stats")?.parentNode?.querySelector('.elo-result-bar');
      if (oldBar) oldBar.remove();
      return start();
    }

    // Bind static controls
    const drawBtn = el("draw-pile-btn");
    if (drawBtn) drawBtn.onclick = () => requestDraw();

    const sortBtn = el("btn-sort-hand");
    if (sortBtn) sortBtn.onclick = () => {
      UnoDeck.sortHand((state.players[state.localPlayerIndex] || state.players[0]).hand);
      UnoAudio.sfx("sort");
      const hEl = el("player-hand");
      if (hEl) {
        hEl.classList.remove("hand-sorted");
        void hEl.offsetWidth;
        hEl.classList.add("hand-sorted");
        setTimeout(() => hEl.classList.remove("hand-sorted"), 680);
      }
      UnoAudio.play("click");
      renderAll();
    };

    return {
      start, startNewGame, state, showRoleInfo, renderAll,
      localPlayerIndex,
      setMultiplayerTransport(send, requestChoice, resolveChoice) {
        state.mpSend = send; state.mpRequestChoice = requestChoice; state.mpResolveChoice = resolveChoice;
      },
      applyMultiplayerSnapshot, applyPrivateHand, handleMultiplayerAction, forfeitMultiplayerPlayer, resolveMultiplayerChoice, acknowledgeMultiplayerAction,
      waitForMultiplayer, requestPlayCard, requestSkill, requestDraw,
      publishMultiplayerState
    };
  }

  window.UnoEngine = { createGame, showToast, showCallout };
})();
