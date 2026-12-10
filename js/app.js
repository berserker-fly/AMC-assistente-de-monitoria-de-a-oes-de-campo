/* Shell da aplicação: autenticação por perfil, navegação (hash router), filtros globais e tema. */
(function (AMC) {
  'use strict';
  const U = AMC.U, DB = AMC.DB;
  AMC.Views = AMC.Views || {};

  // ── Perfis e permissões ──
  const PAPEIS = { gestor: 'Gestor', supervisor: 'Supervisor', tecnico: 'Técnico de campo', terceirizado: 'Terceirizado' };
  const NAV = [
    { sec: 'Monitoramento' },
    { id: 'painel', ico: '◧', l: 'Painel', roles: ['gestor', 'supervisor'] },
    { id: 'alertas', ico: '⚠', l: 'Alertas', roles: ['gestor', 'supervisor'], badge: () => AMC.M.alertas().filter((a) => a.sev === 'crit').length },
    { id: 'campo', ico: '⌖', l: 'Minha agenda', roles: ['tecnico', 'terceirizado', 'supervisor'] },
    { sec: 'Operação' },
    { id: 'os', ico: '☰', l: 'Ordens de serviço', roles: ['gestor', 'supervisor', 'tecnico'] },
    { id: 'ocorrencias', ico: '◉', l: 'Ocorrências', roles: ['gestor', 'supervisor', 'tecnico', 'terceirizado'], badge: () => DB.data.ocorrencias.filter((o) => o.status !== 'resolvida').length },
    { sec: 'Auditoria' },
    { id: 'auditoria', ico: '✓', l: 'Auditoria de qualidade', roles: ['gestor', 'supervisor', 'terceirizado'] },
    { id: 'tecnicos', ico: '☺', l: 'Desempenho técnico', roles: ['gestor', 'supervisor', 'tecnico'] },
    { id: 'terceirizadas', ico: '⇄', l: 'Terceirizadas', roles: ['gestor', 'supervisor'] },
    { sec: 'Sistema' },
    { id: 'importar', ico: '⇪', l: 'Importar / Exportar', roles: ['gestor', 'supervisor'] },
    { id: 'config', ico: '⚙', l: 'Configurações', roles: ['gestor', 'supervisor'] },
    { id: 'trilha', ico: '⧗', l: 'Trilha de auditoria', roles: ['gestor', 'supervisor'] },
  ];

  const Auth = {
    user: null,
    can: (view) => { const n = NAV.find((x) => x.id === view); return !!(Auth.user && n && n.roles.includes(Auth.user.papel)); },
    isSup: () => Auth.user && ['gestor', 'supervisor'].includes(Auth.user.papel),
    login(id, pin) {
      const u = DB.data.usuarios.find((x) => x.id === id && x.ativo);
      if (!u) return false;
      if ((u.pin || DB.data.config.pinPadrao) !== pin) return false;
      Auth.user = u; sessionStorage.setItem('amc.sess', u.id); DB.log('login', `${u.nome} (${PAPEIS[u.papel]})`); DB.save();
      return true;
    },
    async loginServidor(id, pin) { const u = await AMC.Sync.login(id, pin); Auth.user = u; return !!u; },
    async logout() {
      if (AMC.Sync.ativo) { if (!(await AMC.Sync.logout())) return; await AMC.Sync.carregarPublico().catch(() => {}); }
      else { DB.log('logout', Auth.user?.nome); DB.flush(); }
      Auth.user = null; sessionStorage.removeItem('amc.sess'); location.hash = ''; renderLogin();
    },
  };
  AMC.Auth = Auth; AMC.PAPEIS = PAPEIS;

  // ── Filtros globais (período / cidade / técnico) ──
  const F = AMC.F = { periodo: 'mes', de: null, ate: null, cidade: '', tecnico: '' };
  F.range = () => {
    const t = U.today();
    switch (F.periodo) {
      case 'hoje': return [t, t];
      case '7d': return [U.addDays(t, -6), t];
      case '30d': return [U.addDays(t, -29), t];
      case 'mes': return [`${t.slice(0, 7)}-01`, `${t.slice(0, 7)}-31`];
      case 'ano': return [`${t.slice(0, 4)}-01-01`, `${t.slice(0, 4)}-12-31`];
      case 'custom': return [F.de || '0000', F.ate || '9999'];
      default: return ['0000', '9999'];
    }
  };
  F.inRange = (d) => { const [a, b] = F.range(); return !!d && d >= a && d <= b; };
  F.os = (rows) => rows.filter(({ o }) => (F.periodo === 'tudo' || F.inRange(o.data)) && (!F.cidade || o.cidade === F.cidade) && (!F.tecnico || o.tecnicos.includes(F.tecnico)));
  F.au = (rows) => rows.filter(({ a }) => (F.periodo === 'tudo' || F.inRange(a.data)) && (!F.cidade || a.cidade === F.cidade));
  F.label = () => ({ hoje: 'Hoje', '7d': 'Últimos 7 dias', '30d': 'Últimos 30 dias', mes: 'Mês atual', ano: 'Ano atual', tudo: 'Todo o período', custom: `${U.fd(F.de)} – ${U.fd(F.ate)}` }[F.periodo]);
  F.bar = (onChange, { tecnico = true } = {}) => {
    const el = document.createElement('div'); el.className = 'filters';
    el.innerHTML = `<div class="seg" role="group" aria-label="Período">${[['hoje', 'Hoje'], ['7d', '7d'], ['30d', '30d'], ['mes', 'Mês'], ['ano', 'Ano'], ['tudo', 'Tudo'], ['custom', '…']].map(([v, l]) => `<button data-p="${v}" class="${F.periodo === v ? 'on' : ''}">${l}</button>`).join('')}</div>
      <span class="custom ${F.periodo === 'custom' ? '' : 'hidden'}"><input type="date" data-de value="${F.de || ''}" aria-label="De"> <input type="date" data-ate value="${F.ate || ''}" aria-label="Até"></span>
      <select data-cid aria-label="Cidade">${U.opts(DB.cidades(), F.cidade, { empty: 'Todas as cidades' })}</select>
      ${tecnico ? `<select data-tec aria-label="Técnico">${U.opts(DB.tecnicos(), F.tecnico, { empty: 'Todos os técnicos' })}</select>` : ''}
      <span class="dim" style="margin-left:auto;font-size:.78rem">${U.esc(F.label())}</span>`;
    U.$$('[data-p]', el).forEach((b) => (b.onclick = () => { F.periodo = b.dataset.p; if (F.periodo === 'custom' && !F.de) { F.ate = U.today(); F.de = U.addDays(F.ate, -30); } onChange(); }));
    el.querySelector('[data-cid]').onchange = (e) => { F.cidade = e.target.value; onChange(); };
    if (tecnico) el.querySelector('[data-tec]').onchange = (e) => { F.tecnico = e.target.value; onChange(); };
    const de = el.querySelector('[data-de]'), ate = el.querySelector('[data-ate]');
    de.onchange = () => { F.de = de.value; onChange(); }; ate.onchange = () => { F.ate = ate.value; onChange(); };
    return el;
  };

  // ── Tema ──
  const setMode = (m) => { document.documentElement.dataset.mode = m; localStorage.setItem('amc.mode', m); };
  setMode(localStorage.getItem('amc.mode') || 'dark');

  // ── Login ──
  function renderLogin() {
    AMC.Charts.disposeAll();
    const grupos = U.groupBy(DB.data.usuarios.filter((u) => u.ativo), (u) => u.papel);
    document.body.innerHTML = `<main class="login"><form class="login-card" id="f-login">
      <div class="brand"><span class="brand-mark">AMC</span><span>A.M.C<small>Assistente de Monitoramento de Campo</small></span></div>
      <h1>Entrar</h1><p>Acompanhe ordens de serviço, ocorrências e a qualidade das instalações em campo.</p>
      <div class="grid" style="gap:12px">
        <label class="f">Usuário<select name="u" required>${['gestor', 'supervisor', 'tecnico', 'terceirizado'].filter((p) => grupos[p]).map((p) => `<optgroup label="${PAPEIS[p]}">${grupos[p].map((u) => `<option value="${u.id}">${U.esc(u.nome)}</option>`).join('')}</optgroup>`).join('')}</select></label>
        <label class="f">PIN<input name="pin" type="password" inputmode="numeric" autocomplete="current-password" required placeholder="••••"></label>
        <button class="btn btn-primary btn-lg" type="submit">Entrar</button>
      </div>
      <p class="login-hint">${AMC.Sync.ativo
        ? (AMC.Sync.primeiroAcesso ? 'Primeiro acesso: entre como <b>Administrador</b> com o PIN <b class="mono">1234</b> e troque-o em Configurações.' : 'Conectado ao servidor A.M.C. Solicite seu PIN ao supervisor.')
        : `Modo local (sem servidor): PIN padrão <b class="mono">${U.esc(DB.data.config.pinPadrao)}</b>. Os dados ficam salvos apenas neste navegador.`}</p>
    </form></main>`;
    U.$('#f-login').onsubmit = async (e) => {
      e.preventDefault(); const d = U.formData(e.target); const btn = e.target.querySelector('button[type=submit]');
      if (AMC.Sync.ativo) {
        btn.disabled = true; btn.textContent = 'Entrando…';
        try { if (!(await Auth.loginServidor(d.u, d.pin))) throw new Error('Usuário inativo.'); }
        catch (err) { U.toast(err.message || 'Falha no login.', 'err'); btn.disabled = false; btn.textContent = 'Entrar'; return; }
      } else if (!Auth.login(d.u, d.pin)) { U.toast('PIN incorreto.', 'err'); return; }
      renderShell(); go(location.hash.slice(1) || home());
    };
  }
  const home = () => (Auth.isSup() ? 'painel' : 'campo');

  // ── Shell ──
  function renderShell() {
    const u = Auth.user;
    document.body.innerHTML = `<div class="app">
      <aside class="sidebar" id="side">
        <div class="brand"><span class="brand-mark">AMC</span><span>A.M.C<small>Monitoramento de Campo</small></span></div>
        <nav class="nav" id="nav" aria-label="Principal"></nav>
        <div class="side-foot">
          <div id="sync-st" aria-live="polite"></div>
          <div class="user-chip"><span class="avatar">${U.esc(U.initials(u.nome))}</span><span><b>${U.esc(u.nome)}</b><span>${PAPEIS[u.papel]}</span></span></div>
          <div class="actions"><button class="btn btn-sm" id="b-mode">◐ Tema</button><button class="btn btn-sm btn-danger" id="b-out">Sair</button></div>
        </div>
      </aside>
      <main class="main" id="main" tabindex="-1"></main></div>`;
    U.$('#b-mode').onclick = () => { setMode(document.documentElement.dataset.mode === 'dark' ? 'light' : 'dark'); route(); };
    U.$('#b-out').onclick = () => Auth.logout();
    drawNav(); AMC.Sync.status();
  }
  function drawNav() {
    const nav = U.$('#nav'); if (!nav) return;
    const cur = (location.hash.slice(1) || '').split('/')[0];
    let html = '', pend = '';
    NAV.forEach((n) => {
      if (n.sec) { pend = `<div class="nav-sec">${n.sec}</div>`; return; }
      if (!n.roles.includes(Auth.user.papel)) return;
      const b = n.badge ? n.badge() : 0;
      html += pend + `<a href="#${n.id}" class="${cur === n.id ? 'active' : ''}"><span class="ico" aria-hidden="true">${n.ico}</span>${n.l}${b ? `<span class="badge" aria-label="${b} pendentes">${b}</span>` : ''}</a>`; pend = '';
    });
    if (AMC.podeInstalar && AMC.podeInstalar()) html += '<a href="#" id="b-pwa" style="margin-top:8px"><span class="ico">⤓</span>Instalar aplicativo</a>';
    nav.innerHTML = html;
    const bi = U.$('#b-pwa'); if (bi) bi.onclick = (e) => { e.preventDefault(); AMC.instalarApp(); };
  }
  AMC.refreshNav = drawNav;

  // Cabeçalho padrão de página.
  AMC.page = (main, title, sub, actions = '') => {
    main.innerHTML = `<header class="topbar"><div><button class="btn btn-sm menu-btn" id="b-menu" aria-label="Menu">☰</button><h1>${U.esc(title)}</h1>${sub ? `<p>${sub}</p>` : ''}</div><div class="actions">${actions}</div></header><div id="pg"></div>`;
    const mb = U.$('#b-menu', main); if (mb) mb.onclick = () => U.$('#side').classList.toggle('open');
    return U.$('#pg', main);
  };

  function go(h) { if (location.hash.slice(1) === h) route(); else location.hash = h; }
  AMC.go = go;
  function route(opt = {}) {
    if (!Auth.user) return;
    const rolagem = window.scrollY;
    const [view, ...args] = (location.hash.slice(1) || home()).split('/');
    const v = Auth.can(view) && AMC.Views[view] ? view : home();
    AMC.Charts.disposeAll();
    U.$('#side')?.classList.remove('open');
    const main = U.$('#main'); if (!opt.manterRolagem) window.scrollTo(0, 0);
    try { AMC.Views[v](main, ...args.map(decodeURIComponent)); }
    catch (e) { console.error(e); main.innerHTML = `<div class="card empty">Erro ao abrir a tela: ${U.esc(e.message)}</div>`; }
    drawNav();
    if (opt.manterRolagem) window.scrollTo(0, rolagem);
  }
  AMC.route = route;
  window.addEventListener('hashchange', () => route());

  // Se não houver dados no mês corrente, abre no período completo.
  function ajustarPeriodo() { const mes = U.today().slice(0, 7); if (!DB.data.ordens.some((o) => (o.data || '').startsWith(mes))) F.periodo = 'tudo'; }

  // ── PWA: instalação no celular/PC e funcionamento offline ──
  let pedidoInstalacao = null;
  function registrarPWA() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker não registrado', e));
    }
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); pedidoInstalacao = e; drawNav(); });
    window.addEventListener('appinstalled', () => { pedidoInstalacao = null; U.toast('A.M.C instalado neste aparelho.', 'ok'); drawNav(); });
  }
  AMC.instalarApp = async () => { if (!pedidoInstalacao) return; pedidoInstalacao.prompt(); await pedidoInstalacao.userChoice; pedidoInstalacao = null; drawNav(); };
  AMC.podeInstalar = () => !!pedidoInstalacao;

  // ── Boot ──
  document.addEventListener('DOMContentLoaded', async () => {
    registrarPWA();
    // Aberto a partir do servidor A.M.C → modo compartilhado (sincronizado); senão, modo local.
    const modo = await AMC.Sync.detectar();
    if (modo) {
      try {
        const logado = await AMC.Sync.iniciar(modo);
        if (logado) { Auth.user = AMC.Sync.usuarioSalvo(); ajustarPeriodo(); renderShell(); route(); return; }
        await AMC.Sync.carregarPublico(); renderLogin(); return;
      } catch (e) {
        console.error(e);
        document.body.innerHTML = `<main class="login"><div class="login-card"><h1>Servidor indisponível</h1><p>${U.esc(e.message)}</p><button class="btn btn-primary" onclick="location.reload()">Tentar novamente</button></div></main>`;
        return;
      }
    }
    DB.load();
    ajustarPeriodo();
    const sid = sessionStorage.getItem('amc.sess');
    const u = sid && DB.data.usuarios.find((x) => x.id === sid && x.ativo);
    if (u) { Auth.user = u; renderShell(); route(); } else renderLogin();
    window.addEventListener('beforeunload', () => DB.flush());
  });
})(window.AMC);
