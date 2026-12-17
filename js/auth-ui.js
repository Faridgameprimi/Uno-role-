/* =========================================================
 * UNO Role (By Mrfarid) - Lobby Auth, Profile & Settings UI
 * ========================================================= */
(function () {
  const AVATARS = ["👑", "😎", "🔥", "🎮", "🥷", "👻", "🦊", "🐉", "⚡", "🃏"];
  let selectedAvatar = AVATARS[0];

  function el(id) { return document.getElementById(id); }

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
      <div class="avatar-circle">${u.avatar}</div>
      <div class="meta">
        <strong>${u.displayName}</strong>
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
          return `<tr>
            <td>${h.mode === "uno_role" ? "UNO Role" : "No Mercy"}</td>
            <td>${rName}</td>
            <td>${h.difficulty}</td>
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
            <td>${p.avatar} ${p.displayName}</td>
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
    const dict = {
      id: {
        langLabel: "Bahasa (Language)",
        langId: "Indonesia",
        langEn: "Inggeris (EN)",
        langMs: "Melayu (MS)"
      },
      en: {
        langLabel: "Language",
        langId: "Indonesia (ID)",
        langEn: "English",
        langMs: "Melayu (MS)"
      },
      ms: {
        langLabel: "Bahasa",
        langId: "Indonesia (ID)",
        langEn: "Inggeris (EN)",
        langMs: "Melayu"
      }
    }[lang] || {};
    document.querySelectorAll("[data-i18n]").forEach(node => {
      const k = node.dataset.i18n;
      if (dict[k]) node.textContent = dict[k];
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
        renderRoleGallery();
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
        <div class="role-tile ${selected ? "selected" : ""} ${locked ? "locked" : ""}" data-role="${r.id}" aria-disabled="${locked ? "true" : "false"}">
          ${locked ? `<span class="lock-badge">🔒 Win 1x</span>` : ""}
          <img src="${r.image}" alt="${r.name}">
          <div class="rt-name">
            <strong>${r.name}</strong>
            <span class="rt-cd">${r.cdLabel}</span>
          </div>
          <p>${r.desc}</p>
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

  function initAuthModal() {
    const modal = el("auth-modal");
    if (!modal) return;
    const avPicker = el("avatar-picker");
    if (avPicker) {
      avPicker.innerHTML = AVATARS.map((a, i) => `<button type="button" class="avatar-opt ${i === 0 ? "active" : ""}" data-av="${a}">${a}</button>`).join("");
      avPicker.querySelectorAll("[data-av]").forEach(b => {
        b.onclick = () => {
          selectedAvatar = b.dataset.av;
          avPicker.querySelectorAll(".avatar-opt").forEach(x => x.classList.remove("active"));
          b.classList.add("active");
        };
      });
    }

    const tabLogin = el("tab-login");
    const tabReg = el("tab-register");
    const formLogin = el("form-login");
    const formReg = el("form-register");
    const msg = el("auth-msg");

    function switchTab(mode) {
      if (msg) { msg.textContent = ""; msg.className = "form-msg"; }
      tabLogin.classList.toggle("active", mode === "login");
      tabReg.classList.toggle("active", mode === "register");
      formLogin.style.display = mode === "login" ? "block" : "none";
      formReg.style.display = mode === "register" ? "block" : "none";
    }
    tabLogin.onclick = () => switchTab("login");
    tabReg.onclick = () => switchTab("register");

    const openAuth = () => { modal.classList.add("open"); switchTab("login"); };
    const btnOpen = el("btn-open-auth");
    if (btnOpen) btnOpen.onclick = openAuth;
    const chip = el("user-chip");
    if (chip) chip.onclick = openAuth;
    el("auth-close").onclick = () => modal.classList.remove("open");

    formLogin.onsubmit = async (e) => {
      e.preventDefault();
      const res = await UnoStorage.login({
        username: el("login-user").value,
        password: el("login-pass").value
      });
      if (!res.ok) {
        msg.textContent = res.msg; msg.className = "form-msg"; UnoAudio.play("error"); return;
      }
      UnoAudio.play("skill");
      toast(`Selamat datang kembali, ${res.user.displayName}!`);
      modal.classList.remove("open");
      renderUserBar();
      renderRoleGallery();
    };

    formReg.onsubmit = async (e) => {
      e.preventDefault();
      const res = await UnoStorage.register({
        username: el("reg-user").value,
        displayName: el("reg-name").value,
        password: el("reg-pass").value,
        avatar: selectedAvatar
      });
      if (!res.ok) {
        msg.textContent = res.msg; msg.className = "form-msg"; UnoAudio.play("error"); return;
      }
      UnoAudio.play("win");
      toast(`Akun ${res.user.displayName} berhasil dibuat!`);
      modal.classList.remove("open");
      renderUserBar();
      renderRoleGallery();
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
