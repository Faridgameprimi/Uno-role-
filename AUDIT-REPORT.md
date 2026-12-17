# UNO Role / UNO No Mercy — Audit Patch Report

## Perubahan yang diterapkan

- `js/config.js`, `netlify/functions/config.js`: normalisasi URL Supabase membuang trailing slash dan akhiran `/rest/v1`.
- `js/backend.js`: antrean broadcast Supabase hingga `SUBSCRIBED`; channel room dimultiplex agar pemanggilan dalam halaman yang sama memakai satu channel; `joinRoom()` memakai upsert dengan conflict target yang sesuai skema; promosi host saat host keluar; timestamp lokal room diperbarui.
- `js/engine.js`: mercy limit 25; timer memakai `turnTimer || turnSeconds` dan radius SVG aktual; random role; `startNewGame(roleId)`; penguncian input saat pemilihan warna Wild; reset `lastAttackerIdx` untuk Hacker; pembatasan Spammer saat stack; Andiko tidak dapat menyalin Andiko; bersihkan Bounty saat KO; timeout kartu 7 memilih target otomatis; validasi giliran bot berdasarkan object kursi; hasil PvP hanya dibaca bila URL mengandung `?room=`; banner Elo tidak menumpuk; jumlah menang diperbarui setelah hasil backend; markup ranking memakai tabel dan avatar/nama di-escape.
- `js/multiplayer-ui.js`: nilai `0`/`false` tidak tertimpa fallback truthy pada data seat dan konfigurasi; `player_count` memakai nullish fallback.
- `js/uno-role.js`, `js/uno-no-mercy.js`, `uno-no-mercy.html`: chat in-game memakai channel room bersama, tombol chat No Mercy di header, dan handler chat dengan escaping HTML. Akses role memakai optional chaining dan `localPlayerIndex`.
- `js/rank.js`: pilihan avatar dibatasi pada 15 role resmi yang memiliki PNG; `ghoust` mengarah ke `ghoust.png`; avatar role tidak menerima path arbitrary.
- `css/style.css`, `css/table.css`: alias `.btn-gold` dan styling `.bot-avatar`.
- `js/audio.js`: SFX `error`, `urgent`, `deal`, `place`, `burn`, `lock`, `gimmick`; refresh audio memuat ulang state dan gain SFX diperbarui langsung.
- `js/auth-ui.js`: URL override dan anon key divalidasi sebelum disimpan/reload.
- `js/storage.js`: `clearAll()` turut membersihkan handoff multiplayer dan room lokal.

## Batasan penting yang belum selesai

**Host-authoritative gameplay multiplayer belum selesai di patch ini.** Backend sekarang mempunyai transport room tunggal, antrean broadcast, dan jalur chat; tetapi engine belum mengimplementasikan keseluruhan protokol gameplay `mp_state`, `mp_action`, `mp_prompt`, `mp_fx`, `seq`, dan `sync_req`, termasuk otorisasi aksi per kursi, snapshot state host, pemulihan reconnect, serta pemetaan tangan privat pemain. Karena itu engine dibuat *fail-closed*: jika URL mengandung `?room=CODE`, ia tidak memulai match bot lokal yang dapat disalahartikan sebagai PvP tersinkron. Multiplayer gameplay perlu tahap implementasi dan pengujian terpisah sebelum diaktifkan.

Tidak ada perubahan pada `supabase/schema.sql` dan tidak diperlukan migrasi tabel.

## Pemeriksaan

- `node --check` untuk seluruh `js/*.js` dan `netlify/functions/config.js`: lulus.
- Audit aset avatar role: role resmi diarahkan ke PNG yang tersedia pada `assets/roles/`.
- `assets/cards/`: aset dipertahankan; tidak ada file kartu yang dihapus.
- `supabase/schema.sql`: tetap menggunakan primary key komposit `room_players(room_code, client_id)`; upsert memakai `onConflict: 'room_code,client_id'`.
- Pemeriksaan DOM statis: masing-masing halaman game memiliki satu tombol `#btn-mp-chat` dan satu `#mp-chat-drawer`.

## Skenario uji manual yang disarankan

1. Solo: mulai UNO Role dan No Mercy, main kartu warna biasa, Wild, draw, skill, dan restart beberapa kali.
2. Mercy: tarik hingga 25 kartu dan pastikan KO terjadi tepat pada 25.
3. Timer: pastikan lingkaran timer penuh pada awal giliran dan berkurang sampai nol.
4. Role: uji Hacker ketika stack aktif, Spammer saat stack aktif dan saat top card Wild, Andiko vs Andiko, serta Bounty saat owner/target KO.
5. Timeout: biarkan giliran habis ketika kartu legal pertama adalah 7; pastikan tidak ada modal target yang menggantung.
6. Hasil: selesaikan match, klik Main Lagi beberapa kali, pastikan hanya satu banner Elo dan total menang diperbarui.
7. Security: gunakan nama/avatar dengan karakter `<`, `>`, kutip, dan string `role:...`; pastikan tidak menjadi HTML aktif.
8. Room backend: uji dua tab pada room lokal, double-click Gabung, kirim chat, keluar sebagai host, dan periksa promosi host.
9. Supabase: uji antrean pesan sebelum `SUBSCRIBED`, join ganda, serta host leave dengan skema saat ini.
10. URL `?room=CODE`: pastikan engine tidak menjalankan bot lokal; pesan status akan menunjukkan bahwa gameplay sync belum tersedia.
