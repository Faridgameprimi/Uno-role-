/* =====================================================================
 * Host-authoritative match sync for UNO multiplayer rooms.
 * Public snapshots never contain another player's cards. Each player gets
 * only their own private hand over the same room broadcast channel.
 * ===================================================================== */
window.UnoMultiplayerGame = (function () {
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));

  function attach(game) {
    const handoff = window.UnoStorage.getMpHandoff();
    const roomParam = new URLSearchParams(location.search).get('room');
    if (!roomParam || !handoff || String(handoff.roomCode || '').toUpperCase() !== roomParam.toUpperCase()) return null;

    const clientId = window.UnoStorage.getClientId();
    const hostClientId = handoff.hostClientId || handoff.host_client_id;
    const isHost = hostClientId === clientId;
    const roomCode = String(roomParam).toUpperCase();
    const pendingHostChoices = new Map();
    let choiceCounter = 0;
    let clientPromptTimer = null;
    let clientPromptInterval = null;
    let hostStarted = false;
    const lastSeen = new Map();
    let heartbeatTimer = null;
    let disconnectSweep = null;

    const channel = window.UnoBackend.openRoomChannel(roomCode, {
      onReady() {
        lastSeen.set(clientId, Date.now());
        handoff.players?.forEach(player => { if (player?.client_id) lastSeen.set(player.client_id, Date.now()); });
        if (!isHost && hostClientId) lastSeen.set(hostClientId, Date.now());
        heartbeatTimer = setInterval(() => send({ type: 'mp_heartbeat', role: isHost ? 'host' : 'player' }), 5000);
        if (!isHost) disconnectSweep = setInterval(async () => {
          const hostSeen = lastSeen.get(hostClientId) || 0;
          if (hostSeen && Date.now() - hostSeen > 18000) {
            clearInterval(disconnectSweep);
            try { await window.UnoBackend.updateRoomStatus(roomCode, 'cancelled'); await window.UnoBackend.leaveRoom(roomCode); } catch (_) {}
            location.href = 'index.html';
          }
        }, 5000);
        if (isHost) disconnectSweep = setInterval(() => {
          const now = Date.now();
          handoff.players?.forEach(player => {
            if (!player?.client_id || player.client_id === clientId) return;
            const seen = lastSeen.get(player.client_id) || 0;
            if (seen && now - seen > 18000) {
              lastSeen.delete(player.client_id);
              game.forfeitMultiplayerPlayer(player.client_id, 'terputus dari server');
              window.UnoBackend.removeRoomPlayer(roomCode, player.client_id).catch(() => {});
            }
          });
        }, 5000);
        const pill = document.getElementById('hud-room-pill');
        if (pill) { pill.style.display = ''; pill.textContent = `ROOM ${roomCode} · ${isHost ? 'HOST' : 'PLAYER'}`; }
        if (isHost) {
          // Do not reset a live match if Supabase re-subscribes the same tab.
          if (!hostStarted) {
            hostStarted = true;
            game.startNewGame();
          } else {
            game.publishMultiplayerState();
          }
        } else {
          channel.send({ type: 'mp_sync_req', fromClientId: clientId });
        }
      },
      async onEvent(ev) {
        if (!ev || typeof ev !== 'object') return;
        if (ev.fromClientId) lastSeen.set(ev.fromClientId, Date.now());
        if (ev.type === 'mp_heartbeat') {
          if (ev.role === 'host' && ev.fromClientId) lastSeen.set(hostClientId, Date.now());
          return;
        }
        if (ev.type === 'mp_host_disconnect' && !isHost) {
          try { await window.UnoBackend.updateRoomStatus(roomCode, 'cancelled'); await window.UnoBackend.leaveRoom(roomCode); } catch (_) {}
          location.href = 'index.html'; return;
        }
        if (ev.type === 'mp_disconnect' && isHost) {
          game.forfeitMultiplayerPlayer(ev.fromClientId, 'keluar dari match');
          window.UnoBackend.removeRoomPlayer(roomCode, ev.fromClientId).catch(() => {});
          return;
        }
        if (ev.type === 'mp_sync_req' && isHost) {
          game.publishMultiplayerState();
          return;
        }
        if (ev.type === 'mp_state' && !isHost) {
          game.applyMultiplayerSnapshot(ev.snapshot, ev.seq);
          return;
        }
        if (ev.type === 'mp_private' && !isHost && ev.to === clientId) {
          game.applyPrivateHand(ev.seq, ev.hand);
          return;
        }
        if (ev.type === 'mp_action' && isHost) {
          let accepted = false;
          try { accepted = await game.handleMultiplayerAction(ev.action || {}, ev.fromClientId); }
          catch (error) { console.warn('UNO multiplayer action failed:', error); }
          if (!accepted) game.publishMultiplayerState();
          if (ev.actionId && ev.fromClientId) {
            send({ type: 'mp_ack', to: ev.fromClientId, actionId: ev.actionId, accepted: !!accepted });
          }
          return;
        }
        if (ev.type === 'mp_ack' && !isHost && ev.to === clientId) {
          game.acknowledgeMultiplayerAction(ev.actionId, !!ev.accepted);
          return;
        }
        if (ev.type === 'mp_prompt' && !isHost && ev.to === clientId) {
          openClientPrompt(ev);
          return;
        }
        if (ev.type === 'mp_prompt_response' && isHost) {
          const pending = pendingHostChoices.get(ev.requestId);
          if (pending && pending.clientId === ev.fromClientId) {
            game.resolveMultiplayerChoice(ev.requestId, ev.value);
          }
        }
      }
    });

    function send(payload) {
      channel.send(Object.assign({}, payload, { fromClientId: clientId }));
    }

    function requestChoice(playerIndex, spec) {
      const player = game.state.players[playerIndex];
      if (!player?.clientId) return Promise.resolve(spec.type === 'shield' ? false : null);
      const requestId = `${roomCode}_${Date.now().toString(36)}_${++choiceCounter}`;
      return new Promise(resolve => {
        const timer = setTimeout(() => {
          pendingHostChoices.delete(requestId);
          resolve(spec.type === 'shield' ? false : (spec.allowNull ? null : (spec.targets?.[0]?.id ?? null)));
        }, 16000);
        pendingHostChoices.set(requestId, { clientId: player.clientId, resolve, timer });
        send({ type: 'mp_prompt', to: player.clientId, requestId, spec });
      });
    }

    function openClientPrompt(ev) {
      const backdrop = document.getElementById('choice-modal');
      const title = document.getElementById('choice-title');
      const desc = document.getElementById('choice-desc');
      const body = document.getElementById('choice-body');
      const cancel = document.getElementById('choice-cancel');
      const timerBar = document.getElementById('skill-timer-bar');
      if (!backdrop || !title || !desc || !body) return;
      clearTimeout(clientPromptTimer);
      clearInterval(clientPromptInterval);
      title.textContent = ev.spec?.title || 'Pilih Aksi';
      desc.textContent = ev.spec?.desc || 'Pilih sebelum masa tamat.';
      const spec = ev.spec || {};
      let choices = [];
      let allowNull = !!spec.allowNull;
      if (spec.type === 'color') {
        choices = (spec.includeWild ? ['red','yellow','green','blue','wild'] : ['red','yellow','green','blue']).map(value => ({
          value, label: ({ red: 'Merah', yellow: 'Kuning', green: 'Hijau', blue: 'Biru', wild: 'Wild / Hitam' })[value], cls: value
        }));
      } else if (spec.type === 'target') {
        choices = (spec.targets || []).map(target => ({
          value: target.id,
          label: `${target.name}${target.roleId ? ` · ${window.UnoRoles.getRole(target.roleId).name}` : ''} · ${target.handCount} Kartu`,
          cls: 'target'
        }));
      } else if (spec.type === 'shield') {
        choices = [{ value: true, label: 'Pantulkan Serangan', cls: 'blue' }, { value: false, label: 'Terima Serangan', cls: 'red' }];
      } else if (spec.type === 'ghoust') {
        choices = (spec.options || []).map(option => ({ value: option, label: option.label, image: option.img, cls: 'target' }));
      }

      body.innerHTML = `<div class="mp-prompt-grid">${choices.map((choice, index) => `
        <button type="button" class="${spec.type === 'color' ? `color-btn ${choice.cls}` : 'mp-prompt-choice'}" data-choice="${index}">
          ${choice.image ? `<img src="${escapeHtml(choice.image)}" alt="">` : ''}<span>${escapeHtml(choice.label)}</span>
        </button>`).join('')}</div>`;
      if (cancel) {
        cancel.style.display = allowNull ? 'inline-flex' : 'none';
        cancel.onclick = () => respond(null);
      }
      if (timerBar) { timerBar.style.width = '100%'; timerBar.classList.remove('urgent'); }
      backdrop.classList.add('open');
      body.querySelectorAll('[data-choice]').forEach(button => {
        button.addEventListener('click', () => {
          const selected = choices[Number(button.dataset.choice)];
          if (selected) respond(selected.value);
        });
      });
      const promptStartedAt = Date.now();
      clientPromptInterval = setInterval(() => {
        const left = Math.max(0, 15000 - (Date.now() - promptStartedAt));
        if (timerBar) {
          timerBar.style.width = `${(left / 15000) * 100}%`;
          timerBar.classList.toggle('urgent', left <= 4000);
        }
      }, 100);
      clientPromptTimer = setTimeout(() => respond(spec.type === 'shield' ? false : (allowNull ? null : (choices[0]?.value ?? null))), 15000);

      function respond(value) {
        clearTimeout(clientPromptTimer);
        clearInterval(clientPromptInterval);
        backdrop.classList.remove('open');
        send({ type: 'mp_prompt_response', requestId: ev.requestId, value });
      }
    }

    function resolveChoice(requestId, value) {
      const pending = pendingHostChoices.get(requestId);
      if (!pending) return;
      clearTimeout(pending.timer);
      pendingHostChoices.delete(requestId);
      pending.resolve(value);
    }

    game.setMultiplayerTransport(send, requestChoice, resolveChoice);
    if (!isHost) game.waitForMultiplayer();

    let closing = false;
    function announceLeave() {
      if (closing) return;
      closing = true;
      try { send({ type: isHost ? 'mp_host_disconnect' : 'mp_disconnect' }); } catch (_) {}
      if (isHost) window.UnoBackend.updateRoomStatus(roomCode, 'cancelled').catch(() => {});
      window.UnoBackend.leaveRoom(roomCode).catch(() => {});
    }
    window.addEventListener('pagehide', announceLeave);
    window.addEventListener('beforeunload', announceLeave);
    return { channel, isHost, roomCode, close() {
      clearInterval(heartbeatTimer); clearInterval(disconnectSweep);
      window.removeEventListener('pagehide', announceLeave);
      window.removeEventListener('beforeunload', announceLeave);
      announceLeave(); channel.close();
    } };
  }

  return { attach };
})();
