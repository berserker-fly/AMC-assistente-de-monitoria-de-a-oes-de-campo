'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { iniciar } = require('../server.js');

let srv, dir, base;
const chamar = async (rota, { token, corpo, metodo } = {}) => {
  const r = await fetch(base + rota, {
    method: metodo || (corpo ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const tipo = r.headers.get('content-type') || '';
  return { status: r.status, body: tipo.includes('json') ? await r.json() : await r.text() };
};
const entrar = async (id, pin) => (await chamar('/api/login', { corpo: { id, pin } })).body.token;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'amc-teste-'));
  srv = await iniciar({ dataDir: dir, port: 18787 + Math.floor(Math.random() * 500), host: '127.0.0.1', exemplo: true, log: () => {} });
  base = srv.url;
});
after(async () => { await srv.fechar(); fs.rmSync(dir, { recursive: true, force: true }); });

test('saúde e lista pública de usuários', async () => {
  assert.equal((await chamar('/api/health')).body.app, 'amc');
  const pub = (await chamar('/api/publico')).body;
  assert.ok(pub.primeiroAcesso);
  assert.ok(pub.usuarios.some((u) => u.id === 'u-admin'));
  assert.ok(pub.usuarios.every((u) => !('pin_hash' in u)));
});

test('arquivos internos não são servidos', async () => {
  for (const p of ['/server/db.js', '/package.json', '/dados/amc.sqlite', '/../package.json', '/js/../server/server.js']) {
    assert.equal((await chamar(p)).status, 404, p);
  }
  assert.equal((await chamar('/index.html')).status, 200);
});

test('login: PIN errado, bloqueio e sessão', async () => {
  assert.equal((await chamar('/api/login', { corpo: { id: 'u-admin', pin: '0000' } })).status, 401);
  assert.equal((await chamar('/api/snapshot')).status, 401);
  const tok = await entrar('u-admin', '1234');
  assert.ok(tok);
  const snap = (await chamar('/api/snapshot', { token: tok })).body;
  assert.ok(snap.data.ordens.length > 300);
  assert.equal(snap.data.config.pinPadrao, '');
  assert.ok(snap.data.usuarios.every((u) => !u.pin_hash));
});

test('bloqueia após 5 tentativas', async () => {
  const pub = (await chamar('/api/publico')).body;
  const alvo = pub.usuarios.find((u) => u.papel === 'terceirizado');
  for (let i = 0; i < 5; i++) await chamar('/api/login', { corpo: { id: alvo.id, pin: '9999' } });
  assert.equal((await chamar('/api/login', { corpo: { id: alvo.id, pin: '1234' } })).status, 429);
});

test('permissões do técnico e conflito de versão', async () => {
  const adm = await entrar('u-admin', '1234');
  const snap = (await chamar('/api/snapshot', { token: adm })).body.data;
  const tec = snap.usuarios.find((u) => u.papel === 'tecnico' && snap.ordens.some((o) => (o.tecnicos || []).includes(u.nome)));
  const minha = snap.ordens.find((o) => (o.tecnicos || []).includes(tec.nome));
  const alheia = snap.ordens.find((o) => !(o.tecnicos || []).includes(tec.nome));
  const t = await entrar(tec.id, '1234');

  // própria OS: aplica
  let r = (await chamar('/api/sync', { token: t, corpo: { upserts: [{ col: 'ordens', rec: { ...minha, obs: 'teste' } }] } })).body;
  assert.equal(r.aplicados.length, 1);
  const novaRev = r.aplicados[0]._rev;
  // OS de outro técnico: negada
  r = (await chamar('/api/sync', { token: t, corpo: { upserts: [{ col: 'ordens', rec: { ...alheia, obs: 'x' } }] } })).body;
  assert.equal(r.negados.length, 1);
  // técnico não valida a própria OS
  r = (await chamar('/api/sync', { token: t, corpo: { upserts: [{ col: 'ordens', rec: { ...minha, _rev: novaRev, revisao: { status: 'aprovada' } } }] } })).body;
  assert.equal(r.negados.length, 1);
  // versão antiga: conflito, servidor mantém
  r = (await chamar('/api/sync', { token: adm, corpo: { upserts: [{ col: 'ordens', rec: { ...minha, obs: 'antiga' } }] } })).body;
  assert.equal(r.conflitos.length, 1);
  // técnico não exclui
  r = (await chamar('/api/sync', { token: t, corpo: { deletes: [{ col: 'ordens', id: minha.id }] } })).body;
  assert.equal(r.negados.length, 1);
  // rotas de administração vetadas
  assert.equal((await chamar('/api/admin/backup', { token: t })).status, 403);
  assert.equal((await chamar('/api/admin/reset', { token: t, corpo: { exemplo: false } })).status, 403);
});

test('IDs criados offline em dois aparelhos não se sobrescrevem; reenvio é idempotente', async () => {
  const adm = await entrar('u-admin', '1234');
  const base0 = { col: 'ocorrencias', rec: { id: 'OC-99999', titulo: 'A', _uid: 'uid-a' } };
  let r = (await chamar('/api/sync', { token: adm, corpo: { upserts: [base0] } })).body;
  assert.equal(r.aplicados.length, 1);
  r = (await chamar('/api/sync', { token: adm, corpo: { upserts: [{ col: 'ocorrencias', rec: { id: 'OC-99999', titulo: 'B', _uid: 'uid-b' } }] } })).body;
  assert.equal(r.renomeados.length, 1);
  assert.notEqual(r.renomeados[0].para, 'OC-99999');
  r = (await chamar('/api/sync', { token: adm, corpo: { upserts: [{ col: 'ocorrencias', rec: { id: 'OC-77777', titulo: 'B', _uid: 'uid-b' } }] } })).body;
  assert.equal(r.renomeados[0].de, 'OC-77777');
  const snap = (await chamar('/api/snapshot', { token: adm })).body.data;
  assert.equal(snap.ocorrencias.filter((o) => o._uid === 'uid-b').length, 1);
});

test('banco persiste em disco', async () => {
  srv.db.gravar();
  assert.ok(fs.statSync(path.join(dir, 'amc.sqlite')).size > 100000);
});

test('endereço da internet aparece para o supervisor', async () => {
  const adm = await entrar('u-admin', '1234');
  assert.equal((await chamar('/api/info', { token: adm })).body.publico, null);
  srv.definirUrlPublica('https://escritorio.exemplo.ts.net');
  assert.equal((await chamar('/api/info', { token: adm })).body.publico, 'https://escritorio.exemplo.ts.net');
  assert.equal(srv.pinPadraoAtivo(), true);
});

test('limite por usuário vale mesmo trocando de IP (proxy local)', async () => {
  const pub = (await chamar('/api/publico')).body;
  const alvo = pub.usuarios.filter((u) => u.papel === 'tecnico')[1];
  for (let i = 0; i < 20; i++) {
    await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.0.0.${i}` }, body: JSON.stringify({ id: alvo.id, pin: '0000' }) });
  }
  const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.1.1' }, body: JSON.stringify({ id: alvo.id, pin: '1234' }) });
  assert.equal(r.status, 429);
});
