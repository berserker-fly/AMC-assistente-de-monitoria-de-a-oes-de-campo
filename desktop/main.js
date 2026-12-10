'use strict';
/* A.M.C Desktop — o programa instalado no PC do escritório.
   Ao abrir, ele inicia o SERVIDOR A.M.C (banco SQLite + API + tempo real) e mostra o sistema numa janela.
   Celulares e outros PCs da rede acessam o mesmo servidor pelo endereço exibido na bandeja/QR code.
   Fechar a janela mantém o servidor rodando na bandeja do sistema (os técnicos continuam conectados). */
const { app, BrowserWindow, Tray, Menu, dialog, shell, clipboard, nativeImage, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const internet = require('./internet.js');

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

let janela = null, bandeja = null, servidor = null, saindo = false, avisouBandeja = false, urlInternet = null, ligando = false;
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

// ── Acesso pela internet (4G) via Tailscale Funnel — gratuito, endereço HTTPS fixo ──
const caixa = (o) => dialog.showMessageBox(janela && janela.isVisible() ? janela : null, { icon: nativeImage.createFromPath(icone), title: 'A.M.C — Acesso pela internet', ...o });

async function verificarInternet() {
  try {
    const e = await internet.estado();
    if (e.ativo && e.porta && e.porta !== servidor.porta) { await internet.ligar(servidor.porta, () => {}, 20000); } // porta mudou desde a última vez
    urlInternet = e.ativo ? e.url : null;
  } catch (_) { urlInternet = null; }
  servidor.definirUrlPublica(urlInternet);
  montarMenu();
}

async function mostrarEnderecoInternet() {
  const r = await caixa({ type: 'info', message: 'O A.M.C está acessível pela internet', detail: `Endereço para os celulares (4G ou Wi-Fi):\n\n${urlInternet}\n\nNo A.M.C, em Importar / Exportar, há um QR code com este endereço para os técnicos lerem com a câmera.\n\nEste computador precisa ficar ligado e conectado à internet.`, buttons: ['Copiar endereço', 'Abrir QR code no A.M.C', 'Desligar acesso pela internet', 'Fechar'], defaultId: 0, cancelId: 3 });
  if (r.response === 0) clipboard.writeText(urlInternet);
  if (r.response === 1) { criarJanela(); janela.loadURL(`${servidor.url}/#importar`); }
  if (r.response === 2) {
    const c = await caixa({ type: 'warning', message: 'Desligar o acesso pela internet?', detail: 'Os técnicos na rua (4G) ficarão sem acesso. No Wi-Fi do escritório continua funcionando.', buttons: ['Desligar', 'Cancelar'], defaultId: 1, cancelId: 1 });
    if (c.response === 0) { await internet.desligar(); await verificarInternet(); }
  }
}

async function acessoInternet() {
  if (ligando) return;
  if (urlInternet) return mostrarEnderecoInternet();
  if (servidor.pinPadraoAtivo()) {
    await caixa({ type: 'warning', message: 'Primeiro, troque o PIN do Administrador', detail: 'Com o A.M.C na internet, qualquer pessoa pode ver a tela de entrada. O PIN 1234 é conhecido.\n\nAbra o A.M.C, vá em Configurações → Usuários, defina um PIN novo (de preferência com 6 números) e salve. Depois clique de novo em "Acesso pela internet (4G)".', buttons: ['Abrir o A.M.C'] });
    criarJanela(); return;
  }
  const e = await internet.estado();
  if (!e.instalado) {
    const r = await caixa({ type: 'info', message: 'Falta instalar o Tailscale (gratuito)', detail: 'O Tailscale cria um endereço seguro (HTTPS) na internet para este computador. Os celulares não precisam instalar nada.\n\n1. Clique em "Baixar o Tailscale" e instale (Avançar, Avançar, Concluir).\n2. Quando ele pedir, entre com uma conta Google, Microsoft ou GitHub.\n3. Volte aqui: ícone do A.M.C ao lado do relógio → Acesso pela internet (4G).', buttons: ['Baixar o Tailscale', 'Cancelar'], defaultId: 0, cancelId: 1 });
    if (r.response === 0) shell.openExternal('https://tailscale.com/download/windows');
    return;
  }
  if (!e.conectado) {
    await caixa({ type: 'info', message: 'Entre na sua conta do Tailscale', detail: 'O Tailscale está instalado, mas ainda não conectado.\n\n1. Clique no ícone do Tailscale ao lado do relógio do Windows (pode estar escondido na setinha ^).\n2. Clique em "Log in" e entre com a sua conta Google, Microsoft ou GitHub.\n3. Volte aqui: ícone do A.M.C → Acesso pela internet (4G).', buttons: ['OK'] });
    return;
  }
  const c = await caixa({ type: 'question', message: 'Ligar o acesso pela internet?', detail: `Os técnicos poderão usar o A.M.C pelo 4G, em qualquer lugar, no endereço:\n\n${e.url}\n\nNa primeira vez, vai abrir uma página do Tailscale no navegador: nela, clique no botão para ATIVAR (Enable) o Funnel e depois volte para cá.`, buttons: ['Ligar', 'Cancelar'], defaultId: 0, cancelId: 1 });
  if (c.response !== 0) return;
  ligando = true; montarMenu();
  const r = await internet.ligar(servidor.porta, (link) => {
    shell.openExternal(link);
    caixa({ type: 'info', message: 'Autorize no navegador', detail: 'Abrimos uma página do Tailscale no navegador. Clique no botão para ativar (Enable) e volte para cá: o A.M.C continua sozinho.', buttons: ['OK'] });
  });
  ligando = false;
  await verificarInternet();
  if (r.ok && urlInternet) { prefs.internet = true; salvarPrefs(); return mostrarEnderecoInternet(); }
  await caixa({ type: 'error', message: 'Não foi possível ligar o acesso pela internet', detail: `${r.erro || 'O Tailscale não confirmou o endereço.'}\n\nTente de novo. Se continuar, tire uma foto desta mensagem e envie para o suporte.`, buttons: ['OK'] });
}

function montarMenu() {
  if (!bandeja) return;
  const enderecos = servidor.enderecos();
  const login = app.getLoginItemSettings();
  bandeja.setToolTip(urlInternet ? `A.M.C — na internet: ${urlInternet}` : `A.M.C — servidor em ${servidor.url}`);
  bandeja.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir A.M.C', click: criarJanela },
    { type: 'separator' },
    { label: ligando ? 'Acesso pela internet (4G): ligando…' : urlInternet ? '🌐 Acesso pela internet (4G): LIGADO' : 'Acesso pela internet (4G)…', enabled: !ligando, click: acessoInternet },
    ...(urlInternet ? [{ label: `   ${urlInternet}  (copiar)`, click: () => clipboard.writeText(urlInternet) }] : []),
    { type: 'separator' },
    { label: 'Endereço no Wi-Fi do escritório', enabled: false },
    ...(enderecos.length ? enderecos.map((u) => ({ label: `   ${u}  (copiar)`, click: () => clipboard.writeText(u) })) : [{ label: '   (sem rede)', enabled: false }]),
    { label: 'Abrir no navegador', click: () => shell.openExternal(servidor.url) },
    { type: 'separator' },
    { label: 'Iniciar com o Windows', type: 'checkbox', checked: login.openAtLogin, click: (m) => app.setLoginItemSettings({ openAtLogin: m.checked, args: ['--oculto'] }) },
    { label: 'Abrir pasta de dados e backups', click: () => shell.openPath(dataDir) },
    { label: `Porta do servidor: ${servidor.porta}`, enabled: false },
    { type: 'separator' },
    { label: 'Sair (encerra o servidor)', click: () => { saindo = true; app.quit(); } },
  ]));
}

function montarBandeja() {
  bandeja = new Tray(nativeImage.createFromPath(icone).resize({ width: 16, height: 16 }));
  montarMenu();
  bandeja.on('click', () => bandeja.popUpContextMenu());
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
  verificarInternet(); setInterval(verificarInternet, 10 * 60000).unref();
});
