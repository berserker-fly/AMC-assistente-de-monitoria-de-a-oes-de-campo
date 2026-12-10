/* Ocorrências de campo (registro, tratamento, prazo e linha do tempo) e central de alertas automáticos. */
(function (AMC) {
  'use strict';
  const U = AMC.U, M = AMC.M, DB = AMC.DB, C = AMC.Charts;
  const TIPOS = ['Rompimento de fibra', 'CTO sem porta disponível', 'CTO danificada / sem identificação', 'Sinal degradado na rede', 'Queda de energia / POP', 'Cliente ausente', 'Acesso negado ao imóvel', 'Endereço não localizado', 'Falta de material', 'Equipamento com defeito', 'Não conformidade de instalação', 'OS sem baixa no sistema', 'Atraso / deslocamento', 'Acidente / segurança do trabalho', 'Vandalismo / furto', 'Reclamação do cliente', 'Condição climática', 'Outros'];
  const SEV = { baixa: { l: 'Baixa', tone: '', h: 72 }, media: { l: 'Média', tone: 'warn', h: 48 }, alta: { l: 'Alta', tone: 'serious', h: 24 }, critica: { l: 'Crítica', tone: 'crit', h: 4 } };
  const STS = { aberta: { l: 'Aberta', tone: 'serious' }, tratamento: { l: 'Em tratamento', tone: 'warn' }, resolvida: { l: 'Resolvida', tone: 'good' } };
  const st = { status: 'abertas', sev: '', tipo: '', q: '' };
  AMC.OC = { TIPOS, SEV, STS };

  AMC.Views.ocorrencias = (main, arg) => {
    const pg = AMC.page(main, 'Ocorrências de campo', 'Registro e tratamento de eventos que impactam o atendimento, com prazo por severidade e linha do tempo.',
      '<button class="btn" id="b-x">Excel</button><button class="btn btn-primary" id="b-n">+ Nova ocorrência</button>');
    let rows = [];
    const u = AMC.Auth.user, sup = AMC.Auth.isSup();
    const draw = () => {
      C.disposeAll();
      const q = U.norm(st.q), hoje = U.today();
      const all = DB.data.ocorrencias.filter((o) => sup || U.norm(o.tecnico).includes(U.norm(u.nome)) || o.criadoPor === u.nome);
      rows = all.filter((o) => (st.status === 'todas' || (st.status === 'abertas' ? o.status !== 'resolvida' : o.status === st.status)) && (!st.sev || o.severidade === st.sev) && (!st.tipo || o.tipo === st.tipo) && (!AMC.F.cidade || o.cidade === AMC.F.cidade)
        && (!q || U.norm(`${o.id} ${o.tipo} ${o.descricao} ${o.tecnico} ${o.osId} ${o.cidade}`).includes(q)));
      const venc = all.filter((o) => o.status !== 'resolvida' && o.prazo && o.prazo < hoje).length;
      const res = all.filter((o) => o.status === 'resolvida' && o.resolvidaEm);
      const tmr = U.avg(res.map((o) => (Date.parse(o.resolvidaEm) - Date.parse(o.criadoEm)) / 36e5).filter((x) => x >= 0));
      pg.innerHTML = `<section class="grid kpis">
        <div class="card kpi"><div class="lbl">Abertas</div><div class="val">${all.filter((o) => o.status === 'aberta').length}</div></div>
        <div class="card kpi"><div class="lbl">Em tratamento</div><div class="val">${all.filter((o) => o.status === 'tratamento').length}</div></div>
        <div class="card kpi"><div class="lbl">Prazo vencido</div><div class="val">${venc}</div><div class="foot">${venc ? U.pill('Exige ação', 'crit') : U.pill('Em dia', 'good')}</div></div>
        <div class="card kpi"><div class="lbl">Tempo médio de resolução</div><div class="val">${tmr === null ? '—' : U.n(tmr, 1)}<small>${tmr === null ? '' : 'h'}</small></div></div>
      </section>
      <div class="filters"><input class="grow" type="search" data-k="q" placeholder="Buscar…" value="${U.esc(st.q)}" aria-label="Buscar">
        <div class="seg">${[['abertas', 'Não resolvidas'], ['aberta', 'Abertas'], ['tratamento', 'Em tratamento'], ['resolvida', 'Resolvidas'], ['todas', 'Todas']].map(([v, l]) => `<button data-s="${v}" class="${st.status === v ? 'on' : ''}">${l}</button>`).join('')}</div>
        <select data-k="sev">${U.opts(Object.entries(SEV).map(([v, x]) => ({ v, l: x.l })), st.sev, { empty: 'Todas as severidades' })}</select>
        <select data-k="tipo">${U.opts(TIPOS, st.tipo, { empty: 'Todos os tipos' })}</select>
        <select data-k="cid">${U.opts(DB.cidades(), AMC.F.cidade, { empty: 'Todas as cidades' })}</select></div>
      <div class="grid g-2-1"><div id="t"></div><div class="card"><div class="card-h"><h3>Ocorrências por tipo</h3><span class="sub">todas</span></div><div class="chart tall" id="c-t"></div></div></div>`;
      U.$$('[data-s]', pg).forEach((b) => (b.onclick = () => { st.status = b.dataset.s; draw(); }));
      U.$$('[data-k]', pg).forEach((el) => { if (el.tagName === 'INPUT') el.oninput = U.debounce(() => { st.q = el.value; draw(); U.$('[data-k=q]')?.focus(); }, 300); else el.onchange = () => { if (el.dataset.k === 'cid') AMC.F.cidade = el.value; else st[el.dataset.k] = el.value; draw(); }; });
      U.table(U.$('#t'), [
        { key: 'id', label: 'ID', render: (o) => `<span class="mono">${o.id}</span>` },
        { key: 'data', label: 'Data', render: (o) => `${U.fd(o.data)} <span class="dim">${o.hora || ''}</span>`, sort: (o) => `${o.data}${o.hora}` },
        { key: 'tipo', label: 'Tipo', render: (o) => `<b>${U.esc(o.tipo)}</b><div class="dim" style="font-size:.76rem">${U.esc(o.descricao).slice(0, 70)}</div>` },
        { key: 'cidade', label: 'Cidade' }, { key: 'severidade', label: 'Severidade', render: (o) => U.pill(SEV[o.severidade].l, SEV[o.severidade].tone), sort: (o) => Object.keys(SEV).indexOf(o.severidade) },
        { key: 'prazo', label: 'Prazo', render: (o) => (o.prazo ? `${U.fd(o.prazo)}${o.status !== 'resolvida' && o.prazo < hoje ? ' ' + U.pill('Vencido', 'crit') : ''}` : '—') },
        { key: 'status', label: 'Status', render: (o) => U.pill(STS[o.status].l, STS[o.status].tone) },
      ], rows, { sortKey: 'data', pageSize: 20, onRow: (o) => AMC.ocDetail(o.id, draw), empty: 'Nenhuma ocorrência neste filtro.' });
      C.hbar(U.$('#c-t'), Object.entries(U.countBy(all, (o) => o.tipo)).map(([k, v]) => ({ k, v })), { color: C.pal()[1], onClick: (n) => { st.tipo = n; st.status = 'todas'; draw(); } });
    };
    draw();
    U.$('#b-n').onclick = () => AMC.ocForm(null, draw);
    U.$('#b-x').onclick = () => U.exportXLSX(`amc-ocorrencias-${U.today()}.xlsx`, [{ nome: 'Ocorrências', rows, cols: [{ label: 'ID', key: 'id' }, { label: 'Data', key: 'data' }, { label: 'Hora', key: 'hora' }, { label: 'Cidade', key: 'cidade' }, { label: 'Tipo', key: 'tipo' }, { label: 'Severidade', value: (o) => SEV[o.severidade].l }, { label: 'Status', value: (o) => STS[o.status].l }, { label: 'OS', key: 'osId' }, { label: 'Técnico/Responsável em campo', key: 'tecnico' }, { label: 'Responsável pelo tratamento', key: 'responsavel' }, { label: 'Prazo', key: 'prazo' }, { label: 'Descrição', key: 'descricao' }, { label: 'Solução', key: 'solucao' }] }]);
    if (arg && DB.get('ocorrencias', arg)) AMC.ocDetail(arg, draw);
  };

  AMC.ocForm = (id, after, preset = {}) => {
    const o = id ? DB.get('ocorrencias', id) : Object.assign({ data: U.today(), hora: U.nowHM(), severidade: 'media', tipo: '', cidade: AMC.F.cidade || '' }, preset);
    const sups = DB.data.usuarios.filter((x) => ['supervisor', 'gestor'].includes(x.papel)).map((x) => x.nome);
    const m = U.modal({
      title: id ? `Editar ${id}` : 'Nova ocorrência', body: `<form id="f-oc" class="form-grid">
        <label class="f">Data<input type="date" name="data" value="${o.data}" required></label><label class="f">Hora<input type="time" name="hora" value="${o.hora || ''}"></label>
        <label class="f">Cidade<select name="cidade" required>${U.opts(DB.cidades(), o.cidade, { empty: 'Selecione…' })}</select></label>
        <label class="f">Severidade<select name="severidade">${U.opts(Object.entries(SEV).map(([v, x]) => ({ v, l: `${x.l} (prazo ${x.h}h)` })), o.severidade)}</select></label>
        <label class="f span2">Tipo<select name="tipo" required>${U.opts(U.uniq([...TIPOS, o.tipo]), o.tipo, { empty: 'Selecione…' })}</select></label>
        <label class="f">OS vinculada<input name="osId" value="${U.esc(o.osId || '')}" placeholder="OS-00000" list="dl-os"></label>
        <label class="f">Técnico / equipe envolvida<input name="tecnico" value="${U.esc(o.tecnico || '')}" list="dl-tec"></label>
        <label class="f">Responsável pelo tratamento<select name="responsavel">${U.opts(sups, o.responsavel, { empty: 'A definir' })}</select></label>
        <label class="f full">Descrição<textarea name="descricao" required placeholder="O que aconteceu, onde (CTO, rua, poste), impacto em clientes…">${U.esc(o.descricao || '')}</textarea></label>
        <datalist id="dl-os">${DB.data.ordens.slice(-200).map((x) => `<option value="${x.id}">${U.esc(x.assunto)} · ${U.esc(x.cliente || '')}</option>`).join('')}</datalist>
        <datalist id="dl-tec">${DB.tecnicos().map((t) => `<option>${U.esc(t)}</option>`).join('')}</datalist>
      </form>`,
      footer: '<button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-ok>Salvar</button>',
    });
    U.$('[data-ok]', m.el).onclick = () => {
      const f = U.$('#f-oc', m.el); if (!f.reportValidity()) return; const d = U.formData(f);
      if (d.osId && !DB.get('ordens', d.osId)) { U.toast(`OS ${d.osId} não encontrada.`, 'err'); return; }
      const h = SEV[d.severidade].h; d.prazo = U.addDays(d.data, Math.ceil(h / 24));
      if (id) { DB.update('ocorrencias', id, d); o.timeline.push({ em: U.nowISO(), por: AMC.Auth.user.nome, txt: 'Dados atualizados' }); DB.log('ocorrencia.editar', id, id); DB.save(); }
      else { const r = DB.addOcorrencia({ ...d, criadoPor: AMC.Auth.user.nome }); if (d.osId) { const os = DB.get('ordens', d.osId); os.historico.push({ em: U.nowISO(), por: AMC.Auth.user.nome, acao: `Ocorrência ${r.id}: ${d.tipo}` }); DB.save(); } }
      U.toast('Ocorrência salva.', 'ok'); m.close(); after && after(); AMC.refreshNav();
    };
  };

  AMC.ocDetail = (id, after) => {
    const o = DB.get('ocorrencias', id); if (!o) return;
    const sup = AMC.Auth.isSup();
    const m = U.modal({
      title: `${o.id} · ${o.tipo}`, wide: true, body: `<div class="grid g2"><div><dl class="dl">
        <dt>Status</dt><dd>${U.pill(STS[o.status].l, STS[o.status].tone)}</dd><dt>Severidade</dt><dd>${U.pill(SEV[o.severidade].l, SEV[o.severidade].tone)}</dd>
        <dt>Data</dt><dd>${U.fd(o.data)} ${o.hora || ''}</dd><dt>Prazo</dt><dd>${U.fd(o.prazo)}</dd><dt>Cidade</dt><dd>${U.esc(o.cidade)}</dd>
        <dt>OS</dt><dd>${o.osId ? `<a href="#os/${o.osId}">${o.osId}</a>` : '—'}</dd><dt>Técnico</dt><dd>${U.esc(o.tecnico || '—')}</dd><dt>Responsável</dt><dd>${U.esc(o.responsavel || 'A definir')}</dd></dl>
        <div class="section-title">Descrição</div><p>${U.esc(o.descricao)}</p>${o.solucao ? `<div class="section-title">Solução</div><p>${U.esc(o.solucao)}</p>` : ''}</div>
        <div><div class="section-title" style="margin-top:0">Linha do tempo</div><ul class="timeline">${[...o.timeline].reverse().map((t) => `<li><div>${U.esc(t.txt)}</div><div class="when">${U.fdt(t.em)} · ${U.esc(t.por || '—')}</div></li>`).join('')}</ul>
        ${o.status !== 'resolvida' ? `<div class="section-title">Atualizar</div><textarea id="oc-txt" style="width:100%" placeholder="Andamento / solução aplicada"></textarea>` : ''}</div></div>`,
      footer: `${sup ? '<button class="btn btn-danger" data-del style="margin-right:auto">Excluir</button>' : ''}<button class="btn" data-e>Editar</button>${o.status !== 'resolvida' ? `<button class="btn" data-a="nota">Adicionar nota</button>${o.status === 'aberta' ? '<button class="btn" data-a="tratamento">Iniciar tratamento</button>' : ''}<button class="btn btn-good" data-a="resolvida">✓ Resolver</button>` : sup ? '<button class="btn" data-a="aberta">Reabrir</button>' : ''}`,
    });
    U.$$('[data-a]', m.el).forEach((b) => (b.onclick = () => {
      const txt = U.$('#oc-txt', m.el)?.value.trim() || '';
      const a = b.dataset.a;
      if ((a === 'nota' || a === 'resolvida') && !txt) { U.toast(a === 'resolvida' ? 'Descreva a solução.' : 'Escreva a nota.', 'err'); return; }
      const label = { nota: txt, tratamento: `Em tratamento${txt ? `: ${txt}` : ''}`, resolvida: `Resolvida: ${txt}`, aberta: 'Reaberta' }[a];
      o.timeline.push({ em: U.nowISO(), por: AMC.Auth.user.nome, txt: label });
      if (a !== 'nota') { o.status = a; if (a === 'resolvida') { o.solucao = txt; o.resolvidaEm = U.nowISO(); } if (a === 'tratamento' && !o.responsavel) o.responsavel = AMC.Auth.user.nome; }
      DB.log('ocorrencia.atualizar', `${id} · ${label}`, id); DB.save(); m.close(); after && after(); AMC.refreshNav();
    }));
    U.$('[data-e]', m.el).onclick = () => { m.close(); AMC.ocForm(id, after); };
    const del = U.$('[data-del]', m.el); if (del) del.onclick = async () => { if (await U.confirm(`Excluir ${id}?`, { danger: true, ok: 'Excluir' })) { DB.remove('ocorrencias', id); m.close(); after && after(); AMC.refreshNav(); } };
  };

  // ── Central de alertas ──
  const sta = { grupo: '', sev: '' };
  AMC.Views.alertas = (main) => {
    const pg = AMC.page(main, 'Central de alertas', 'Exceções detectadas automaticamente nos registros: operação, qualidade e consistência dos dados.');
    const draw = () => {
      const all = M.alertas().filter((a) => !a.data || AMC.F.periodo === 'tudo' || AMC.F.inRange(a.data));
      const list = all.filter((a) => (!sta.grupo || a.grupo === sta.grupo) && (!sta.sev || a.sev === sta.sev));
      const byT = U.countBy(all, (a) => a.tipo);
      pg.innerHTML = '';
      pg.appendChild(AMC.F.bar(draw, { tecnico: false }));
      const d = document.createElement('div'); pg.appendChild(d);
      d.innerHTML = `<div class="filters"><div class="seg">${[['', 'Todos'], ['Operação', 'Operação'], ['Qualidade', 'Qualidade'], ['Dados', 'Dados']].map(([v, l]) => `<button data-g="${v}" class="${sta.grupo === v ? 'on' : ''}">${l} (${v ? all.filter((a) => a.grupo === v).length : all.length})</button>`).join('')}</div>
        <select id="s-sev">${U.opts([{ v: 'crit', l: 'Crítico' }, { v: 'serious', l: 'Sério' }, { v: 'warn', l: 'Atenção' }], sta.sev, { empty: 'Todas as severidades' })}</select></div>
        <div class="grid g-2-1"><div class="card" style="padding:0"><div id="al"></div></div>
        <div class="card"><div class="card-h"><h3>Alertas por tipo</h3></div>${Object.entries(byT).sort((a, b) => b[1] - a[1]).map(([t, n]) => `<div class="alert-row"><span class="grow">${U.esc(t)}</span><b class="num">${n}</b></div>`).join('') || '<div class="empty">Nada a exibir.</div>'}</div></div>`;
      U.$$('[data-g]', d).forEach((b) => (b.onclick = () => { sta.grupo = b.dataset.g; draw(); }));
      U.$('#s-sev', d).onchange = (e) => { sta.sev = e.target.value; draw(); };
      U.table(U.$('#al', d), [
        { key: 'sev', label: 'Nível', render: (a) => U.pill({ crit: 'Crítico', serious: 'Sério', warn: 'Atenção', '': 'Info' }[a.sev], a.sev || 'info'), sort: (a) => ({ crit: 0, serious: 1, warn: 2, '': 3 }[a.sev]) },
        { key: 'tipo', label: 'Alerta' }, { key: 'msg', label: 'Detalhe', render: (a) => `<span class="muted">${U.esc(a.msg)}</span>` },
        { key: 'data', label: 'Data', render: (a) => U.fd(a.data) },
        { key: 'act', label: '', nosort: true, render: (a) => (a.grupo !== 'Dados' && /^OS-/.test(a.ref) ? `<button class="btn btn-sm" data-oc="${a.ref}" data-t="${U.esc(a.tipo)}">◉ Ocorrência</button>` : '') },
      ], list, { pageSize: 40, onRow: (a) => (/^OS-/.test(a.ref) ? AMC.osDetail(a.ref, draw) : /^AU-/.test(a.ref) ? AMC.auditDetail(a.ref, draw) : AMC.ocDetail(a.ref, draw)), empty: 'Nenhum alerta. ✓',
        afterDraw: (el) => U.$$('[data-oc]', el).forEach((b) => (b.onclick = () => { const o = DB.get('ordens', b.dataset.oc); AMC.ocForm(null, draw, { osId: o.id, cidade: o.cidade, tecnico: o.tecnicos.join(', '), tipo: /Retrabalho|Sinal/.test(b.dataset.t) ? 'Reclamação do cliente' : /baixa/.test(b.dataset.t) ? 'OS sem baixa no sistema' : 'Atraso / deslocamento', descricao: `Alerta automático: ${b.dataset.t}` }); })) });
    };
    draw();
  };
})(window.AMC);
