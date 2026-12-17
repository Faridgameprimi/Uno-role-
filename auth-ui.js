/* =========================================================
 * UNO Role (By Mrfarid) - Lobby Auth, Profile & Settings UI
 * ========================================================= */
(function () {
  const AVATARS = ["👑", "😎", "🔥", "🎮", "🥷", "👻", "🦊", "🐉", "⚡", "🃏"];
  const DIFF_LABELS = {
    easy: "Easy",
    normal: "Normal",
    hard: "Hard",
    super_hard: "Super Hard",
    impossible: "Impossible"
  };
  let selectedAvatar = AVATARS[0];
  let profileAvatar = AVATARS[0];

  function el(id) { return document.getElementById(id); }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function roleTypeBadge(type) {
    const t = String(type || "active").toLowerCase();
    const label = t === "reaction" ? "Reaction" : (t === "passive" ? "Passive" : "Active");
    return `<span class="rt-type type-${t}">${label}</span>`;
  }

  function toast(msg, kind = "") {
    const box = el("toast-container");
    if (!box) return;
    const t = document.createElement("div");
    t.className = "toast " + kind;
    t.textContent = msg;
    box.appendChild(t);
    setTimeout(() => { t.style.opacity = "0"; }, 2600);
    setTimeout(() => t.remove(), 3000);
  }

  function renderUserBar() {
    const u = UnoStorage.getCurrentUser();
    const chip = el("user-chip");
    if (!chip) return;
    const wr = u.stats.matches ? Math.round((u.stats.wins / u.stats.matches) * 100) : 0;
    chip.innerHTML = `
      <div class="avatar-circle">${escapeHtml(u.avatar)}</div>
      <div class="meta">
        <strong>${escapeHtml(u.displayName)}</strong>
        <small>${u.isGuest ? "Akun Tamu • Klik Login" : `${u.stats.wins} Menang (${wr}%)`}</small>
      </div>
    `;
    const btnLogout = el("btn-logout-nav");
    if (btnLogout) btnLogout.style.display = u.isGuest ? "none" : "inline-flex";
    const btnAuth = el("btn-open-auth");
    if (btnAuth) btnAuth.style.display = u.isGuest ? "inline-flex" : "none";

    // Render Profile Stats Card
    const statsBox = el("profile-stats-grid");
    if (statsBox) {
      statsBox.innerHTML = `
        <div class="stat-box"><strong>${u.stats.matches}</strong><span>Total Match</span></div>
        <div class="stat-box"><strong>${u.stats.wins}</strong><span>Menang</span></div>
        <div class="stat-box"><strong>${wr}%</strong><span>Win Rate</span></div>
        <div class="stat-box"><strong>${u.stats.bestStreak}</strong><span>Best Streak</span></div>
      `;
    }

    const gStatus = el("ghoust-status-line");
    if (gStatus) {
      gStatus.innerHTML = u.stats.wins >= 1
        ? `<span class="badge-win">✓ Role GHOUST TERBUKA!</span> (${u.stats.wins} kemenangan tercatat)`
        : `🔒 Menang minimal 1 match untuk membuka skill aktif Role <strong>GHOUST</strong>.`;
    }

    // Match History Table
    const histBody = el("history-tbody");
    if (histBody) {
      if (!u.history.length) {
        histBody.innerHTML = `<tr><td colspan="4" style="color:var(--muted);text-align:center;">Belum ada riwayat pertandingan.</td></tr>`;
      } else {
        histBody.innerHTML = u.history.slice(0, 8).map(h => {
          const rName = h.roleId ? UnoRoles.getRole(h.roleId).name : "No Mercy";
          const dLabel = DIFF_LABELS[h.difficulty] || escapeHtml(h.difficulty);
          return `<tr>
            <td>${h.mode === "uno_role" ? "UNO Role" : "No Mercy"}</td>
            <td>${escapeHtml(rName)}</td>
            <td>${dLabel}</td>
            <td>${h.won ? '<span class="badge-win">MENANG</span>' : (h.knockedOut ? '<span class="badge-lose">KO</span>' : '<span class="badge-lose">KALAH</span>')}</td>
          </tr>`;
        }).join("");
      }
    }

    // Leaderboard
    const lbBody = el("leaderboard-tbody");
    if (lbBody) {
      const list = UnoStorage.getLeaderboard();
      if (!list.length) {
        lbBody.innerHTML = `<tr><td colspan="4" style="color:var(--muted);text-align:center;">Daftar akun baru untuk masuk leaderboard!</td></tr>`;
      } else {
        lbBody.innerHTML = list.slice(0, 8).map((p, i) => `
          <tr>
            <td>#${i + 1}</td>
            <td>${escapeHtml(p.avatar)} ${escapeHtml(p.displayName)}</td>
            <td><strong>${p.wins}</strong></td>
            <td>${p.winRate}%</td>
          </tr>
        `).join("");
      }
    }
  }

  function applyLanguageUI() {
    const lang = UnoStorage.getSettings().language || "id";
    document.documentElement.setAttribute("lang", lang === "ms" ? "ms" : (lang === "en" ? "en" : "id"));
    document.querySelectorAll("[data-i18n]").forEach(node => {
      const key = node.dataset.i18n;
      const dict = {
        id: {
          langLabel: "Bahasa (Language)",
          langId: "Indonesia",
          langEn: "Inggeris (EN)",
          langMs: "Melayu (MS)",
          langSaved: "Bahasa diubah ke Bahasa Indonesia."
        },
        en: {
          langLabel: "Language",
          langId: "Indonesia (ID)",
          langEn: "English",
          langMs: "Melayu (MS)",
          langSaved: "Language switched to English."
        },
        ms: {
          langLabel: "Bahasa",
          langId: "Indonesia (ID)",
          langEn: "Inggeris (EN)",
          langMs: "Melayu",
          langSaved: "Bahasa ditukar ke Bahasa Melayu."
        }
      }[lang] || {};
      if (dict[key]) node.textContent = dict[key];
    });
  }

  function renderSettingsPills() {
    const s = UnoStorage.getSettings();
    document.querySelectorAll("[data-setting]").forEach(btn => {
      const key = btn.dataset.setting;
      const val = btn.dataset.value;
      const match = String(s[key]) === String(val);
      btn.classList.toggle("active", match);
      btn.onclick = () => {
        UnoAudio.play("click");
        const parsed = (val === "true" || val === "false") ? (val === "true") : (isNaN(Number(val)) ? val : Number(val));
        UnoStorage.saveSettings({ [key]: parsed });
        UnoAudio.refreshSettings();
        renderSettingsPills();
        if (key === "language") {
          applyLanguageUI();
          const msgMap = {
            id: "Bahasa diubah ke Bahasa Indonesia.",
            en: "Language switched to English.",
            ms: "Bahasa ditukar ke Bahasa Melayu."
          };
          toast(msgMap[parsed] || msgMap.id);
        }
      };
    });

    const vol = el("volume-slider");
    if (vol) {
      vol.value = Math.round((s.volume ?? 0.55) * 100);
      vol.oninput = () => {
        UnoStorage.saveSettings({ volume: Number(vol.value) / 100 });
        UnoAudio.refreshSettings();
      };
    }
  }

  function renderRoleGallery() {
    const grid = el("role-gallery");
    if (!grid) return;
    const s = UnoStorage.getSettings();
    const wonEver = UnoStorage.hasWonEver();
    grid.innerHTML = UnoRoles.ROLES.map(r => {
      const locked = r.requiresWin && !wonEver;
      const selected = s.selectedRole === r.id && !locked;
      return `
        <div class="role-tile ${selected ? "selected" : ""} ${locked ? "locked" : ""}" data-role="${escapeHtml(r.id)}" aria-disabled="${locked ? "true" : "false"}">
          ${locked ? `<span class="lock-badge">🔒 Win 1x</span>` : ""}
          <img src="${escapeHtml(r.image)}" alt="${escapeHtml(r.name)}">
          <div class="rt-name">
            <strong>${escapeHtml(r.name)}</strong>
            <span class="rt-cd">${escapeHtml(r.cdLabel)}</span>
          </div>
          <div class="rt-meta">${roleTypeBadge(r.type)}</div>
          <p>${escapeHtml(r.desc)}</p>
        </div>
      `;
    }).join("");

    grid.querySelectorAll("[data-role]").forEach(tile => {
      tile.onclick = () => {
        const rid = tile.dataset.role;
        const role = UnoRoles.getRole(rid);
        if (role.requiresWin && !UnoStorage.hasWonEver()) {
          UnoAudio.play("error");
          toast("🔒 Menang minimal 1 match dulu untuk membuka role Ghoust!", "danger");
          return;
        }
        UnoAudio.play("click");
        UnoStorage.saveSettings({ selectedRole: rid });
        toast(`Role dipilih: ${role.name}!`);
        renderRoleGallery();
      };
    });
  }

  function buildAvatarPicker(container, activeAv, onPick) {
    if (!container) return;
    container.innerHTML = AVATARS.map(a => `<button type="button" class="avatar-opt ${a === activeAv ? "active" : ""}" data-av="${escapeHtml(a)}">${escapeHtml(a)}</button>`).join("");
    container.querySelectorAll("[data-av]").forEach(b => {
      b.onclick = () => {
        const av = b.dataset.av;
        container.querySelectorAll(".avatar-opt").forEach(x => x.classList.remove("active"));
        b.classList.add("active");
        onPick(av);
      };
    });
  }

  function initAuthModal() {
    const modal = el("auth-modal");
    if (!modal) return;
    buildAvatarPicker(el("avatar-picker"), selectedAvatar, (av) => { selectedAvatar = av; });

    const tabLogin = el("tab-login");
    const tabReg = el("tab-register");
    const tabProf = el("tab-profile");
    const formLogin = el("form-login");
    const formReg = el("form-register");
    const formProf = el("form-profile");
    const msg = el("auth-msg");

    function switchTab(mode) {
      if (msg) { msg.textContent = ""; msg.className = "form-msg"; }
      const u = UnoStorage.getCurrentUser();
      if (tabLogin) tabLogin.classList.toggle("active", mode === "login");
      if (tabReg) tabReg.classList.toggle("active", mode === "register");
      if (tabProf) {
        tabProf.style.display = u.isGuest ? "none" : "";
        tabProf.classList.toggle("active", mode === "profile");
      }
      if (formLogin) formLogin.style.display = mode === "login" ? "block" : "none";
      if (formReg) formReg.style.display = mode === "register" ? "block" : "none";
      if (formProf) {
        formProf.style.display = mode === "profile" ? "block" : "none";
        if (mode === "profile" && !u.isGuest) {
          const pn = el("prof-name");
          if (pn) pn.value = u.displayName || "";
          profileAvatar = u.avatar || AVATARS[0];
          buildAvatarPicker(el("prof-avatar-picker"), profileAvatar, (av) => { profileAvatar = av; });
        }
      }
    }
    if (tabLogin) tabLogin.onclick = () => switchTab("login");
    if (tabReg) tabReg.onclick = () => switchTab("register");
    if (tabProf) tabProf.onclick = () => switchTab("profile");

    const openAuth = () => {
      const u = UnoStorage.getCurrentUser();
      modal.classList.add("open");
      switchTab(u.isGuest ? "login" : "profile");
    };
    const closeAuth = () => modal.classList.remove("open");

    const btnOpen = el("btn-open-auth");
    if (btnOpen) btnOpen.onclick = openAuth;
    const chip = el("user-chip");
    if (chip) chip.onclick = openAuth;
    const btnClose = el("auth-close");
    if (btnClose) btnClose.onclick = closeAuth;

    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeAuth();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && modal.classList.contains("open")) closeAuth();
    });

    if (formLogin) formLogin.onsubmit = async (e) => {
      e.preventDefault();
      const res = await UnoStorage.login({
        username: el("login-user").value,
        password: el("login-pass").value
      });
      if (!res.ok) {
        if (msg) { msg.textContent = res.msg; msg.className = "form-msg"; }
        UnoAudio.play("error");
        return;
      }
      UnoAudio.play("skill");
      toast(`Selamat datang kembali, ${res.user.displayName}!`);
      closeAuth();
      renderUserBar();
      renderRoleGallery();
    };

    if (formReg) formReg.onsubmit = async (e) => {
      e.preventDefault();
      const res = await UnoStorage.register({
        username: el("reg-user").value,
        displayName: el("reg-name").value,
        password: el("reg-pass").value,
        avatar: selectedAvatar
      });
      if (!res.ok) {
        if (msg) { msg.textContent = res.msg; msg.className = "form-msg"; }
        UnoAudio.play("error");
        return;
      }
      UnoAudio.play("win");
      toast(`Akun ${res.user.displayName} berhasil dibuat!`);
      closeAuth();
      renderUserBar();
      renderRoleGallery();
    };

    if (formProf) formProf.onsubmit = (e) => {
      e.preventDefault();
      const res = UnoStorage.updateProfile({
        displayName: el("prof-name").value,
        avatar: profileAvatar
      });
      if (!res.ok) {
        if (msg) { msg.textContent = res.msg; msg.className = "form-msg"; }
        UnoAudio.play("error");
        return;
      }
      UnoAudio.play("skill");
      toast("Profil berhasil diperbarui!");
      closeAuth();
      renderUserBar();
    };

    const btnLogout = el("btn-logout-nav");
    if (btnLogout) btnLogout.onclick = () => {
      UnoStorage.logout();
      toast("Berhasil keluar. Kini bermain sebagai Tamu.");
      renderUserBar();
      renderRoleGallery();
    };

    // Export / Import JSON Player Data
    const btnExp = el("btn-export-data");
    if (btnExp) btnExp.onclick = () => {
      const blob = new Blob([UnoStorage.exportAllData()], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "uno-role-player-data.json";
      a.click();
      URL.revokeObjectURL(url);
      toast("Backup JSON berhasil diunduh!");
    };
    const impInput = el("import-file");
    if (impInput) impInput.onchange = (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        const res = UnoStorage.importAllData(String(reader.result));
        toast(res.msg, res.ok ? "" : "danger");
        renderUserBar();
        renderRoleGallery();
        e.target.value = "";
      };
      reader.readAsText(f);
    };
  }

  document.addEventListener("DOMContentLoaded", () => {
    renderUserBar();
    renderSettingsPills();
    applyLanguageUI();
    renderRoleGallery();
    initAuthModal();
  });
})();
