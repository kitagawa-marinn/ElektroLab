# Brief membangun satu projek ElektroLab

Situs: Vite + React 19 + TypeScript + three/@react-three/fiber + zustand. Repo: /home/claude/elektrolab (jangan commit, jangan push, jangan jalankan `npm run build` biasa).

## Latar
Menu "Projek" berisi rakitan DUNIA NYATA dalam 3D (bukan breadboard), seperti situs referensi RoverKit: komponen sungguhan (pot, pompa, tiang, mobil mainan, dll.) dirakit bertahap, bisa dijalankan dengan kode Arduino asli, dan bereaksi pada sensor. Kerangka sudah jadi, contoh lengkap: projek "penyiram tanaman". BACA DULU (wajib):
- src/projects/types.ts (bentuk `Project`, `Input`)
- src/projects/defs/tanaman.ts (contoh data lengkap)
- src/projects/scenes/tanaman.tsx (contoh adegan: dunia fisik di objek `world`, `useWorld`/`useEvery`, `setProps`/`getProp`, `At`, kabel ke pin Arduino lewat `ard()`, reset saat berhenti)
- src/projects/kit.tsx (perkakas: `At`, `Box/Cyl/Ball/Cable/Hose`, model `Arduino3D, Relay3D, SoilProbe3D, Battery3D, Pump3D, Ultrasonic3D, Servo3D, Led3D, Dht3D, Pir3D, Ldr3D, Buzzer3D, Lcd3D, Oled3D`, hook `useLevel/useVolt/useAngle/useScreen/useBuzzing/useEngaged/useProp/useRunning`, `Plank`, `Table`)
- src/projects/build.ts (`part`, `wire`, `powerRails`)
- src/ui/ProjectStage.tsx (langkah aktif dikirim lewat konteks ke `At`; saat program berjalan semua bagian tampil; slider dari `inputs`)
- src/lessons/lessons.ts (misi punya rangkaian breadboard + kode yang TERBUKTI jalan di simulator; salin untuk rangkaian tersembunyi projekmu. Pin: 'b:j3' lubang breadboard, 'r:bp:1' jalur daya, 'ard:D7' pin Arduino). Komponen simulator: wire resistor led button pot buzzer ldr servo lcd oled ultrasonic dht pir gas soil capacitor diode transistor battery motor rgb switch relay (src/sim/types.ts; urutan kaki modul di MODULE_PINS). Kode Arduino dijalankan interpreter sendiri (subset C++; contoh yang jalan ada di misi).

## Yang kamu tulis (hanya ini)
- `src/projects/defs/<berkas>.ts` → export const <nama> persis seperti di file stub (jangan ubah nama export; `id` sama dengan di stub)
- `src/projects/scenes/<berkas>.tsx` → export function Scene_<nama> persis seperti di stub
- `tests/projek-<berkas>.test.ts` → tes perilaku (rangkaian tersembunyi + kode berperilaku benar untuk beberapa keadaan sensor; contoh: blok "penyiram tanaman" di tests/projek.test.ts)
JANGAN mengubah file lain (kit.tsx, projects.ts, scenes.ts, ProjectStage, store, styles, tes umum). Butuh model/hook tambahan → tulis lokal di file adegan. Kekurangan kit yang tak bisa diakali → tulis di laporan.

## Isi data (Bahasa Indonesia ramah siswa SMP–SMK, tanpa harga)
- 5–7 `steps` perakitan (judul + teks konkret: modul apa dipasang di mana, kaki mana ke pin mana). Adegan memakai `<At s={n}>` SEJALAN dengan indeks langkah (0 = menyiapkan bahan/alas; terakhir = unggah program dan uji).
- `materials` ASLI dunia nyata + jumlah + fungsi; `tools`; `how` (2–3 paragraf pendek); `tests` (apa yang dicoba setelah Jalankan, harus sesuai perilaku nyata); `ideas`.
- `parts` + `code`: rangkaian listrik tersembunyi + program Arduino (rapi, berkomentar seperlunya). `inputs` memetakan slider ke prop sensor; `toggle: true` untuk prop boolean (mis. PIR `motion`).
- `view`: kamera awal (1 satuan = 1 cm; alas ±60–70 cm; kamera ±100 cm dari target; layar sempit otomatis menjauh).
Adegan: realistis tapi sederhana, rapi, ber-bayangan; kabel pakai `Cable` ke pin yang benar; bagian bergerak membaca simulasi lewat hook kit. Dunia fisik (mobil, suhu, dll.) disimpan di objek modul-level, dihitung di `useWorld`/`useEvery`, dan HARUS kembali ke keadaan awal (termasuk prop sensor yang kamu ubah lewat setProps) saat program berhenti (`useRunning()` false). Maks 3 pointLight; setProps maks ±10×/detik.

## Verifikasi (wajib, ulangi sampai bagus)
1. `cd /home/claude/elektrolab && npx tsc --noEmit` (abaikan error di berkas projek lain).
2. `npx vitest run tests/projek.test.ts tests/projek-<berkas>.test.ts` lulus.
3. `npx vite build --outDir /tmp/claude-0/-home-claude/56f626d0-925d-5ce2-be29-cb62c1e0c99d/scratchpad/dist-<berkas> --emptyOutDir`, lalu `DIST=<folder itu> python3 /tmp/claude-0/-home-claude/56f626d0-925d-5ce2-be29-cb62c1e0c99d/scratchpad/scene.py "<judul persis>" <tag> 0,2,<langkahTerakhir> <detikJalan>` → gambar sc-<tag>-<n>.png dan sc-<tag>-run.png di folder scratchpad itu. LIHAT dengan Read dan perbaiki: tembus-menembus, kabel berantakan, ukuran salah, kamera, tulisan layar tak terbaca, bagian terhalang. Pastikan `errs []`. Cek perilaku saat Jalankan dan saat slider digeser (boleh tulis skrip playwright sendiri di scratchpad).
4. Jangan menghentikan proses lain; jangan menyentuh /home/claude/elektrolab/dist.

## Laporan akhir (singkat, Indonesia)
Berkas yang ditulis, ringkasan projek, hasil tes + pemeriksaan visual, kekurangan/risiko.
