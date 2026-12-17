/* =========================================================
 * UNO Role (By Mrfarid) - Complete 15 Role Definitions
 * ========================================================= */
(function () {
  const ROLES = [
    {
      id: "hacker",
      name: "Hacker",
      cooldown: 4,
      cdLabel: "4 pusingan",
      type: "active",
      accent: "#00ff88",
      image: "assets/roles/hacker.png",
      short: "Bebas letak kartu apa saja",
      desc: "Bebas meletakkan kartu apa saja walaupun warna/angka berbeda (fungsi gimmick kartu dimatikan saat pakai skill)."
    },
    {
      id: "shield",
      name: "Shield",
      cooldown: 2,
      cdLabel: "2 pusingan",
      type: "reaction",
      accent: "#38d4ff",
      image: "assets/roles/shield.png",
      short: "Anti & pantul card gimmick",
      desc: "Kebal terhadap card gimmick (+2/+4/+6/+10/Rev+4/Roulette). Aktifkan sebelum diserang atau reaksi otomatis untuk memantulkannya balik ke penyerang!"
    },
    {
      id: "nezam",
      name: "Nezam",
      cooldown: 3,
      cdLabel: "3 pusingan",
      type: "active",
      accent: "#ff7620",
      image: "assets/roles/nezam.png",
      short: "Bakar kartu sesuai 1 warna",
      desc: "Pilih 1 warna, lalu bakar & buang SEMUA kartu dengan warna tersebut dari tanganmu sekaligus!"
    },
    {
      id: "mayor",
      name: "Mayor",
      cooldown: 3,
      cdLabel: "3 pusingan",
      type: "active",
      accent: "#ffce40",
      image: "assets/roles/mayor.png",
      short: "Buang kartu dari gimmick musuh",
      desc: "Buang SEMUA kartu di tanganmu yang berasal dari gimmick/serangan musuh (bertanda ungu 'G'), bukan kartu awal atau ambil manual."
    },
    {
      id: "ghoust",
      name: "Ghoust",
      cooldown: 5,
      cdLabel: "5 pusingan",
      type: "active",
      requiresWin: true,
      accent: "#c478ff",
      image: "assets/roles/ghoust.png",
      short: "Troll OP: Kontrol card gimmick",
      desc: "Terbuka setelah kamu MENANG minimal 1 match! Setiap 5 pusingan kamu bisa mengubah 1 kartu di tanganmu menjadi gimmick OP (+10/+6/Rev+4/Roulette/Discard All/dll.)."
    },
    {
      id: "spammer",
      name: "Spammer",
      cooldown: 1,
      cdLabel: "1 pusingan",
      type: "active",
      accent: "#ff48ac",
      image: "assets/roles/spammer.png",
      short: "Spam semua kartu warna sama",
      desc: "Setiap 1 pusingan, pilih 1 warna yang cocok dengan kartu meja lalu letakkan SEMUA kartu warna tersebut sekaligus (gimmick dinonaktifkan)."
    },
    {
      id: "rewind",
      name: "Rewind",
      cooldown: 2,
      cdLabel: "2 pusingan",
      type: "active",
      accent: "#6eafff",
      image: "assets/roles/rewind.png",
      short: "Putar waktu ke pusingan sebelumnya",
      desc: "Memutar balik seluruh keadaan meja (kartu semua pemain, top card, warna aktif, stack) ke awal giliranmu sebelumnya!"
    },
    {
      id: "andiko",
      name: "Andiko",
      cooldown: 0,
      cdLabel: "No",
      type: "active",
      accent: "#48f2ca",
      image: "assets/roles/andiko.png",
      short: "Copy role salah satu player",
      desc: "Salin role & skill dari pemain/bot lain di meja! Bisa digunakan langsung tanpa cooldown untuk berubah menjadi role mereka."
    },
    {
      id: "whitejack",
      name: "Whitejack",
      cooldown: 2,
      cdLabel: "2 pusingan",
      type: "active",
      accent: "#f0f4ff",
      image: "assets/roles/whitejack.png",
      short: "Teka kartu: Benar -4, Salah +4",
      desc: "Pilih target lawan dan tebak 1 warna di tangannya. BENAR: buang 4 kartu dari tanganmu! SALAH: ambil 4 kartu dari deck!"
    },
    {
      id: "blackjack",
      name: "Blackjack",
      cooldown: 2,
      cdLabel: "2 pusingan",
      type: "active",
      accent: "#ff4a56",
      image: "assets/roles/blackjack.png",
      short: "Teka kartu: Benar lawan +4",
      desc: "Pilih target lawan dan tebak 1 warna di tangannya. BENAR: target wajib tambah 4 kartu! SALAH: kamu tambah 4 kartu!"
    },
    {
      id: "purplejack",
      name: "Purplejack",
      cooldown: 3,
      cdLabel: "3 pusingan",
      type: "active",
      accent: "#d280ff",
      image: "assets/roles/purplejack.png",
      short: "Teka kartu: Benar beri 4 kartu",
      desc: "Pilih target lawan dan tebak 1 warna di tangannya. BENAR: berikan 4 kartu dari tanganmu ke target! SALAH: ambil 4 kartu dari target!"
    },
    {
      id: "bounty",
      name: "Bounty",
      cooldown: 2,
      cdLabel: "2 pusingan",
      type: "active",
      accent: "#ffb22a",
      image: "assets/roles/bounty.png",
      short: "Lock player & alihkan gimmick",
      desc: "Lock 1 pemain/bot sampai giliranmu berikutnya. Semua efek tambah kartu (+2/+4/+6/+10/Roulette) di meja akan dialihkan ke target yang di-lock!"
    },
    {
      id: "time_assasin",
      name: "Time Assasin",
      cooldown: 10,
      cdLabel: "10 pusingan",
      type: "active",
      accent: "#ff5c70",
      image: "assets/roles/time_assasin.png",
      short: "Reset semua lawan ke kartu awal",
      desc: "Ulang jumlah kartu SEMUA pemain/bot lain kembali ke kartu awal permainan, sedangkan kartu di tanganmu TIDAK berubah!"
    },
    {
      id: "phamtom",
      name: "Phamtom",
      cooldown: 0,
      cdLabel: "No (Passive)",
      type: "passive",
      accent: "#7ce8f2",
      image: "assets/roles/phamtom.png",
      short: "Tepat 10 kartu = MENANG",
      desc: "Passive OP! Jika jumlah kartu di tanganmu tepat 10 kartu (setelah bermain/menarik kartu), kamu langsung dinyatakan MENANG!"
    },
    {
      id: "joker",
      name: "Joker",
      cooldown: 0,
      cdLabel: "No (Passive)",
      type: "passive",
      accent: "#ffd434",
      image: "assets/roles/joker.png",
      short: "Tukar tangan jika lawan sisa 1",
      desc: "Passive! Kapan saja ada lawan yang tersisa tepat 1 kartu (UNO!), tanganmu otomatis bertukar seluruhnya dengan lawan tersebut!"
    }
  ];

  const byId = Object.fromEntries(ROLES.map(r => [r.id, r]));

  function getRole(id) {
    return byId[id] || ROLES[0];
  }

  function randomRole(excludeIds = []) {
    const pool = ROLES.filter(r => !excludeIds.includes(r.id));
    return pool[Math.floor(Math.random() * pool.length)] || ROLES[0];
  }
  function addCustomRoles(rows = []) {
    rows.forEach(row => {
      if (!row || !row.id || byId[row.id]) return;
      const role = { id: row.id, name: row.name, cooldown: 3, cdLabel: '3 pusingan', type: 'active', accent: '#efb36d', image: row.image_url || 'assets/roles/role_back.png', short: row.short || 'Role kustom', desc: row.description || '', isCustom: true, customEffect: row.effect || 'none' };
      ROLES.push(role); byId[role.id] = role;
    });
  }
  window.UnoRoles = { ROLES, getRole, randomRole, addCustomRoles };
})();
