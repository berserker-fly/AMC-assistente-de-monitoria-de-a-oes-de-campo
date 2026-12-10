/* Sincronização com o servidor A.M.C.
   Modo servidor é ativado automaticamente quando o app é aberto a partir do servidor (/api/health).
   Estratégia "offline-first":
   - o app continua lendo/gravando em AMC.DB.data (todas as telas funcionam igual);
   - a cada gravação, comparamos cada registro com a última versão confirmada pelo servidor (hash)
     e enviamos só o que mudou; sem sinal, as alterações ficam na fila e sobem quando a conexão volta;
   - alterações de outros aparelhos chegam em tempo real (Server-Sent Events);
   - conflito (dois aparelhos editando o mesmo registro): vale a versão do servidor e o usuário é avisado. */
(function (AMC) {
  'use strict';
  const U = AMC.U;
  const S = AMC.Sync = { ativo: false, online: false, enviando: false, pendentes: 0, conectados: 0, cliente: U.uid('c') };
  const K = { data: 'amc.srv.v1', known: 'amc.srv.known', token: 'amc.srv.token', uid: 'amc.srv.uid' };
  let known = {}; let es = null; let tEnvio = null; let tRetry = null; let precisaRender = false;

  const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36) + s.length.toString(36); };
  const hashRec = (r) => fnv(JSON.stringify(r));
  const COLS = ['ordens', 'auditorias', 'ocorrencias'];
  S.token = () => localStorage.getItem(K.token);

  S.api = async (rota, { method = 'GET', body, timeout = 30000 } = {}) => {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
    try {
      const r = await fetch(`api/${rota}`, { method, cache: 'no-store', signal: ctl.signal, headers: { 'Content-Type': 'application/json', ...(S.token() ? { Authorization: `Bearer ${S.token()}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const j = await r.json().catch(() => ({}));
      if (r.status === 401 && rota !== 'login') { S.sessaoExpirada(); throw Object.assign(new Error(j.erro || 'Sessão expirada'), { status: 401 }); }
      if (!r.ok) throw Object.assign(new Error(j.erro || r.statusText), { status: r.status });
      return j;
    } finally { clearTimeout(t); }
  };

  // 'online' = servidor respondeu; 'offline' = já usou o servidor neste aparelho e está sem conexão; null = modo local.
  S.detectar = async () => {
    try { const ctl = new AbortController(); setTimeout(() => ctl.abort(), 3000); const r = await fetch('api/health', { cache: 'no-store', signal: ctl.signal }); if (r.ok && (await r.json()).app === 'amc') return 'online'; } catch (_) { /* sem servidor */ }
    return localStorage.getItem(K.data) && S.token() ? 'offline' : null;
  };

  const salvarKnown = () => { try { localStorage.setItem(K.known, JSON.stringify(known)); } catch (_) { /* cota */ } };
  S.definirBase = () => {
    known = {};
    COLS.forEach((c) => AMC.DB.data[c].forEach((r) => (known[`${c}|${r.id}`] = { h: hashRec(r), r: r._rev })));
    known.config = { h: hashRec(AMC.DB.data.config) }; known.usuarios = { h: hashRec(AMC.DB.data.usuarios) };
    salvarKnown();
  };
  const aplicarSnapshot = (snap) => {
    snap.data.log = (snap.data.log || []).map((l) => ({ ...l, _srv: 1 }));
    AMC.DB.data = snap.data; AMC.DB.migrate(); AMC.DB.data.config.pinPadrao = '';
    S.definirBase(); AMC.DB.flush();
  };

  S.iniciar = async (modo) => {
    S.ativo = true; AMC.DB.key = K.data;
    if (modo === 'offline') {
      AMC.DB.data = JSON.parse(localStorage.getItem(K.data)); AMC.DB.migrate();
      known = JSON.parse(localStorage.getItem(K.known) || '{}');
      S.online = false; agendarRetry(); return !!S.usuarioSalvo();
    }
    S.online = true;
    if (!S.token()) return false;
    try { await S.recarregar(false); S.conectar(); return !!S.usuarioSalvo(); }
    catch (e) { if (e.status === 401) return false; throw e; }
  };
  S.usuarioSalvo = () => { const id = localStorage.getItem(K.uid); return AMC.DB.data.usuarios.find((u) => u.id === id && u.ativo) || null; };

  S.carregarPublico = async () => {
    const p = await S.api('publico');
    AMC.DB.data = AMC.DB.empty(); AMC.DB.data.usuarios = p.usuarios; S.primeiroAcesso = p.primeiroAcesso;
  };
  S.login = async (id, pin) => {
    const r = await S.api('login', { method: 'POST', body: { id, pin } });
    localStorage.setItem(K.token, r.token); localStorage.setItem(K.uid, r.usuario.id);
    await S.recarregar(false); S.conectar();
    return S.usuarioSalvo();
  };
  S.logout = async () => {
    if (S.pendentes && !(await U.confirm(`Há ${S.pendentes} alteração(ões) ainda não enviada(s) ao servidor. Sair mesmo assim e descartá-las?`, { danger: true, ok: 'Sair' }))) return false;
    try { await S.api('logout', { method: 'POST' }); } catch (_) { /* offline */ }
    S.limparSessao(); return true;
  };
  S.limparSessao = () => { [K.token, K.uid, K.data, K.known].forEach((k) => localStorage.removeItem(k)); if (es) es.close(); es = null; known = {}; };
  S.sessaoExpirada = () => { if (!AMC.Auth.user) return; S.limparSessao(); AMC.Auth.user = null; U.toast('Sessão expirada. Entre novamente.', 'err'); setTimeout(() => location.reload(), 1200); };

  S.recarregar = async (render = true) => {
    const snap = await S.api('snapshot', { timeout: 60000 });
    aplicarSnapshot(snap); S.online = true;
    if (AMC.Auth.user) AMC.Auth.user = S.usuarioSalvo() || AMC.Auth.user;
    S.status(); if (render) S.renderizar();
  };

  // ── Envio de alterações (diff contra a última versão confirmada) ──
  S.agendar = () => { if (!S.ativo) return; clearTimeout(tEnvio); tEnvio = setTimeout(S.enviar, 350); S.contarPendentes(); };
  S.contarPendentes = () => {
    if (!S.ativo || !AMC.DB.data) return 0;
    let n = 0; const vivos = new Set();
    COLS.forEach((c) => AMC.DB.data[c].forEach((r) => { const k = `${c}|${r.id}`; vivos.add(k); if (!known[k] || known[k].h !== hashRec(r)) n++; }));
    Object.keys(known).forEach((k) => { if (k.includes('|') && !vivos.has(k)) n++; });
    if (known.config && known.config.h !== hashRec(AMC.DB.data.config)) n++;
    if (known.usuarios && known.usuarios.h !== hashRec(AMC.DB.data.usuarios)) n++;
    S.pendentes = n; S.status(); return n;
  };

  S.enviar = async () => {
    if (!S.ativo || S.enviando || !AMC.Auth.user) return;
    const db = AMC.DB.data; const upserts = []; const deletes = []; const enviados = []; const vivos = new Set();
    COLS.forEach((col) => db[col].forEach((rec) => {
      const k = `${col}|${rec.id}`; vivos.add(k);
      const h = hashRec(rec);
      if (known[k] && known[k].h === h) return;
      if (!rec._uid) { rec._uid = U.uid('r'); }
      const copia = JSON.parse(JSON.stringify(rec)); upserts.push({ col, rec: copia }); enviados.push({ col, rec, copia, h: hashRec(rec) });
    }));
    Object.keys(known).forEach((k) => { if (!k.includes('|') || vivos.has(k)) return; const [col, id] = k.split('|'); deletes.push({ col, id, _rev: known[k].r }); });
    const body = { cliente: S.cliente, upserts, deletes };
    const cfgH = hashRec(db.config), usrH = hashRec(db.usuarios);
    if (known.config && known.config.h !== cfgH) body.config = db.config;
    if (known.usuarios && known.usuarios.h !== usrH) body.usuarios = db.usuarios;
    const logs = db.log.filter((l) => !l._srv);
    if (logs.length) body.logs = logs.map(({ em, acao, detalhe, ref }) => ({ em, acao, detalhe, ref }));
    if (!upserts.length && !deletes.length && !body.config && !body.usuarios && !logs.length) { S.contarPendentes(); return; }
    S.enviando = true; S.status();
    try {
      const r = await S.api('sync', { method: 'POST', body, timeout: 120000 });
      S.online = true;
      const porUid = new Map(enviados.map((e) => [`${e.col}|${e.rec._uid}`, e]));
      r.renomeados.forEach((x) => {
        const e = porUid.get(`${x.col}|${x._uid}`); if (!e) return;
        delete known[`${x.col}|${x.de}`]; e.rec.id = x.para; e.copia.id = x.para;
        if (x.col === 'ordens') db.ocorrencias.forEach((o) => { if (o.osId === x.de) o.osId = x.para; });
        U.toast(`${x.de} foi renumerada para ${x.para} (outro aparelho usou o mesmo número).`);
      });
      r.aplicados.forEach((x) => {
        const e = porUid.get(`${x.col}|${x._uid}`); if (!e) return;
        const semMudanca = hashRec(e.rec) === e.h;
        e.rec._rev = x._rev; e.copia._rev = x._rev;
        known[`${x.col}|${x.id}`] = { h: hashRec(semMudanca ? e.rec : e.copia), r: x._rev };
      });
      const substituir = (col, atual, id) => { const i = db[col].findIndex((x) => x.id === id); if (atual) { if (i >= 0) db[col][i] = atual; else db[col].push(atual); known[`${col}|${atual.id}`] = { h: hashRec(atual), r: atual._rev }; } else { if (i >= 0) db[col].splice(i, 1); delete known[`${col}|${id}`]; } };
      r.conflitos.forEach((x) => { substituir(x.col, x.atual, x.id); U.toast(`${x.id} foi alterado por outro usuário antes de você — a versão do servidor foi mantida. Confira e refaça a alteração se necessário.`, 'err'); });
      r.negados.forEach((x) => { substituir(x.col, x.atual, x.id); U.toast(`${x.id}: alteração não permitida (${x.motivo}).`, 'err'); });
      deletes.forEach((d) => { if (!r.conflitos.some((c) => c.id === d.id) && !r.negados.some((c) => c.id === d.id)) delete known[`${d.col}|${d.id}`]; });
      if (body.config) { db.config.pinPadrao = ''; known.config = { h: hashRec(db.config) }; }
      if (body.usuarios) { db.usuarios.forEach((u) => { if (u.pin) { u.pin = null; u.temPin = true; } }); known.usuarios = { h: hashRec(db.usuarios) }; }
      if (logs.length) db.log = db.log.filter((l) => !logs.includes(l));
      if (r.seq) Object.keys(r.seq).forEach((k) => (db.seq[k] = Math.max(db.seq[k] || 0, r.seq[k])));
      salvarKnown(); AMC.DB.flushSemSync();
      if (r.conflitos.length || r.negados.length || r.renomeados.length) S.renderizar();
    } catch (e) {
      if (e.status && e.status !== 401) U.toast(`Servidor recusou a gravação: ${e.message}`, 'err');
      else { S.online = false; agendarRetry(); }
    } finally {
      S.enviando = false; S.contarPendentes();
      if (S.online && S.pendentes && !tRetry) setTimeout(S.enviar, 1500);
    }
  };

  function agendarRetry() {
    if (tRetry) return;
    S.status();
    tRetry = setInterval(async () => {
      if ((await S.detectar()) !== 'online') return;
      clearInterval(tRetry); tRetry = null; S.online = true;
      await S.enviar();
      try { await S.recarregar(); S.conectar(); U.toast('Conexão com o servidor restabelecida. Dados sincronizados.', 'ok'); } catch (_) { agendarRetry(); }
    }, 15000);
  }
  window.addEventListener('online', () => { if (S.ativo && !S.online) { clearInterval(tRetry); tRetry = null; agendarRetry(); } });

  // ── Tempo real ──
  S.conectar = () => {
    if (es) es.close();
    let primeira = true;
    es = new EventSource(`api/eventos?token=${encodeURIComponent(S.token())}&cliente=${encodeURIComponent(S.cliente)}`);
    es.onmessage = (m) => { let ev; try { ev = JSON.parse(m.data); } catch (_) { return; } receber(ev, primeira); if (ev.tipo === 'ola') primeira = false; };
    es.onerror = () => { S.online = false; S.status(); if (es.readyState === EventSource.CLOSED) { es = null; agendarRetry(); } };
    es.onopen = () => { S.online = true; S.status(); };
  };
  function receber(ev, primeira) {
    const db = AMC.DB.data; if (!db) return;
    if (ev.tipo === 'ola') { S.conectados = ev.online; if (!primeira) S.enviar().then(() => S.recarregar()).catch(() => {}); S.status(); return; }
    if (ev.tipo === 'recarregar') { S.recarregar().then(() => U.toast('A base foi atualizada pelo supervisor.')).catch(() => {}); return; }
    if (ev.tipo === 'log') { db.log.unshift(...ev.entradas.slice().reverse().map((l) => ({ ...l, _srv: 1 }))); if (db.log.length > 3000) db.log.length = 3000; return S.renderizar(['trilha']); }
    if (ev.tipo === 'config') { db.config = Object.assign(ev.config, { pinPadrao: '' }); AMC.DB.migrate(); known.config = { h: hashRec(db.config) }; }
    if (ev.tipo === 'usuarios') {
      db.usuarios = ev.usuarios; known.usuarios = { h: hashRec(db.usuarios) };
      const eu = db.usuarios.find((u) => u.id === AMC.Auth.user?.id);
      if (!eu || !eu.ativo) { S.sessaoExpirada(); return; }
      AMC.Auth.user = eu;
    }
    if (ev.tipo === 'registro') {
      const k = `${ev.col}|${ev.id || ev.rec.id}`; const id = ev.id || ev.rec.id;
      const i = db[ev.col].findIndex((x) => x.id === id);
      if (i >= 0 && known[k] && hashRec(db[ev.col][i]) !== known[k].h) U.toast(`${id} foi atualizado por outro usuário; sua alteração local foi substituída.`, 'err');
      if (ev.excluido) { if (i >= 0) db[ev.col].splice(i, 1); delete known[k]; }
      else { if (i >= 0) db[ev.col][i] = ev.rec; else db[ev.col].push(ev.rec); known[k] = { h: hashRec(ev.rec), r: ev.rec._rev }; }
      if (ev.seq) Object.keys(ev.seq).forEach((s) => (db.seq[s] = Math.max(db.seq[s] || 0, ev.seq[s])));
    }
    salvarKnown(); AMC.DB.flushSemSync(); S.renderizar();
  }

  // Redesenha a tela atual sem perder a rolagem; espera modais/formulários fecharem.
  const NAO_REDESENHAR = ['config', 'importar'];
  S.renderizar = U.debounce((so) => {
    if (!AMC.Auth.user) return;
    AMC.refreshNav && AMC.refreshNav();
    const view = (location.hash.slice(1) || '').split('/')[0];
    if (so && !so.includes(view)) return;
    if (document.querySelector('.overlay') || NAO_REDESENHAR.includes(view) || document.activeElement?.matches('input,textarea,select')) { precisaRender = true; return; }
    precisaRender = false; AMC.route({ manterRolagem: true });
  }, 400);
  setInterval(() => { if (precisaRender && !document.querySelector('.overlay') && !document.activeElement?.matches('input,textarea,select')) S.renderizar(); }, 2000);

  // Indicador na barra lateral
  S.status = () => {
    const el = document.getElementById('sync-st'); if (!el || !S.ativo) return;
    const [cls, txt] = !S.online ? ['crit', `Sem conexão${S.pendentes ? ` · ${S.pendentes} pendente(s)` : ''}`] : S.enviando ? ['warn', 'Enviando…'] : S.pendentes ? ['warn', `${S.pendentes} pendente(s)`] : ['good', `Sincronizado${S.conectados ? ` · ${S.conectados} online` : ''}`];
    el.innerHTML = U.pill(txt, cls, !S.online ? 'As alterações ficam salvas neste aparelho e serão enviadas quando a conexão voltar.' : 'Conectado ao servidor A.M.C');
  };
})(window.AMC);
