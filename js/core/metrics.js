/* Motor de indicadores: enriquece OS e auditorias com campos calculados e gera agregados,
   scorecards de técnicos e alertas automáticos (operação + qualidade de dados). */
(function (AMC) {
  'use strict';
  const U = AMC.U;
  const M = {};

  M.STATUS = {
    agendada: { l: 'Agendada', tone: 'info' }, deslocamento: { l: 'Em deslocamento', tone: 'info' }, execucao: { l: 'Em execução', tone: 'warn' },
    concluida: { l: 'Concluída', tone: 'good' }, pendente: { l: 'Sem baixa', tone: 'serious' }, reagendada: { l: 'Reagendada', tone: 'warn' },
    cancelada: { l: 'Cancelada', tone: '' }, improdutiva: { l: 'Improdutiva', tone: 'crit' },
  };
  M.statusPill = (s) => { const x = M.STATUS[s] || { l: s, tone: '' }; return U.pill(x.l, x.tone); };
  M.RESULT = { aprovada: { l: 'Aprovada', tone: 'good' }, ressalva: { l: 'Com ressalva', tone: 'warn' }, reprovada: { l: 'Reprovada', tone: 'crit' } };
  M.resultPill = (r) => U.pill(M.RESULT[r].l, M.RESULT[r].tone);
  M.REVISAO = { pendente: { l: 'A revisar', tone: '' }, validada: { l: 'Validada', tone: 'good' }, contestada: { l: 'Contestada', tone: 'crit' } };
  M.revPill = (r) => { const x = M.REVISAO[(r && r.status) || 'pendente']; return U.pill(x.l, x.tone); };

  // ── OS ──
  M.osCalc = (o, cfg = AMC.DB.data.config) => {
    const ag = U.hm2min(o.agendado), ini = U.hm2min(o.inicio), fim = U.hm2min(o.fim);
    const cat = AMC.DB.cat(o.assunto);
    const dur = ini !== null && fim !== null ? (fim >= ini ? fim - ini : fim + 1440 - ini) : null;
    const atraso = ag !== null && ini !== null ? ini - ag : null;
    const faltando = [];
    if (!o.cliente && !o.clienteId) faltando.push('cliente');
    if (!o.tecnicos || !o.tecnicos.length) faltando.push('técnico');
    if (!o.agendado) faltando.push('horário agendado');
    if (o.status === 'concluida' || o.status === 'execucao') { if (!o.inicio) faltando.push('início'); }
    if (o.status === 'concluida' && !o.fim) faltando.push('finalização');
    if (!o.assunto || o.assunto === 'Não informado') faltando.push('assunto');
    return {
      categoria: cat.categoria, slaMin: cat.slaMin, prioridade: cat.prioridade, dur, atraso,
      pontual: atraso === null ? null : atraso <= cfg.toleranciaMin,
      slaOk: dur === null ? null : dur <= cat.slaMin,
      completo: faltando.length === 0, faltando,
      sinalOk: o.sinalDbm === null || o.sinalDbm === undefined || o.sinalDbm === '' ? null : (+o.sinalDbm >= cfg.sinal.min && +o.sinalDbm <= cfg.sinal.max),
    };
  };

  // ── Auditoria de instalação ──
  M.auditCalc = (a, cfg = AMC.DB.data.config) => {
    let tot = 0, ok = 0; const nc = [], pend = [];
    cfg.checklist.forEach((it) => {
      const v = a.itens ? a.itens[it.id] : null;
      if (v === 'NA' || (!it.obrigatorio && (v === null || v === undefined))) return;
      tot += it.peso;
      if (v === 'C') ok += it.peso; else if (v === 'NC') nc.push(it.nome); else pend.push(it.nome);
    });
    const score = tot ? (ok / tot) * 100 : null;
    const resultado = score === null ? 'reprovada' : score >= cfg.faixaAprovada ? 'aprovada' : score >= cfg.faixaRessalva ? 'ressalva' : 'reprovada';
    return { score, resultado, naoConformes: nc, semEvidencia: pend };
  };

  // Retrabalho: OS de reparo para cliente que teve instalação/mudança (auditoria ou OS) nos N dias anteriores.
  M.reworkIndex = () => {
    const db = AMC.DB.data, cfg = db.config, idx = {};
    const add = (cid, data, fonte, resp, ref) => { if (!cid || !data) return; (idx[cid] = idx[cid] || []).push({ data, fonte, resp, ref }); };
    db.auditorias.forEach((a) => add(a.clienteId, a.data, a.tipo, a.empresa, a.id));
    db.ordens.forEach((o) => { if (AMC.DB.cat(o.assunto).categoria === 'Instalação') add(o.clienteId, o.data, o.assunto, o.tecnicos.join(', '), o.id); });
    const res = {}, reparos = {};
    db.ordens.forEach((p) => { if (p.clienteId && p.data && cfg.assuntosRetrabalho.includes(p.assunto)) (reparos[p.clienteId] = reparos[p.clienteId] || []).push(p); });
    db.ordens.forEach((o) => {
      if (!o.clienteId || !o.data || !cfg.assuntosRetrabalho.includes(o.assunto)) return;
      const prev = (idx[o.clienteId] || []).filter((x) => x.ref !== o.id).map((x) => ({ ...x, dias: U.dayDiff(x.data, o.data) })).filter((x) => x.dias >= 0 && x.dias <= cfg.janelaRetrabalhoDias);
      // Reincidência: outro reparo para o mesmo cliente na janela.
      const rep = (reparos[o.clienteId] || []).filter((p) => p !== o).map((p) => ({ data: p.data, fonte: p.assunto, resp: p.tecnicos.join(', '), ref: p.id, dias: U.dayDiff(p.data, o.data) })).filter((x) => x.dias > 0 && x.dias <= cfg.janelaRetrabalhoDias);
      const all = [...prev, ...rep].sort((a, b) => a.dias - b.dias);
      if (all.length) res[o.id] = all[0];
    });
    return res;
  };

  M.enriched = () => {
    const rw = M.reworkIndex();
    return {
      ordens: AMC.DB.data.ordens.map((o) => ({ o, c: M.osCalc(o), rw: rw[o.id] || null })),
      auditorias: AMC.DB.data.auditorias.map((a) => ({ a, c: M.auditCalc(a) })),
    };
  };

  M.osKpis = (rows) => {
    const n = rows.length;
    const conc = rows.filter((r) => r.o.status === 'concluida').length;
    const comAtraso = rows.filter((r) => r.c.pontual !== null), pont = comAtraso.filter((r) => r.c.pontual).length;
    const comDur = rows.filter((r) => r.c.slaOk !== null), sla = comDur.filter((r) => r.c.slaOk).length;
    const compl = rows.filter((r) => r.c.completo).length;
    const reparos = rows.filter((r) => AMC.DB.data.config.assuntosRetrabalho.includes(r.o.assunto));
    const rw = reparos.filter((r) => r.rw).length;
    const durs = comDur.map((r) => r.c.dur);
    return {
      n, conc, pConc: U.pct(conc, n), pPont: U.pct(pont, comAtraso.length), nPont: comAtraso.length,
      pSla: U.pct(sla, comDur.length), nSla: comDur.length, pCompl: U.pct(compl, n), tma: U.avg(durs), tmaMed: U.median(durs),
      atrasoMed: U.median(comAtraso.map((r) => r.c.atraso)), pRw: U.pct(rw, reparos.length), nRw: rw, nReparos: reparos.length,
      semBaixa: rows.filter((r) => r.o.status === 'pendente').length,
    };
  };

  M.auditKpis = (rows) => {
    const sc = rows.map((r) => r.c.score).filter((x) => x !== null);
    const by = U.countBy(rows, (r) => r.c.resultado);
    return { n: rows.length, media: U.avg(sc), aprov: U.pct(by.aprovada || 0, rows.length), ressalva: by.ressalva || 0, reprov: by.reprovada || 0, aRevisar: rows.filter((r) => !r.a.revisao || r.a.revisao.status === 'pendente').length, semCto: rows.filter((r) => r.a.itens.cto !== 'C').length };
  };

  // Índice de desempenho do técnico (0–100), ponderado e transparente.
  M.PESOS_TEC = { pontualidade: 0.3, sla: 0.3, completude: 0.2, retrabalho: 0.2 };
  M.MIN_OS_RANKING = 5; // abaixo disso o índice não é estatisticamente comparável
  M.tecnicos = (rows) => {
    const by = {};
    rows.forEach((r) => (r.o.tecnicos.length ? r.o.tecnicos : ['(sem técnico)']).forEach((t) => (by[t] = by[t] || []).push(r)));
    return Object.entries(by).map(([nome, rs]) => {
      const k = M.osKpis(rs);
      const parts = [[k.pPont, M.PESOS_TEC.pontualidade], [k.pSla, M.PESOS_TEC.sla], [k.pCompl, M.PESOS_TEC.completude], [k.nReparos ? 100 - k.pRw : null, M.PESOS_TEC.retrabalho]].filter(([v]) => v !== null && v !== undefined);
      const w = U.sum(parts, (p) => p[1]);
      const indice = w ? U.sum(parts, (p) => p[0] * p[1]) / w : null;
      return { nome, rows: rs, ...k, indice, amostraPequena: rs.length < M.MIN_OS_RANKING, cidades: U.uniq(rs.map((r) => r.o.cidade)), dias: U.uniq(rs.map((r) => r.o.data)).length };
    }).sort((a, b) => (a.amostraPequena - b.amostraPequena) || (b.indice ?? -1) - (a.indice ?? -1));
  };

  // ── Alertas automáticos ──
  M.alertas = (E = M.enriched()) => {
    const cfg = AMC.DB.data.config, out = [], hoje = U.today();
    E.ordens.forEach(({ o, c, rw }) => {
      if (o.status === 'pendente') out.push({ sev: 'serious', grupo: 'Operação', tipo: 'OS sem baixa', msg: `${o.id} · ${o.assunto} · ${o.cliente || 's/ cliente'} (${o.cidade})`, ref: o.id, data: o.data });
      if (c.atraso !== null && c.atraso > 60) out.push({ sev: 'warn', grupo: 'Operação', tipo: 'Atraso > 1h no início', msg: `${o.id} · agendada ${o.agendado}, iniciada ${o.inicio} (${o.tecnicos.join(', ')})`, ref: o.id, data: o.data });
      if (c.dur !== null && c.dur > c.slaMin * 2) out.push({ sev: 'warn', grupo: 'Operação', tipo: 'Execução acima de 2× o SLA', msg: `${o.id} · ${o.assunto}: ${U.dur(c.dur)} (SLA ${U.dur(c.slaMin)})`, ref: o.id, data: o.data });
      if (rw) out.push({ sev: 'crit', grupo: 'Qualidade', tipo: 'Retrabalho em garantia', msg: `${o.id} · ${o.assunto} para ${o.cliente} ${rw.dias} dia(s) após ${rw.fonte} (${rw.resp || '—'})`, ref: o.id, data: o.data });
      if (c.sinalOk === false) out.push({ sev: 'crit', grupo: 'Qualidade', tipo: 'Sinal óptico fora da faixa', msg: `${o.id} · ${o.sinalDbm} dBm (aceitável ${cfg.sinal.min} a ${cfg.sinal.max})`, ref: o.id, data: o.data });
      if (!c.completo && o.status !== 'pendente') out.push({ sev: '', grupo: 'Dados', tipo: 'Registro incompleto', msg: `${o.id} · falta: ${c.faltando.join(', ')}`, ref: o.id, data: o.data });
      if (o.status === 'agendada' && o.data && o.data < hoje) out.push({ sev: 'serious', grupo: 'Operação', tipo: 'Agendamento vencido', msg: `${o.id} · previsto ${U.fd(o.data)} ${o.agendado || ''}`, ref: o.id, data: o.data });
    });
    E.auditorias.forEach(({ a, c }) => {
      if (c.resultado === 'reprovada') out.push({ sev: 'crit', grupo: 'Qualidade', tipo: 'Instalação reprovada', msg: `${a.id} · ${a.cliente} (${a.empresa}) — ${[...c.naoConformes, ...c.semEvidencia].slice(0, 3).join(', ')}`, ref: a.id, data: a.data });
      if (!a.data) out.push({ sev: '', grupo: 'Dados', tipo: 'Data ausente/ilegível', msg: `${a.id} · ${a.cliente} (${a.empresa}, aba ${a.aba || '—'})`, ref: a.id, data: null });
      else if (a.data > hoje || U.dayDiff(a.data, hoje) > 400) out.push({ sev: '', grupo: 'Dados', tipo: 'Data fora do período', msg: `${a.id} · ${U.fd(a.data)} na aba ${a.aba || '—'} (provável erro de digitação)`, ref: a.id, data: a.data });
      if (!a.cidade) out.push({ sev: '', grupo: 'Dados', tipo: 'Cidade não informada', msg: `${a.id} · ${a.cliente}`, ref: a.id, data: a.data });
    });
    AMC.DB.data.ocorrencias.forEach((x) => { if (x.status !== 'resolvida' && x.prazo && x.prazo < hoje) out.push({ sev: 'crit', grupo: 'Operação', tipo: 'Ocorrência com prazo vencido', msg: `${x.id} · ${x.tipo} (${x.cidade})`, ref: x.id, data: x.data }); });
    const ord = { crit: 0, serious: 1, warn: 2, '': 3 };
    return out.sort((a, b) => ord[a.sev] - ord[b.sev] || String(b.data).localeCompare(String(a.data)));
  };

  AMC.M = M;
})(window.AMC);
