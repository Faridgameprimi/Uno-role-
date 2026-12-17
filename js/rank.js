/* =====================================================================
 * Rank Tier, XP Curve, Dual Elo (PvP Ranked + Solo), & Avatar Helper
 * ===================================================================== */
window.UnoRank = (function () {
  const TIERS = [
    { min: 3500, name: 'Grandmaster', short: 'GM', color: '#F5C96A' },
    { min: 3000, name: 'Master', short: 'MST', color: '#D98BFF' },
    { min: 2600, name: 'Diamond', short: 'DMD', color: '#78C9FF' },
    { min: 2200, name: 'Platinum', short: 'PLT', color: '#62D9C0' },
    { min: 1800, name: 'Gold', short: 'GLD', color: '#E4B65D' },
    { min: 1400, name: 'Silver', short: 'SLV', color: '#C6D0DC' },
    { min: 1000, name: 'Bronze', short: 'BRZ', color: '#C48A5A' },
    { min: 100, name: 'Rookie', short: 'RK', color: '#9BA6B5' }
  ];

  const AVATAR_CHOICES = [
    'role:hacker', 'role:shield', 'role:nezam', 'role:mayor', 'role:ghoust',
    'role:spammer', 'role:rewind', 'role:andiko', 'role:whitejack',
    'role:blackjack', 'role:purplejack', 'role:bounty', 'role:time_assasin',
    'role:phamtom', 'role:joker',
    '♠', '♥', '♦', '♣', '★', '◆'
  ];

  function getTier(elo) {
    const val = Math.max(100, Math.min(4000, Number(elo || 1000)));
    return TIERS.find(t => val >= t.min) || TIERS[TIERS.length - 1];
  }

  function xpForNextLevel(level) {
    const lv = Math.max(1, Number(level || 1));
    return 150 + (lv - 1) * 60;
  }

  function levelProgress(level, xp) {
    const need = xpForNextLevel(level);
    const cur = Math.max(0, Number(xp || 0));
    return { cur, need, pct: Math.min(100, Math.round((cur / need) * 100)) };
  }

  function addXp(level, xp, gain) {
    let lv = Math.max(1, Number(level || 1));
    let cur = Math.max(0, Number(xp || 0)) + Math.max(0, Math.round(gain || 0));
    const oldLv = lv;
    while (cur >= xpForNextLevel(lv)) {
      cur -= xpForNextLevel(lv);
      lv += 1;
    }
    return { level: lv, xp: cur, oldLevel: oldLv, leveledUp: lv > oldLv };
  }

  function computeLocalDelta(opts) {
    const { matchType = 'solo', difficulty = 'normal', won = false, knockedOut = false,
            placement = 1, playerCount = 4, currentElo = 1000, skillsUsed = 0, winStreak = 0 } = opts;
    const diffRatings = { easy: 800, normal: 975, hard: 1150, super_hard: 1350, impossible: 1600 };
    const diffMults = { easy: 0.7, normal: 1.0, hard: 1.25, super_hard: 1.5, impossible: 1.85 };

    let eloDelta = 0;
    if (matchType === 'solo') {
      const dr = diffRatings[difficulty] || 975;
      const exp = 1 / (1 + Math.pow(10, (dr - currentElo) / 400));
      eloDelta = Math.round(24 * ((won ? 1 : 0) - exp));
      if (knockedOut) eloDelta -= 4;
      eloDelta = Math.max(-32, Math.min(36, eloDelta));
    } else if (matchType === 'pvp_ranked') {
      eloDelta = won ? 22 : (placement === 2 && playerCount >= 3 ? 6 : -16);
      if (knockedOut) eloDelta -= 4;
    }

    const mult = matchType === 'pvp_ranked' ? 1.3 : matchType === 'pvp_casual' ? 1.15 : (diffMults[difficulty] || 1.0);
    let xpGain = matchType === 'solo' ? 35 : 55;
    if (won) {
      xpGain += matchType === 'pvp_ranked' ? 130 : matchType === 'pvp_casual' ? 100 : 80;
      xpGain += Math.min((winStreak + 1) * 12, 60);
    } else if (placement === 2 && playerCount >= 3) {
      xpGain += 35;
    }
    xpGain = Math.round((xpGain + Math.min((skillsUsed || 0) * 6, 36)) * mult);
    if (knockedOut) xpGain -= 10;
    xpGain = Math.max(20, Math.min(600, xpGain));
    return { eloDelta, xpGain };
  }

  function avatarSrc(avatar) {
    const a = String(avatar || 'role:hacker');
    if (a.startsWith('role:')) {
      const id = a.slice(5);
      const allowed = new Set(AVATAR_CHOICES.filter(x => x.startsWith('role:')).map(x => x.slice(5)));
      if (!allowed.has(id)) return null;
      const map = { ghoust: 'ghoust.png' };
      return 'assets/roles/' + (map[id] || (id + '.png'));
    }
    return null;
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function renderAvatarInner(avatar, name) {
    const raw = String(avatar || '');
    const src = avatarSrc(raw);
    if (src) return `<img src="${src}" alt="${escapeHtml(name || 'Avatar')}" onerror="this.remove()">`;
    if (/^https:\/\/[^\s"'<>]+$/i.test(raw)) return `<img src="${escapeHtml(raw)}" alt="${escapeHtml(name || 'Avatar')}" referrerpolicy="no-referrer" onerror="this.remove()">`;
    const a = String(avatar || '').trim();
    if (a && a.length <= 2 && !a.startsWith('role:')) return escapeHtml(a);
    return escapeHtml((name || 'P').trim().charAt(0).toUpperCase() || 'P');
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.round(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m > 0 ? `${m}m ${String(r).padStart(2, '0')}s` : `${r}s`;
  }

  return { TIERS, AVATAR_CHOICES, getTier, xpForNextLevel, levelProgress, addXp, computeLocalDelta, avatarSrc, renderAvatarInner, formatDuration, escapeHtml };
})();
