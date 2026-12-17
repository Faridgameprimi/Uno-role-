/* Controller for uno-no-mercy.html */
document.addEventListener("DOMContentLoaded", () => {
  const game = UnoEngine.createGame("no_mercy");

  const sfxBtn = document.getElementById("btn-toggle-sfx");
  const musBtn = document.getElementById("btn-toggle-music");

  function syncAudioButtons() {
    const s = UnoStorage.getSettings();
    if (sfxBtn) sfxBtn.textContent = s.sfxEnabled ? "🔊 SFX" : "🔇 SFX";
    if (musBtn) musBtn.textContent = s.musicEnabled ? "🎵 Musik" : "🎵 Off";
  }
  if (sfxBtn) sfxBtn.onclick = () => {
    const s = UnoStorage.getSettings();
    UnoStorage.saveSettings({ sfxEnabled: !s.sfxEnabled });
    UnoAudio.refreshSettings(); syncAudioButtons();
  };
  if (musBtn) musBtn.onclick = () => {
    const s = UnoStorage.getSettings();
    UnoStorage.saveSettings({ musicEnabled: !s.musicEnabled });
    UnoAudio.unlock(); UnoAudio.refreshSettings(); syncAudioButtons();
  };

  document.getElementById("btn-rematch")?.addEventListener("click", () => {
    document.getElementById("gameover-modal").classList.remove("open");
    game.start();
  });
  document.getElementById("btn-restart-top")?.addEventListener("click", () => {
    if (confirm("Ulang permainan dari awal?")) game.start();
  });

  syncAudioButtons();
  game.start();
});
