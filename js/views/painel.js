/* Painel executivo do setor técnico. */
(function (AMC) {
  'use strict';
  const U = AMC.U, M = AMC.M, C = AMC.Charts, DB = AMC.DB, F = AMC.F;
  const CATS = ['Instalação', 'Reparo', 'Serviço', 'Retirada', 'Comercial', 'Outros'];

  const kpi = ({ lbl, val, unit = '', foot = '', meta, inv = false, go }) => {
    let bar = '';
    if (meta !== undefined && val !== null && val !== undefined && !isNaN(val)) {
      const ok = inv ? val <= meta : val >= meta;
      const near = inv ? val <= meta * 2 : val >= meta - 10;
      const tone = ok ? 'good' : near ? 'warn' : 'crit';
      bar = `<div class="bar"><i style="width:${Math.max(2, Math.min(100, inv ? 100 - val : val))}%;background:var(--${tone})"></i></div>`;
      foot = `${U.pill(ok ? 'Na meta' : 'Abaixo da meta', tone)} <span>meta ${inv ? '≤' : '≥'} ${U.n(meta)}${unit}</span>`;
    }
    return `<div class="card kpi ${go ? 'clickable' : ''}" ${go ? `data-go="${go}"` : ''}><div class="lbl">${lbl}</div><div class="val">${typeof val === 'string' ? val : U.n(val, unit === '%' ? 1 : 0)}${unit && typeof val !== 'string' && val !== null ? `<small>${unit}</small>` : ''}</div><div class="foot">${foot}</div>${bar}</div>`;
  };

  AMC.Views.painel = (main) => {
    const cfg = DB.data.config, meta = cfg.metas;
    const pg = AMC.page(main, 'Painel do setor técnico', 'Visão consolidada de ordens de serviço, pontualidade, SLA e qualidade das instalações.',
      `<button class="btn" id="b-print">⎙ Imprimir</button><a class="btn btn-primary" href="#os/nova">+ Nova OS</a>`);
    U.$('#b-print').onclick = () => window.print();
    const draw = () => {
      C.disposeAll();
      const E = M.enriched();
      const os = F.os(E.ordens), au = F.au(E.auditorias);
      const k = M.osKpis(os), ka = M.auditKpis(au);
      const ocAb = DB.data.ocorrencias.filter((o) => o.status !== 'resolvida' && (!F.cidade || o.cidade === F.cidade)).length;
      pg.innerHTML = '';
      pg.appendChild(F.bar(draw));
      const body = document.createElement('div'); pg.appendChild(body);
      body.innerHTML = `
      <section class="grid kpis" aria-label="Indicadores">
        ${kpi({ lbl: 'Ordens de serviço', val: k.n, foot: `${U.int(k.conc)} concluídas · ${U.int(k.semBaixa)} sem baixa`, go: 'os' })}
        ${kpi({ lbl: 'Taxa de conclusão', val: k.pConc, unit: '%', meta: meta.conclusao })}
        ${kpi({ lbl: 'Pontualidade (início ≤ ' + cfg.toleranciaMin + ' min)', val: k.pPont, unit: '%', meta: meta.pontualidade })}
        ${kpi({ lbl: 'Execução dentro do SLA', val: k.pSla, unit: '%', meta: meta.sla })}
        ${kpi({ lbl: 'Tempo médio em campo', val: U.dur(k.tma), foot: `mediana ${U.dur(k.tmaMed)} · ${U.int(k.nSla)} OS com horário` })}
        ${kpi({ lbl: 'Retrabalho em garantia', val: k.pRw, unit: '%', meta: meta.retrabalho, inv: true, go: 'alertas' })}
        ${kpi({ lbl: 'Registros completos', val: k.pCompl, unit: '%', meta: meta.completude })}
        ${kpi({ lbl: 'Conformidade das instalações', val: ka.media, unit: '%', meta: meta.conformidade, go: 'auditoria' })}
        ${kpi({ lbl: 'Instalações auditadas', val: ka.n, foot: `${U.int(ka.reprov)} reprovadas · ${U.int(ka.aRevisar)} a revisar`, go: 'auditoria' })}
        ${kpi({ lbl: 'Ocorrências abertas', val: ocAb, foot: 'clique para tratar', go: 'ocorrencias' })}
      </section>
      <section class="grid g-2-1" style="margin-bottom:14px">
        <div class="card"><div class="card-h"><h3>Ordens de serviço por dia e categoria</h3><span class="sub">${U.esc(F.label())}</span></div><div class="chart" id="c-dia"></div></div>
        <div class="card"><div class="card-h"><h3>Situação das OS</h3></div><div class="chart" id="c-status"></div></div>
      </section>
      <section class="grid g2" style="margin-bottom:14px">
        <div class="card"><div class="card-h"><h3>OS por assunto</h3><span class="sub">clique para abrir a lista</span></div><div class="chart tall" id="c-ass"></div></div>
        <div class="card"><div class="card-h"><h3>OS por cidade</h3><span class="sub">clique para filtrar</span></div><div class="chart tall" id="c-cid"></div></div>
      </section>
      <section class="grid g2" style="margin-bottom:14px">
        <div class="card"><div class="card-h"><h3>Início em relação ao horário agendado</h3><span class="sub">${U.int(k.nPont)} OS com agendamento e início</span></div><div class="chart" id="c-atr"></div></div>
        <div class="card"><div class="card-h"><h3>Carga de trabalho: dia × hora de início</h3><span class="sub">nº de OS iniciadas</span></div><div class="chart" id="c-heat"></div></div>
      </section>
      <section class="grid g2" style="margin-bottom:14px">
        <div class="card"><div class="card-h"><h3>Conformidade média das instalações por mês</h3><span class="sub">últimos 12 meses · pontuação 0–100</span></div><div class="chart" id="c-conf"></div></div>
        <div class="card"><div class="card-h"><h3>Itens do checklist não atendidos</h3><span class="sub">não conforme + sem evidência</span></div><div class="chart" id="c-nc"></div></div>
      </section>
      <section class="grid g2">
        <div class="card"><div class="card-h"><h3>Ranking de técnicos</h3><a href="#tecnicos" class="sub">ver todos →</a></div><div id="t-tec"></div></div>
        <div class="card"><div class="card-h"><h3>Alertas prioritários</h3><a href="#alertas" class="sub">ver todos →</a></div><div id="l-al"></div></div>
      </section>`;
      U.$$('[data-go]', body).forEach((x) => (x.onclick = () => AMC.go(x.dataset.go)));

      // Volume diário empilhado por categoria
      const dias = U.uniq(os.map((r) => r.o.data)).sort();
      const pal = C.pal();
      const series = CATS.map((cat, i) => ({ name: cat, color: pal[i], data: dias.map((d) => os.filter((r) => r.o.data === d && r.c.categoria === cat).length) })).filter((s) => U.sum(s.data));
      if (dias.length) C.columns(U.$('#c-dia'), dias, series, { stacked: true, catFmt: (d) => `${d.slice(8)}/${d.slice(5, 7)}` }); else U.$('#c-dia').innerHTML = '<div class="empty">Sem OS no período.</div>';

      const st = U.countBy(os, (r) => r.o.status);
      const toneColor = { good: C.STATUS.good, warn: C.STATUS.warn, serious: C.STATUS.serious, crit: C.STATUS.crit, info: pal[0], '': '#6f7a91' };
      C.donut(U.$('#c-status'), Object.entries(st).map(([s, v]) => ({ k: M.STATUS[s]?.l || s, v, color: toneColor[M.STATUS[s]?.tone || ''] })));

      const ass = Object.entries(U.countBy(os, (r) => r.o.assunto)).map(([k2, v]) => ({ k: k2, v })).sort((a, b) => b.v - a.v).slice(0, 14);
      C.hbar(U.$('#c-ass'), ass, { onClick: (n) => { AMC.osPreset = { assunto: n }; AMC.go('os'); } });
      const cid = Object.entries(U.countBy(os, (r) => r.o.cidade || '(sem cidade)')).map(([k2, v]) => ({ k: k2, v }));
      C.hbar(U.$('#c-cid'), cid, { color: pal[2], onClick: (n) => { F.cidade = F.cidade === n ? '' : n; draw(); } });

      const tol = cfg.toleranciaMin;
      const bins = [
        { l: 'Adiantado', min: -1e9, max: -tol, color: pal[0] }, { l: `No horário (±${tol})`, min: -tol, max: tol + 0.001, color: C.STATUS.good },
        { l: `${tol}–30 min`, min: tol + 0.001, max: 30.001, color: C.STATUS.warn }, { l: '30–60 min', min: 30.001, max: 60.001, color: C.STATUS.serious }, { l: '> 1 h', min: 60.001, max: 1e9, color: C.STATUS.crit },
      ];
      C.hist(U.$('#c-atr'), os.map((r) => r.c.atraso).filter((x) => x !== null), bins);

      const dows = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'], hrs = []; for (let h = 7; h <= 19; h++) hrs.push(`${h}h`);
      const cells = []; const cnt = {};
      os.forEach((r) => { const m = U.hm2min(r.o.inicio || r.o.agendado); if (m === null || !r.o.data) return; const h = Math.floor(m / 60); if (h < 7 || h > 19) return; const d = (new Date(`${r.o.data}T12:00:00`).getDay() + 6) % 7; const key = `${h - 7},${d}`; cnt[key] = (cnt[key] || 0) + 1; });
      hrs.forEach((_, x) => dows.forEach((__, y) => cells.push([x, y, cnt[`${x},${y}`] || 0])));
      C.heat(U.$('#c-heat'), hrs, dows, cells);

      // Conformidade mensal por empresa (cores fixas por entidade)
      const emps = U.uniq(DB.data.auditorias.map((a) => a.empresa)).sort();
      const auAll = E.auditorias.filter(({ a }) => (!F.cidade || a.cidade === F.cidade) && a.data);
      const meses = U.uniq(auAll.map((r) => r.a.data.slice(0, 7))).sort().filter((m) => m <= U.today().slice(0, 7)).slice(-12);
      C.lines(U.$('#c-conf'), meses, emps.map((e) => ({ name: e, color: C.colorFor('empresa', e, emps), data: meses.map((m) => { const s = auAll.filter((r) => r.a.empresa === e && r.a.data.startsWith(m)).map((r) => r.c.score).filter((x) => x !== null); return s.length ? +U.avg(s).toFixed(1) : null; }) })), { valueFmt: (v) => U.n(v, 0), meta: meta.conformidade, catFmt: U.fmes, yMin: 50, yMax: 100 });

      const nc = {}; au.forEach((r) => [...r.c.naoConformes, ...r.c.semEvidencia].forEach((x) => (nc[x] = (nc[x] || 0) + 1)));
      C.hbar(U.$('#c-nc'), Object.entries(nc).map(([k2, v]) => ({ k: k2, v })), { color: pal[1] });

      const tecs = M.tecnicos(os).filter((t) => t.nome !== '(sem técnico)' && !t.amostraPequena).slice(0, 8);
      U.table(U.$('#t-tec'), [
        { key: 'nome', label: 'Técnico', render: (t) => `<b>${U.esc(t.nome)}</b>` },
        { key: 'n', label: 'OS', cls: 'r num' },
        { key: 'pPont', label: 'Pontual.', cls: 'r num', render: (t) => U.p(t.pPont, 0) },
        { key: 'pSla', label: 'SLA', cls: 'r num', render: (t) => U.p(t.pSla, 0) },
        { key: 'indice', label: 'Índice', render: (t) => U.scoreBar(t.indice, 85) },
      ], tecs, { pageSize: 8, sortKey: 'indice', onRow: (t) => AMC.go(`tecnicos/${encodeURIComponent(t.nome)}`) });

      const al = M.alertas(E).filter((a) => a.sev === 'crit' || a.sev === 'serious').filter((a) => !a.data || F.periodo === 'tudo' || F.inRange(a.data)).slice(0, 7);
      U.$('#l-al').innerHTML = al.length ? al.map((a) => `<div class="alert-row">${U.pill(a.tipo, a.sev)}<div class="grow muted" style="font-size:.84rem">${U.esc(a.msg)}</div></div>`).join('') : '<div class="empty">Nenhum alerta prioritário no período. ✓</div>';
    };
    draw();
  };
})(window.AMC);
