/* Controller for uno-role.html */
document.addEventListener('DOMContentLoaded', async () => {
  if (window.UnoBackend) await window.UnoBackend.init();
  if (window.UnoBackend.fetchRoleCatalog) window.UnoRoles.addCustomRoles(await window.UnoBackend.fetchRoleCatalog());
  const game = UnoEngine.createGame('uno_role');
  const mpSession = window.UnoMultiplayerGame ? window.UnoMultiplayerGame.attach(game) : null;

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

  // Compact in-game audio/settings sheet.
  const settingsModal = document.getElementById('game-settings-modal');
  const openSettings = document.getElementById('btn-open-game-settings');
  const closeSettings = document.getElementById('game-settings-close');
  const resumeSettings = document.getElementById('game-settings-resume');
  const closeSettingsModal = () => settingsModal?.classList.remove('open');
  if (openSettings && settingsModal) openSettings.onclick = () => settingsModal.classList.add('open');
  if (closeSettings) closeSettings.onclick = closeSettingsModal;
  if (resumeSettings) resumeSettings.onclick = closeSettingsModal;
  const audioState = UnoStorage.getAudio();
  const musicVolume = document.getElementById('music-volume');
  const sfxVolume = document.getElementById('sfx-volume');
  if (musicVolume) musicVolume.value = Math.round((audioState.bgmVolume ?? 0.65) * 100);
  if (sfxVolume) sfxVolume.value = Math.round((audioState.sfxVolume ?? 0.92) * 100);
  musicVolume?.addEventListener('input', () => {
    const a = UnoStorage.getAudio(); UnoStorage.saveAudio({ bgmVolume: Number(musicVolume.value) / 100 });
    UnoAudio.refreshSettings();
  });
  sfxVolume?.addEventListener('input', () => {
    UnoStorage.saveAudio({ sfxVolume: Number(sfxVolume.value) / 100 }); UnoAudio.refreshSettings();
  });
  const eventFeed = document.getElementById('event-feed-items');
  const originalLog = document.getElementById('last-log');
  if (eventFeed && originalLog) {
    const observer = new MutationObserver(() => {
      const line = originalLog.textContent.trim();
      if (!line || line === 'Siap bermain...') return;
      const item = document.createElement('div'); item.className = 'event-feed-line';
      item.textContent = line; eventFeed.prepend(item);
      while (eventFeed.children.length > 5) eventFeed.lastElementChild.remove();
    });
    observer.observe(originalLog, { childList: true, subtree: true, characterData: true });
  }

  syncAudioButtons();

  // In-game Role Switcher
  const switchBtn = document.getElementById('btn-pick-role-ingame');
  const switchModal = document.getElementById('role-switch-modal');
  const switchGrid = document.getElementById('role-switch-grid');
  if (mpSession && switchBtn) switchBtn.style.display = 'none';
  if (switchBtn && switchModal && switchGrid && !mpSession) {
    switchBtn.onclick = () => {
      switchGrid.innerHTML = '';
      const hasWon = UnoStorage.hasWonEver();
      UnoRoles.ROLES.forEach(r => {
        const locked = r.requiresWin && !hasWon;
        const d = document.createElement('div');
        d.className = 'role-tile' + (locked ? ' locked' : '') + (game.state.players?.[game.localPlayerIndex ?? 0]?.roleId === r.id ? ' selected' : '');
        d.innerHTML = `
          ${locked ? '<span class="lock-badge">WIN 1X</span>' : ''}
          <img src="${r.image}" alt="${r.name}">
          <div class="rt-name"><strong>${r.name}</strong><span class="rt-cd">${r.cdLabel}</span></div>
          <p>${r.short}</p>
        `;
        if (!locked) d.onclick = () => {
          UnoAudio.sfx('skill');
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

  // In-game chat uses the room channel shared by the game controller.
  const handoff = UnoStorage.getMpHandoff();
  const chatBtn = document.getElementById('btn-mp-chat');
  const chatDrawer = document.getElementById('mp-chat-drawer');
  if (handoff?.roomCode && chatBtn && chatDrawer) {
    chatBtn.style.display = '';
    const renderChat = ev => {
      if (!ev || ev.type !== 'chat') return;
      const log = document.getElementById('ig-chat-log');
      if (!log) return;
      const d = document.createElement('div'); d.className = 'chat-line';
      d.innerHTML = `<strong>${UnoRank.escapeHtml(ev.sender)}:</strong> ${UnoRank.escapeHtml(ev.text)}`;
      log.appendChild(d); log.scrollTop = log.scrollHeight; UnoAudio.sfx('chat');
    };
    const ch = UnoBackend.openRoomChannel(handoff.roomCode, { onEvent: renderChat });
    chatBtn.onclick = () => chatDrawer.classList.toggle('open');
    const cf = document.getElementById('ig-chat-form');
    if (cf) cf.onsubmit = e => {
      e.preventDefault(); const inp = document.getElementById('ig-chat-input');
      const txt = inp.value.trim(); if (!txt) return;
      const sender = UnoBackend.getState().profile.display_name || 'Pemain';
      ch.send({ type: 'chat', sender, text: txt }); renderChat({ type: 'chat', sender, text: txt }); inp.value = '';
    };
  }

  document.addEventListener('pointerdown', () => UnoAudio.unlock(), { once: true });
  if (!mpSession) game.startNewGame();
});
