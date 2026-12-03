#!/usr/bin/env node
// Menyiapkan teks Juz 30 untuk aplikasi.
// Sumber: Tanzil Project (tanzil.net), teks Uthmani, format "sura|aya|teks".
//   1) Jika ada file lokal "tanzil-uthmani.txt" (atau TANZIL_FILE), file itu dipakai.
//   2) Jika tidak ada, file diunduh dari tanzil.net.
// Teks Al-Qur'an TIDAK diubah; hanya dipilih surah 78-114 dan dicek jumlah ayatnya.
import fs from "node:fs";
import path from "node:path";

const OUT = process.argv[2] || "www/data/juz30.json";
const LOCAL = process.env.TANZIL_FILE || "tanzil-uthmani.txt";
const URL_TANZIL = "https://tanzil.net/pub/download/index.php?quranType=uthmani&outType=txt-2&agree=true";

// [nomor, nama Latin, nama Arab, jumlah ayat yang diharapkan]
const SURAHS = [
  [78,"An-Naba'","النبأ",40],[79,"An-Nazi'at","النازعات",46],[80,"'Abasa","عبس",42],[81,"At-Takwir","التكوير",29],
  [82,"Al-Infithar","الانفطار",19],[83,"Al-Muthaffifin","المطففين",36],[84,"Al-Insyiqaq","الانشقاق",25],[85,"Al-Buruj","البروج",22],
  [86,"At-Thariq","الطارق",17],[87,"Al-A'la","الأعلى",19],[88,"Al-Ghasyiyah","الغاشية",26],[89,"Al-Fajr","الفجر",30],
  [90,"Al-Balad","البلد",20],[91,"Asy-Syams","الشمس",15],[92,"Al-Lail","الليل",21],[93,"Adh-Dhuha","الضحى",11],
  [94,"Al-Insyirah","الشرح",8],[95,"At-Tin","التين",8],[96,"Al-'Alaq","العلق",19],[97,"Al-Qadr","القدر",5],
  [98,"Al-Bayyinah","البينة",8],[99,"Az-Zalzalah","الزلزلة",8],[100,"Al-'Adiyat","العاديات",11],[101,"Al-Qari'ah","القارعة",11],
  [102,"At-Takatsur","التكاثر",8],[103,"Al-'Asr","العصر",3],[104,"Al-Humazah","الهمزة",9],[105,"Al-Fil","الفيل",5],
  [106,"Quraisy","قريش",4],[107,"Al-Ma'un","الماعون",7],[108,"Al-Kautsar","الكوثر",3],[109,"Al-Kafirun","الكافرون",6],
  [110,"An-Nasr","النصر",3],[111,"Al-Lahab","المسد",5],[112,"Al-Ikhlas","الإخلاص",4],[113,"Al-Falaq","الفلق",5],[114,"An-Nas","الناس",6],
];

async function readSource() {
  if (fs.existsSync(LOCAL)) { console.log(`Memakai file lokal: ${LOCAL}`); return fs.readFileSync(LOCAL, "utf8"); }
  console.log("Mengunduh teks dari tanzil.net …");
  let lastErr;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(URL_TANZIL, { redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 (alquran-play build)" } });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const t = await r.text();
      if (!/^\d+\|\d+\|/m.test(t)) throw new Error("Isi unduhan bukan format teks Tanzil");
      return t;
    } catch (e) { lastErr = e; await new Promise(r => setTimeout(r, 1500 * (i + 1))); }
  }
  console.error(`\nGAGAL mengunduh dari Tanzil: ${lastErr && lastErr.message}`);
  console.error("Cadangan: buka tanzil.net/download, pilih Quran Text: Uthmani, Output: Text (with aya numbers), unduh,");
  console.error("lalu unggah file itu ke repositori dengan nama  tanzil-uthmani.txt  dan jalankan ulang.");
  process.exit(1);
}

const raw = (await readSource()).replace(/^﻿/, "");
const bySurah = new Map();
const creditLines = [];
for (const line of raw.split(/\r?\n/)) {
  if (!line.trim()) continue;
  if (line.startsWith("#")) { creditLines.push(line.replace(/^#\s?/, "")); continue; }
  const m = line.match(/^(\d+)\|(\d+)\|(.*)$/);
  if (!m) continue;
  const s = +m[1], a = +m[2];
  if (!bySurah.has(s)) bySurah.set(s, new Map());
  bySurah.get(s).set(a, m[3].trim());
}

// Basmalah diambil dari ayat 1:1 (Al-Fatihah) agar tidak diketik manual.
const bsm = (bySurah.get(1) && bySurah.get(1).get(1)) || "";
if (!bsm) console.warn("PERINGATAN: basmalah (1:1) tidak ditemukan; tidak ditampilkan.");

const surahs = [];
let total = 0;
for (const [id, latin, ar, expect] of SURAHS) {
  const m = bySurah.get(id);
  if (!m) { console.error(`Surah ${id} tidak ada di file sumber.`); process.exit(1); }
  const verses = [];
  for (let a = 1; a <= expect; a++) {
    let t = m.get(a);
    if (!t) { console.error(`Surah ${id} ayat ${a} hilang.`); process.exit(1); }
    // Jika sumber menyisipkan basmalah di depan ayat 1, buang awalan itu (bukan bagian ayat).
    if (a === 1 && bsm && t.startsWith(bsm + " ")) t = t.slice(bsm.length).trim();
    verses.push(t);
  }
  if (m.size !== expect) { console.error(`Surah ${id}: jumlah ayat ${m.size}, seharusnya ${expect}.`); process.exit(1); }
  total += verses.length;
  surahs.push({ id, latin, ar, verses });
}
if (total !== 564) { console.error(`Total ayat ${total}, seharusnya 564.`); process.exit(1); }

const credit = creditLines.join("\n").trim() ||
  "Tanzil Quran Text (Uthmani). Copyright (C) 2008-2026 Tanzil Project. License: Creative Commons Attribution 3.0. Teks dipakai apa adanya tanpa perubahan. https://tanzil.net";
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ credit, bsm, surahs }));
console.log(`OK: ${surahs.length} surah, ${total} ayat -> ${OUT}`);
