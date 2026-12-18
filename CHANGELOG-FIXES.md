# Update 2026-12-17

## Perubahan dalam paket ini
- Host keluar dari room: room dihapus beserta room_players agar tidak tertinggal sebagai room hantu.
- Satu akun online dibatasi pada satu room melalui unique index pada `room_players.user_id`.
- Deteksi disconnect pemain non-host selama match memakai heartbeat 5 detik; host menandai pemain yang terputus sebagai kalah.
- Role room dikunci oleh trigger database setelah status room menjadi `playing`.
- Cooldown chat lobby 2,5 detik.
- Bot memakai waktu berpikir yang lebih manusiawi dan bervariasi.
- Elo PvP/Solo dibatasi 100–4000 dengan tier Rookie, Bronze, Silver, Gold, Platinum, Diamond, Master, Grandmaster.
- Profil mendukung email yang terhubung ke akun, upload avatar, ganti password, dan riwayat pertandingan akun sendiri.
- Perbaikan hit-testing kartu untuk sentuhan/perangkat mobile dan penyegaran permukaan UI glass.
- Riwayat pertandingan dapat dibaca untuk tampilan profil publik melalui kebijakan RLS yang ditambahkan.

## Langkah deploy
1. Backup database Supabase terlebih dahulu.
2. Jalankan `supabase/schema.sql` di Supabase SQL Editor. Jika project sudah berisi data, periksa kemungkinan akun yang terdaftar di lebih dari satu room sebelum membuat unique index.
3. Pastikan bucket `avatars` tersedia. SQL di atas membuat bucket publik dengan batas 3 MB dan tipe PNG/JPEG/WebP.
4. Deploy isi folder project ke GitHub seperti biasa.
5. Uji minimal dua akun berbeda di dua browser/perangkat: create room, join, ready, start, play card, disconnect, dan host leave.

## Batasan yang perlu diketahui
- Mode lokal tanpa Supabase hanya mendukung komunikasi antar-tab/perangkat yang berbagi konteks BroadcastChannel; proteksi satu akun bergantung pada database online.
- Heartbeat dan keputusan forfeit berjalan melalui host-authoritative match. Jika host sendiri menutup browser/perangkat, tidak ada server game terpisah yang dapat melanjutkan adjudikasi match.
- Spectator setelah kalah menggunakan tampilan board match yang tetap tersinkron; fitur pencarian profil global dengan halaman statistik khusus belum dibuat sebagai halaman terpisah.
- Penggantian password dan upload foto memerlukan akun Supabase online.

## Liquid Glass UI Refresh (2026-12-17)
- Refreshed the shared visual system with a dark navy palette and cyan/blue accents.
- Added translucent glass surfaces, softer borders, deeper layered shadows, and restrained hover transitions.
- Updated lobby hero, mode cards, profile/rank panels, room creation, waiting room, chat, and modal surfaces.
- Refined the game HUD, felt table, center discard area, and player controls while retaining existing DOM IDs and game logic.
- Added responsive adjustments and reduced-motion support.


## 2026-12-18 — Modal Scroll, Player Nameplates & Friend Requests
- Fixed account/profile, in-game settings, game-over, and social/admin overlays so long content can scroll on mobile with safe-area support.
- Moved opponent nameplates outside the oval wooden tabletop; the felt now contains the card piles and play area only.
- Friend requests now detect existing friendships and pending requests in either direction, accept an incoming request when the other player is added back, and allow retrying a declined outgoing request.
- Added a visible outgoing-request list and proper error handling/refresh behavior for friend actions.
- Re-run `supabase/migration-v3-features.sql` in Supabase SQL Editor to add the safe retry policy for declined requests.
- Validation: all JavaScript files pass `node --check`; CSS brace counts match; ZIP integrity test passes. Live Supabase/browser multiplayer testing remains required after deployment.


## 2026-12-18 — Controls no longer cover the table
- Moved the player hand and action controls outside the oval felt in UNO Role and UNO No Mercy.
- The oval table now contains only the central play area and cards.
- Mobile portrait and desktop layouts place the hand and controls in a dedicated area below the table.
- Reduced control-panel opacity and blur so it cannot visually obscure cards.
- Moved opponent nameplates into a separate layer outside the table surface.


## 2026-12-18 — Touch cards, settings & liquid glass

- Removed negative card overlap in the player hand. Cards now use independent hitboxes and horizontal spacing so a neighboring card cannot cover the tap target. Applied to the shared game engine (UNO Role and No Mercy).
- Kept the in-match settings control visible above the table and added a pulsing direction marker to the active turn indicator.
- Fixed a misplaced closing brace in the UNO Role controller that prevented in-match settings listeners from being initialized until the music button was clicked.
- Added a top-left lobby settings shortcut and lobby controls for SFX, music, music volume, SFX volume, and the existing bot difficulty setting.
- Restyled the lobby with a neutral charcoal, iOS-inspired liquid-glass treatment instead of the blue-toned panels.
- Added a role-pick sound cue.

### Not included in this patch

The full ranked draft flow (each player bans one role, then picks one role, reveals everyone’s picks, and only then starts the match) is not yet implemented. It needs coordinated lobby/game state changes on the multiplayer host and clients; this patch does not pretend to enable that ranked flow.

## Mobile match HUD correction — 2026-12-18
- Fixed the match header on narrow mobile screens so the left-side navigation/status and right-side actions can wrap without horizontal clipping.
- Changed the in-match action area to a two-column responsive grid on screens up to 680px wide; Chat, Pengaturan, Ulang, and other available actions remain inside the viewport.
- Kept the desktop/tablet header layout unchanged.
- Bumped the table stylesheet cache version in UNO Role and UNO No Mercy pages.

## 2026-12-18 — Disconnect cleanup & spectator flow
- Added lobby heartbeat monitoring: abandoned waiting-room memberships are removed by the host after a missed heartbeat window.
- Added match heartbeat monitoring: disconnected players are forfeited by the host; a disconnected host cancels the room and connected clients return to the lobby.
- Added best-effort room membership cleanup on `pagehide` / `beforeunload` and explicit spectator exit.
- Added spectator state for eliminated players and players who finish their hand. They can watch the remaining players and leave to the lobby at any time.
- Added multi-winner tracking: players who empty their hand (and the Role-mode Phamtom passive winner) are recorded as winners; the match continues for the remaining players.
- Applied the shared engine flow to UNO Role and UNO No Mercy, including bot and multiplayer matches. No Supabase schema migration was added.
- Validation: all JavaScript files pass `node --check`. Live multi-account Supabase/browser testing is still required.
