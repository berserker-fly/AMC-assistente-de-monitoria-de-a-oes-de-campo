'use strict';
/* Banco de dados do servidor A.M.C — SQLite (sql.js/WebAssembly: sem compilação nativa, roda igual
   no Windows, Linux, Docker e dentro do instalador desktop). O arquivo .sqlite pode ser aberto por
   qualquer ferramenta SQLite (DB Browser, DBeaver, Power BI via ODBC) para relatórios.

   Modelo: cada registro de negócio (OS, auditoria, ocorrência) é um documento JSON numa tabela única,
   com colunas indexadas para consulta e uma revisão global monotônica (rev) usada na sincronização. */
const fs = require('fs');
const path = require('path');

const COLS = ['ordens', 'auditorias', 'ocorrencias'];

async function abrir(arquivo) {
  const initSqlJs = require('sql.js');
  const wasm = require.resolve('sql.js/dist/sql-wasm.wasm');
  const SQL = await initSqlJs({ locateFile: () => wasm.replace('app.asar', 'app.asar.unpacked') });
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  const existe = fs.existsSync(arquivo);
  const db = existe ? new SQL.Database(fs.readFileSync(arquivo)) : new SQL.Database();
  db.run('PRAGMA foreign_keys = ON;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS registros (
      col TEXT NOT NULL, id TEXT NOT NULL, uid TEXT, rev INTEGER NOT NULL,
      data_ref TEXT, cidade TEXT, status TEXT, json TEXT NOT NULL,
      atualizado_em TEXT NOT NULL, atualizado_por TEXT,
      PRIMARY KEY (col, id));
    CREATE INDEX IF NOT EXISTS ix_reg_data ON registros(col, data_ref);
    CREATE INDEX IF NOT EXISTS ix_reg_uid ON registros(col, uid);
    CREATE TABLE IF NOT EXISTS usuarios (
      id TEXT PRIMARY KEY, nome TEXT NOT NULL, papel TEXT NOT NULL, ativo INTEGER NOT NULL DEFAULT 1,
      pin_hash TEXT, json TEXT NOT NULL, atualizado_em TEXT);
    CREATE TABLE IF NOT EXISTS parametros (chave TEXT PRIMARY KEY, valor TEXT);
    CREATE TABLE IF NOT EXISTS sessoes (
      token_hash TEXT PRIMARY KEY, usuario_id TEXT NOT NULL, criado_em TEXT NOT NULL,
      expira_em TEXT NOT NULL, ultimo_acesso TEXT, agente TEXT);
    CREATE TABLE IF NOT EXISTS log (
      id INTEGER PRIMARY KEY AUTOINCREMENT, em TEXT NOT NULL, por TEXT, papel TEXT,
      acao TEXT, detalhe TEXT, ref TEXT, ip TEXT);
    CREATE INDEX IF NOT EXISTS ix_log_em ON log(em);
  `);

  let sujo = false, timer = null;
  const gravar = () => {
    if (!sujo) return;
    const tmp = `${arquivo}.tmp`;
    fs.writeFileSync(tmp, Buffer.from(db.export()));
    fs.renameSync(tmp, arquivo); // troca atômica: nunca deixa o arquivo pela metade
    sujo = false;
  };
  const marcar = () => { sujo = true; clearTimeout(timer); timer = setTimeout(gravar, 800); };

  const q = (sql, params = []) => {
    const st = db.prepare(sql); st.bind(params); const out = [];
    while (st.step()) out.push(st.getAsObject());
    st.free(); return out;
  };
  const um = (sql, params) => q(sql, params)[0] || null;
  const run = (sql, params = []) => { db.run(sql, params); marcar(); };
  const transacao = (fn) => {
    db.exec('BEGIN');
    try { const r = fn(); db.exec('COMMIT'); marcar(); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
  };

  const param = (k, def = null) => { const r = um('SELECT valor FROM parametros WHERE chave = ?', [k]); return r ? JSON.parse(r.valor) : def; };
  const setParam = (k, v) => run('INSERT INTO parametros(chave, valor) VALUES(?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor', [k, JSON.stringify(v)]);

  // Revisão global: cada alteração recebe um número maior que o anterior.
  const proximaRev = () => { const r = (param('rev', 0) || 0) + 1; setParam('rev', r); return r; };

  const lerRegistro = (col, id) => { const r = um('SELECT json FROM registros WHERE col = ? AND id = ?', [col, id]); return r ? JSON.parse(r.json) : null; };
  const porUid = (col, uid) => { if (!uid) return null; const r = um('SELECT json FROM registros WHERE col = ? AND uid = ?', [col, uid]); return r ? JSON.parse(r.json) : null; };
  const gravarRegistro = (col, rec, por) => {
    db.run(`INSERT INTO registros(col, id, uid, rev, data_ref, cidade, status, json, atualizado_em, atualizado_por)
            VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(col, id) DO UPDATE SET uid = excluded.uid, rev = excluded.rev, data_ref = excluded.data_ref, cidade = excluded.cidade,
              status = excluded.status, json = excluded.json, atualizado_em = excluded.atualizado_em, atualizado_por = excluded.atualizado_por`,
    [col, rec.id, rec._uid || null, rec._rev, rec.data || null, rec.cidade || null, rec.status || (rec.revisao && rec.revisao.status) || null, JSON.stringify(rec), new Date().toISOString(), por || null]);
    marcar();
  };
  const apagarRegistro = (col, id) => run('DELETE FROM registros WHERE col = ? AND id = ?', [col, id]);
  const todos = (col) => q('SELECT json FROM registros WHERE col = ? ORDER BY id', [col]).map((r) => JSON.parse(r.json));

  const usuarios = () => q('SELECT json, pin_hash FROM usuarios ORDER BY nome').map((r) => Object.assign(JSON.parse(r.json), { pin: null, temPin: !!r.pin_hash }));
  const usuario = (id) => { const r = um('SELECT json, pin_hash FROM usuarios WHERE id = ?', [id]); return r ? Object.assign(JSON.parse(r.json), { pin_hash: r.pin_hash }) : null; };
  const gravarUsuario = (u, pinHash) => {
    const doc = { ...u }; delete doc.pin; delete doc.pin_hash; delete doc.temPin;
    db.run(`INSERT INTO usuarios(id, nome, papel, ativo, pin_hash, json, atualizado_em) VALUES(?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET nome = excluded.nome, papel = excluded.papel, ativo = excluded.ativo,
              pin_hash = COALESCE(excluded.pin_hash, usuarios.pin_hash), json = excluded.json, atualizado_em = excluded.atualizado_em`,
    [doc.id, doc.nome, doc.papel, doc.ativo ? 1 : 0, pinHash || null, JSON.stringify(doc), new Date().toISOString()]);
    marcar();
  };

  const registrarLog = (e) => {
    db.run('INSERT INTO log(em, por, papel, acao, detalhe, ref, ip) VALUES(?, ?, ?, ?, ?, ?, ?)', [e.em || new Date().toISOString(), e.por, e.papel, e.acao, e.detalhe ? String(e.detalhe).slice(0, 2000) : null, e.ref || null, e.ip || null]);
    marcar();
  };
  const ultimosLogs = (n = 3000) => q('SELECT em, por, papel, acao, detalhe, ref FROM log ORDER BY id DESC LIMIT ?', [n]);

  const limparTudo = () => transacao(() => { db.run('DELETE FROM registros'); db.run('DELETE FROM log'); setParam('seq', { os: 0, au: 0, oc: 0 }); });

  const backup = (pasta, manter = 14) => {
    gravar();
    if (!fs.existsSync(arquivo)) return null;
    fs.mkdirSync(pasta, { recursive: true });
    const nome = path.join(pasta, `amc-${new Date().toISOString().slice(0, 10)}.sqlite`);
    fs.copyFileSync(arquivo, nome);
    const antigos = fs.readdirSync(pasta).filter((f) => /^amc-\d{4}-\d{2}-\d{2}\.sqlite$/.test(f)).sort();
    antigos.slice(0, Math.max(0, antigos.length - manter)).forEach((f) => fs.unlinkSync(path.join(pasta, f)));
    return nome;
  };

  return { db, q, um, run, transacao, gravar, param, setParam, proximaRev, lerRegistro, porUid, gravarRegistro, apagarRegistro, todos, usuarios, usuario, gravarUsuario, registrarLog, ultimosLogs, limparTudo, backup, novo: !existe, arquivo };
}

module.exports = { abrir, COLS };
