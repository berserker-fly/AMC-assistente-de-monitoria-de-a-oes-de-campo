'use strict';
/* A.M.C Desktop — o programa instalado no PC do escritório.
   Ao abrir, ele inicia o SERVIDOR A.M.C (banco SQLite + API + tempo real) e mostra o sistema numa janela.
   Celulares e outros PCs da rede acessam o mesmo servidor pelo endereço exibido na bandeja/QR code.
   Fechar a janela mantém o servidor rodando na bandeja do sistema (os técnicos continuam conectados). */
const { app, BrowserWindow, Tray, Menu, dialog, shell, clipboard, nativeImage, Notification } = require('electron');
const path = require('path');
const fs = require('fs');

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

let janela = null, bandeja = null, servidor = null, saindo = false, avisouBandeja = false;
const dataDir = path.join(app.getPath('userData'), 'dados');
const icone = path.join(__dirname, '..', 'icons', 'icon-512.png');
const prefsArq = path.join(app.getPath('userData'), 'preferencias.json');
const prefs = (() => { try { return JSON.parse(fs.readFileSync(prefsArq, 'utf8')); } catch (_) { return { porta: 8787 }; } })();
const salvarPrefs = () => fs.writeFileSync(prefsArq, JSON.stringify(prefs, null, 2));

async function iniciarServidor() {
  const primeira = !fs.existsSync(path.join(dataDir, 'amc.sqlite'));
  let exemplo = false;
  if (primeira) {
    const r = await dialog.showMessageBox({
      type: 'question', title: 'A.M.C — primeira execução', icon: nativeImage.createFromPath(icone),
      message: 'Bem-vindo ao A.M.C — Assistente de Monitoramento de Campo',
      detail: 'Deseja carregar os dados de exemplo (planilhas de OS e instalações terceirizadas) para conhecer o sistema?\n\nEscolha "Começar vazio" para usar com os dados reais da sua empresa — você poderá importar as planilhas depois em Importar / Exportar.\n\nPrimeiro acesso: usuário Administrador, PIN 1234.',
      buttons: ['Carregar dados de exemplo', 'Começar vazio'], defaultId: 0, cancelId: 1,
    });
    exemplo = r.response === 0;
  }
  const { iniciar } = require('../server/server.js');
  servidor = await iniciar({ raiz: path.join(__dirname, '..'), dataDir, port: prefs.porta || 8787, exemplo, log: (...a) => console.log('[amc]', ...a) });
}

function criarJanela() {
  if (janela) { janela.show(); janela.focus(); return; }
  janela = new BrowserWindow({
    width: 1440, height: 920, minWidth: 900, minHeight: 600, title: 'A.M.C — Monitoramento de Campo', icon: icone,
    backgroundColor: '#07090f', autoHideMenuBar: true, show: false,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  janela.loadURL(servidor.url);
  janela.once('ready-to-show', () => janela.show());
  // links externos (mapas etc.) abrem no navegador padrão
  janela.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  janela.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(servidor.url)) { e.preventDefault(); shell.openExternal(url); } });
  janela.on('close', (e) => {
    if (saindo) return;
    e.preventDefault(); janela.hide();
    if (!avisouBandeja && Notification.isSupported()) { avisouBandeja = true; new Notification({ title: 'A.M.C continua em execução', body: 'O servidor segue atendendo os celulares dos técnicos. Para encerrar, use o ícone da bandeja → Sair.', icon: icone }).show(); }
  });
  janela.on('closed', () => { janela = null; });
}

function montarBandeja() {
  bandeja = new Tray(nativeImage.createFromPath(icone).resize({ width: 16, height: 16 }));
  bandeja.setToolTip(`A.M.C — servidor em ${servidor.url}`);
  const enderecos = servidor.enderecos();
  const login = app.getLoginItemSettings();
  bandeja.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir A.M.C', click: criarJanela },
    { type: 'separator' },
    { label: 'Endereço para celulares/outros PCs', enabled: false },
    ...(enderecos.length ? enderecos.map((u) => ({ label: `   ${u}  (copiar)`, click: () => clipboard.writeText(u) })) : [{ label: '   (sem rede)', enabled: false }]),
    { label: 'Abrir no navegador', click: () => shell.openExternal(servidor.url) },
    { type: 'separator' },
    { label: 'Iniciar com o Windows', type: 'checkbox', checked: login.openAtLogin, click: (m) => app.setLoginItemSettings({ openAtLogin: m.checked, args: ['--oculto'] }) },
    { label: 'Abrir pasta de dados e backups', click: () => shell.openPath(dataDir) },
    { label: `Porta do servidor: ${servidor.porta}`, enabled: false },
    { type: 'separator' },
    { label: 'Sair (encerra o servidor)', click: () => { saindo = true; app.quit(); } },
  ]));
  bandeja.on('double-click', criarJanela);
}

app.on('second-instance', criarJanela);
app.on('window-all-closed', (e) => { /* mantém o servidor na bandeja */ });
app.on('before-quit', async (e) => {
  saindo = true;
  if (servidor) { e.preventDefault(); const s = servidor; servidor = null; await s.fechar(); app.quit(); }
});

app.whenReady().then(async () => {
  app.setAppUserModelId('br.com.amc.monitoramentocampo');
  try { await iniciarServidor(); }
  catch (e) {
    dialog.showErrorBox('A.M.C — falha ao iniciar o servidor', `${e.message}\n\nVerifique se outra cópia do A.M.C já está em execução ou se a porta ${prefs.porta || 8787} está livre.`);
    app.exit(1); return;
  }
  if (prefs.porta !== servidor.porta) { prefs.porta = servidor.porta; salvarPrefs(); }
  montarBandeja();
  if (!process.argv.includes('--oculto')) criarJanela();
});
