# UNO Role (By Mrfarid) — Multiplayer & Ranked Edition

Game kartu web **UNO Role** (terinspirasi **UNO Show 'em No Mercy**) dengan:
- **Multiplayer realtime + Room Code**: room publik/privat, invite link, waiting room, chat, penyegerakan giliran dan state match.
- **Pilihan role setiap pemain** di waiting room UNO Role; role yang sama tidak boleh dipilih oleh dua pemain serentak melalui UI.
- **Register & Login** berbasis Supabase Auth + PostgreSQL + RLS.
- **Sistem Level/XP**, **Ranked PvP Elo**, dan **Solo Elo** terpisah.
- **Solo vs bot**, UNO No Mercy, 15 role, skill, timer, rewind, Mercy Rule, soundtrack dan SFX.
- **UI responsif** untuk Desktop dan Mobile.

## Cara main multiplayer
1. Buka **Multiplayer**, buat room atau masukkan kode room.
2. Dalam waiting room UNO Role, setiap pemain pilih role sendiri daripada kad seat masing-masing.
3. Selepas pilih role, tekan **Saya Siap**. Host hanya boleh mula apabila cukup pemain dan semua pemain sudah siap.
4. Host menjadi pengawal state match (deck, giliran, timer dan kesan kad). Pemain lain menghantar aksi dan menerima state terkini melalui room channel.
5. Semasa match, chat masih tersedia melalui butang **Chat** di HUD.

**Nota sambungan:** Host perlu kekal membuka halaman match sepanjang permainan kerana state autoritatif berjalan pada tab host. Pemain lain boleh meminta sync semula apabila channel mereka tersambung kembali selagi host masih aktif. Jika host menutup tab atau kehilangan sambungan sepenuhnya, match tidak mempunyai server-side failover.

## Setup GitHub → Supabase → Vercel atau Netlify
1. Buat project di [supabase.com](https://supabase.com), buka **SQL Editor → New query**, jalankan `supabase/schema.sql` (untuk project baharu).
2. Di Supabase **Authentication → Providers → Email**, matikan **Confirm email** jika mahu akaun baru terus boleh login.
3. Push folder projek ini ke repository GitHub.
4. Import repo di [Vercel](https://vercel.com/new) dengan Framework Preset **Other** dan Root Directory yang berisi `index.html`.
5. Tambahkan Environment Variables di Vercel → Project Settings → Environment Variables:
   - `SUPABASE_URL` = Project URL Supabase
   - `SUPABASE_ANON_KEY` = Supabase Publishable Key (`sb_publishable_...`) atau anon public key project lama. Jangan gunakan `service_role`/secret key.
   Pilih **Production and Preview**.
6. Jalankan semula deployment (Redeploy). File `api/config.js` menyediakan endpoint Vercel `/api/config` yang dibaca otomatis oleh website.

Untuk Netlify, konfigurasi `netlify.toml` dan function Netlify sedia ada tetap boleh digunakan.

**Database:** patch multiplayer ini menggunakan struktur `rooms` dan `room_players` sedia ada. Tiada migrasi tambahan diperlukan jika `supabase/schema.sql` asal projek ini sudah digunakan.

> Tanpa setup Supabase, projek masih mempunyai Mode Lokal termasuk BroadcastChannel untuk ujian dua tab pada peranti yang sama. Untuk GitHub Pages, isi `js/config.js` atau gunakan tetapan DB dalam navbar.


Lihat `CHANGELOG-FIXES.md` untuk catatan perbaikan dan langkah deploy terbaru.


## Liquid Glass UI 2.0 (17 Dec 2026)
The lobby, room, modal, settings, role tiles, tables, and match surfaces use a refreshed dark-navy/cyan glass visual system. Stylesheet URLs include a version query to force browsers/CDNs to fetch the new CSS after deployment. Upload the contents of this project folder to the repository root and redeploy; do not upload the outer ZIP folder as an extra nested directory.
