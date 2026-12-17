# UNO Role (By Mrfarid) — Multiplayer & Ranked Edition

Game kartu web **UNO Role** (terinspirasi **UNO Show 'em No Mercy**) dengan:
- **Multiplayer Online + Room Code** (6 karakter + invite link `?room=KODE` + public rooms + waiting room + chat)
- **Register & Login asli berbasis PostgreSQL** (Supabase Auth bcrypt + RLS + anti-cheat trigger)
- **Sistem Level/XP**, **Ranked PvP Elo**, dan **Solo Elo** terpisah (tier Bronze → Legend)
- **Auto-Rapikan kartu setiap 1 pusingan** (animasi gelombang + SFX shuffle)
- **Soundtrack & SFX Web Audio baru** (Dynamics Compressor, Reverb, 3 track adaptif)
- **UI Underground Card Club** editorial & responsif Desktop + Mobile

## Setup GitHub → Supabase → Netlify
1. Buat project gratis di [supabase.com](https://supabase.com), buka **SQL Editor → New query**, jalankan `supabase/schema.sql`.
2. Di Supabase **Authentication → Providers → Email**, matikan **Confirm email** agar akun baru langsung bisa login.
3. Push folder `uno-role-by-mrfarid/` ke repository GitHub baru.
4. Import repo di [netlify.com](https://app.netlify.com) (build command kosong, otomatis baca `netlify.toml`).
5. Tambahkan Environment Variables di Netlify:
   - `SUPABASE_URL` = Project URL Supabase
   - `SUPABASE_ANON_KEY` = anon public key Supabase (bukan `service_role`)
6. Trigger Redeploy — selesai!

> Tanpa setup Supabase pun game tetap bisa dimainkan dalam **Mode Lokal** (termasuk uji multiplayer antar 2 tab browser di perangkat yang sama via BroadcastChannel). Alternatif cepat untuk GitHub Pages: isi `js/config.js` atau klik tombol **DB** di navbar.
