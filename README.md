# ElektroLab

Platform web untuk belajar elektronika dan Arduino (SMP/SMA/SMK): rangkai komponen 3D di breadboard,
tulis sketch, lalu lihat hasilnya. Semuanya berjalan di browser, tanpa server.

## Menjalankan

Butuh Node.js 22 atau lebih baru.

```bash
npm install
npm run dev      # buka alamat yang tampil, biasanya http://localhost:5173
npm test         # uji mesin simulasi dan semua misi
npm run build    # hasil: dist/index.html (satu file, bisa dibuka langsung)
```

`dist/index.html` bisa diunggah ke hosting statis mana pun (Vercel, Netlify, GitHub Pages).

## Isi proyek

| Folder | Isi |
|---|---|
| `src/sim` | geometri breadboard dan analisis rangkaian (nodal) |
| `src/arduino` | lexer, parser, dan penerjemah sketch Arduino |
| `src/lessons` | materi, contoh jawaban, dan penilaian otomatis |
| `src/three` | model 3D (breadboard, Arduino, komponen) |
| `src/ui` | panel misi, editor kode, inspektur, katalog |

## Menambah misi

Tambahkan satu objek ke `LESSONS` di `src/lessons/lessons.ts`: teks materi, `starter`, `solution`,
dan fungsi `check`. Tes otomatis memastikan `solution` lulus dan papan kosong tidak lulus.

## Batasan versi ini

- Bahasa Arduino yang didukung: variabel, array 1 dimensi, `#define`, fungsi, `if`, `for`, `while`, `do`,
  `switch`, `String` dasar, `Serial`, `tone`, `millis`, `map`, `random`.
  Belum ada library (Servo, LCD), `struct`, `class`, pointer, atau interrupt.
- Simulasi arus DC. Belum ada kapasitor, induktor, transistor, atau sensor digital.
- Pin `INPUT` yang tidak tersambung selalu terbaca `LOW` (di papan asli nilainya acak).
- Tombol disederhanakan menjadi 2 kaki. Timing hanya perkiraan, tidak setara chip asli.
- Progres disimpan di browser masing-masing. Belum ada akun atau dasbor guru.

## Ide lanjutan

Servo dan LCD, sensor ultrasonik, ekspor/impor rangkaian, akun siswa dan rekap nilai untuk guru.
