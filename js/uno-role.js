/* Controller for uno-role.html */
document.addEventListener("DOMContentLoaded", () => {
  const game = UnoEngine.createGame("uno_role");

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

  function roleTypeBadge(type) {
    const t = String(type || "active").toLowerCase();
    const label = t === "reaction" ? "Reaction" : (t === "passive" ? "Passive" : "Active");
    return `<span class="rt-type type-${t}">${label}</span>`;
  }

  // In-game Role Switcher Modal
  const switchBtn = document.getElementById("btn-pick-role-ingame");
  const switchModal = document.getElementById("role-switch-modal");
  const switchGrid = document.getElementById("role-switch-grid");
  if (switchBtn && switchModal && switchGrid) {
    switchBtn.onclick = () => {
      const wonEver = UnoStorage.hasWonEver();
      const curRole = UnoStorage.getSettings().selectedRole;
      switchGrid.innerHTML = UnoRoles.ROLES.map(r => {
        const locked = r.requiresWin && !wonEver;
        return `<div class="role-tile ${curRole === r.id && !locked ? "selected" : ""} ${locked ? "locked" : ""}" data-rid="${r.id}" aria-disabled="${locked ? "true" : "false"}">
          ${locked ? `<span class="lock-badge">🔒 Win 1x</span>` : ""}
          <img src="${r.image}" alt="${r.name}">
          <div class="rt-name"><strong>${r.name}</strong><span class="rt-cd">${r.cdLabel}</span></div>
          <div class="rt-meta">${roleTypeBadge(r.type)}</div>
          <p>${r.short}</p>
        </div>`;
      }).join("");
      switchGrid.querySelectorAll("[data-rid]").forEach(tile => {
        tile.onclick = () => {
          const rid = tile.dataset.rid;
          const role = UnoRoles.getRole(rid);
          if (role.requiresWin && !UnoStorage.hasWonEver()) {
            UnoAudio.play("error");
            UnoEngine.showToast("🔒 Menang minimal 1 match dulu untuk membuka role Ghoust!", "danger");
            return;
          }
          UnoStorage.saveSettings({ selectedRole: rid });
          switchModal.classList.remove("open");
          location.reload();
        };
      });
      switchModal.classList.add("open");
    };
  }

  // Backdrop click & Escape key close for secondary modals
  const closableModals = ["role-info-modal", "role-switch-modal", "log-modal"];
  closableModals.forEach(id => {
    const m = document.getElementById(id);
    if (!m) return;
    m.addEventListener("click", (e) => {
      if (e.target === m) m.classList.remove("open");
    });
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closableModals.forEach(id => {
        document.getElementById(id)?.classList.remove("open");
      });
    }
  });

  document.getElementById("btn-rematch")?.addEventListener("click", () => {
    document.getElementById("gameover-modal").classList.remove("open");
    game.start();
  });
  document.getElementById("btn-restart-top")?.addEventListener("click", () => {
    if (confirm("Ulang permainan dari awal?")) game.start();
  });
  document.getElementById("ri-close")?.addEventListener("click", () => {
    document.getElementById("role-info-modal").classList.remove("open");
  });

  syncAudioButtons();
  game.start();
});
