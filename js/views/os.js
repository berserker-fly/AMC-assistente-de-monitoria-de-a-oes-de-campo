/* Ordens de serviço: lista filtrável, cadastro/edição, detalhe com histórico e revisão do supervisor. */
(function (AMC) {
  'use strict';
  const U = AMC.U, M = AMC.M, DB = AMC.DB, F = AMC.F;
  const st = { q: '', status: '', assunto: '', categoria: '', flag: '' };

  const mine = (o) => { const u = AMC.Auth.user; return u.papel !== 'tecnico' || o.tecnicos.some((t) => U.norm(t) === U.norm(u.nome)); };
  const slaPill = (c) => (c.slaOk === null ? '<span class="dim">—</span>' : c.slaOk ? U.pill('No SLA', 'good') : U.pill('Estourou', 'crit', `SLA ${U.dur(c.slaMin)}`));
  const atrasoTxt = (c) => (c.atraso === null ? '<span class="dim">—</span>' : `<span class="num" style="color:${c.pontual ? 'inherit' : 'var(--serious)'}">${c.atraso > 0 ? '+' : ''}${U.dur(c.atraso)}</span>`);

  AMC.osCols = [
    { key: 'id', label: 'OS', render: (r) => `<span class="mono">${r.o.id}</span>`, sort: (r) => r.o.id },
    { key: 'data', label: 'Data', render: (r) => U.fd(r.o.data), sort: (r) => `${r.o.data}${r.o.agendado || r.o.inicio || ''}` },
    { key: 'cidade', label: 'Cidade', render: (r) => U.esc(r.o.cidade || '—'), sort: (r) => r.o.cidade },
    { key: 'cliente', label: 'Cliente', render: (r) => `${r.o.clienteId ? `<span class="mono dim">${r.o.clienteId}</span> ` : ''}${U.esc(r.o.cliente || '—')}`, sort: (r) => r.o.cliente },
    { key: 'assunto', label: 'Assunto', render: (r) => `${U.esc(r.o.assunto)}${r.rw ? ' ' + U.pill('Retrabalho', 'crit', `${r.rw.dias} dia(s) após ${r.rw.fonte}`) : ''}`, sort: (r) => r.o.assunto },
    { key: 'tec', label: 'Técnico', render: (r) => U.esc(r.o.tecnicos.join(', ') || '—'), sort: (r) => r.o.tecnicos.join() },
    { key: 'ag', label: 'Agend.', cls: 'num', render: (r) => r.o.agendado || '—', sort: (r) => r.o.agendado },
    { key: 'ini', label: 'Início', cls: 'num', render: (r) => r.o.inicio || '—', sort: (r) => r.o.inicio },
    { key: 'fim', label: 'Fim', cls: 'num', render: (r) => r.o.fim || '—', sort: (r) => r.o.fim },
    { key: 'dur', label: 'Duração', cls: 'r num', render: (r) => U.dur(r.c.dur), sort: (r) => r.c.dur },
    { key: 'atr', label: 'Atraso', cls: 'r', render: (r) => atrasoTxt(r.c), sort: (r) => r.c.atraso },
    { key: 'sla', label: 'SLA', render: (r) => slaPill(r.c), sort: (r) => r.c.slaOk },
    { key: 'status', label: 'Status', render: (r) => M.statusPill(r.o.status), sort: (r) => r.o.status },
    { key: 'rev', label: 'Revisão', render: (r) => M.revPill(r.o.revisao), sort: (r) => r.o.revisao?.status || 'pendente' },
  ];
  const exportCols = [
    { label: 'OS', value: (r) => r.o.id }, { label: 'Data', value: (r) => r.o.data }, { label: 'Cidade', value: (r) => r.o.cidade }, { label: 'ID cliente', value: (r) => r.o.clienteId },
    { label: 'Cliente', value: (r) => r.o.cliente }, { label: 'Assunto', value: (r) => r.o.assunto }, { label: 'Categoria', value: (r) => r.c.categoria }, { label: 'Técnicos', value: (r) => r.o.tecnicos.join(', ') },
    { label: 'Agendado', value: (r) => r.o.agendado }, { label: 'Início', value: (r) => r.o.inicio }, { label: 'Fim', value: (r) => r.o.fim }, { label: 'Duração (min)', value: (r) => r.c.dur },
    { label: 'Atraso (min)', value: (r) => r.c.atraso }, { label: 'Pontual', value: (r) => (r.c.pontual === null ? '' : r.c.pontual ? 'SIM' : 'NÃO') }, { label: 'SLA (min)', value: (r) => r.c.slaMin },
    { label: 'Cumpriu SLA', value: (r) => (r.c.slaOk === null ? '' : r.c.slaOk ? 'SIM' : 'NÃO') }, { label: 'Status', value: (r) => M.STATUS[r.o.status]?.l }, { label: 'Seguiu rota', value: (r) => ({ S: 'SIM', N: 'NÃO', I: 'INCONCLUSIVO' }[r.o.seguiuRota] || '') },
    { label: 'Sinal (dBm)', value: (r) => r.o.sinalDbm }, { label: 'CTO', value: (r) => r.o.cto }, { label: 'Retrabalho', value: (r) => (r.rw ? `${r.rw.dias}d após ${r.rw.fonte}` : '') },
    { label: 'Registro completo', value: (r) => (r.c.completo ? 'SIM' : `NÃO (${r.c.faltando.join(', ')})`) }, { label: 'Revisão', value: (r) => M.REVISAO[r.o.revisao?.status || 'pendente'].l }, { label: 'Observações', value: (r) => r.o.obs },
  ];

  AMC.Views.os = (main, arg) => {
    if (AMC.osPreset) { Object.assign(st, { q: '', status: '', categoria: '', flag: '' }, AMC.osPreset); AMC.osPreset = null; }
    const pg = AMC.page(main, 'Ordens de serviço', 'Agendamento, execução e baixa das OS em campo, com cálculo automático de pontualidade, SLA e retrabalho.',
      `<button class="btn" id="b-csv">CSV</button><button class="btn" id="b-xlsx">Excel</button><button class="btn btn-primary" id="b-new">+ Nova OS</button>`);
    let rows = [];
    const draw = () => {
      const E = M.enriched();
      const q = U.norm(st.q);
      rows = F.os(E.ordens).filter(({ o, c, rw }) => mine(o)
        && (!st.status || o.status === st.status) && (!st.assunto || o.assunto === st.assunto) && (!st.categoria || c.categoria === st.categoria)
        && (!st.flag || (st.flag === 'atraso' && c.pontual === false) || (st.flag === 'sla' && c.slaOk === false) || (st.flag === 'rw' && rw) || (st.flag === 'incompleto' && !c.completo) || (st.flag === 'revisar' && (!o.revisao || o.revisao.status === 'pendente')))
        && (!q || U.norm(`${o.id} ${o.cliente} ${o.clienteId} ${o.assunto} ${o.tecnicos.join(' ')} ${o.cidade} ${o.obs}`).includes(q)));
      pg.innerHTML = '';
      pg.appendChild(F.bar(draw));
      const f2 = document.createElement('div'); f2.className = 'filters';
      f2.innerHTML = `<input class="grow" type="search" placeholder="Buscar por OS, cliente, ID, técnico…" value="${U.esc(st.q)}" data-k="q" aria-label="Buscar">
        <select data-k="status" aria-label="Status">${U.opts(Object.entries(M.STATUS).map(([v, x]) => ({ v, l: x.l })), st.status, { empty: 'Todos os status' })}</select>
        <select data-k="categoria" aria-label="Categoria">${U.opts(U.uniq(DB.data.config.catalogo.map((c) => c.categoria)), st.categoria, { empty: 'Todas as categorias' })}</select>
        <select data-k="assunto" aria-label="Assunto">${U.opts(DB.data.config.catalogo.map((c) => c.nome), st.assunto, { empty: 'Todos os assuntos' })}</select>
        <select data-k="flag" aria-label="Exceções">${U.opts([{ v: 'atraso', l: 'Início atrasado' }, { v: 'sla', l: 'SLA estourado' }, { v: 'rw', l: 'Retrabalho' }, { v: 'incompleto', l: 'Registro incompleto' }, { v: 'revisar', l: 'Aguardando revisão' }], st.flag, { empty: 'Sem filtro de exceção' })}</select>`;
      pg.appendChild(f2);
      U.$$('[data-k]', f2).forEach((el) => { el[el.tagName === 'INPUT' ? 'oninput' : 'onchange'] = el.tagName === 'INPUT' ? U.debounce(() => { st.q = el.value; draw(); U.$('[data-k=q]', pg)?.focus(); }, 300) : () => { st[el.dataset.k] = el.value; draw(); }; });
      const k = M.osKpis(rows);
      const sum = document.createElement('div'); sum.className = 'actions'; sum.style.margin = '0 0 10px';
      sum.innerHTML = [U.pill(`${U.int(k.n)} OS`, 'info'), U.pill(`Pontualidade ${U.p(k.pPont, 0)}`, ''), U.pill(`SLA ${U.p(k.pSla, 0)}`, ''), U.pill(`TMA ${U.dur(k.tma)}`, ''), U.pill(`${U.int(k.nRw)} retrabalho(s)`, k.nRw ? 'crit' : ''), U.pill(`${U.int(k.semBaixa)} sem baixa`, k.semBaixa ? 'serious' : '')].join('');
      pg.appendChild(sum);
      const t = document.createElement('div'); pg.appendChild(t);
      U.table(t, AMC.osCols, rows, { sortKey: 'data', pageSize: 30, onRow: (r) => AMC.osDetail(r.o.id, draw) });
    };
    draw();
    U.$('#b-new').onclick = () => AMC.osForm(null, draw);
    U.$('#b-csv').onclick = () => U.download(`amc-os-${U.today()}.csv`, U.toCSV(rows, exportCols), 'text/csv;charset=utf-8');
    U.$('#b-xlsx').onclick = () => U.exportXLSX(`amc-os-${U.today()}.xlsx`, [{ nome: 'Ordens de serviço', rows, cols: exportCols }]);
    if (arg === 'nova') AMC.osForm(null, draw);
    else if (arg && DB.get('ordens', arg)) AMC.osDetail(arg, draw);
  };

  // ── Formulário ──
  AMC.osForm = (id, after, preset = {}) => {
    const o = id ? DB.get('ordens', id) : Object.assign({ data: U.today(), status: 'agendada', tecnicos: [], cidade: F.cidade || '' }, preset);
    const cat = DB.data.config.catalogo;
    const tecs = U.uniq([...DB.tecnicos(), ...(o.tecnicos || [])]).sort();
    const m = U.modal({
      title: id ? `Editar ${id}` : 'Nova ordem de serviço', wide: true,
      body: `<form id="f-os" class="form-grid">
        <label class="f">Data<input type="date" name="data" value="${o.data || ''}" required></label>
        <label class="f">Cidade<select name="cidade" required>${U.opts(DB.cidades(), o.cidade, { empty: 'Selecione…' })}</select></label>
        <label class="f">ID do cliente<input name="clienteId" inputmode="numeric" pattern="\\d*" value="${o.clienteId ?? ''}" placeholder="ex.: 43261"></label>
        <label class="f">Nome do cliente<input name="cliente" value="${U.esc(o.cliente || '')}" required></label>
        <label class="f span2">Assunto<select name="assunto" required>${U.opts(cat.map((c) => ({ v: c.nome, l: `${c.nome} · ${c.categoria} · SLA ${U.dur(c.slaMin)}` })), o.assunto, { empty: 'Selecione…' })}</select></label>
        <label class="f span2">Técnico(s) / equipe<select name="tecnicos" multiple size="4">${tecs.map((t) => `<option ${o.tecnicos.includes(t) ? 'selected' : ''}>${U.esc(t)}</option>`).join('')}</select><span class="dim">Ctrl/⌘ + clique para selecionar mais de um</span></label>
        <label class="f">Horário agendado<input type="time" name="agendado" value="${o.agendado || ''}"></label>
        <label class="f">Início<input type="time" name="inicio" value="${o.inicio || ''}"></label>
        <label class="f">Finalização<input type="time" name="fim" value="${o.fim || ''}"></label>
        <label class="f">Status<select name="status">${U.opts(Object.entries(M.STATUS).map(([v, x]) => ({ v, l: x.l })), o.status)}</select></label>
        <label class="f">Seguiu rota<select name="seguiuRota">${U.opts([{ v: 'S', l: 'Sim' }, { v: 'N', l: 'Não' }, { v: 'I', l: 'Inconclusivo' }], o.seguiuRota, { empty: 'Não verificado' })}</select></label>
        <label class="f">Sinal óptico (dBm)<input type="number" step="0.01" min="-40" max="0" name="sinalDbm" value="${o.sinalDbm ?? ''}" placeholder="ex.: -19.5"></label>
        <label class="f">CTO / caixa<input name="cto" value="${U.esc(o.cto || '')}" placeholder="ex.: 04.13.02" pattern="^(\\d{2}\\.\\d{2}\\.\\d{2}|SEM IDENTIFICAÇÃO)?$" title="Formato 00.00.00"></label>
        <label class="f full">Observações<textarea name="obs">${U.esc(o.obs || '')}</textarea></label>
      </form><p class="dim" style="margin-top:10px;font-size:.8rem">Duração, atraso, SLA e retrabalho são calculados automaticamente. Use o formato 00.00.00 para a CTO.</p>`,
      footer: `${id && AMC.Auth.isSup() ? '<button class="btn btn-danger" data-del style="margin-right:auto">Excluir</button>' : ''}<button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-save>Salvar</button>`,
    });
    const form = U.$('#f-os', m.el);
    U.$('[data-save]', m.el).onclick = () => {
      if (!form.reportValidity()) return;
      const d = U.formData(form);
      d.tecnicos = U.$$('select[name=tecnicos] option:checked', form).map((x) => x.value);
      d.clienteId = d.clienteId ? +d.clienteId : null; d.sinalDbm = d.sinalDbm === '' ? null : +d.sinalDbm;
      ['agendado', 'inicio', 'fim', 'seguiuRota', 'cto'].forEach((k) => (d[k] = d[k] || null));
      if (d.status === 'concluida' && !d.fim) { U.toast('Para concluir, informe o horário de finalização.', 'err'); return; }
      if (d.inicio && d.fim && U.hm2min(d.fim) < U.hm2min(d.inicio)) { if (!confirm('Finalização anterior ao início (virada de dia?). Salvar mesmo assim?')) return; }
      if (id) { const ch = Object.keys(d).filter((k) => JSON.stringify(d[k]) !== JSON.stringify(o[k])); DB.update('ordens', id, d, ch.length ? `Editado: ${ch.join(', ')}` : null); U.toast(`${id} atualizada.`, 'ok'); }
      else { const r = DB.addOrdem(d); U.toast(`${r.id} criada.`, 'ok'); }
      m.close(); after && after(); AMC.refreshNav();
    };
    const del = U.$('[data-del]', m.el);
    if (del) del.onclick = async () => { if (await U.confirm(`Excluir ${id} definitivamente?`, { ok: 'Excluir', danger: true })) { DB.remove('ordens', id); m.close(); after && after(); U.toast('OS excluída.'); } };
  };

  // ── Detalhe + revisão do supervisor ──
  AMC.osDetail = (id, after) => {
    const o = DB.get('ordens', id); if (!o) return;
    const c = M.osCalc(o), rw = M.reworkIndex()[id];
    const ocs = DB.data.ocorrencias.filter((x) => x.osId === id);
    const rev = o.revisao || { status: 'pendente' };
    const sup = AMC.Auth.isSup();
    const m = U.modal({
      title: `${o.id} · ${o.assunto}`, wide: true,
      body: `<div class="grid g2">
        <div><dl class="dl">
          <dt>Status</dt><dd>${M.statusPill(o.status)}</dd><dt>Data</dt><dd>${U.fd(o.data)} (${o.data ? U.weekday(o.data) : '—'})</dd>
          <dt>Cidade</dt><dd>${U.esc(o.cidade || '—')}</dd><dt>Cliente</dt><dd>${o.clienteId ? `<span class="mono">${o.clienteId}</span> · ` : ''}${U.esc(o.cliente || '—')}</dd>
          <dt>Categoria</dt><dd>${U.esc(c.categoria)} · prioridade ${U.esc(c.prioridade)}</dd><dt>Técnico(s)</dt><dd>${U.esc(o.tecnicos.join(', ') || '—')}</dd>
          <dt>Agendado / início / fim</dt><dd class="num">${o.agendado || '—'} / ${o.inicio || '—'} / ${o.fim || '—'}</dd>
          <dt>Seguiu rota</dt><dd>${{ S: U.pill('Sim', 'good'), N: U.pill('Não', 'crit'), I: U.pill('Inconclusivo', 'warn') }[o.seguiuRota] || '<span class="dim">Não verificado</span>'}</dd>
          <dt>Sinal óptico</dt><dd>${o.sinalDbm !== null && o.sinalDbm !== undefined && o.sinalDbm !== '' ? `${U.n(o.sinalDbm, 2)} dBm ${c.sinalOk ? U.pill('Na faixa', 'good') : U.pill('Fora da faixa', 'crit')}` : '—'}</dd>
          <dt>CTO</dt><dd class="mono">${U.esc(o.cto || '—')}</dd><dt>Origem</dt><dd>${U.esc(o.origem)}</dd>
          ${o.geo ? `<dt>Localização</dt><dd><a target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=${o.geo.lat}&mlon=${o.geo.lng}#map=17/${o.geo.lat}/${o.geo.lng}">${o.geo.lat.toFixed(5)}, ${o.geo.lng.toFixed(5)}</a> <span class="dim">±${Math.round(o.geo.acc)} m</span></dd>` : ''}
        </dl>
        ${o.obs ? `<div class="section-title">Observações</div><p>${U.esc(o.obs)}</p>` : ''}
        ${o.fotos?.length ? `<div class="section-title">Fotos (${o.fotos.length})</div><div class="photos">${o.fotos.map((f) => `<img src="${f}" alt="Foto da OS">`).join('')}</div>` : ''}
        </div>
        <div>
          <div class="section-title" style="margin-top:0">Indicadores calculados</div>
          <dl class="dl"><dt>Duração em campo</dt><dd>${U.dur(c.dur)} <span class="dim">(SLA ${U.dur(c.slaMin)})</span> ${c.slaOk === null ? '' : c.slaOk ? U.pill('No SLA', 'good') : U.pill('Estourou', 'crit')}</dd>
          <dt>Atraso no início</dt><dd>${c.atraso === null ? '—' : `${c.atraso > 0 ? '+' : ''}${U.dur(c.atraso)} ${c.pontual ? U.pill('Pontual', 'good') : U.pill('Atrasado', 'serious')}`}</dd>
          <dt>Registro</dt><dd>${c.completo ? U.pill('Completo', 'good') : U.pill(`Falta: ${c.faltando.join(', ')}`, 'warn')}</dd>
          <dt>Retrabalho</dt><dd>${rw ? U.pill(`${rw.dias} dia(s) após ${rw.fonte} (${rw.resp || '—'})`, 'crit') : '<span class="dim">Não identificado</span>'}</dd></dl>
          ${ocs.length ? `<div class="section-title">Ocorrências vinculadas</div>${ocs.map((x) => `<div class="alert-row">${U.pill(x.tipo, x.status === 'resolvida' ? 'good' : 'serious')}<span class="grow muted">${U.esc(x.id)} · ${U.esc(x.descricao).slice(0, 90)}</span></div>`).join('')}` : ''}
          <div class="section-title">Revisão do supervisor</div>
          <p>${M.revPill(rev)} ${rev.por ? `<span class="dim">por ${U.esc(rev.por)} em ${U.fdt(rev.em)}</span>` : ''}</p>${rev.nota ? `<p class="muted" style="margin-top:6px">“${U.esc(rev.nota)}”</p>` : ''}
          ${sup ? `<textarea id="rev-nota" placeholder="Parecer da auditoria (obrigatório para contestar)" style="width:100%;margin-top:8px"></textarea>` : ''}
          <div class="section-title">Histórico</div>
          <ul class="timeline">${[...(o.historico || [])].reverse().map((h) => `<li><div>${U.esc(h.acao)}</div><div class="when">${U.fdt(h.em)} · ${U.esc(h.por || '—')}</div></li>`).join('')}</ul>
        </div></div>`,
      footer: `<button class="btn" data-oc style="margin-right:auto">◉ Registrar ocorrência</button>
        ${sup ? '<button class="btn btn-danger" data-rev="contestada">✕ Contestar</button><button class="btn btn-good" data-rev="validada">✓ Validar</button>' : ''}
        <button class="btn" data-edit>Editar</button>`,
    });
    U.$$('[data-rev]', m.el).forEach((b) => (b.onclick = () => {
      const nota = U.$('#rev-nota', m.el).value.trim();
      if (b.dataset.rev === 'contestada' && !nota) { U.toast('Descreva o motivo da contestação.', 'err'); return; }
      DB.update('ordens', id, { revisao: { status: b.dataset.rev, por: AMC.Auth.user.nome, em: U.nowISO(), nota } }, `Revisão: ${M.REVISAO[b.dataset.rev].l}${nota ? ` — ${nota}` : ''}`);
      U.toast(`${id}: ${M.REVISAO[b.dataset.rev].l.toLowerCase()}.`, 'ok'); m.close(); after && after();
    }));
    U.$('[data-edit]', m.el).onclick = () => { m.close(); AMC.osForm(id, after); };
    U.$('[data-oc]', m.el).onclick = () => { m.close(); AMC.ocForm(null, after, { osId: id, cidade: o.cidade, tecnico: o.tecnicos.join(', ') }); };
  };
})(window.AMC);
