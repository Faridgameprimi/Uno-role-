/* Controller for uno-role.html */
document.addEventListener('DOMContentLoaded', async () => {
  if (window.UnoBackend) await window.UnoBackend.init();
  const game = UnoEngine.createGame('uno_role');

  const sfxBtn = document.getElementById('btn-toggle-sfx');
  const musBtn = document.getElementById('btn-toggle-music');
  function syncAudioButtons() {
    const s = UnoStorage.getAudio();
    if (sfxBtn) sfxBtn.textContent = (!s.muted && s.sfx) ? 'SFX On' : 'SFX Off';
    if (musBtn) musBtn.textContent = (!s.muted && s.bgm) ? 'Musik On' : 'Musik Off';
  }
  if (sfxBtn) sfxBtn.onclick = () => {
    const s = UnoStorage.getAudio();
    UnoStorage.saveAudio({ sfx: !s.sfx, muted: false });
    UnoAudio.refreshSettings(); syncAudioButtons();
  };
  if (musBtn) musBtn.onclick = () => {
    UnoAudio.unlock();
    UnoAudio.toggleBgm();
    syncAudioButtons();
  };
  syncAudioButtons();

  // In-game Role Switcher
  const switchBtn = document.getElementById('btn-pick-role-ingame');
  const switchModal = document.getElementById('role-switch-modal');
  const switchGrid = document.getElementById('role-switch-grid');
  if (switchBtn && switchModal && switchGrid) {
    switchBtn.onclick = () => {
      switchGrid.innerHTML = '';
      const hasWon = UnoStorage.hasWonEver();
      UnoRoles.ROLES.forEach(r => {
        const locked = r.requiresWin && !hasWon;
        const d = document.createElement('div');
        d.className = 'role-tile' + (locked ? ' locked' : '') + (game.state.players[0].roleId === r.id ? ' selected' : '');
        d.innerHTML = `
          ${locked ? '<span class="lock-badge">WIN 1X</span>' : ''}
          <img src="${r.image}" alt="${r.name}">
          <div class="rt-name"><strong>${r.name}</strong><span class="rt-cd">${r.cdLabel}</span></div>
          <p>${r.short}</p>
        `;
        if (!locked) d.onclick = () => {
          UnoStorage.saveSettings({ selectedRole: r.id });
          switchModal.classList.remove('open');
          game.startNewGame(r.id);
        };
        switchGrid.appendChild(d);
      });
      switchModal.classList.add('open');
    };
  }

  const rsClose = document.getElementById('rs-close');
  if (rsClose && switchModal) rsClose.onclick = () => switchModal.classList.remove('open');

  // Restart button
  const goRestart = document.getElementById('go-restart');
  if (goRestart) goRestart.onclick = () => game.startNewGame();
  const btnRestart = document.getElementById('btn-restart-top');
  if (btnRestart) btnRestart.onclick = () => game.startNewGame();

  // Multiplayer in-game chat drawer toggle
  const handoff = UnoStorage.getMpHandoff();
  const chatBtn = document.getElementById('btn-mp-chat');
  const chatDrawer = document.getElementById('mp-chat-drawer');
  if (handoff && handoff.roomCode && chatBtn && chatDrawer) {
    chatBtn.style.display = '';
    const ch = UnoBackend.openRoomChannel(handoff.roomCode, {
      onEvent(ev) {
        if (ev && ev.type === 'chat') {
          const log = document.getElementById('ig-chat-log');
          if (log) {
            const d = document.createElement('div'); d.className = 'chat-line';
            d.innerHTML = `<strong>${UnoRank.escapeHtml(ev.sender)}:</strong> ${UnoRank.escapeHtml(ev.text)}`;
            log.appendChild(d); log.scrollTop = log.scrollHeight;
            UnoAudio.sfx('chat');
          }
        }
      }
    });
    chatBtn.onclick = () => chatDrawer.classList.toggle('open');
    const cf = document.getElementById('ig-chat-form');
    if (cf) cf.onsubmit = (e) => {
      e.preventDefault();
      const inp = document.getElementById('ig-chat-input');
      const txt = inp.value.trim(); if (!txt) return;
      const sender = UnoBackend.getState().profile.display_name || 'Pemain';
      ch.send({ type: 'chat', sender, text: txt });
      const log = document.getElementById('ig-chat-log');
      if (log) {
        const d = document.createElement('div'); d.className = 'chat-line';
        d.innerHTML = `<strong>${UnoRank.escapeHtml(sender)}:</strong> ${UnoRank.escapeHtml(txt)}`;
        log.appendChild(d); log.scrollTop = log.scrollHeight;
      }
      inp.value = '';
    };
  }

  document.addEventListener('pointerdown', () => UnoAudio.unlock(), { once: true });
  game.startNewGame();
});
