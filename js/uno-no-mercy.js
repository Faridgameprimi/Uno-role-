/* Controller for uno-no-mercy.html */
document.addEventListener('DOMContentLoaded', async () => {
  if (window.UnoBackend) await window.UnoBackend.init();
  const game = UnoEngine.createGame('no_mercy');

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

  const goRestart = document.getElementById('go-restart');
  if (goRestart) goRestart.onclick = () => game.startNewGame();
  const btnRestart = document.getElementById('btn-restart-top');
  if (btnRestart) btnRestart.onclick = () => game.startNewGame();

  document.addEventListener('pointerdown', () => UnoAudio.unlock(), { once: true });
  game.startNewGame();
});
