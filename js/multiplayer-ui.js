/* =====================================================================
 * Multiplayer Hub Controller (Room Code, Public Rooms, Chat & Launch)
 * ===================================================================== */
document.addEventListener('DOMContentLoaded', async () => {
  await window.UnoBackend.init();
  if (window.UnoBackend.fetchRoleCatalog) window.UnoRoles.addCustomRoles(await window.UnoBackend.fetchRoleCatalog());
  window.UnoAuthUI.init();

  const qs = id => document.getElementById(id);
  let activeRoom = null;
  let activePlayers = [];
  let channel = null;
  let lastChatAt = 0;
  let launchingMatch = false;
  let leavingLobby = false;
  let lobbyHeartbeatTimer = null;
  let lobbySweepTimer = null;
  const lobbyLastSeen = new Map();

  // Each player chooses a role before the host starts the match.
  const roleSel = qs('mp-role-select');
  function roleOptions(selectedId, ownerCid = null) {
    const profile = window.UnoBackend.getState().profile;
    const unlocked = !!(profile.ghoust_unlocked || profile.wins > 0);
    const used = new Set(activePlayers.filter(p => p.client_id !== ownerCid).map(p => p.role_id).filter(Boolean));
    return window.UnoRoles.ROLES.map(r => {
      const locked = r.requiresWin && !unlocked;
      const taken = used.has(r.id);
      const disabled = locked || taken;
      const suffix = locked ? ' · Menang 1x' : (taken ? ' · Dipilih pemain lain' : '');
      return `<option value="${r.id}" ${r.id === selectedId ? 'selected' : ''} ${disabled && r.id !== selectedId ? 'disabled' : ''}>${r.name} — ${r.short}${suffix}</option>`;
    }).join('');
  }
  if (roleSel && window.UnoRoles) {
    const profile = window.UnoBackend.getState().profile;
    const unlocked = !!(profile.ghoust_unlocked || profile.wins > 0);
    roleSel.innerHTML = window.UnoRoles.ROLES.map(r => {
      const lock = r.requiresWin && !unlocked ? ' (Menang 1x)' : '';
      return `<option value="${r.id}" ${r.requiresWin && !unlocked ? 'disabled' : ''}>${r.name} — ${r.short}${lock}</option>`;
    }).join('');
  }

  async function refreshPublicRooms() {
    const listEl = qs('public-room-list');
    if (!listEl) return;
    const { rows, isOnline } = await window.UnoBackend.listPublicRooms();
    const badge = qs('mp-conn-badge');
    if (badge) {
      badge.textContent = isOnline ? 'Online Realtime (Supabase)' : 'Mode Lokal (BroadcastChannel 2 Tab)';
      badge.className = 'hud-pill ' + (isOnline ? 'emerald' : 'gold');
    }
    if (!rows.length) {
      listEl.innerHTML = '<div class="helper-note" style="margin:0">Belum ada room publik terbuka. Buat room baru di samping lalu bagikan kodenya!</div>';
      return;
    }
    listEl.innerHTML = rows.map(r => `
      <div class="room-row">
        <div class="room-row-info">
          <strong>${window.UnoRank.escapeHtml(r.host_name)} · <span class="mono" style="color:var(--brass-bright)">${r.code}</span></strong>
          <small>${r.mode === 'no_mercy' ? 'No Mercy' : 'UNO Role'} · ${r.is_ranked ? 'RANKED PvP' : 'Casual'} · ${r.player_count ?? 1}/${r.max_players} pemain</small>
        </div>
        <button class="btn btn-brass btn-sm" data-join="${r.code}">Gabung</button>
      </div>
    `).join('');
    listEl.querySelectorAll('[data-join]').forEach(b => {
      b.onclick = () => doJoin(b.dataset.join);
    });
  }

  function appendChat(sender, text) {
    const log = qs('mp-chat-log');
    if (!log) return;
    const d = document.createElement('div');
    d.className = 'chat-line';
    d.innerHTML = `<strong>${window.UnoRank.escapeHtml(sender)}:</strong> ${window.UnoRank.escapeHtml(text)}`;
    log.appendChild(d);
    log.scrollTop = log.scrollHeight;
  }

  function renderWaitingRoom() {
    const hub = qs('mp-lobby-view');
    const wait = qs('mp-waiting-view');
    if (!activeRoom) {
      hub.style.display = ''; wait.style.display = 'none';
      return;
    }
    hub.style.display = 'none'; wait.style.display = '';
    qs('wait-room-code').textContent = activeRoom.code;
    qs('wait-room-meta').textContent = `${activeRoom.mode === 'no_mercy' ? 'UNO No Mercy' : 'UNO Role'} · ${activeRoom.is_ranked ? 'RANKED PvP' : 'Casual'} · Max ${activeRoom.max_players} Pemain`;

    const myCid = window.UnoStorage.getClientId();
    const isHost = activeRoom.host_client_id === myCid;
    const me = activePlayers.find(p => p.client_id === myCid);

    const grid = qs('wait-seat-grid');
    grid.innerHTML = '';
    for (let i = 0; i < activeRoom.max_players; i++) {
      const p = activePlayers.find(x => x.seat_index === i) || activePlayers[i];
      const div = document.createElement('div');
      if (p) {
        const tier = window.UnoRank.getTier(p.elo ?? 1000);
        const rName = activeRoom.mode === 'uno_role' ? window.UnoRoles.getRole(p.role_id).name : 'Tanpa Role';
        div.className = 'seat-card filled' + (p.is_ready ? ' ready' : '');
        const roleControl = activeRoom.mode !== 'uno_role'
          ? `<small class="seat-role-name">${rName}</small>`
          : (p.client_id === myCid
            ? `<label class="seat-role-picker"><span>Role kamu</span><select data-seat-role>${roleOptions(p.role_id || 'hacker', myCid)}</select></label>`
            : `<small class="seat-role-name">${window.UnoRank.escapeHtml(rName)}</small>`);
        div.innerHTML = `
          <div class="seat-player-head">
            <div class="avatar-badge lg">${window.UnoRank.renderAvatarInner(p.avatar, p.display_name)}</div>
            <div class="seat-player-name"><strong>${window.UnoRank.escapeHtml(p.display_name)}${p.is_host ? ' ★' : ''}</strong>
              <small>LV ${p.level ?? 1} · <span style="color:${tier.color}">${tier.name} ${p.elo ?? 1000}</span></small></div>
          </div>
          ${roleControl}
          <span class="mini-tag ${p.is_ready ? 'shield' : 'lock'}">${p.is_ready ? 'SIAP' : 'BELUM SIAP'}</span>
        `;
      } else {
        div.className = 'seat-card';
        div.innerHTML = `<small>${activeRoom.fill_bots ? 'Slot Bot / Kosong' : 'Menunggu Pemain...'}</small>`;
      }
      grid.appendChild(div);
    }
    const rolePicker = grid.querySelector('[data-seat-role]');
    if (rolePicker) rolePicker.onchange = async () => {
      const selectedRole = rolePicker.value;
      rolePicker.disabled = true;
      await window.UnoBackend.updateRoomPlayer(activeRoom.code, { role_id: selectedRole, is_ready: false });
      if (channel && channel.notifyRoomChange) channel.notifyRoomChange();
      const snap = await window.UnoBackend.getRoomSnapshot(activeRoom.code);
      if (snap) { activeRoom = snap.room; activePlayers = snap.players; }
      renderWaitingRoom();
    };

    const startBtn = qs('btn-start-mp');
    const readyBtn = qs('btn-ready-mp');
    startBtn.style.display = isHost ? '' : 'none';
    const allReady = activePlayers.every(p => p.is_ready || p.is_host);
    const enough = activeRoom.is_ranked ? activePlayers.length >= 2 : (activeRoom.fill_bots ? activePlayers.length >= 1 : activePlayers.length >= 2);
    startBtn.disabled = !(allReady && enough);
    readyBtn.textContent = (me && me.is_ready) ? 'Batal Siap' : 'Saya Siap';
  }

  function launchMatch(payload) {
    launchingMatch = true;
    const handoff = {
      roomCode: activeRoom.code,
      mode: activeRoom.mode,
      isRanked: activeRoom.is_ranked,
      isHost: activeRoom.host_client_id === window.UnoStorage.getClientId(),
      hostClientId: activeRoom.host_client_id,
      maxPlayers: activeRoom.max_players,
      fillBots: !!activeRoom.fill_bots,
      players: Array.isArray(payload.players) ? payload.players : activePlayers,
      settings: activeRoom.settings || {}
    };
    window.UnoStorage.setMpHandoff(handoff);
    window.UnoStorage.saveSettings({
      difficulty: handoff.settings.difficulty ?? 'normal',
      startCards: handoff.settings.startCards ?? 7,
      turnSeconds: handoff.settings.turnSeconds ?? 20
    });
    const dest = activeRoom.mode === 'no_mercy' ? 'uno-no-mercy.html' : 'uno-role.html';
    location.href = `${dest}?room=${encodeURIComponent(activeRoom.code)}`;
  }

  function connectChannel(code) {
    if (channel) { channel.close(); channel = null; }
    clearInterval(lobbyHeartbeatTimer); clearInterval(lobbySweepTimer);
    lobbyLastSeen.clear();
    channel = window.UnoBackend.openRoomChannel(code, {
      onReady() {
        window.UnoAudio.sfx('join');
        const cid = window.UnoStorage.getClientId(); lobbyLastSeen.set(cid, Date.now());
        activePlayers.forEach(member => { if (member?.client_id) lobbyLastSeen.set(member.client_id, Date.now()); });
        if (activeRoom?.host_client_id && activeRoom.host_client_id !== cid) lobbyLastSeen.set(activeRoom.host_client_id, Date.now());
        lobbyHeartbeatTimer = setInterval(async () => {
          channel?.send({ type: 'mp_heartbeat', role: activeRoom?.host_client_id === cid ? 'host' : 'player' });
          if (activeRoom && activeRoom.host_client_id !== cid) {
            const seen = lobbyLastSeen.get(activeRoom.host_client_id) || 0;
            if (seen && Date.now() - seen > 18000) {
              const deadCode = activeRoom.code; activeRoom = null; activePlayers = [];
              try { await window.UnoBackend.updateRoomStatus(deadCode, 'cancelled'); await window.UnoBackend.leaveRoom(deadCode); } catch (_) {}
              window.UnoAuthUI.toast('Host terputus. Kamu telah keluar dari room.', 'warning');
              renderWaitingRoom(); refreshPublicRooms();
            }
          }
        }, 5000);
        if (activeRoom?.host_client_id === cid) lobbySweepTimer = setInterval(async () => {
          if (!activeRoom || activeRoom.status !== 'waiting') return;
          const now = Date.now();
          for (const member of [...activePlayers]) {
            if (!member.client_id || member.client_id === cid) continue;
            const seen = lobbyLastSeen.get(member.client_id) || 0;
            if (seen && now - seen > 18000) {
              lobbyLastSeen.delete(member.client_id);
              await window.UnoBackend.removeRoomPlayer(activeRoom.code, member.client_id);
              const fresh = await window.UnoBackend.getRoomSnapshot(activeRoom.code);
              if (fresh) { activeRoom = fresh.room; activePlayers = fresh.players; renderWaitingRoom(); }
            }
          }
        }, 5000);
      },
      async onRoomChange() {
        const snap = await window.UnoBackend.getRoomSnapshot(code);
        if (snap) { activeRoom = snap.room; activePlayers = snap.players; renderWaitingRoom(); }
      },
      onEvent(ev) {
        if (!ev) return;
        if (ev.fromClientId) lobbyLastSeen.set(ev.fromClientId, Date.now());
        if (ev.type === 'mp_heartbeat') {
          if (ev.role === 'host' && ev.fromClientId !== window.UnoStorage.getClientId()) lobbyLastSeen.set(ev.fromClientId, Date.now());
          return;
        }
        if (ev.type === 'mp_host_disconnect' && activeRoom) {
          const codeToLeave = activeRoom.code;
          window.UnoBackend.updateRoomStatus(codeToLeave, 'cancelled').finally(() => window.UnoBackend.leaveRoom(codeToLeave));
          activeRoom = null; activePlayers = [];
          window.UnoAuthUI.toast('Host terputus. Room dibatalkan.', 'warning');
          renderWaitingRoom(); refreshPublicRooms(); return;
        }
        if (ev.type === 'chat') {
          appendChat(ev.sender, ev.text);
          window.UnoAudio.sfx('chat');
        } else if (ev.type === 'start') {
          launchMatch(ev);
        }
      }
    });
  }


  window.addEventListener('pagehide', () => {
    if (!activeRoom || launchingMatch || leavingLobby) return;
    leavingLobby = true; clearInterval(lobbyHeartbeatTimer); clearInterval(lobbySweepTimer);
    const code = activeRoom.code;
    try { if (channel) channel.send({ type: activeRoom.host_client_id === window.UnoStorage.getClientId() ? 'mp_host_disconnect' : 'mp_disconnect' }); } catch (_) {}
    if (activeRoom.host_client_id === window.UnoStorage.getClientId()) {
      window.UnoBackend.updateRoomStatus(code, 'cancelled').catch(() => {});
    }
    window.UnoBackend.leaveRoom(code).catch(() => {});
  });

  async function doJoin(code) {
    const roleId = roleSel ? roleSel.value : 'hacker';
    const res = await window.UnoBackend.joinRoom(code, roleId);
    if (!res.ok) { window.UnoAuthUI.toast(res.msg, 'danger'); return; }
    activeRoom = res.room; activePlayers = res.players;
    connectChannel(activeRoom.code);
    if (channel && channel.notifyRoomChange) channel.notifyRoomChange();
    renderWaitingRoom();
    appendChat('Sistem', `Berhasil bergabung ke room ${activeRoom.code}`);
  }

  qs('btn-create-room').onclick = async () => {
    const mode = qs('mp-mode').value;
    const isRanked = qs('mp-type').value === 'ranked';
    const isPublic = qs('mp-vis').value === 'public';
    const maxPlayers = Number(qs('mp-max').value || 4);
    const fillBots = !isRanked && qs('mp-fill-bots').checked;
    const res = await window.UnoBackend.createRoom({
      mode, isRanked, isPublic, maxPlayers, fillBots,
      roleId: roleSel ? roleSel.value : 'hacker',
      settings: { difficulty: 'hard' }
    });
    if (!res.ok) { window.UnoAuthUI.toast(res.msg, 'danger'); return; }
    activeRoom = res.room; activePlayers = res.players;
    connectChannel(activeRoom.code);
    renderWaitingRoom();
    appendChat('Sistem', `Room ${activeRoom.code} dibuat! Bagikan kode atau link invite.`);
    refreshPublicRooms();
  };

  qs('form-join-code').onsubmit = (e) => {
    e.preventDefault();
    doJoin(qs('join-code-input').value);
  };

  qs('btn-refresh-rooms').onclick = refreshPublicRooms;

  qs('btn-copy-code').onclick = async () => {
    if (!activeRoom) return;
    try { await navigator.clipboard.writeText(activeRoom.code); window.UnoAuthUI.toast('Kode disalin: ' + activeRoom.code, 'success'); }
    catch (_) { window.UnoAuthUI.toast('Kode: ' + activeRoom.code, 'info'); }
  };

  qs('btn-copy-link').onclick = async () => {
    if (!activeRoom) return;
    const url = `${location.origin}${location.pathname}?room=${activeRoom.code}`;
    try { await navigator.clipboard.writeText(url); window.UnoAuthUI.toast('Link invite disalin!', 'success'); }
    catch (_) { window.UnoAuthUI.toast(url, 'info'); }
  };

  qs('btn-ready-mp').onclick = async () => {
    if (!activeRoom) return;
    const myCid = window.UnoStorage.getClientId();
    const me = activePlayers.find(p => p.client_id === myCid);
    const next = !(me && me.is_ready);
    await window.UnoBackend.updateRoomPlayer(activeRoom.code, { is_ready: next });
    if (me) me.is_ready = next;
    if (channel && channel.notifyRoomChange) channel.notifyRoomChange();
    const snap = await window.UnoBackend.getRoomSnapshot(activeRoom.code);
    if (snap) { activeRoom = snap.room; activePlayers = snap.players; }
    renderWaitingRoom();
  };

  qs('btn-start-mp').onclick = async () => {
    if (!activeRoom) return;
    await window.UnoBackend.updateRoomStatus(activeRoom.code, 'playing');
    const snap = await window.UnoBackend.getRoomSnapshot(activeRoom.code);
    if (snap) { activeRoom = snap.room; activePlayers = snap.players; }
    const payload = { type: 'start', players: activePlayers, hostClientId: activeRoom.host_client_id };
    if (channel) channel.send(payload);
    launchMatch(payload);
  };

  qs('btn-leave-mp').onclick = async () => {
    if (!activeRoom) return;
    const code = activeRoom.code;
    leavingLobby = true; clearInterval(lobbyHeartbeatTimer); clearInterval(lobbySweepTimer);
    if (channel && channel.notifyRoomChange) channel.notifyRoomChange();
    if (channel) { channel.close(); channel = null; }
    await window.UnoBackend.leaveRoom(code);
    activeRoom = null; activePlayers = [];
    renderWaitingRoom();
    refreshPublicRooms();
  };

  qs('mp-chat-form').onsubmit = (e) => {
    e.preventDefault();
    const inp = qs('mp-chat-input');
    const txt = inp.value.trim();
    if (!txt || !activeRoom) return;
    const now = Date.now();
    if (now - lastChatAt < 2500) {
      window.UnoAuthUI.toast('Tunggu sebentar sebelum mengirim chat lagi.', 'warning');
      return;
    }
    lastChatAt = now;
    const me = window.UnoBackend.getState().profile.display_name || 'Pemain';
    appendChat(me, txt);
    if (channel) channel.send({ type: 'chat', sender: me, text: txt });
    window.UnoAudio.sfx('chat');
    inp.value = '';
  };

  refreshPublicRooms();

  // Auto-join from invite URL ?room=CODE
  const params = new URLSearchParams(location.search);
  const autoCode = params.get('room');
  if (autoCode) doJoin(autoCode);
});
