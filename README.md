[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/Gemmahadi/bajaj-blitz-racing/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/Gemmahadi/bajaj-blitz-racing/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

# Bajaj Blitz — Pasar Malam Grand Prix

Balapan top-down 2D keliling sirkuit jalanan pasar malam Jakarta di malam hari: 3 lap
melawan 5 rival khas Indonesia — bajaj, ojek, taksi, angkot, dan pickup — melewati
bundaran besar bergaya Bundaran HI (air mancur + patung di tengah), hairpin, S-curve,
dan straight start/finish dengan gantry kotak-kotak. Semua gambar digambar kode,
semua suara dibuat prosedural dengan WebAudio; tanpa library, tanpa jaringan.

## Cara main

- **↑ / W** gas · **↓ / S** rem/mundur · **← → / A D** belok
- **Space** drift (handbrake) — asap ban + bekas skid di tikungan
- **P / Esc** jeda · **M** suara hidup/mati · klik tombol menu dengan mouse
- **Grand Prix**: 3 lap vs 5 rival AI (rubber-band ringan, field tetap rapat)
- **Time Trial**: 3 lap solo, kejar best lap (tersimpan di browser)

Mekanik: checkpoint + lap counter, posisi balapan, timer + best lap, minimap bentuk
trek, boost pad hijau, off-track melambat di trotoar, tabrakan rival + cone,
countdown 3-2-1-GO dengan lampu start, indikator salah arah, layar finish + tabel hasil.

## Daftar file

- `game/index.html` — halaman game (canvas 1280×720)
- `game/src/config.js` — semua angka tuning, trek, kendaraan, palet
- `game/src/track.js` — sirkuit: spline Catmull-Rom, arc length, boost pad, cone, lampion, kios
- `game/src/vehicles.js` — 6 kendaraan: state + siluet top-down masing-masing
- `game/src/physics.js` — fisika arcade: drift, off-track, tabrakan, boost, cone
- `game/src/ai.js` — pengemudi AI + rubber band + autopilot untuk screenshot
- `game/src/render.js` — kota malam pre-render, HUD, minimap, menu, countdown, finish
- `game/src/audio.js` — suara prosedural WebAudio (mesin, drift, beep, chime)
- `game/src/input.js` — keyboard + mouse
- `game/src/game.js` — loop utama, state menu/countdown/race/finish, lap & posisi
- `game/src/shots.js` — staging screenshot `?shot=race|start|drift|finish`
- `main.ts` — program hand-in: salin `game/` + `screenshots/` ke `/output`, tulis `dossier.json`
- `serve.ts` — server statis untuk testing lokal (`node serve.ts` → http://localhost:8080)
- `vendor/makefun-game.ts` — library make.fun dari kit (tidak diubah)
- `screenshots/` — 4 screenshot asli dari game yang jalan

## Menjalankan

```sh
node serve.ts
# buka http://localhost:8080
```

Screenshot staging: `http://localhost:8080/?shot=race` (mid-race lap 2),
`?shot=start` (countdown), `?shot=drift` (drift di hairpin),
`?shot=finish` (layar hasil). Semua frame dirender langsung dari kode game.

Lisensi: MIT — lihat `LICENSE`.
