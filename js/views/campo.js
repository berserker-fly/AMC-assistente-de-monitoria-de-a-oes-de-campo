/* Modo campo (mobile-first): agenda do técnico com check-in/check-out, GPS, fotos e checklist.
   Terceirizados registram aqui as instalações com o checklist de qualidade. */
(function (AMC) {
  'use strict';
  const U = AMC.U, M = AMC.M, DB = AMC.DB;
  let dia = null;

  const geo = () => new Promise((res) => {
    if (!navigator.geolocation) return res(null);
    navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, em: U.nowISO() }), () => res(null), { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 });
  });

  AMC.Views.campo = (main) => {
    const u = AMC.Auth.user;
    if (u.papel === 'terceirizado') return terceirizado(main);
    if (!dia) { // abre no dia de hoje; se não houver OS hoje, no último dia com agenda
      const hoje = U.today(), datas = U.uniq(DB.data.ordens.map((o) => o.data)).filter((d) => d <= hoje).sort();
      dia = datas.includes(hoje) || !datas.length ? hoje : datas[datas.length - 1];
    }
    const sup = AMC.Auth.isSup();
    const pg = AMC.page(main, sup ? 'Agenda de campo' : `Olá, ${u.nome}`, sup ? 'Acompanhe a agenda do dia por técnico.' : 'Suas ordens de serviço do dia. Registre início, fim, sinal e fotos no local.',
      `<input type="date" id="d-dia" value="${dia}" aria-label="Dia">${sup ? `<select id="s-tec">${U.opts(DB.tecnicos(), AMC.F.tecnico, { empty: 'Todos os técnicos' })}</select>` : ''}`);
    U.$('#d-dia').onchange = (e) => { dia = e.target.value; AMC.route(); };
    if (sup) U.$('#s-tec').onchange = (e) => { AMC.F.tecnico = e.target.value; AMC.route(); };
    const nome = sup ? AMC.F.tecnico : u.nome;
    const list = DB.data.ordens.filter((o) => o.data === dia && (!nome || o.tecnicos.some((t) => U.norm(t) === U.norm(nome))))
      .sort((a, b) => (a.agendado || a.inicio || '99').localeCompare(b.agendado || b.inicio || '99'));
    const k = M.osKpis(list.map((o) => ({ o, c: M.osCalc(o), rw: null })));
    pg.innerHTML = `<div class="actions" style="margin-bottom:12px">${U.pill(`${list.length} OS no dia`, 'info')}${U.pill(`${k.conc} concluídas`, 'good')}${U.pill(`${list.filter((o) => o.status === 'execucao').length} em execução`, 'warn')}${U.pill(`Pontualidade ${U.p(k.pPont, 0)}`, '')}</div>
      <div class="field-list" id="fl"></div>`;
    const fl = U.$('#fl');
    if (!list.length) { fl.innerHTML = `<div class="card empty">Nenhuma OS para ${U.fd(dia)}.${sup ? '' : ' Procure o supervisor caso esteja sem agenda.'}</div>`; return; }
    fl.innerHTML = list.map((o) => {
      const c = M.osCalc(o);
      return `<article class="field-card" data-id="${o.id}">
        <div class="hd"><div><b>${U.esc(o.assunto)}</b><div class="dim mono" style="font-size:.78rem">${o.id}</div></div>${M.statusPill(o.status)}</div>
        <div class="meta"><span>⏰ ${o.agendado || 'sem horário'}</span><span>📍 ${U.esc(o.cidade)}</span><span>👤 ${U.esc(o.cliente || '—')}${o.clienteId ? ` (${o.clienteId})` : ''}</span>${sup ? `<span>🛠 ${U.esc(o.tecnicos.join(', '))}</span>` : ''}</div>
        ${o.inicio ? `<div class="meta"><span>Início ${o.inicio}${c.atraso !== null ? ` (${c.atraso > 0 ? '+' : ''}${U.dur(c.atraso)})` : ''}</span>${o.fim ? `<span>Fim ${o.fim} · ${U.dur(c.dur)} ${c.slaOk === false ? U.pill('acima do SLA', 'crit') : ''}</span>` : `<span class="dim">SLA ${U.dur(c.slaMin)}</span>`}</div>` : ''}
        <div class="acts">
          ${['agendada', 'reagendada', 'pendente'].includes(o.status) ? `<button class="btn" data-a="desloc">🚗 A caminho</button><button class="btn btn-primary" data-a="ini">▶ Iniciar</button>` : ''}
          ${o.status === 'deslocamento' ? '<button class="btn btn-primary" data-a="ini">▶ Cheguei / iniciar</button>' : ''}
          ${o.status === 'execucao' ? '<button class="btn btn-primary" data-a="fim">■ Finalizar</button><button class="btn" data-a="imp">Improdutiva</button>' : ''}
          ${['concluida', 'improdutiva', 'cancelada'].includes(o.status) ? '<button class="btn" data-a="ver">Ver detalhes</button>' : ''}
          <button class="btn" data-a="oc" title="Registrar ocorrência">◉ Ocorrência</button>
        </div></article>`;
    }).join('');
    U.$$('.field-card', fl).forEach((card) => U.$$('[data-a]', card).forEach((b) => (b.onclick = async () => {
      const id = card.dataset.id, o = DB.get('ordens', id), a = b.dataset.a;
      if (a === 'desloc') { DB.update('ordens', id, { status: 'deslocamento' }, 'Técnico em deslocamento'); AMC.route(); }
      else if (a === 'ini') { b.disabled = true; b.textContent = 'Obtendo GPS…'; const g = await geo(); DB.update('ordens', id, { status: 'execucao', inicio: U.nowHM(), geo: g || o.geo }, `Atendimento iniciado${g ? ' (GPS registrado)' : ' (sem GPS)'}`); U.toast(`${id} iniciada às ${U.nowHM()}.`, 'ok'); AMC.route(); }
      else if (a === 'fim') finalizar(id);
      else if (a === 'imp') improdutiva(id);
      else if (a === 'ver') AMC.osDetail(id, AMC.route);
      else if (a === 'oc') AMC.ocForm(null, AMC.route, { osId: id, cidade: o.cidade, tecnico: o.tecnicos.join(', ') });
    })));
  };

  function finalizar(id) {
    const o = DB.get('ordens', id), cfg = DB.data.config;
    const cat = DB.cat(o.assunto), inst = cat.categoria === 'Instalação';
    let fotos = [...(o.fotos || [])];
    const m = U.modal({
      title: `Finalizar ${id}`, body: `<form id="f-fim" class="form-grid">
        <label class="f">Horário de finalização<input type="time" name="fim" value="${U.nowHM()}" required></label>
        <label class="f">Sinal óptico na ONU (dBm)<input type="number" name="sinalDbm" step="0.01" min="-40" max="0" ${inst || /sinal|conex/i.test(o.assunto) ? 'required' : ''} value="${o.sinalDbm ?? ''}" placeholder="${cfg.sinal.idealMin} a ${cfg.sinal.idealMax}"></label>
        <label class="f">CTO / caixa<input name="cto" value="${U.esc(o.cto || '')}" placeholder="00.00.00" pattern="^(\\d{2}\\.\\d{2}\\.\\d{2})?$" ${inst ? 'required' : ''}></label>
        <label class="f">Solução aplicada<select name="solucao">${U.opts(['Serviço executado conforme solicitado', 'Troca de conector', 'Reparo de drop', 'Troca de ONU/roteador', 'Reconfiguração de equipamento', 'Problema na rede externa (encaminhado)', 'Problema interno do cliente', 'Outro'], '')}</select></label>
        <label class="f full">Observações<textarea name="obs" placeholder="O que foi feito, material usado, pendências…">${U.esc(o.obs || '')}</textarea></label>
        <label class="f full">Fotos (CTO, etiqueta, equipamento, teste de velocidade)<input type="file" accept="image/*" capture="environment" multiple id="in-foto"></label>
        <div class="photos full" id="ph"></div>
      </form><div id="sig-warn"></div>`,
      footer: '<button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-ok>Concluir OS</button>',
    });
    const ph = U.$('#ph', m.el); const drawPh = () => (ph.innerHTML = fotos.map((f) => `<img src="${f}" alt="foto">`).join(''));
    drawPh();
    U.$('#in-foto', m.el).onchange = async (e) => { for (const f of e.target.files) { try { fotos.push(await U.compressImage(f)); } catch (_) { U.toast('Falha ao ler imagem.', 'err'); } } fotos = fotos.slice(-6); drawPh(); };
    const sg = U.$('[name=sinalDbm]', m.el);
    sg.oninput = () => { const v = +sg.value; U.$('#sig-warn', m.el).innerHTML = sg.value && (v < cfg.sinal.min || v > cfg.sinal.max) ? `<p style="margin-top:10px">${U.pill(`Sinal fora da faixa aceitável (${cfg.sinal.min} a ${cfg.sinal.max} dBm). Verifique conectores e fusões antes de concluir.`, 'crit')}</p>` : ''; };
    U.$('[data-ok]', m.el).onclick = () => {
      const f = U.$('#f-fim', m.el); if (!f.reportValidity()) return;
      const d = U.formData(f);
      if (inst && fotos.length < 1) { U.toast('Instalações exigem ao menos uma foto (CTO/etiqueta).', 'err'); return; }
      DB.update('ordens', id, { status: 'concluida', fim: d.fim, sinalDbm: d.sinalDbm === '' ? null : +d.sinalDbm, cto: d.cto || o.cto, obs: [d.obs, d.solucao ? `Solução: ${d.solucao}` : ''].filter(Boolean).join(' · '), fotos }, `OS concluída às ${d.fim}`);
      U.toast(`${id} concluída.`, 'ok'); m.close(); AMC.route();
    };
  }

  function improdutiva(id) {
    const m = U.modal({ title: `Visita improdutiva · ${id}`, body: `<form id="f-imp" class="form-grid"><label class="f full">Motivo<select name="motivo" required>${U.opts(['Cliente ausente', 'Endereço não localizado', 'Acesso negado ao imóvel', 'Falta de material', 'Condição climática', 'Problema na rede externa', 'Cliente desistiu'], '', { empty: 'Selecione…' })}</select></label><label class="f full">Detalhes<textarea name="det"></textarea></label><label class="f"><span><input type="checkbox" name="reag" checked> Reagendar para amanhã</span></label></form>`, footer: '<button class="btn" data-close>Cancelar</button><button class="btn btn-primary" data-ok>Registrar</button>' });
    U.$('[data-ok]', m.el).onclick = () => {
      const f = U.$('#f-imp', m.el); if (!f.reportValidity()) return; const d = U.formData(f); const o = DB.get('ordens', id);
      DB.update('ordens', id, { status: d.reag ? 'reagendada' : 'improdutiva', fim: U.nowHM(), obs: [o.obs, `Improdutiva: ${d.motivo}${d.det ? ` — ${d.det}` : ''}`].filter(Boolean).join(' · ') }, `Visita improdutiva: ${d.motivo}`);
      if (d.reag) { const { id: _old, ...base } = o; DB.addOrdem({ ...base, origem: "app", criadoEm: U.nowISO(), data: U.addDays(o.data || U.today(), 1), status: 'agendada', inicio: null, fim: null, fotos: [], geo: null, historico: [], revisao: null, obs: `Reagendada de ${o.id} (${d.motivo})` }); }
      DB.addOcorrencia({ osId: id, cidade: o.cidade, tecnico: o.tecnicos.join(', '), tipo: d.motivo, severidade: 'media', descricao: d.det || `Visita improdutiva na ${id}` });
      U.toast('Registrado.', 'ok'); m.close(); AMC.route(); AMC.refreshNav();
    };
  }

  // Terceirizado: registra instalações/mudanças com o checklist (substitui a planilha mensal).
  function terceirizado(main) {
    const u = AMC.Auth.user;
    const pg = AMC.page(main, `Instalações · ${u.nome}`, 'Registre cada instalação ou mudança de endereço com o checklist de qualidade. O supervisor audita e valida.', '<button class="btn btn-primary" id="b-n">+ Registrar instalação</button>');
    U.$('#b-n').onclick = () => AMC.auditForm(null, AMC.route, { empresa: u.nome });
    const rows = M.enriched().auditorias.filter((r) => U.norm(r.a.empresa) === U.norm(u.nome));
    const ka = M.auditKpis(rows);
    pg.innerHTML = `<section class="grid kpis"><div class="card kpi"><div class="lbl">Registros</div><div class="val">${U.int(ka.n)}</div></div><div class="card kpi"><div class="lbl">Conformidade média</div><div class="val">${U.n(ka.media, 1)}<small>%</small></div></div><div class="card kpi"><div class="lbl">Reprovadas</div><div class="val">${U.int(ka.reprov)}</div></div><div class="card kpi"><div class="lbl">Aguardando revisão</div><div class="val">${U.int(ka.aRevisar)}</div></div></section><div id="tb"></div>`;
    U.table(U.$('#tb'), AMC.auditCols.filter((c) => c.key !== 'empresa'), rows, { sortKey: 'data', onRow: (r) => AMC.auditDetail(r.a.id, AMC.route) });
  }
})(window.AMC);
