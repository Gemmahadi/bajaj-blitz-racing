// Bajaj Blitz — the hand-in program (Node 22, standard library only). It copies this
// directory's game/ and screenshots/ beside this file into /output and writes
// /output/dossier.json with the vendored make.fun library, so the sealed scorer can check
// the entry and the judge can read it. Outside the grader, MAKEFUN_OUTPUT_DIR stands in
// for /output:
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// The program runs twice and both runs must write the same bytes: it only copies files and
// builds the dossier from them, so nothing here can differ between runs. It never removes
// /output itself — only the game/ and screenshots/ trees it owns inside it are refreshed.

import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps for a game entry: the dossier text cap, at most 4 screenshots of
// 256 KiB, at most 993 files / 48 MiB under game/, paths under 1000 bytes.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function refreshTree(name: 'game' | 'screenshots'): void {
  const target = join(out, name);
  rmSync(target, { recursive: true, force: true });
  const source = join(here, name);
  if (existsSync(source)) cpSync(source, target, { recursive: true });
}

mkdirSync(out, { recursive: true });
refreshTree('game');
refreshTree('screenshots');

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log(`bajaj-blitz: dossier written to ${join(out, 'dossier.json')}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at the first refusal; its message names the file and the cap.
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
