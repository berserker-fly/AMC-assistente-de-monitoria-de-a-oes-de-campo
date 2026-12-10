/* Desempenho técnico (scorecard individual) e comparativo de terceirizadas. */
(function (AMC) {
  'use strict';
  const U = AMC.U, M = AMC.M, DB = AMC.DB, C = AMC.Charts, F = AMC.F;

  AMC.Views.tecnicos = (main, nome) => {
    const u = AMC.Auth.user;
    if (u.papel === 'tecnico') nome = u.nome;
    if (nome) return detalhe(main, nome);
    const P = M.PESOS_TEC;
    const pg = AMC.page(main, 'Desempenho técnico', `Índice 0–100 = pontualidade ${P.pontualidade * 100}% + SLA ${P.sla * 100}% + registro completo ${P.completude * 100}% + ausência de retrabalho ${P.retrabalho * 100}%.`, '<button class="btn" id="b-x">Excel</button>');
    let tecs = [];
    const cols = [
      { key: 'pos', label: '#', nosort: true, render: (t) => `<span class="dim num">${tecs.indexOf(t) + 1}</span>` },
      { key: 'nome', label: 'Técnico', render: (t) => `<span class="avatar" style="display:inline-grid;width:26px;height:26px;font-size:.66rem;margin-right:8px;vertical-align:middle">${U.esc(U.initials(t.nome))}</span><b>${U.esc(t.nome)}</b>` },
      { key: 'cidades', label: 'Cidades', render: (t) => `<span class="muted">${U.esc(t.cidades.join(', '))}</span>`, sort: (t) => t.cidades.length },
      { key: 'n', label: 'OS', cls: 'r num' }, { key: 'dias', label: 'Dias', cls: 'r num' },
      { key: 'prod', label: 'OS/dia', cls: 'r num', render: (t) => U.n(t.n / Math.max(1, t.dias), 1), sort: (t) => t.n / Math.max(1, t.dias) },
      { key: 'pConc', label: 'Conclusão', cls: 'r num', render: (t) => U.p(t.pConc, 0) },
      { key: 'pPont', label: 'Pontualidade', cls: 'r num', render: (t) => `${U.p(t.pPont, 0)} <span class="dim">(${t.nPont})</span>` },
      { key: 'pSla', label: 'SLA', cls: 'r num', render: (t) => `${U.p(t.pSla, 0)} <span class="dim">(${t.nSla})</span>` },
      { key: 'tma', label: 'TMA', cls: 'r num', render: (t) => U.dur(t.tma) },
      { key: 'pCompl', label: 'Completos', cls: 'r num', render: (t) => U.p(t.pCompl, 0) },
      { key: 'nRw', label: 'Retrab.', cls: 'r num', render: (t) => (t.nRw ? U.pill(String(t.nRw), 'crit') : '0') },
      { key: 'indice', label: 'Índice', render: (t) => (t.amostraPequena ? `${U.scoreBar(t.indice, 85)} ${U.pill('amostra pequena', '', `menos de ${M.MIN_OS_RANKING} OS no período`)}` : U.scoreBar(t.indice, 85)) },
    ];
    const draw = () => {
      C.disposeAll();
      tecs = M.tecnicos(F.os(M.enriched().ordens));
      pg.innerHTML = ''; pg.appendChild(F.bar(draw, { tecnico: false }));
      const d = document.createElement('div'); pg.appendChild(d);
      d.innerHTML = `<div id="t" style="margin-bottom:14px"></div><div class="grid g2"><div class="card"><div class="card-h"><h3>Índice de desempenho por técnico</h3><span class="sub">meta 85</span></div><div class="chart tall" id="c1"></div></div>
        <div class="card"><div class="card-h"><h3>Tempo médio em campo por técnico</h3><span class="sub">OS com início e fim</span></div><div class="chart tall" id="c2"></div></div></div>`;
      U.table(U.$('#t', d), cols, tecs, { pageSize: 50, onRow: (t) => AMC.go(`tecnicos/${encodeURIComponent(t.nome)}`) });
      const named = tecs.filter((t) => t.nome !== '(sem técnico)' && t.indice !== null && !t.amostraPequena);
      C.hbar(U.$('#c1', d), named.map((t) => ({ k: t.nome, v: +t.indice.toFixed(1), color: t.indice >= 85 ? C.STATUS.good : t.indice >= 65 ? C.STATUS.warn : C.STATUS.crit })), { valueFmt: (v) => U.n(v, 1), onClick: (n) => AMC.go(`tecnicos/${encodeURIComponent(n)}`) });
      C.hbar(U.$('#c2', d), tecs.filter((t) => t.tma !== null).map((t) => ({ k: t.nome, v: Math.round(t.tma) })), { valueFmt: U.dur, color: C.pal()[2] });
    };
    draw();
    U.$('#b-x').onclick = () => U.exportXLSX(`amc-tecnicos-${U.today()}.xlsx`, [{ nome: 'Técnicos', rows: tecs, cols: [{ label: 'Técnico', key: 'nome' }, { label: 'Cidades', value: (t) => t.cidades.join(', ') }, { label: 'OS', key: 'n' }, { label: 'Dias trabalhados', key: 'dias' }, { label: 'Conclusão %', value: (t) => t.pConc?.toFixed(1) }, { label: 'Pontualidade %', value: (t) => t.pPont?.toFixed(1) }, { label: 'SLA %', value: (t) => t.pSla?.toFixed(1) }, { label: 'TMA (min)', value: (t) => t.tma?.toFixed(0) }, { label: 'Registros completos %', value: (t) => t.pCompl?.toFixed(1) }, { label: 'Retrabalhos', key: 'nRw' }, { label: 'Índice', value: (t) => t.indice?.toFixed(1) }] }]);
  };

  function detalhe(main, nome) {
    const sup = AMC.Auth.isSup();
    const pg = AMC.page(main, nome, 'Scorecard individual do técnico.', sup ? '<a class="btn" href="#tecnicos">← Todos os técnicos</a>' : '');
    const draw = () => {
      C.disposeAll();
      const rows = F.os(M.enriched().ordens).filter((r) => r.o.tecnicos.some((t) => U.norm(t) === U.norm(nome)));
      const t = M.tecnicos(rows).find((x) => U.norm(x.nome) === U.norm(nome)) || { ...M.osKpis([]), indice: null, dias: 0 };
      const meta = DB.data.config.metas;
      pg.innerHTML = ''; pg.appendChild(F.bar(draw, { tecnico: false }));
      const d = document.createElement('div'); pg.appendChild(d);
      const tile = (l, v, m, unit = '%') => `<div class="card kpi"><div class="lbl">${l}</div><div class="val">${v === null || v === undefined ? '—' : U.n(v, unit === '%' ? 1 : 0)}${v !== null && v !== undefined ? `<small>${unit}</small>` : ''}</div>${m !== undefined && v !== null && v !== undefined ? `<div class="foot">${U.pill(v >= m ? 'Na meta' : 'Abaixo da meta', v >= m ? 'good' : 'warn')} meta ${m}${unit}</div>` : ''}</div>`;
      d.innerHTML = `<section class="grid kpis">${tile('Índice de desempenho', t.indice, 85, '')}<div class="card kpi"><div class="lbl">OS no período</div><div class="val">${t.n}</div><div class="foot">${t.dias} dia(s) · ${U.n(t.n / Math.max(1, t.dias), 1)} OS/dia</div></div>
        ${tile('Pontualidade', t.pPont, meta.pontualidade)}${tile('Dentro do SLA', t.pSla, meta.sla)}<div class="card kpi"><div class="lbl">Tempo médio em campo</div><div class="val">${U.dur(t.tma)}</div></div>${tile('Registros completos', t.pCompl, meta.completude)}
        <div class="card kpi"><div class="lbl">Retrabalhos</div><div class="val">${t.nRw}</div><div class="foot">${U.int(t.nReparos)} reparos no período</div></div></section>
        <section class="grid g2" style="margin-bottom:14px"><div class="card"><div class="card-h"><h3>OS por dia</h3></div><div class="chart short" id="c1"></div></div>
        <div class="card"><div class="card-h"><h3>Pontualidade diária</h3><span class="sub">% de OS iniciadas no horário</span></div><div class="chart short" id="c2"></div></div></section>
        <section class="grid g2" style="margin-bottom:14px"><div class="card"><div class="card-h"><h3>Assuntos atendidos</h3></div><div class="chart" id="c3"></div></div>
        <div class="card"><div class="card-h"><h3>Atraso no início por OS</h3><span class="sub">minutos (negativo = adiantado)</span></div><div class="chart" id="c4"></div></div></section>
        <div class="card"><div class="card-h"><h3>Ordens de serviço</h3></div><div id="t"></div></div>`;
      const dias = U.uniq(rows.map((r) => r.o.data)).sort();
      const fmt = (x) => `${x.slice(8)}/${x.slice(5, 7)}`;
      C.columns(U.$('#c1', d), dias, [{ name: 'OS', data: dias.map((x) => rows.filter((r) => r.o.data === x).length) }], { catFmt: fmt });
      C.lines(U.$('#c2', d), dias, [{ name: 'Pontualidade', data: dias.map((x) => { const p = rows.filter((r) => r.o.data === x && r.c.pontual !== null); return p.length ? +U.pct(p.filter((r) => r.c.pontual).length, p.length).toFixed(0) : null; }) }], { valueFmt: (v) => `${U.n(v)}%`, meta: meta.pontualidade, yMax: 100, catFmt: fmt });
      C.hbar(U.$('#c3', d), Object.entries(U.countBy(rows, (r) => r.o.assunto)).map(([k, v]) => ({ k, v })));
      const at = rows.filter((r) => r.c.atraso !== null).sort((a, b) => `${a.o.data}${a.o.agendado}`.localeCompare(`${b.o.data}${b.o.agendado}`));
      const tol = DB.data.config.toleranciaMin;
      C.columns(U.$('#c4', d), at.map((r) => r.o.id), [{ name: 'Atraso (min)', data: at.map((r) => ({ value: r.c.atraso, itemStyle: { color: r.c.atraso <= tol ? C.STATUS.good : r.c.atraso <= 60 ? C.STATUS.warn : C.STATUS.crit } })) }], { valueFmt: (v) => `${v} min`, catFmt: () => '', onClick: (id) => AMC.osDetail(id, draw) });
      U.table(U.$('#t', d), AMC.osCols.filter((c) => c.key !== 'tec'), rows, { sortKey: 'data', pageSize: 20, onRow: (r) => AMC.osDetail(r.o.id, draw) });
    };
    draw();
  }

  AMC.Views.terceirizadas = (main) => {
    const pg = AMC.page(main, 'Terceirizadas', 'Comparativo de volume, qualidade do checklist e retrabalho pós-instalação por empresa/equipe terceirizada.');
    const draw = () => {
      C.disposeAll();
      const E = M.enriched();
      const au = F.au(E.auditorias);
      const emps = U.uniq(DB.data.auditorias.map((a) => a.empresa)).sort();
      const cfg = DB.data.config;
      // retrabalho pós-instalação atribuído à empresa
      const rwBy = {}; E.ordens.forEach((r) => { if (r.rw && /Instala|Mudan/.test(r.rw.fonte) && emps.includes(r.rw.resp)) (rwBy[r.rw.resp] = rwBy[r.rw.resp] || []).push(r); });
      pg.innerHTML = ''; pg.appendChild(F.bar(draw, { tecnico: false }));
      const d = document.createElement('div'); pg.appendChild(d);
      d.innerHTML = `<section class="grid ${emps.length > 2 ? 'g3' : 'g2'}" style="margin-bottom:14px">${emps.map((e) => {
        const rs = au.filter((r) => r.a.empresa === e); const k = M.auditKpis(rs);
        const inst = rs.filter((r) => r.a.tipo.startsWith('Instala')).length;
        const rw = (rwBy[e] || []).filter((r) => F.periodo === 'tudo' || F.inRange(r.o.data)).length;
        return `<div class="card"><div class="card-h"><h3><span class="pill" style="background:${C.colorFor('empresa', e, emps)}33;margin-right:6px">●</span>${U.esc(e)}</h3><span class="sub">${U.esc(U.uniq(rs.map((r) => r.a.cidade)).join(', '))}</span></div>
          <dl class="dl"><dt>Serviços</dt><dd class="num">${U.int(k.n)} <span class="dim">(${inst} instalações · ${k.n - inst} mudanças)</span></dd>
          <dt>Conformidade média</dt><dd>${U.scoreBar(k.media, cfg.metas.conformidade)}</dd><dt>Aprovadas</dt><dd>${U.p(k.aprov, 1)}</dd>
          <dt>Ressalva / reprovadas</dt><dd>${k.ressalva} / ${k.reprov}</dd><dt>CTO não identificada</dt><dd>${U.int(k.semCto)} <span class="dim">(${U.p(U.pct(k.semCto, k.n), 0)})</span></dd>
          <dt>Retrabalho em garantia</dt><dd>${rw ? U.pill(`${rw} OS de reparo ≤ ${cfg.janelaRetrabalhoDias}d`, 'crit') : U.pill('Nenhum identificado', 'good')}</dd>
          <dt>A revisar</dt><dd>${k.aRevisar}</dd></dl><a class="btn btn-sm" style="margin-top:10px" href="#auditoria" data-emp="${U.esc(e)}">Abrir auditoria →</a></div>`;
      }).join('')}</section>
      <section class="grid g2" style="margin-bottom:14px"><div class="card"><div class="card-h"><h3>Serviços por mês</h3><span class="sub">instalações + mudanças · ano corrente</span></div><div class="chart" id="c1"></div></div>
        <div class="card"><div class="card-h"><h3>Conformidade por item do checklist</h3><span class="sub">% conforme</span></div><div class="chart" id="c2"></div></div></section>
      <section class="grid g2"><div class="card"><div class="card-h"><h3>Serviços por cidade</h3></div><div class="chart" id="c3"></div></div>
        <div class="card"><div class="card-h"><h3>Ocorrências de padronização registradas</h3><span class="sub">texto livre da planilha</span></div><div id="obs"></div></div></section>`;
      U.$$('[data-emp]', d).forEach((a) => (a.onclick = () => { AMC.auditPresetEmp = a.dataset.emp; }));
      const all = E.auditorias.filter((r) => r.a.data && (!F.cidade || r.a.cidade === F.cidade) && r.a.data.slice(0, 4) === U.today().slice(0, 4));
      const meses = U.uniq(all.map((r) => r.a.data.slice(0, 7))).sort();
      C.columns(U.$('#c1', d), meses, emps.map((e) => ({ name: e, color: C.colorFor('empresa', e, emps), data: meses.map((m) => all.filter((r) => r.a.empresa === e && r.a.data.startsWith(m)).length) })), { catFmt: U.fmes });
      const itens = cfg.checklist;
      C.columns(U.$('#c2', d), itens.map((i) => i.nome.split(' (')[0].replace('Foto da etiqueta e sinal na CTO', 'Etiqueta/sinal CTO').replace('Sinal óptico na casa do cliente', 'Sinal na casa').replace('CTO / caixa de projeto identificada', 'CTO identificada').replace('Plano configurado conforme contrato', 'Plano').replace('Cristal TV configurado', 'Cristal TV')),
        emps.map((e) => ({ name: e, color: C.colorFor('empresa', e, emps), data: itens.map((i) => { const rs = au.filter((r) => r.a.empresa === e && r.a.itens[i.id] && r.a.itens[i.id] !== 'NA'); return rs.length ? +U.pct(rs.filter((r) => r.a.itens[i.id] === 'C').length, rs.length).toFixed(1) : null; }) })),
        { valueFmt: (v) => `${U.n(v, 1)}%`, catFmt: (x) => x.length > 12 ? x.slice(0, 11) + '…' : x });
      const cids = U.uniq(au.map((r) => r.a.cidade || '(sem cidade)'));
      C.columns(U.$('#c3', d), cids, emps.map((e) => ({ name: e, color: C.colorFor('empresa', e, emps), data: cids.map((c) => au.filter((r) => r.a.empresa === e && (r.a.cidade || '(sem cidade)') === c).length) })), { stacked: true });
      const obs = U.countBy(au.filter((r) => r.a.obs), (r) => `${r.a.empresa}|${r.a.obs.replace(/^padronizacao:\s*/i, '').toUpperCase()}`);
      U.$('#obs', d).innerHTML = Object.entries(obs).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => { const [e, t] = k.split('|'); return `<div class="alert-row"><span class="pill">${U.esc(e)}</span><span class="grow muted">${U.esc(t)}</span><b class="num">${n}</b></div>`; }).join('') || '<div class="empty">Sem observações.</div>';
    };
    draw();
  };
})(window.AMC);
