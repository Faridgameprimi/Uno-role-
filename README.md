# UNO Role (By Mrfarid)

Game kartu web **UNO Role** terinspirasi dari **UNO Show 'em No Mercy**, dibangun murni dengan **HTML, CSS, dan JavaScript** (tanpa framework/build step), lengkap dengan:
- Mode **UNO No Mercy** (`uno-no-mercy.html`)
- Mode **UNO Role** dengan **15 Role unik** (`uno-role.html`)
- Sistem **Register / Login / Guest**, **Player Data**, **Match History**, **Leaderboard lokal**, dan **Export/Import JSON**
- **5 Level Bot AI**: Easy, Normal, Hard, Super Hard, Impossible
- **Pengaturan lengkap**: Kartu awal (7 / 12 / 24), Limit Kalah Mercy (24 / 48 / 72), Jumlah Bot (1–3), Timer Kartu & Timer Skill
- **Animasi meja realistis** (deal, place, draw, swap, burn, shield reflect, rewind, glitch, confetti)
- **Web Audio API Soundtrack & Sound FX** (tanpa ketergantungan file audio eksternal)
- **70 Aset PNG Kartu UNO No Mercy** + **16 Aset PNG Kartu Role**

## Cara Upload ke GitHub & Deploy ke Vercel
1. Ekstrak folder `uno-role-by-mrfarid` lalu push semua isinya ke repository GitHub baru.
2. Buka [vercel.com](https://vercel.com), klik **Add New Project**, pilih repo GitHub tersebut.
3. Framework Preset: **Other** (static site, tidak perlu build command).
4. Klik **Deploy** — selesai!

## Catatan Penyimpanan Akun
Karena berjalan murni di sisi klien (static hosting GitHub/Vercel tanpa server backend), akun register/login dan data pemain disimpan aman di `localStorage` browser dengan hash password SHA-256 + salt. Gunakan fitur **Export Data (JSON)** di halaman Profil untuk backup atau pindah perangkat.

## Daftar 15 Role
| Role | Skill | Cooldown |
| --- | --- | --- |
| Hacker | Bebas letak kartu apa saja (gimmick nonaktif) | 4 pusingan |
| Shield | Anti & pantul balik kartu gimmick ke penyerang | 2 pusingan |
| Nezam | Bakar semua kartu berdasarkan 1 warna pilihan | 3 pusingan |
| Mayor | Buang semua kartu di tangan yang berasal dari gimmick musuh | 3 pusingan |
| Ghoust | Troll OP: Kontrol/ubah kartu gimmick (terbuka setelah menang 1x) | 5 pusingan |
| Spammer | Spam semua kartu warna sama sekaligus (tidak bisa saat stack aktif) | 2 pusingan |
| Rewind | Putar balik state permainan ke awal pusingan sebelumnya | 2 pusingan |
| Andiko | Salin role & skill lawan (mulai cooldown setengah, kecuali role terkunci) | No |
| Whitejack | Teka warna kartu lawan: Benar buang 4 terlemah, Salah tambah 4 | 2 pusingan |
| Blackjack | Teka warna kartu lawan: Benar lawan +4, Salah kamu +4 | 2 pusingan |
| Purplejack | Teka warna kartu lawan: Benar beri 4 terlemah (Bounty/Shield), Salah ambil 4 acak | 3 pusingan |
| Bounty | Lock 1 pemain agar semua gimmick tambah dialihkan ke dia | 2 pusingan |
| Time Assasin | Reset lawan di bawah kartu awal ke kartu awal (maks. Limit - 1) | 10 pusingan |
| Phamtom | Passive: Mulai Pusingan 2, tepat 10 kartu langsung MENANG | No |
| Joker | Passive: Lawan tersisa 1 kartu (UNO) otomatis tukar tangan | No |
