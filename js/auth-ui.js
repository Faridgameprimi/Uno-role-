/* =====================================================================
 * Auth Modal, Profile Editor, DB Config & Navbar Sync
 * ===================================================================== */
window.UnoAuthUI = (function () {
  let selectedAvatar = 'role:hacker';

  function qs(id) { return document.getElementById(id); }

  function renderNav() {
    const st = window.UnoBackend.getState();
    const p = st.profile;
    const dot = qs('db-status-btn');
    if (dot) {
      dot.classList.toggle('online', st.isOnline);
      dot.textContent = st.isOnline ? 'Online DB' : 'Mode Lokal';
      dot.title = st.isOnline ? 'Terhubung ke Supabase PostgreSQL' : 'Klik untuk hubungkan Supabase';
    }
    const chip = qs('nav-user-chip');
    const authBtn = qs('btn-open-auth');
    if (chip && authBtn) {
      chip.style.display = 'flex';
      authBtn.textContent = st.isLoggedIn ? 'Akun' : 'Masuk';
      const av = qs('nav-avatar');
      if (av) av.innerHTML = window.UnoRank.renderAvatarInner(p.avatar, p.display_name);
      const nm = qs('nav-username');
      if (nm) nm.textContent = p.display_name || 'Tamu';
      const lv = qs('nav-level');
      if (lv) lv.textContent = `LV ${p.level || 1} · ${st.isLoggedIn ? 'Online' : 'Lokal'}`;
    }
    // Career strip on index.html
    const cAv = qs('career-avatar');
    if (cAv) cAv.innerHTML = window.UnoRank.renderAvatarInner(p.avatar, p.display_name);
    const cName = qs('career-name');
    if (cName) cName.textContent = p.display_name || 'Tamu';
    const cSub = qs('career-sub');
    if (cSub) cSub.textContent = st.isLoggedIn ? `@${p.username} · Akun Terverifikasi` : 'Mode Tamu — login untuk simpan ke cloud & Ranked PvP';
    const prog = window.UnoRank.levelProgress(p.level || 1, p.xp || 0);
    const xpFill = qs('career-xp-fill');
    if (xpFill) xpFill.style.width = prog.pct + '%';
    const xpLbl = qs('career-xp-label');
    if (xpLbl) xpLbl.textContent = `Level ${p.level || 1}`;
    const xpNum = qs('career-xp-num');
    if (xpNum) xpNum.textContent = `${prog.cur} / ${prog.need} XP`;

    const pvpTier = window.UnoRank.getTier(p.elo || 1000);
    const pvpVal = qs('career-pvp-elo');
    if (pvpVal) pvpVal.textContent = p.elo || 1000;
    const pvpBadge = qs('career-pvp-tier');
    if (pvpBadge) { pvpBadge.textContent = pvpTier.name; pvpBadge.style.color = pvpTier.color; }
    const pvpSub = qs('career-pvp-sub');
    if (pvpSub) pvpSub.textContent = `${p.pvp_wins || 0} Menang / ${p.pvp_matches || 0} PvP`;

    const soloTier = window.UnoRank.getTier(p.solo_elo || 1000);
    const soloVal = qs('career-solo-elo');
    if (soloVal) soloVal.textContent = p.solo_elo || 1000;
    const soloBadge = qs('career-solo-tier');
    if (soloBadge) { soloBadge.textContent = soloTier.name; soloBadge.style.color = soloTier.color; }
    const soloSub = qs('career-solo-sub');
    if (soloSub) soloSub.textContent = `${p.wins || 0} Menang · Streak terbaik ${p.best_streak || 0}`;
  }

  function renderAvatarPicker(containerId, current, onPick) {
    const box = qs(containerId);
    if (!box) return;
    box.innerHTML = '';
    selectedAvatar = current || 'role:hacker';
    window.UnoRank.AVATAR_CHOICES.forEach(av => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'avatar-opt' + (av === selectedAvatar ? ' active' : '');
      b.innerHTML = window.UnoRank.renderAvatarInner(av, '');
      b.onclick = () => {
        selectedAvatar = av;
        box.querySelectorAll('.avatar-opt').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
        if (onPick) onPick(av);
      };
      box.appendChild(b);
    });
  }

  function toast(msg, kind = 'info') {
    let box = qs('toast-container');
    if (!box) {
      box = document.createElement('div');
      box.id = 'toast-container'; box.className = 'toast-container';
      document.body.appendChild(box);
    }
    const t = document.createElement('div');
    t.className = 'toast ' + kind;
    t.textContent = msg;
    box.appendChild(t);
    setTimeout(() => { t.style.opacity = '0'; t.style.transform = 'translateX(18px)'; setTimeout(() => t.remove(), 260); }, 2800);
  }

  function ensureModals() {
    if (qs('auth-modal')) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="modal-backdrop" id="auth-modal">
        <div class="modal">
          <div class="modal-head">
            <h3 id="auth-modal-title">Akun Pemain</h3>
            <button class="modal-close" type="button" id="auth-close">×</button>
          </div>
          <div id="auth-guest-view">
            <div class="tabs">
              <button class="tab-btn active" type="button" data-atab="login">Masuk</button>
              <button class="tab-btn" type="button" data-atab="register">Daftar Akun</button>
            </div>
            <div id="auth-offline-note" class="helper-note" style="display:none">
              Server Supabase belum dihubungkan. Anda tetap bisa bermain dalam <strong>Mode Tamu</strong> atau klik <strong>Konfigurasi DB</strong> di bawah untuk mengaktifkan akun cloud & Ranked PvP.
            </div>
            <form id="form-login">
              <div class="field"><label>Username atau Email</label><input id="login-id" required placeholder="cth: mrfarid atau kamu@email.com"></div>
              <div class="field"><label>Password</label><input id="login-pw" type="password" required placeholder="Password akun"></div>
              <div class="form-msg" id="login-msg"></div>
              <button class="btn btn-brass" type="submit" style="width:100%">Masuk Sekarang</button>
            </form>
            <form id="form-register" style="display:none">
              <div class="field"><label>Email</label><input id="reg-email" type="email" required placeholder="email@domain.com"></div>
              <div class="field"><label>Username (huruf kecil, angka, _)</label><input id="reg-user" required pattern="[a-z0-9_]{3,20}" placeholder="cth: farid_ace"></div>
              <div class="field"><label>Nama Tampilan</label><input id="reg-name" required maxlength="24" placeholder="Nama di meja kartu"></div>
              <div class="field"><label>Password (min. 6 karakter)</label><input id="reg-pw" type="password" required minlength="6" placeholder="••••••••"></div>
              <div class="field"><label>Pilih Avatar</label><div class="avatar-picker" id="reg-avatar-picker"></div></div>
              <div class="form-msg" id="reg-msg"></div>
              <button class="btn btn-brass" type="submit" style="width:100%">Buat Akun</button>
            </form>
            <div style="margin-top:12px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <button class="btn btn-ghost btn-sm" type="button" id="btn-edit-guest">Ubah Nama Tamu</button>
              <button class="btn btn-outline btn-sm" type="button" id="btn-switch-db">Konfigurasi DB</button>
            </div>
          </div>
          <div id="auth-user-view" style="display:none">
            <div class="field"><label>Email akun</label><input id="prof-email" readonly></div>
            <div class="field"><label>Nama Tampilan</label><input id="prof-name" maxlength="24"></div>
            <div class="field"><label>Avatar pilihan</label><div class="avatar-picker" id="prof-avatar-picker"></div></div>
            <div class="field"><label>Upload foto profil (PNG/JPG/WebP, maks. 3 MB)</label><input id="prof-photo" type="file" accept="image/png,image/jpeg,image/webp"></div>
            <div class="field"><label>Password baru</label><input id="prof-password" type="password" minlength="8" placeholder="Kosongkan jika tidak ingin mengganti"></div>
            <div class="form-msg" id="prof-msg"></div>
            <div class="field"><strong>Riwayat perlawanan terbaru</strong><div id="prof-history" class="helper-note">Memuat riwayat...</div></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn btn-brass" type="button" id="btn-save-prof" style="flex:1">Simpan Profil</button>
              <button class="btn btn-vermilion" type="button" id="btn-logout">Keluar</button>
            </div>
          </div>
        </div>
      </div>

      <div class="modal-backdrop" id="db-modal">
        <div class="modal">
          <div class="modal-head">
            <h3>Konfigurasi Supabase</h3>
            <button class="modal-close" type="button" id="db-close">×</button>
          </div>
          <div class="helper-note">
            Untuk deploy Vercel, isi <code>SUPABASE_URL</code> dan <code>SUPABASE_ANON_KEY</code> di Project Settings → Environment Variables. Konfigurasi akan terdeteksi otomatis melalui <code>/api/config</code>. Form di bawah hanya untuk override cepat di browser ini.
          </div>
          <div class="field"><label>Supabase Project URL</label><input id="db-url" placeholder="https://xxxx.supabase.co"></div>
          <div class="field"><label>Supabase Anon Public Key</label><input id="db-key" placeholder="eyJhbGciOi..."></div>
          <div class="form-msg" id="db-msg"></div>
          <div style="display:flex;gap:8px">
            <button class="btn btn-brass" type="button" id="db-save" style="flex:1">Hubungkan & Muat Ulang</button>
            <button class="btn btn-ghost" type="button" id="db-clear">Reset Override</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);

    qs('auth-close').onclick = () => qs('auth-modal').classList.remove('open');
    qs('auth-modal').onclick = e => { if (e.target === qs('auth-modal')) qs('auth-modal').classList.remove('open'); };
    qs('db-close').onclick = () => qs('db-modal').classList.remove('open');
    qs('db-modal').onclick = e => { if (e.target === qs('db-modal')) qs('db-modal').classList.remove('open'); };

    qs('auth-modal').querySelectorAll('[data-atab]').forEach(btn => {
      btn.onclick = () => {
        qs('auth-modal').querySelectorAll('[data-atab]').forEach(x => x.classList.remove('active'));
        btn.classList.add('active');
        const tab = btn.dataset.atab;
        qs('form-login').style.display = tab === 'login' ? '' : 'none';
        qs('form-register').style.display = tab === 'register' ? '' : 'none';
      };
    });

    qs('form-login').onsubmit = async (e) => {
      e.preventDefault();
      const msg = qs('login-msg');
      msg.className = 'form-msg'; msg.textContent = 'Memeriksa akun...';
      const res = await window.UnoBackend.login({ identifier: qs('login-id').value, password: qs('login-pw').value });
      msg.textContent = res.msg;
      if (res.ok) {
        msg.className = 'form-msg ok';
        toast('Berhasil masuk!', 'success');
        setTimeout(() => qs('auth-modal').classList.remove('open'), 450);
      }
    };

    qs('form-register').onsubmit = async (e) => {
      e.preventDefault();
      const msg = qs('reg-msg');
      msg.className = 'form-msg'; msg.textContent = 'Membuat akun...';
      const res = await window.UnoBackend.register({
        email: qs('reg-email').value,
        username: qs('reg-user').value,
        displayName: qs('reg-name').value,
        password: qs('reg-pw').value,
        avatar: selectedAvatar
      });
      msg.textContent = res.msg;
      if (res.ok) {
        msg.className = 'form-msg ok';
        toast(res.msg, 'success');
        if (!res.needsEmail) setTimeout(() => qs('auth-modal').classList.remove('open'), 600);
      }
    };

    qs('btn-save-prof').onclick = async () => {
      const msg = qs('prof-msg');
      const res = await window.UnoBackend.updateProfile({ displayName: qs('prof-name').value, avatar: selectedAvatar });
      msg.className = 'form-msg ' + (res.ok ? 'ok' : '');
      msg.textContent = res.ok ? 'Profil disimpan!' : res.msg;
      if (res.ok) toast('Profil diperbarui', 'success');
    };

    qs('prof-photo').onchange = async e => {
      const file = e.target.files?.[0]; if (!file) return;
      const res = await window.UnoBackend.uploadAvatar(file);
      qs('prof-msg').textContent = res.ok ? 'Foto profil diperbarui.' : res.msg;
      if (res.ok) toast('Foto profil diperbarui', 'success');
      e.target.value = '';
    };
    qs('prof-password').onchange = async e => {
      const value = e.target.value; if (!value) return;
      const res = await window.UnoBackend.updatePassword(value);
      qs('prof-msg').textContent = res.ok ? 'Password berhasil diganti.' : res.msg;
      if (res.ok) { e.target.value = ''; toast('Password diperbarui', 'success'); }
    };

    qs('btn-logout').onclick = async () => {
      await window.UnoBackend.logout();
      qs('auth-modal').classList.remove('open');
      toast('Kamu sudah keluar.', 'info');
    };

    qs('btn-edit-guest').onclick = () => {
      const st = window.UnoBackend.getState();
      qs('auth-guest-view').style.display = 'none';
      qs('auth-user-view').style.display = '';
      qs('auth-modal-title').textContent = 'Profil Tamu (Lokal)';
      qs('btn-logout').style.display = 'none';
      qs('prof-history').textContent = 'Riwayat ada di bagian bawah halaman Lobby.';
      qs('prof-name').value = st.profile.display_name || 'Tamu';
      renderAvatarPicker('prof-avatar-picker', st.profile.avatar);
    };

    qs('btn-switch-db').onclick = () => {
      qs('auth-modal').classList.remove('open');
      openDbModal();
    };

    qs('db-save').onclick = async () => {
      const rawUrl = qs('db-url').value.trim();
      const rawKey = qs('db-key').value.trim();
      let parsed;
      try { parsed = new URL(rawUrl); } catch (_) {}
      if (!rawUrl || !parsed || !['https:', 'http:'].includes(parsed.protocol) || !parsed.hostname || !rawKey) {
        qs('db-msg').className = 'form-msg error';
        qs('db-msg').textContent = 'URL Supabase dan anon key wajib diisi. URL harus berupa alamat http/https yang valid.';
        return;
      }
      window.UnoConfig.setOverride(rawUrl, rawKey);
      qs('db-msg').className = 'form-msg ok';
      qs('db-msg').textContent = 'Tersimpan! Menyambungkan ulang...';
      await window.UnoBackend.reinit();
      setTimeout(() => location.reload(), 450);
    };
    qs('db-clear').onclick = () => {
      window.UnoConfig.setOverride('', '');
      location.reload();
    };
  }

  function openAuthModal() {
    ensureModals();
    const st = window.UnoBackend.getState();
    qs('auth-modal').classList.add('open');
    if (st.isLoggedIn) {
      qs('auth-guest-view').style.display = 'none';
      qs('auth-user-view').style.display = '';
      qs('auth-modal-title').textContent = `Profil @${st.profile.username}`;
      qs('btn-logout').style.display = '';
      qs('prof-name').value = st.profile.display_name || '';
      qs('prof-email').value = st.user?.email || '';
      qs('prof-password').value = '';
      qs('prof-msg').textContent = '';
      renderAvatarPicker('prof-avatar-picker', st.profile.avatar);
      const historyBox = qs('prof-history');
      if (historyBox) window.UnoBackend.fetchMatchHistory(8).then(rows => {
        historyBox.innerHTML = rows.length ? rows.map(h => `<div>${window.UnoRank.escapeHtml(h.mode || 'UNO')} · ${h.won ? 'Menang' : 'Kalah'} · ${window.UnoRank.escapeHtml(h.created_at || '')}</div>`).join('') : 'Belum ada riwayat.';
      });
    } else {
      qs('auth-guest-view').style.display = '';
      qs('auth-user-view').style.display = 'none';
      qs('auth-modal-title').textContent = 'Masuk / Daftar Akun';
      qs('auth-offline-note').style.display = st.isOnline ? 'none' : '';
      renderAvatarPicker('reg-avatar-picker', st.profile.avatar);
    }
  }

  function openDbModal() {
    ensureModals();
    const ov = window.UnoConfig.getOverride();
    qs('db-url').value = ov ? ov.supabaseUrl : '';
    qs('db-key').value = ov ? ov.supabaseAnonKey : '';
    qs('db-msg').textContent = '';
    qs('db-modal').classList.add('open');
  }

  function init() {
    ensureModals();
    const authBtn = qs('btn-open-auth');
    if (authBtn) authBtn.onclick = openAuthModal;
    const chip = qs('nav-user-chip');
    if (chip) chip.onclick = openAuthModal;
    const dbBtn = qs('db-status-btn');
    if (dbBtn) dbBtn.onclick = openDbModal;
    window.UnoBackend.onAuthChange(renderNav);
    renderNav();
  }

  return { init, renderNav, openAuthModal, openDbModal, toast };
})();
