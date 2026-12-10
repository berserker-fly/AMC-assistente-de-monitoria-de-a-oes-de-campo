'use strict';
/* Gera dist/AMC-Instalador-<versão>.exe a partir de dist/win-unpacked usando o makensis
   (o NSIS que o electron-builder baixa, ou um instalado no sistema). Funciona em Linux,
   macOS e Windows — não precisa de Wine.   Uso: npm run dist:win:linux */
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const raiz = path.join(__dirname, '..');
const versao = require('../package.json').version;
const origem = path.join(raiz, 'dist', 'win-unpacked');
const saida = path.join(raiz, 'dist', `AMC-Instalador-${versao}.exe`);
if (!fs.existsSync(path.join(origem, 'A.M.C.exe'))) { console.error('Rode antes: npx electron-builder --win dir --x64'); process.exit(1); }

const cache = path.join(os.homedir(), '.cache', 'electron-builder', 'nsis');
const candidatos = [];
if (fs.existsSync(cache)) fs.readdirSync(cache).filter((d) => d.startsWith('nsis-3')).forEach((d) => {
  const plat = process.platform === 'win32' ? 'Bin/makensis.exe' : process.platform === 'darwin' ? 'mac/makensis' : 'linux/makensis';
  candidatos.push({ bin: path.join(cache, d, plat), dir: path.join(cache, d) });
});
candidatos.push({ bin: 'makensis', dir: null });
const nsis = candidatos.find((c) => c.dir === null || fs.existsSync(c.bin));

const args = [`-DVERSAO=${versao}`, `-DORIGEM=${origem}`, `-DSAIDA=${saida}`, `-DRAIZ=${raiz}`, '-V2', path.join(__dirname, 'amc.nsi')];
const env = { ...process.env };
if (nsis.dir) env.NSISDIR = nsis.dir;
console.log(`makensis: ${nsis.bin}`);
execFileSync(nsis.bin, args, { stdio: 'inherit', env });
const mb = (fs.statSync(saida).size / 1048576).toFixed(1);
console.log(`\nInstalador gerado: ${saida} (${mb} MB)`);
