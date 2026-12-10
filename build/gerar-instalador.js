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
if (process.platform === 'win32') {
  const lc = path.join(process.env.LOCALAPPDATA || '', 'electron-builder', 'Cache', 'nsis');
  if (fs.existsSync(lc)) fs.readdirSync(lc).filter((d) => d.startsWith('nsis-3')).forEach((d) => candidatos.push({ bin: path.join(lc, d, 'Bin', 'makensis.exe'), dir: path.join(lc, d) }));
  ['ProgramFiles(x86)', 'ProgramFiles'].forEach((v) => process.env[v] && candidatos.push({ bin: path.join(process.env[v], 'NSIS', 'makensis.exe'), dir: path.join(process.env[v], 'NSIS') }));
}
candidatos.push({ bin: 'makensis', dir: null });
const nsis = candidatos.find((c) => c.dir === null || fs.existsSync(c.bin));

const env = { ...process.env };
if (nsis.dir) env.NSISDIR = nsis.dir;
console.log(`makensis: ${nsis.bin}`);
// amc.nsi = instalador completo (assistente, firewall, todos os usuários)
// amc-rapido.nsi = um clique, sem administrador (para quem só quer instalar e usar)
[['amc.nsi', saida], ['amc-rapido.nsi', path.join(raiz, 'dist', 'Instalar-AMC.exe')]].forEach(([nsi, out]) => {
  execFileSync(nsis.bin, [`-DVERSAO=${versao}`, `-DORIGEM=${origem}`, `-DSAIDA=${out}`, `-DRAIZ=${raiz}`, '-V2', path.join(__dirname, nsi)], { stdio: 'inherit', env });
  console.log(`Instalador gerado: ${out} (${(fs.statSync(out).size / 1048576).toFixed(1)} MB)`);
});
