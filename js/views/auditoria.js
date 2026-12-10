/* Auditoria de qualidade: checklist ponderado das instalações (terceirizadas e próprias),
   fila de revisão do supervisor, revisão de OS e sorteio de vistorias em campo. */
(function (AMC) {
  'use strict';
  const U = AMC.U, M = AMC.M, DB = AMC.DB, F = AMC.F;
  const st = { tab: 'inst', q: '', empresa: '', resultado: '', revisao: '', tipo: '', item: '' };

  AMC.auditCols = [
    { key: 'id', label: 'Registro', render: (r) => `<span class="mono">${r.a.id}</span>`, sort: (r) => r.a.id },
    { key: 'data', label: 'Data', render: (r) => U.fd(r.a.data), sort: (r) => r.a.data },
    { key: 'empresa', label: 'Responsável', render: (r) => U.esc(r.a.empresa), sort: (r) => r.a.empresa },
    { key: 'tipo', label: 'Serviço', render: (r) => (r.a.tipo.startsWith('Mudan') ? 'Mudança de end.' : 'Instalação'), sort: (r) => r.a.tipo },
    { key: 'cidade', label: 'Cidade', render: (r) => U.esc(r.a.cidade || '—'), sort: (r) => r.a.cidade },
    { key: 'cliente', label: 'Cliente', render: (r) => `${r.a.clienteId ? `<span class="mono dim">${r.a.clienteId}</span> ` : ''}${U.esc(r.a.cliente)}`, sort: (r) => r.a.cliente },
    { key: 'cto', label: 'CTO', render: (r) => `<span class="mono">${U.esc(r.a.cto || '—')}</span>`, sort: (r) => r.a.cto },
    { key: 'score', label: 'Pontuação', render: (r) => U.scoreBar(r.c.score, DB.data.config.faixaAprovada), sort: (r) => r.c.score },
    { key: 'res', label: 'Resultado', render: (r) => M.resultPill(r.c.resultado), sort: (r) => r.c.score },
    { key: 'rev', label: 'Revisão', render: (r) => M.revPill(r.a.revisao), sort: (r) => r.a.revisao?.status },
  ];
  const expCols = () => [
    { label: 'Registro', value: (r) => r.a.id }, { label: 'Data', value: (r) => r.a.data }, { label: 'Responsável', value: (r) => r.a.empresa }, { label: 'Serviço', value: (r) => r.a.tipo },
    { label: 'Cidade', value: (r) => r.a.cidade }, { label: 'ID cliente', value: (r) => r.a.clienteId }, { label: 'Cliente', value: (r) => r.a.cliente }, { label: 'CTO', value: (r) => r.a.cto },
    ...DB.data.config.checklist.map((it) => ({ label: it.nome, value: (r) => ({ C: 'CONFORME', NC: 'NÃO CONFORME', NA: 'N/A' }[r.a.itens[it.id]] || 'SEM EVIDÊNCIA') })),
    { label: 'Pontuação', value: (r) => (r.c.score === null ? '' : r.c.score.toFixed(1)) }, { label: 'Resultado', value: (r) => M.RESULT[r.c.resultado].l },
    { label: 'Revisão', value: (r) => M.REVISAO[r.a.revisao?.status || 'pendente'].l }, { label: 'Parecer', value: (r) => r.a.revisao?.nota }, { label: 'Observações', value: (r) => r.a.obs },
  ];

  AMC.Views.auditoria = (main, arg) => {
    if (AMC.auditPresetEmp) { st.empresa = AMC.auditPresetEmp; st.tab = 'inst'; AMC.auditPresetEmp = null; }
    const sup = AMC.Auth.isSup();
    const pg = AMC.page(main, 'Auditoria de qualidade', 'Checklist ponderado de cada instalação, fila de validação do supervisor e sorteio de vistorias em campo.',
      `<button class="btn" id="b-x">Excel</button><button class="btn btn-primary" id="b-n">+ Registrar instalação</button>`);
    let rows = [];
    U.$('#b-n').onclick = () => AMC.auditForm(null, draw);
    U.$('#b-x').onclick = () => U.exportXLSX(`amc-auditoria-${U.today()}.xlsx`, [{ nome: 'Auditoria', rows, cols: expCols() }]);
    function draw() {
      const E = M.enriched();
      pg.innerHTML = `<div class="tabs" role="tablist">${[['inst', 'Instalações'], ...(sup ? [['os', 'Revisão de OS'], ['sorteio', 'Sorteio de vistorias']] : [])].map(([k, l]) => `<button role="tab" data-t="${k}" class="${st.tab === k ? 'on' : ''}">${l}</button>`).join('')}</div><div id="tb-body"></div>`;
      U.$$('[data-t]', pg).forEach((b) => (b.onclick = () => { st.tab = b.dataset.t; draw(); }));
      const body = U.$('#tb-body', pg);
      if (st.tab === 'inst') inst(body, E); else if (st.tab === 'os') revOS(body, E); else sorteio(body, E);
    }
    function inst(body, E) {
      body.appendChild(F.bar(draw, { tecnico: false }));
      const q = U.norm(st.q);
      rows = F.au(E.auditorias).filter(({ a, c }) => (!st.empresa || a.empresa === st.empresa) && (!st.resultado || c.resultado === st.resultado) && (!st.tipo || a.tipo === st.tipo)
        && (!st.revisao || (a.revisao?.status || 'pendente') === st.revisao) && (!st.item || a.itens[st.item] !== 'C')
        && (!q || U.norm(`${a.id} ${a.cliente} ${a.clienteId} ${a.cto} ${a.obs}`).includes(q)));
      const f = document.createElement('div'); f.className = 'filters';
      f.innerHTML = `<input class="grow" type="search" data-k="q" placeholder="Buscar cliente, ID, CTO…" value="${U.esc(st.q)}" aria-label="Buscar">
        <select data-k="empresa">${U.opts(U.uniq(DB.data.auditorias.map((a) => a.empresa)).sort(), st.empresa, { empty: 'Todos os responsáveis' })}</select>
        <select data-k="tipo">${U.opts(['Instalação de fibra óptica', 'Mudança de endereço'], st.tipo, { empty: 'Todos os serviços' })}</select>
        <select data-k="resultado">${U.opts(Object.entries(M.RESULT).map(([v, x]) => ({ v, l: x.l })), st.resultado, { empty: 'Todos os resultados' })}</select>
        <select data-k="revisao">${U.opts(Object.entries(M.REVISAO).map(([v, x]) => ({ v, l: x.l })), st.revisao, { empty: 'Qualquer revisão' })}</select>
        <select data-k="item">${U.opts(DB.data.config.checklist.map((i) => ({ v: i.id, l: `Falha em: ${i.nome}` })), st.item, { empty: 'Qualquer item' })}</select>`;
      body.appendChild(f);
      U.$$('[data-k]', f).forEach((el) => { if (el.tagName === 'INPUT') el.oninput = U.debounce(() => { st.q = el.value; draw(); U.$('[data-k=q]')?.focus(); }, 300); else el.onchange = () => { st[el.dataset.k] = el.value; draw(); }; });
      const k = M.auditKpis(rows);
      const s = document.createElement('div'); s.className = 'actions'; s.style.margin = '0 0 10px';
      s.innerHTML = `${U.pill(`${U.int(k.n)} registros`, 'info')}${U.pill(`Média ${U.n(k.media, 1)}`, '')}${U.pill(`${U.p(k.aprov, 0)} aprovadas`, 'good')}${U.pill(`${k.ressalva} com ressalva`, 'warn')}${U.pill(`${k.reprov} reprovadas`, 'crit')}${U.pill(`${k.semCto} sem CTO identificada`, k.semCto ? 'serious' : '')}
        ${sup ? `<button class="btn btn-sm btn-good" id="b-lote" style="margin-left:auto" title="Valida as aprovadas (100% conformes) ainda pendentes deste filtro">✓ Validar aprovadas pendentes</button>` : ''}`;
      body.appendChild(s);
      const t = document.createElement('div'); body.appendChild(t);
      U.table(t, AMC.auditCols, rows, { sortKey: 'data', pageSize: 30, onRow: (r) => AMC.auditDetail(r.a.id, draw) });
      const bl = U.$('#b-lote'); if (bl) bl.onclick = async () => {
        const alvo = rows.filter((r) => r.c.resultado === 'aprovada' && (!r.a.revisao || r.a.revisao.status === 'pendente'));
        if (!alvo.length) { U.toast('Nenhuma aprovada pendente neste filtro.'); return; }
        if (!(await U.confirm(`Validar ${alvo.length} registro(s) aprovados?`))) return;
        alvo.forEach((r) => { r.a.revisao = { status: 'validada', por: AMC.Auth.user.nome, em: U.nowISO(), nota: 'Validação em lote (100% conforme)' }; });
        DB.log('auditoria.lote', `${alvo.length} registros validados em lote`); DB.save(); U.toast(`${alvo.length} validados.`, 'ok'); draw();
      };
    }
    function revOS(body, E) {
      const pend = F.os(E.ordens).filter(({ o }) => o.status === 'concluida' && (!o.revisao || o.revisao.status === 'pendente'));
      const crit = pend.filter((r) => r.rw || r.c.slaOk === false || r.c.pontual === false || !r.c.completo || r.o.seguiuRota === 'N' || r.c.sinalOk === false);
      body.appendChild(F.bar(draw));
      const d = document.createElement('div');
      d.innerHTML = `<p class="muted" style="margin-bottom:10px">OS concluídas aguardando revisão. As que têm exceção (atraso, SLA, retrabalho, rota, sinal ou registro incompleto) aparecem primeiro e devem ser revisadas individualmente; as demais podem ser validadas em lote.</p>
        <div class="actions" style="margin-bottom:10px">${U.pill(`${pend.length} aguardando`, 'info')}${U.pill(`${crit.length} com exceção`, crit.length ? 'serious' : '')}<button class="btn btn-sm btn-good" id="b-lote-os" style="margin-left:auto">✓ Validar ${pend.length - crit.length} sem exceção</button></div><div id="t-os"></div>`;
      body.appendChild(d);
      const sorted = [...crit, ...pend.filter((r) => !crit.includes(r))];
      U.table(U.$('#t-os'), [...AMC.osCols.filter((c) => !['rev', 'status'].includes(c.key)), { key: 'exc', label: 'Exceções', nosort: true, render: (r) => [r.rw && U.pill('Retrabalho', 'crit'), r.c.slaOk === false && U.pill('SLA', 'crit'), r.c.pontual === false && U.pill('Atraso', 'serious'), !r.c.completo && U.pill('Incompleto', 'warn'), r.o.seguiuRota === 'N' && U.pill('Rota', 'serious'), r.c.sinalOk === false && U.pill('Sinal', 'crit')].filter(Boolean).join(' ') || U.pill('OK', 'good') }], sorted, { pageSize: 30, onRow: (r) => AMC.osDetail(r.o.id, draw) });
      U.$('#b-lote-os').onclick = async () => {
        const ok = pend.filter((r) => !crit.includes(r)); if (!ok.length) return;
        if (!(await U.confirm(`Validar ${ok.length} OS sem exceções?`))) return;
        ok.forEach((r) => { r.o.revisao = { status: 'validada', por: AMC.Auth.user.nome, em: U.nowISO(), nota: 'Validação em lote (sem exceções)' }; r.o.historico.push({ em: U.nowISO(), por: AMC.Auth.user.nome, acao: 'Revisão: Validada (lote)' }); });
        DB.log('os.lote', `${ok.length} OS validadas em lote`); DB.save(); U.toast(`${ok.length} OS validadas.`, 'ok'); draw();
      };
    }
    function sorteio(body, E) {
      body.innerHTML = `<div class="card"><div class="card-h"><h3>Sorteio aleatório para vistoria em campo</h3></div>
        <p class="muted" style="margin-bottom:12px">Selecione uma amostra das instalações já aprovadas para conferência presencial (evita auditoria apenas documental). Instalações reprovadas ou com ressalva entram sempre.</p>
        <form id="f-s" class="form-grid"><label class="f">Responsável<select name="emp">${U.opts(U.uniq(DB.data.auditorias.map((a) => a.empresa)).sort(), '', { empty: 'Todos' })}</select></label>
        <label class="f">Desde<input type="date" name="de" value="${U.addDays(U.today(), -30)}"></label><label class="f">Amostra das aprovadas (%)<input type="number" name="pct" value="10" min="1" max="100"></label>
        <label class="f">&nbsp;<button class="btn btn-primary" type="submit">Sortear</button></label></form><div id="s-out" style="margin-top:14px"></div></div>`;
      U.$('#f-s').onsubmit = (e) => {
        e.preventDefault(); const d = U.formData(e.target);
        const base = E.auditorias.filter(({ a }) => a.data && a.data >= d.de && (!d.emp || a.empresa === d.emp));
        const obrig = base.filter((r) => r.c.resultado !== 'aprovada');
        const aprov = base.filter((r) => r.c.resultado === 'aprovada').sort(() => Math.random() - 0.5);
        const amostra = [...obrig, ...aprov.slice(0, Math.ceil((aprov.length * +d.pct) / 100))];
        DB.log('auditoria.sorteio', `${amostra.length} vistorias sorteadas (${d.emp || 'todos'}, desde ${U.fd(d.de)})`); DB.save();
        const out = U.$('#s-out'); out.innerHTML = `<div class="actions" style="margin-bottom:8px">${U.pill(`${amostra.length} vistorias`, 'info')}${U.pill(`${obrig.length} obrigatórias`, 'serious')}<button class="btn btn-sm" id="b-sx" style="margin-left:auto">Exportar roteiro (Excel)</button></div><div id="s-t"></div>`;
        U.table(U.$('#s-t'), AMC.auditCols, amostra, { pageSize: 20, onRow: (r) => AMC.auditDetail(r.a.id) });
        U.$('#b-sx').onclick = () => U.exportXLSX(`amc-vistorias-${U.today()}.xlsx`, [{ nome: 'Vistorias', rows: amostra, cols: expCols() }]);
      };
    }
    draw();
    if (arg && DB.get('auditorias', arg)) AMC.auditDetail(arg, draw);
  };

  const triHTML = (name, v, opcional) => `<div class="tri" data-n="${name}">${[['C', 'Conforme'], ['NC', 'Não conforme'], [opcional ? 'NA' : '', opcional ? 'N/A' : 'Sem evidência']].map(([val, l]) => `<button type="button" data-v="${val}" class="${(v ?? '') === val ? 'on' : ''}">${l}</button>`).join('')}</div>`;

  AMC.auditForm = (id, after, preset = {}) => {
    const a = id ? DB.get('auditorias', id) : Object.assign({ data: U.today(), tipo: 'Instalação de fibra óptica', itens: {}, empresa: '' }, preset);
    const cfg = DB.data.config;
    const emps = U.uniq([...DB.data.auditorias.map((x) => x.empresa), ...DB.data.usuarios.filter((u) => u.papel === 'terceirizado').map((u) => u.nome), 'Equipe própria']).sort();
    const m = U.modal({
      title: id ? `Editar ${id}` : 'Registrar instalação', wide: true,
      body: `<form id="f-au" class="form-grid">
        <label class="f">Responsável<select name="empresa" required ${AMC.Auth.user.papel === 'terceirizado' ? 'disabled' : ''}>${U.opts(emps, a.empresa, { empty: 'Selecione…' })}</select></label>
        <label class="f">Serviço<select name="tipo">${U.opts(['Instalação de fibra óptica', 'Mudança de endereço'], a.tipo)}</select></label>
        <label class="f">Data<input type="date" name="data" value="${a.data || ''}" required></label>
        <label class="f">Cidade<select name="cidade" required>${U.opts(DB.cidades(), a.cidade, { empty: 'Selecione…' })}</select></label>
        <label class="f">ID do cliente<input name="clienteId" inputmode="numeric" value="${a.clienteId ?? ''}" required></label>
        <label class="f">Nome do cliente<input name="cliente" value="${U.esc(a.cliente || '')}" required></label>
        <label class="f">CTO / caixa de projeto<input name="cto" value="${U.esc(a.cto && !/SEM/.test(a.cto) ? a.cto : '')}" placeholder="00.00.00" pattern="^(\\d{2}\\.\\d{2}\\.\\d{2})?$" title="Formato 00.00.00 — deixe vazio se não identificada"></label>
        <label class="f">Sinal na casa (dBm)<input type="number" step="0.01" name="sinalDbm" value="${a.sinalDbm ?? ''}" placeholder="${cfg.sinal.idealMin} a ${cfg.sinal.idealMax}"></label>
        <div class="full"><div class="section-title" style="margin-top:6px">Checklist de qualidade</div><div class="checklist">
          ${cfg.checklist.filter((it) => it.id !== 'cto').map((it) => `<div class="chk-row"><span class="t">${U.esc(it.nome)}<small>peso ${it.peso}${it.obrigatorio ? ' · obrigatório' : ' · opcional'}</small></span>${triHTML(it.id, a.itens[it.id], !it.obrigatorio)}</div>`).join('')}
        </div></div>
        <label class="f full">Observações<textarea name="obs">${U.esc(a.obs || '')}</textarea></label>
      </form><p id="au-prev" style="margin-top:10px"></p>`,
      footer: `${id && AMC.Auth.isSup() ? '<button class="btn btn-danger" data-del style="margin-right:auto">Excluir</button>' : ''}<button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-ok>Salvar</button>`,
    });
    const itens = { ...a.itens };
    const prev = () => { const tmp = { itens: { ...itens, cto: U.$('[name=cto]', m.el).value ? 'C' : 'NC' } }; const c = M.auditCalc(tmp); U.$('#au-prev', m.el).innerHTML = `Pontuação prevista: <b>${U.n(c.score, 1)}</b> ${M.resultPill(c.resultado)}`; };
    U.$$('.tri', m.el).forEach((g) => U.$$('button', g).forEach((b) => (b.onclick = () => { U.$$('button', g).forEach((x) => x.classList.remove('on')); b.classList.add('on'); itens[g.dataset.n] = b.dataset.v || null; prev(); })));
    U.$('[name=cto]', m.el).oninput = prev; prev();
    U.$('[data-ok]', m.el).onclick = () => {
      const f = U.$('#f-au', m.el); if (!f.reportValidity()) return;
      const d = U.formData(f); if (AMC.Auth.user.papel === 'terceirizado') d.empresa = AMC.Auth.user.nome;
      d.clienteId = +d.clienteId || null; d.sinalDbm = d.sinalDbm === '' ? null : +d.sinalDbm;
      d.cto = d.cto || 'SEM IDENTIFICAÇÃO'; d.itens = { ...itens, cto: /SEM/.test(d.cto) ? 'NC' : 'C' };
      if (id) { DB.update('auditorias', id, { ...d, revisao: { status: 'pendente', por: null, em: null, nota: '' } }, 'Checklist editado'); DB.log('auditoria.editar', id, id); }
      else DB.addAuditoria(d);
      U.toast('Registro salvo.', 'ok'); m.close(); after && after();
    };
    const del = U.$('[data-del]', m.el);
    if (del) del.onclick = async () => { if (await U.confirm(`Excluir ${id}?`, { ok: 'Excluir', danger: true })) { DB.remove('auditorias', id); m.close(); after && after(); } };
  };

  AMC.auditDetail = (id, after) => {
    const a = DB.get('auditorias', id); if (!a) return;
    const c = M.auditCalc(a), cfg = DB.data.config, sup = AMC.Auth.isSup();
    const rev = a.revisao || { status: 'pendente' };
    const posteriores = DB.data.ordens.filter((o) => o.clienteId && o.clienteId === a.clienteId && o.data && a.data && o.data >= a.data).sort((x, y) => x.data.localeCompare(y.data));
    const m = U.modal({
      title: `${a.id} · ${a.tipo}`, wide: true,
      body: `<div class="grid g2"><div><dl class="dl">
        <dt>Responsável</dt><dd>${U.esc(a.empresa)}</dd><dt>Data</dt><dd>${U.fd(a.data)}</dd><dt>Cidade</dt><dd>${U.esc(a.cidade || '—')}</dd>
        <dt>Cliente</dt><dd>${a.clienteId ? `<span class="mono">${a.clienteId}</span> · ` : ''}${U.esc(a.cliente)}</dd><dt>CTO</dt><dd class="mono">${U.esc(a.cto || '—')}</dd>
        ${a.sinalDbm !== null && a.sinalDbm !== undefined ? `<dt>Sinal</dt><dd>${U.n(a.sinalDbm, 2)} dBm</dd>` : ''}
        <dt>Origem</dt><dd>${U.esc(a.origem)}${a.aba ? ` · aba “${U.esc(a.aba)}”` : ''}</dd></dl>
        <div class="section-title">Checklist</div><div class="checklist">${cfg.checklist.map((it) => { const v = a.itens[it.id]; const [l, t] = v === 'C' ? ['Conforme', 'good'] : v === 'NC' ? ['Não conforme', 'crit'] : v === 'NA' || !it.obrigatorio && !v ? ['N/A', ''] : ['Sem evidência', 'warn']; return `<div class="chk-row"><span class="t">${U.esc(it.nome)}<small>peso ${it.peso}</small></span>${U.pill(l, t)}</div>`; }).join('')}</div>
        ${a.obs ? `<div class="section-title">Observações</div><p>${U.esc(a.obs)}</p>` : ''}</div>
        <div><div class="card" style="text-align:center;margin-bottom:12px"><div class="dim">Pontuação</div><div style="font-size:2.6rem;font-weight:700" class="num">${U.n(c.score, 1)}</div>${M.resultPill(c.resultado)}<div class="dim" style="font-size:.78rem;margin-top:6px">Aprovada ≥ ${cfg.faixaAprovada} · Ressalva ≥ ${cfg.faixaRessalva}</div></div>
        <div class="section-title">Atendimentos posteriores do cliente</div>
        ${posteriores.length ? posteriores.map((o) => `<div class="alert-row">${U.pill(`${U.dayDiff(a.data, o.data)}d`, cfg.assuntosRetrabalho.includes(o.assunto) && U.dayDiff(a.data, o.data) <= cfg.janelaRetrabalhoDias ? 'crit' : '')}<span class="grow"><a href="#os/${o.id}">${o.id}</a> · ${U.esc(o.assunto)} · ${U.fd(o.data)}</span></div>`).join('') : '<p class="dim">Nenhuma OS posterior registrada — sem indício de retrabalho.</p>'}
        <div class="section-title">Revisão do supervisor</div><p>${M.revPill(rev)} ${rev.por ? `<span class="dim">por ${U.esc(rev.por)} em ${U.fdt(rev.em)}</span>` : ''}</p>${rev.nota ? `<p class="muted" style="margin-top:6px">“${U.esc(rev.nota)}”</p>` : ''}
        ${sup ? '<textarea id="rv" placeholder="Parecer (obrigatório para contestar)" style="width:100%;margin-top:8px"></textarea>' : ''}</div></div>`,
      footer: `${sup ? '<button class="btn" data-oc style="margin-right:auto">◉ Abrir ocorrência</button><button class="btn btn-danger" data-r="contestada">✕ Contestar</button><button class="btn btn-good" data-r="validada">✓ Validar</button>' : ''}<button class="btn" data-e>Editar checklist</button>`,
    });
    U.$$('[data-r]', m.el).forEach((b) => (b.onclick = () => {
      const nota = U.$('#rv', m.el).value.trim();
      if (b.dataset.r === 'contestada' && !nota) { U.toast('Informe o motivo da contestação.', 'err'); return; }
      DB.update('auditorias', id, { revisao: { status: b.dataset.r, por: AMC.Auth.user.nome, em: U.nowISO(), nota } }); DB.log('auditoria.revisao', `${id}: ${M.REVISAO[b.dataset.r].l}${nota ? ` — ${nota}` : ''}`, id); DB.save();
      U.toast('Revisão registrada.', 'ok'); m.close(); after && after();
    }));
    U.$('[data-e]', m.el).onclick = () => { m.close(); AMC.auditForm(id, after); };
    const oc = U.$('[data-oc]', m.el); if (oc) oc.onclick = () => { m.close(); AMC.ocForm(null, after, { cidade: a.cidade, tecnico: a.empresa, tipo: 'Não conformidade de instalação', severidade: c.resultado === 'reprovada' ? 'alta' : 'media', descricao: `${a.id} · ${a.cliente}: ${[...c.naoConformes, ...c.semEvidencia].join(', ') || 'revisar'}` }); };
  };
})(window.AMC);
