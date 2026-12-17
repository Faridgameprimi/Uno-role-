# UNO Role / UNO No Mercy — Multiplayer Sync & UI Fix Report

## Ringkasan

Patch ini menambah gameplay multiplayer realtime host-authoritative di atas room channel sedia ada, membetulkan chat No Mercy, menambah pemilihan role individu dalam waiting room UNO Role, dan memperkemas paparan match serta seat pemain. Fungsi solo, bot, UNO No Mercy, 15 role, skill, timer, chat dan sistem ranking asal dikekalkan.

## Perubahan utama

### Gameplay multiplayer

- Fail baharu `js/mp-game.js` menyambungkan engine ke room channel.
- Host mengawal deck, semua tangan, giliran, timer, kesan kad/skill dan keputusan match. Klien menghantar aksi `play`, `draw`, `skill` atau `restart`; host memeriksa identiti pemain, seat, giliran, status pemain dan kesahan kad sebelum memprosesnya.
- Host menerbitkan snapshot state dengan nombor urutan (`seq`). Snapshot awam menyertakan jumlah kad lawan, bukan isi tangan mereka; setiap klien menerima payload tangan sendiri melalui mesej yang ditujukan kepada `client_id` tersebut.
- Prompt yang memerlukan keputusan pemain lain (warna Wild, sasaran kad 7/skill, Shield dan pilihan Ghoust) dihantar ke klien yang berkenaan dan hasil pilihan dikembalikan kepada host.
- Aksi klien mendapat acknowledgement. Jika host menolak aksi atau tidak memberi jawapan, input klien dibuka semula supaya UI tidak terkunci selama-lamanya.
- Klien boleh menghantar permintaan `mp_sync_req` untuk menerima snapshot terkini selepas sambungan semula, selagi tab host masih hidup. Host tidak memulakan semula game jika channel yang sama sekadar re-subscribe.
- Tangan dan keputusan match untuk pemain bukan host turut dipaparkan/direkodkan. Restart match mereset status rekod keputusan untuk pusingan seterusnya.
- Kad 7 kini menggunakan sasaran sebenar yang dipilih pemain; sebelum ini kod host boleh menimpa pilihan tersebut dengan sasaran rawak.
- Ghoust yang sah dipilih melalui selector waiting room tidak lagi ditukar kepada Hacker oleh host kerana jadual `room_players` sedia ada tidak menyimpan medan unlock Ghoust.

### Chat dan role selection

- `js/uno-no-mercy.js` diperbetulkan: setup chat sebelum ini tersarang di dalam handler butang muzik akibat penutup blok yang hilang, jadi chat boleh gagal berfungsi.
- `js/multiplayer-ui.js` menambah selector role pada seat pemain sendiri untuk room UNO Role. Role yang sudah dipilih pemain lain dan role Ghoust yang belum dibuka dinyahaktifkan dalam pilihan.
- Tukar role menetapkan semula status `is_ready`, jadi pemain perlu bersedia semula selepas menukar role.
- `joinRoom()` mengira seat kosong dengan betul walaupun seat `0` tersedia.

### UI match

- Waiting-room seat, kad pemain, role picker, badge room, modal prompt multiplayer dan susun atur mudah alih diperkemas dalam `css/style.css` dan `css/table.css`.
- HUD match menunjukkan kod room dan status HOST/PLAYER.
- Butang Chat dikekalkan pada kedua-dua mod UNO Role dan No Mercy.

## Fail yang disentuh / ditambah

- `js/engine.js`
- `js/mp-game.js` (baharu)
- `js/backend.js`
- `js/multiplayer-ui.js`
- `js/uno-role.js`
- `js/uno-no-mercy.js`
- `uno-role.html`
- `uno-no-mercy.html`
- `css/style.css`
- `css/table.css`
- `README.md`
- `AUDIT-REPORT.md`

Fail asal, aset kad, aset role, avatar, audio dan `supabase/schema.sql` dikekalkan.

## Database dan had operasi

- Tiada perubahan skema atau migrasi diperlukan; protokol menggunakan jadual `rooms` dan `room_players` sedia ada.
- State match masih berjalan pada tab host (model host-authoritative melalui room broadcast), bukan pada server game berasingan. Host perlu kekal online; tiada failover automatik apabila host menutup tab atau terputus sepenuhnya.
- Payload tangan dihantar melalui room broadcast dan disaring mengikut penerima di aplikasi. Ini bukan mekanisme anti-cheat kriptografi terhadap klien yang diubah suai atau pengguna yang memeriksa mesej broadcast mentah.

## Pemeriksaan yang dijalankan

- `node --check` untuk semua `js/*.js` dan `netlify/functions/config.js`: lulus.
- Smoke test protokol dengan mock channel: lulus untuk host-start guard, routing aksi host + acknowledgement, dan permintaan sync klien.
- Smoke test engine: lulus untuk room handoff, pemetaan seat/local player, snapshot awam, penghantaran tangan per pemain, dan statistik skill.
- Semakan struktur: `room_players` kekal menggunakan primary key komposit `(room_code, client_id)`; tiada migrasi SQL baharu.
- Ujian live Supabase dua peranti belum dapat dijalankan dalam persekitaran ini kerana ia memerlukan URL, anon key dan project Supabase milik pemilik projek. Ujian sebenar perlu dibuat selepas ZIP dipasang di deployment.

## Senarai ujian selepas deploy

1. Buat room UNO Role dengan dua peranti/browser berbeza, pilih role berbeza, ubah role, dan pastikan status ready perlu ditekan semula.
2. Mula match; pastikan kad, jumlah kad lawan, warna aktif, giliran, arah dan timer berubah pada kedua-dua klien.
3. Cuba kad Wild, kad 7, draw, stack +kad, dan skill yang meminta pilihan pemain.
4. Cuba role Shield untuk menerima/pantulkan serangan, serta role Ghoust pada akaun yang telah unlock.
5. Uji chat semasa match di UNO Role dan No Mercy.
6. Putuskan sambungan klien dan sambungkan semula; pastikan klien mendapat state terbaru selagi host kekal aktif.
7. Tamatkan match; pastikan semua pemain mendapat ranking dan rekod match mereka sendiri. Gunakan Main Lagi untuk match seterusnya.
8. Ulang ujian SOLO dengan bot untuk pastikan mode lama masih berfungsi.
