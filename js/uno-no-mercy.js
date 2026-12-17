/* Controller for uno-no-mercy.html */
document.addEventListener('DOMContentLoaded', async () => {
  if (window.UnoBackend) await window.UnoBackend.init();
  const game = UnoEngine.createGame('no_mercy');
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
  syncAudioButtons();

  // Room chat shares the same multiplexed channel as the live game state.
  const handoff = UnoStorage.getMpHandoff();
  const chatBtn = document.getElementById('btn-mp-chat');
  const chatDrawer = document.getElementById('mp-chat-drawer');
  if (handoff?.roomCode && chatBtn && chatDrawer) {
    chatBtn.style.display = '';
    const renderChat = ev => {
      if (!ev || ev.type !== 'chat') return;
      const log = document.getElementById('ig-chat-log'); if (!log) return;
      const d = document.createElement('div'); d.className = 'chat-line';
      d.innerHTML = `<strong>${UnoRank.escapeHtml(ev.sender)}:</strong> ${UnoRank.escapeHtml(ev.text)}`;
      log.appendChild(d); log.scrollTop = log.scrollHeight; UnoAudio.sfx('chat');
    };
    const ch = UnoBackend.openRoomChannel(handoff.roomCode, { onEvent: renderChat });
    chatBtn.onclick = () => chatDrawer.classList.toggle('open');
    const cf = document.getElementById('ig-chat-form');
    if (cf) cf.onsubmit = e => {
      e.preventDefault(); const inp = document.getElementById('ig-chat-input'); const txt = inp.value.trim(); if (!txt) return;
      const sender = UnoBackend.getState().profile.display_name || 'Pemain';
      ch.send({ type: 'chat', sender, text: txt }); renderChat({ type: 'chat', sender, text: txt }); inp.value = '';
    };
  }

  const goRestart = document.getElementById('go-restart');
  if (goRestart) goRestart.onclick = () => game.startNewGame();
  const btnRestart = document.getElementById('btn-restart-top');
  if (btnRestart) btnRestart.onclick = () => game.startNewGame();

  document.addEventListener('pointerdown', () => UnoAudio.unlock(), { once: true });
  if (!mpSession) game.startNewGame();
});
