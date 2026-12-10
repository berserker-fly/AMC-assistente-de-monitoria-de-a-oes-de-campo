'use strict';
/* Servidor A.M.C — serve o aplicativo e a API de sincronização.
   - Banco SQLite (server/db.js), backups diários automáticos.
   - Login por PIN com hash scrypt, sessões com token (só o hash fica no banco), bloqueio por tentativas.
   - Permissões por perfil aplicadas AQUI (o navegador não é confiável).
   - Tempo real via Server-Sent Events: toda alteração é enviada aos demais aparelhos conectados.
   Sem dependências de framework: só Node.js, sql.js e qrcode.

   Uso:  node server/server.js          (porta 8787; dados em ./dados)
   Env:  PORT, HOST, AMC_DATA_DIR, AMC_EXEMPLO=1 (carrega as planilhas de exemplo na 1ª execução) */
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { abrir, COLS } = require('./db');
const { baseDeExemplo } = require('./semente');

const VERSAO = require('../package.json').version;
const SUP = ['gestor', 'supervisor'];
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.wasm': 'application/wasm' };
const PUBLICOS = new Set(['index.html', 'manifest.webmanifest', 'sw.js']);
const DIRS_PUBLICOS = ['css/', 'js/', 'vendor/', 'icons/', 'data/'];

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();
const agora = () => new Date().toISOString();

// ── Senhas (PIN) ──
const hashPin = (pin) => { const sal = crypto.randomBytes(16).toString('hex'); const h = crypto.scryptSync(String(pin), sal, 32).toString('hex'); return `scrypt$${sal}$${h}`; };
const confere = (pin, armazenado) => {
  if (!armazenado) return false;
  const [, sal, h] = armazenado.split('$');
  const calc = crypto.scryptSync(String(pin), sal, 32);
  return crypto.timingSafeEqual(calc, Buffer.from(h, 'hex'));
};
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

async function iniciar(opts = {}) {
  const raiz = opts.raiz || path.join(__dirname, '..');
  const dataDir = opts.dataDir || process.env.AMC_DATA_DIR || path.join(raiz, 'dados');
  const log = opts.log || ((...a) => console.log('[amc]', ...a));
  const db = await abrir(path.join(dataDir, 'amc.sqlite'));

  // ── Primeira execução ──
  if (!db.usuarios().length) {
    const exemplo = opts.exemplo ?? process.env.AMC_EXEMPLO === '1';
    if (exemplo) carregarBase(baseDeExemplo(raiz, true), 'Base criada com os dados de exemplo das planilhas');
    db.gravarUsuario({ id: 'u-admin', nome: 'Administrador', papel: 'gestor', ativo: true, cidades: [] });
    if (!db.param('config')) db.setParam('config', semPin(baseDeExemplo(raiz, false).config));
    db.setParam('pinPadrao', hashPin('1234'));
    db.setParam('primeiroAcesso', true);
    db.setParam('criadoEm', agora());
    db.registrarLog({ por: 'Sistema', papel: 'sistema', acao: 'sistema', detalhe: 'Servidor inicializado. Usuário Administrador criado com PIN padrão 1234.' });
    db.gravar();
    log(`base criada em ${db.arquivo}${exemplo ? ' (com dados de exemplo)' : ''}`);
  }

  function semPin(config) { const c = { ...config }; delete c.pinPadrao; return c; }
  function carregarBase(data, motivo, por = 'Sistema') {
    db.transacao(() => {
      db.db.run('DELETE FROM registros');
      let rev = db.param('rev', 0) || 0;
      COLS.forEach((col) => (data[col] || []).forEach((rec) => { rev += 1; rec._rev = rev; rec._uid = rec._uid || crypto.randomUUID(); db.gravarRegistro(col, rec, por); }));
      db.setParam('rev', rev);
      db.setParam('seq', data.seq || { os: 0, au: 0, oc: 0 });
      if (data.config) db.setParam('config', semPin(Object.assign(db.param('config') || {}, data.config)));
      const existentes = new Set(db.usuarios().map((u) => norm(u.nome)));
      (data.usuarios || []).forEach((u) => { if (!existentes.has(norm(u.nome))) db.gravarUsuario({ ...u, pin: undefined }, u.pin ? hashPin(u.pin) : null); });
      db.registrarLog({ por, papel: 'sistema', acao: 'sistema', detalhe: motivo });
    });
  }

  // ── Sessões e tentativas de login ──
  const falhas = new Map(); // chave ip|usuario → {n, ate}
  const sessao = (req) => {
    const h = req.headers.authorization || '';
    const tok = h.startsWith('Bearer ') ? h.slice(7) : new URL(req.url, 'http://x').searchParams.get('token');
    if (!tok) return null;
    const s = db.um('SELECT usuario_id, expira_em FROM sessoes WHERE token_hash = ?', [sha(tok)]);
    if (!s || s.expira_em < agora()) return null;
    const u = db.usuario(s.usuario_id);
    if (!u || !u.ativo) return null;
    return { u, tokHash: sha(tok) };
  };

  // ── Tempo real (SSE) ──
  const clientes = new Set();
  const emitir = (evento, exceto) => { const msg = `data: ${JSON.stringify(evento)}\n\n`; clientes.forEach((c) => { if (c.id !== exceto) c.res.write(msg); }); };
  setInterval(() => clientes.forEach((c) => c.res.write(': ping\n\n')), 25000).unref();

  // ── Permissões ──
  const dono = (u, rec) => rec && (rec.tecnicos || []).some((t) => norm(t) === norm(u.nome));
  const podeGravar = (u, col, novo, antigo) => {
    if (SUP.includes(u.papel)) return null;
    const revMudou = antigo && JSON.stringify(novo.revisao || null) !== JSON.stringify(antigo.revisao || null);
    if (col === 'ocorrencias') return null;
    if (col === 'ordens' && u.papel === 'tecnico') {
      if (antigo ? !dono(u, antigo) : !dono(u, novo)) return 'OS de outro técnico';
      if (revMudou) return 'apenas o supervisor revisa OS';
      return null;
    }
    if (col === 'auditorias' && u.papel === 'terceirizado') {
      if (norm(novo.empresa) !== norm(u.nome) || (antigo && norm(antigo.empresa) !== norm(u.nome))) return 'registro de outra empresa';
      if (revMudou && novo.revisao && novo.revisao.status !== 'pendente') return 'apenas o supervisor valida auditorias';
      return null;
    }
    return 'perfil sem permissão para este registro';
  };

  const PREF = { ordens: ['os', 'OS'], auditorias: ['au', 'AU'], ocorrencias: ['oc', 'OC'] };
  const avancaSeq = (seq, col, id) => { const m = /-(\d+)$/.exec(id || ''); const [k] = PREF[col]; if (m && +m[1] > (seq[k] || 0)) seq[k] = +m[1]; };

  function sincronizar(u, corpo, ip) {
    const res = { aplicados: [], renomeados: [], conflitos: [], negados: [] };
    const mudancas = [];
    const novosLogs = [];
    db.transacao(() => {
      const seq = db.param('seq', { os: 0, au: 0, oc: 0 });
      for (const { col, rec } of corpo.upserts || []) {
        if (!COLS.includes(col) || !rec || !rec.id) continue;
        let antigo = db.lerRegistro(col, rec.id);
        const mesmo = db.porUid(col, rec._uid);
        if (mesmo && mesmo.id !== rec.id) { antigo = mesmo; res.renomeados.push({ col, de: rec.id, para: mesmo.id, _uid: rec._uid }); rec.id = mesmo.id; } // reenvio de algo já gravado
        else if (antigo && !rec._rev && antigo._uid !== rec._uid) { // ID novo colidiu com outro aparelho → renumera
          const [k, p] = PREF[col]; seq[k] = (seq[k] || 0) + 1;
          const para = `${p}-${String(seq[k]).padStart(5, '0')}`;
          res.renomeados.push({ col, de: rec.id, para, _uid: rec._uid }); rec.id = para; antigo = null;
        }
        if (antigo && rec._rev && antigo._rev !== rec._rev) { res.conflitos.push({ col, id: rec.id, atual: antigo }); continue; }
        const negado = podeGravar(u, col, rec, antigo);
        if (negado) { res.negados.push({ col, id: rec.id, motivo: negado, atual: antigo }); const e = { por: u.nome, papel: u.papel, acao: 'negado', detalhe: `${rec.id}: ${negado}`, ref: rec.id, ip }; db.registrarLog(e); novosLogs.push(e); continue; }
        rec._uid = rec._uid || crypto.randomUUID();
        rec._rev = db.proximaRev(); rec._por = u.nome; rec._em = agora();
        db.gravarRegistro(col, rec, u.nome);
        avancaSeq(seq, col, rec.id);
        res.aplicados.push({ col, id: rec.id, _rev: rec._rev, _uid: rec._uid });
        mudancas.push({ col, rec });
      }
      for (const { col, id, _rev } of corpo.deletes || []) {
        if (!COLS.includes(col)) continue;
        const antigo = db.lerRegistro(col, id); if (!antigo) continue;
        if (!SUP.includes(u.papel)) { res.negados.push({ col, id, motivo: 'apenas o supervisor exclui registros', atual: antigo }); continue; }
        if (_rev && antigo._rev !== _rev) { res.conflitos.push({ col, id, atual: antigo }); continue; }
        db.apagarRegistro(col, id); db.proximaRev();
        mudancas.push({ col, id, excluido: true });
      }
      if (corpo.config && SUP.includes(u.papel)) {
        const c = { ...corpo.config };
        if (c.pinPadrao && /^\d{4,8}$/.test(c.pinPadrao)) { db.setParam('pinPadrao', hashPin(c.pinPadrao)); db.setParam('primeiroAcesso', false); }
        db.setParam('config', semPin(c)); mudancas.push({ config: true });
      }
      if (corpo.usuarios && SUP.includes(u.papel)) {
        const atuais = new Map(db.usuarios().map((x) => [x.id, x]));
        corpo.usuarios.forEach((x) => {
          if (!x.id || !x.nome) return;
          const pin = x.pin && /^\d{4,8}$/.test(x.pin) ? hashPin(x.pin) : null;
          if (pin && x.id === 'u-admin') db.setParam('primeiroAcesso', false);
          db.gravarUsuario({ id: x.id, nome: String(x.nome).slice(0, 80), papel: ['gestor', 'supervisor', 'tecnico', 'terceirizado'].includes(x.papel) ? x.papel : 'tecnico', ativo: !!x.ativo, cidades: x.cidades || [] }, pin);
          atuais.delete(x.id);
        });
        if (!db.usuarios().some((x) => x.ativo && SUP.includes(x.papel))) throw Object.assign(new Error('Mantenha ao menos um gestor/supervisor ativo.'), { status: 400 });
        mudancas.push({ usuarios: true });
      }
      db.setParam('seq', seq);
      (corpo.logs || []).slice(0, 500).forEach((l) => { const e = { em: l.em || agora(), por: u.nome, papel: u.papel, acao: String(l.acao || '').slice(0, 60), detalhe: l.detalhe, ref: l.ref, ip }; db.registrarLog(e); novosLogs.push(e); });
    });
    res.seq = db.param('seq');
    // avisa os outros aparelhos
    mudancas.forEach((m) => {
      if (m.config) emitir({ tipo: 'config', config: db.param('config') }, corpo.cliente);
      else if (m.usuarios) emitir({ tipo: 'usuarios', usuarios: db.usuarios() }, corpo.cliente);
      else emitir({ tipo: 'registro', ...m, seq: res.seq }, corpo.cliente);
    });
    if (novosLogs.length) emitir({ tipo: 'log', entradas: novosLogs.map(({ ip: _ip, ...e }) => e) });
    return res;
  }

  const snapshot = (u) => ({
    rev: db.param('rev', 0),
    data: {
      schema: 1, criadoEm: db.param('criadoEm'), seq: db.param('seq', { os: 0, au: 0, oc: 0 }),
      ordens: db.todos('ordens'), auditorias: db.todos('auditorias'), ocorrencias: db.todos('ocorrencias'),
      usuarios: db.usuarios(), config: { ...db.param('config'), pinPadrao: '' },
      log: SUP.includes(u.papel) ? db.ultimosLogs(3000) : [],
    },
  });

  const enderecos = (porta, proto) => Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => `${proto}://${i.address}:${porta}`);

  // ── HTTP ──
  const json = (res, status, obj) => { const b = JSON.stringify(obj); res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(b); };
  const lerCorpo = (req, limite = 30 * 1024 * 1024) => new Promise((ok, falha) => {
    let tam = 0; const partes = [];
    req.on('data', (c) => { tam += c.length; if (tam > limite) { falha(Object.assign(new Error('Requisição muito grande'), { status: 413 })); req.destroy(); } else partes.push(c); });
    req.on('end', () => { try { ok(partes.length ? JSON.parse(Buffer.concat(partes).toString('utf8')) : {}); } catch (e) { falha(Object.assign(new Error('JSON inválido'), { status: 400 })); } });
    req.on('error', falha);
  });
  // X-Forwarded-For só é confiável atrás de um proxy reverso nosso: Caddy (AMC_PROXY=1) ou o
  // Tailscale Funnel / outro proxy rodando neste mesmo computador (conexão vinda de 127.0.0.1)
  const local = (a) => /^(127\.|::1$|::ffff:127\.)/.test(a || '');
  const ipDe = (req) => (((process.env.AMC_PROXY === '1' || local(req.socket.remoteAddress)) && req.headers['x-forwarded-for']) || req.socket.remoteAddress || '').split(',')[0].trim();
  let urlPublica = opts.urlPublica || null;
  let portaAtual = null, proto = 'http';

  async function api(req, res, rota) {
    const ip = ipDe(req);
    if (rota === 'health') return json(res, 200, { app: 'amc', versao: VERSAO, modo: 'servidor' });
    if (rota === 'publico') return json(res, 200, { usuarios: db.usuarios().filter((u) => u.ativo).map(({ id, nome, papel }) => ({ id, nome, papel, ativo: true })), primeiroAcesso: db.param('primeiroAcesso', false), empresa: (db.param('config') || {}).empresa });
    if (rota === 'login' && req.method === 'POST') {
      const { id, pin } = await lerCorpo(req, 10000);
      const chave = `${ip}|${id}`; const f = falhas.get(chave);
      // além do limite por aparelho, um limite por usuário (protege o PIN quando o servidor está na internet)
      const fu = falhas.get(`*|${id}`);
      const travado = (f && f.n >= 5 && f.ate > Date.now() && f) || (fu && fu.n >= 20 && fu.ate > Date.now() && fu);
      if (travado) return json(res, 429, { erro: `Muitas tentativas. Tente novamente em ${Math.ceil((travado.ate - Date.now()) / 60000)} min.` });
      const u = db.usuario(id);
      const ok = u && u.ativo && confere(pin, u.pin_hash || db.param('pinPadrao'));
      if (!ok) {
        const n = (f && f.ate > Date.now() ? f.n : 0) + 1; falhas.set(chave, { n, ate: Date.now() + 5 * 60000 });
        const nu = (fu && fu.ate > Date.now() ? fu.n : 0) + 1; falhas.set(`*|${id}`, { n: nu, ate: Date.now() + 15 * 60000 });
        db.registrarLog({ por: u ? u.nome : String(id), papel: u ? u.papel : '?', acao: 'login.falha', detalhe: `PIN incorreto (${n}ª tentativa)`, ip });
        return json(res, 401, { erro: 'PIN incorreto.' });
      }
      falhas.delete(chave); falhas.delete(`*|${id}`);
      const tok = crypto.randomBytes(32).toString('hex');
      db.run('INSERT INTO sessoes(token_hash, usuario_id, criado_em, expira_em, ultimo_acesso, agente) VALUES(?, ?, ?, ?, ?, ?)', [sha(tok), u.id, agora(), new Date(Date.now() + 30 * 864e5).toISOString(), agora(), String(req.headers['user-agent'] || '').slice(0, 200)]);
      db.registrarLog({ por: u.nome, papel: u.papel, acao: 'login', detalhe: `${u.nome} entrou`, ip });
      const { pin_hash: _h, ...pub } = u;
      return json(res, 200, { token: tok, usuario: pub });
    }
    const s = sessao(req);
    if (!s) return json(res, 401, { erro: 'Sessão expirada. Entre novamente.' });
    const u = s.u;
    db.db.run('UPDATE sessoes SET ultimo_acesso = ?, expira_em = ? WHERE token_hash = ?', [agora(), new Date(Date.now() + 30 * 864e5).toISOString(), s.tokHash]);
    const sup = SUP.includes(u.papel);
    switch (rota) {
      case 'logout': db.run('DELETE FROM sessoes WHERE token_hash = ?', [s.tokHash]); db.registrarLog({ por: u.nome, papel: u.papel, acao: 'logout', detalhe: u.nome, ip }); return json(res, 200, { ok: true });
      case 'snapshot': return json(res, 200, snapshot(u));
      case 'sync': {
        if (req.method !== 'POST') break;
        try { return json(res, 200, sincronizar(u, await lerCorpo(req), ip)); } catch (e) { return json(res, e.status || 500, { erro: e.message }); }
      }
      case 'eventos': {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
        const c = { id: new URL(req.url, 'http://x').searchParams.get('cliente'), res, u: u.nome };
        clientes.add(c); res.write(`data: ${JSON.stringify({ tipo: 'ola', rev: db.param('rev', 0), online: clientes.size })}\n\n`);
        req.on('close', () => clientes.delete(c));
        return;
      }
      case 'info': if (!sup) break; return json(res, 200, { versao: VERSAO, publico: urlPublica, porta: portaAtual, enderecos: enderecos(portaAtual, proto), arquivo: db.arquivo, conectados: [...clientes].map((c) => c.u), tamanhoMB: fs.existsSync(db.arquivo) ? +(fs.statSync(db.arquivo).size / 1048576).toFixed(2) : 0 });
      case 'qr': {
        if (!sup) break;
        const svg = await require('qrcode').toString(new URL(req.url, 'http://x').searchParams.get('t') || '', { type: 'svg', margin: 1, width: 220 });
        res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); return res.end(svg);
      }
      case 'admin/backup': {
        if (!sup) break; db.gravar();
        res.writeHead(200, { 'Content-Type': 'application/vnd.sqlite3', 'Content-Disposition': `attachment; filename="amc-${new Date().toISOString().slice(0, 10)}.sqlite"` });
        db.registrarLog({ por: u.nome, papel: u.papel, acao: 'backup', detalhe: 'Banco SQLite baixado', ip });
        return fs.createReadStream(db.arquivo).pipe(res);
      }
      case 'admin/reset': {
        if (!sup || req.method !== 'POST') break;
        const { exemplo } = await lerCorpo(req, 1000);
        if (exemplo) carregarBase(baseDeExemplo(raiz, true), 'Dados de exemplo das planilhas carregados', u.nome);
        else { db.limparTudo(); db.registrarLog({ por: u.nome, papel: u.papel, acao: 'sistema', detalhe: 'Todos os registros apagados', ip }); }
        emitir({ tipo: 'recarregar' }); return json(res, 200, { ok: true });
      }
      case 'admin/restaurar': {
        if (!sup || req.method !== 'POST') break;
        const data = await lerCorpo(req);
        if (!Array.isArray(data.ordens) || !data.config) return json(res, 400, { erro: 'Arquivo não é um backup do A.M.C' });
        carregarBase(data, `Backup restaurado (${data.ordens.length} OS, ${(data.auditorias || []).length} auditorias)`, u.nome);
        emitir({ tipo: 'recarregar' }); return json(res, 200, { ok: true });
      }
      default: break;
    }
    return json(res, sup ? 404 : 403, { erro: sup ? 'Rota não encontrada' : 'Sem permissão' });
  }

  function estatico(req, res, rel) {
    rel = decodeURIComponent(rel).replace(/^\/+/, '') || 'index.html';
    if (!(PUBLICOS.has(rel) || DIRS_PUBLICOS.some((d) => rel.startsWith(d))) || rel.includes('..')) { res.writeHead(404); return res.end('Não encontrado'); }
    const arq = path.join(raiz, rel);
    fs.stat(arq, (e, st) => {
      if (e || !st.isFile()) { res.writeHead(404); return res.end('Não encontrado'); }
      const ext = path.extname(arq);
      const imutavel = rel.startsWith('vendor/') || rel.startsWith('icons/');
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': imutavel ? 'public, max-age=604800' : 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' });
      fs.createReadStream(arq).pipe(res);
    });
  }

  const servidor = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    try {
      if (url.pathname.startsWith('/api/')) return await api(req, res, url.pathname.slice(5).replace(/\/+$/, ''));
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
      return estatico(req, res, url.pathname);
    } catch (e) {
      log('erro', e); if (!res.headersSent) json(res, e.status || 500, { erro: e.status ? e.message : 'Erro interno do servidor' });
    }
  });
  servidor.keepAliveTimeout = 65000;

  const host = opts.host || process.env.HOST || '0.0.0.0';
  let porta = +(opts.port || process.env.PORT || 8787);
  await new Promise((ok, falha) => {
    const tentar = (n) => {
      servidor.once('error', (e) => { if (e.code === 'EADDRINUSE' && n < 10 && !opts.portaFixa) { porta += 1; tentar(n + 1); } else falha(e); });
      servidor.listen(porta, host, () => ok());
    };
    tentar(0);
  });
  portaAtual = porta;

  // Backup diário (mantém 14) + limpeza de sessões vencidas
  const rotina = () => { try { const b = db.backup(path.join(dataDir, 'backups')); if (b) log(`backup: ${b}`); db.run('DELETE FROM sessoes WHERE expira_em < ?', [agora()]); } catch (e) { log('falha no backup', e.message); } };
  rotina(); const tRotina = setInterval(rotina, 24 * 3600e3); tRotina.unref();

  const url = `http://localhost:${porta}`;
  log(`A.M.C ${VERSAO} em ${url}  ·  rede local: ${enderecos(porta, proto).join(', ') || '—'}  ·  banco: ${db.arquivo}`);
  const fechar = () => new Promise((ok) => { clearInterval(tRotina); clientes.forEach((c) => c.res.end()); db.gravar(); servidor.close(() => ok()); setTimeout(ok, 1500); });
  return { url, porta, enderecos: () => enderecos(porta, proto), fechar, db, definirUrlPublica: (u) => { urlPublica = u || null; }, pinPadraoAtivo: () => !!db.param('primeiroAcesso', false) };
}

module.exports = { iniciar, hashPin, confere };

if (require.main === module) {
  iniciar().then((s) => {
    const sair = async () => { await s.fechar(); process.exit(0); };
    process.on('SIGINT', sair); process.on('SIGTERM', sair);
  }).catch((e) => { console.error('Falha ao iniciar o servidor:', e.message); process.exit(1); });
}
