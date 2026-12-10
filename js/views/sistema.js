/* Importar/Exportar, Configurações (SLA, checklist, metas, usuários) e Trilha de auditoria. */
(function (AMC) {
  'use strict';
  const U = AMC.U, DB = AMC.DB, I = AMC.Importer;

  AMC.Views.importar = (main) => {
    const d = DB.data;
    const pg = AMC.page(main, 'Importar / Exportar', 'Carregue as planilhas atuais da equipe, faça backup e restaure a base local.');
    const srv = AMC.Sync.ativo;
    pg.innerHTML = `${srv ? '<div class="card" id="srv-card" style="margin-bottom:14px"><div class="card-h"><h3>Servidor A.M.C</h3><span class="sub">dados compartilhados em tempo real</span></div><div id="srv-info" class="muted">Carregando…</div></div>' : `<div class="card" style="margin-bottom:14px"><div class="card-h"><h3>Modo local</h3></div><p class="muted">Este navegador está usando uma base própria, sem servidor. Para técnicos e supervisor compartilharem os dados em tempo real, instale o <b>A.M.C Servidor</b> (instalador para Windows ou Docker — veja o README) e acesse o endereço indicado por ele.</p></div>`}
      <div class="grid g2">
      <div class="card"><div class="card-h"><h3>Importar planilhas (.xlsx)</h3></div>
        <p class="muted" style="margin-bottom:12px">Reconhece automaticamente os layouts <b>“Base planilha instalações terceirizadas”</b> (uma aba por mês, blocos Instalação | Mudança de endereço) e <b>“Controle de ordens de serviço agendadas”</b> (uma aba por cidade). Registros já existentes são ignorados.</p>
        <form id="f-imp" class="grid" style="gap:10px">
          <input type="file" id="in-x" accept=".xlsx,.xls,.csv" multiple required aria-label="Arquivos">
          <label class="f">Responsável (para planilhas de terceirizadas)<input name="empresa" placeholder="Deduzido do nome do arquivo (ex.: BETO)"></label>
          <label><input type="checkbox" name="mascarar" checked> Pseudonimizar nomes de clientes (LGPD) — mantém o ID</label>
          <button class="btn btn-primary" type="submit">Pré-visualizar importação</button>
        </form><div id="prev" style="margin-top:14px"></div></div>
      <div class="card"><div class="card-h"><h3>${srv ? 'Base de dados' : 'Base local'}</h3></div>
        <dl class="dl"><dt>Ordens de serviço</dt><dd>${U.int(d.ordens.length)}</dd><dt>Auditorias de instalação</dt><dd>${U.int(d.auditorias.length)}</dd><dt>Ocorrências</dt><dd>${U.int(d.ocorrencias.length)}</dd><dt>Usuários</dt><dd>${U.int(d.usuarios.length)}</dd>
        <dt>${srv ? 'Cache neste aparelho' : 'Uso do armazenamento'}</dt><dd>${U.n(DB.usage() / 1048576, 2)} MB <span class="dim">(limite típico 5 MB)</span></dd><dt>Criada em</dt><dd>${U.fdt(d.criadoEm)}</dd></dl>
        <div class="section-title">Backup</div><div class="actions"><button class="btn" id="b-bk">⬇ Baixar backup (.json)</button>${srv ? '<button class="btn" id="b-sql">⬇ Banco de dados (.sqlite)</button>' : ''}<label class="btn">⬆ Restaurar backup<input type="file" id="in-bk" accept=".json" hidden></label></div>${srv ? '<p class="dim" style="font-size:.78rem;margin-top:6px">O servidor também faz um backup automático por dia (guarda os últimos 14).</p>' : ''}
        <div class="section-title">Exportar tudo</div><div class="actions"><button class="btn" id="b-all">Excel completo (OS + auditoria + ocorrências)</button></div>
        <div class="section-title">Manutenção</div><div class="actions"><button class="btn" id="b-seed">↺ Recarregar dados de exemplo</button><button class="btn btn-danger" id="b-zero">Apagar todos os dados</button></div>
      </div></div>`;
    if (srv) { infoServidor(); U.$('#b-sql').onclick = () => { location.href = `api/admin/backup?token=${encodeURIComponent(AMC.Sync.token())}`; }; }
    let preview = null;
    U.$('#f-imp').onsubmit = async (e) => {
      e.preventDefault(); const f = U.formData(e.target); const files = U.$('#in-x').files; const out = U.$('#prev');
      out.innerHTML = '<p class="muted">Lendo planilhas…</p>';
      try {
        preview = { ordens: [], auditorias: [], abas: [] };
        for (const file of files) { const r = await I.readFile(file, { empresa: f.empresa, mascarar: !!f.mascarar }); preview.ordens.push(...r.ordens); preview.auditorias.push(...r.auditorias); preview.abas.push(...r.abas.map((a) => ({ ...a, arquivo: file.name, empresa: r.empresa }))); }
        const semData = [...preview.ordens, ...preview.auditorias].filter((x) => !x.data).length;
        out.innerHTML = `<div class="table-wrap"><table class="t"><thead><tr><th>Arquivo / aba</th><th>Tipo</th><th class="r">Registros</th></tr></thead><tbody>${preview.abas.map((a) => `<tr><td>${U.esc(a.arquivo)} · <b>${U.esc(a.nome)}</b></td><td>${U.esc(a.tipo)}${a.tipo.startsWith('Instala') ? ` (${U.esc(a.empresa)})` : ''}</td><td class="r num">${a.n}</td></tr>`).join('')}</tbody></table></div>
          <p style="margin:10px 0">${U.pill(`${preview.ordens.length} OS`, 'info')} ${U.pill(`${preview.auditorias.length} instalações`, 'info')} ${semData ? U.pill(`${semData} sem data legível`, 'warn') : ''}</p>
          <button class="btn btn-primary" id="b-commit" ${preview.ordens.length + preview.auditorias.length ? '' : 'disabled'}>Confirmar importação</button>`;
        U.$('#b-commit').onclick = () => { const r = I.commit(preview); U.toast(`${r.no} OS e ${r.na} instalações importadas · ${r.dup} duplicadas ignoradas.`, 'ok'); AMC.route(); };
      } catch (err) { console.error(err); out.innerHTML = `<p>${U.pill('Falha ao ler: ' + err.message, 'crit')}</p>`; }
    };
    U.$('#b-bk').onclick = () => { DB.log('backup', 'Backup exportado'); DB.flush(); U.download(`amc-backup-${U.today()}.json`, JSON.stringify(DB.data), 'application/json'); };
    U.$('#in-bk').onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try { const data = JSON.parse(await file.text()); if (!Array.isArray(data.ordens) || !data.config) throw new Error('arquivo não é um backup do A.M.C');
        if (!(await U.confirm(`Substituir a base atual por este backup (${data.ordens.length} OS, ${data.auditorias.length} auditorias)?${srv ? ' Isso afeta TODOS os usuários do servidor.' : ''}`, { danger: true, ok: 'Restaurar' }))) return;
        if (srv) { await AMC.Sync.api('admin/restaurar', { method: 'POST', body: data, timeout: 120000 }); await AMC.Sync.recarregar(false); U.toast('Backup restaurado no servidor.', 'ok'); AMC.route(); return; }
        DB.data = data; DB.migrate(); DB.log('restauracao', `Backup ${file.name} restaurado`); DB.flush(); U.toast('Backup restaurado.', 'ok'); AMC.route();
      } catch (err) { U.toast(`Backup inválido: ${err.message}`, 'err'); }
    };
    U.$('#b-all').onclick = () => {
      const E = AMC.M.enriched();
      U.exportXLSX(`amc-base-${U.today()}.xlsx`, [
        { nome: 'Ordens de serviço', rows: E.ordens, cols: [{ label: 'OS', value: (r) => r.o.id }, { label: 'Data', value: (r) => r.o.data }, { label: 'Cidade', value: (r) => r.o.cidade }, { label: 'ID cliente', value: (r) => r.o.clienteId }, { label: 'Cliente', value: (r) => r.o.cliente }, { label: 'Assunto', value: (r) => r.o.assunto }, { label: 'Técnicos', value: (r) => r.o.tecnicos.join(', ') }, { label: 'Agendado', value: (r) => r.o.agendado }, { label: 'Início', value: (r) => r.o.inicio }, { label: 'Fim', value: (r) => r.o.fim }, { label: 'Duração (min)', value: (r) => r.c.dur }, { label: 'Atraso (min)', value: (r) => r.c.atraso }, { label: 'Cumpriu SLA', value: (r) => (r.c.slaOk === null ? '' : r.c.slaOk ? 'SIM' : 'NÃO') }, { label: 'Status', value: (r) => AMC.M.STATUS[r.o.status]?.l }, { label: 'Retrabalho', value: (r) => (r.rw ? 'SIM' : '') }] },
        { nome: 'Auditoria instalações', rows: E.auditorias, cols: [{ label: 'Registro', value: (r) => r.a.id }, { label: 'Data', value: (r) => r.a.data }, { label: 'Responsável', value: (r) => r.a.empresa }, { label: 'Serviço', value: (r) => r.a.tipo }, { label: 'Cidade', value: (r) => r.a.cidade }, { label: 'ID cliente', value: (r) => r.a.clienteId }, { label: 'Cliente', value: (r) => r.a.cliente }, { label: 'CTO', value: (r) => r.a.cto }, { label: 'Pontuação', value: (r) => r.c.score?.toFixed(1) }, { label: 'Resultado', value: (r) => AMC.M.RESULT[r.c.resultado].l }] },
        { nome: 'Ocorrências', rows: DB.data.ocorrencias, cols: [{ label: 'ID', key: 'id' }, { label: 'Data', key: 'data' }, { label: 'Cidade', key: 'cidade' }, { label: 'Tipo', key: 'tipo' }, { label: 'Severidade', key: 'severidade' }, { label: 'Status', key: 'status' }, { label: 'OS', key: 'osId' }, { label: 'Descrição', key: 'descricao' }] },
      ]);
    };
    U.$('#b-seed').onclick = async () => { if (srv) { if (await U.confirm('Substituir TODOS os registros do servidor pelos dados de exemplo das planilhas? Afeta todos os usuários. Baixe um backup antes.', { danger: true, ok: 'Recarregar' })) { await AMC.Sync.api('admin/reset', { method: 'POST', body: { exemplo: true }, timeout: 120000 }); await AMC.Sync.recarregar(false); U.toast('Dados de exemplo carregados no servidor.', 'ok'); AMC.route(); } return; }
      if (await U.confirm('Substituir a base atual pelos dados de exemplo das planilhas? Exporte um backup antes.', { danger: true, ok: 'Recarregar' })) { const u = AMC.Auth.user.nome; DB.reset(true); AMC.Auth.user = DB.data.usuarios.find((x) => x.nome === u) || DB.data.usuarios[0]; sessionStorage.setItem('amc.sess', AMC.Auth.user.id); U.toast('Dados de exemplo recarregados.', 'ok'); AMC.route(); } };
    U.$('#b-zero').onclick = async () => { if (srv) { if (await U.confirm('Apagar TODOS os registros do servidor (OS, auditorias, ocorrências e trilha)? Usuários e configurações são mantidos. Afeta todos os aparelhos.', { danger: true, ok: 'Apagar tudo' })) { await AMC.Sync.api('admin/reset', { method: 'POST', body: { exemplo: false } }); await AMC.Sync.recarregar(false); U.toast('Registros apagados no servidor.'); AMC.route(); } return; }
      if (await U.confirm('Apagar TODOS os dados (OS, auditorias, ocorrências e trilha)? Esta ação não pode ser desfeita.', { danger: true, ok: 'Apagar tudo' })) { const keep = DB.data.usuarios, cfg = DB.data.config; DB.reset(false); DB.data.usuarios = keep; DB.data.config = cfg; DB.flush(); U.toast('Base apagada.'); AMC.route(); } };
  };

  async function infoServidor() {
    const el = U.$('#srv-info'); if (!el) return;
    try {
      const i = await AMC.Sync.api('info');
      const tok = encodeURIComponent(AMC.Sync.token());
      const urls = [i.publico, location.origin, ...i.enderecos].filter((u, k, a) => u && a.indexOf(u) === k && !/localhost|127\.0\.0\.1/.test(u));
      const rotulo = (u) => (u === i.publico ? '🌐 Internet (4G e Wi-Fi)' : '📶 Só no Wi-Fi do escritório');
      el.innerHTML = `<div class="grid g2"><div><dl class="dl"><dt>Versão</dt><dd>${U.esc(i.versao)}</dd><dt>Banco de dados</dt><dd class="mono" style="white-space:normal;word-break:break-all">${U.esc(i.arquivo)}</dd><dt>Tamanho</dt><dd>${U.n(i.tamanhoMB, 2)} MB</dd>
        <dt>Conectados agora</dt><dd>${i.conectados.length ? U.esc([...new Set(i.conectados)].join(', ')) : '—'}</dd></dl>
        <div class="section-title">Como conectar os celulares</div><ol class="muted" style="padding-left:18px;font-size:.86rem;display:grid;gap:4px"><li>No celular, abra o Chrome e aponte a câmera para o QR code (ou digite o endereço).</li><li>Entre com o usuário e PIN do técnico.</li><li>No menu do Chrome, toque em <b>Instalar app</b> / <b>Adicionar à tela inicial</b>.</li></ol>
        <p class="dim" style="font-size:.78rem;margin-top:8px">${i.publico ? 'O endereço da internet funciona em qualquer lugar (4G), com GPS e app instalado. Use sempre esse no celular dos técnicos.' : 'Estes endereços só funcionam no Wi-Fi do escritório. Para os técnicos na rua (4G), ligue o acesso pela internet: ícone do A.M.C ao lado do relógio → <b>Acesso pela internet (4G)</b>.'}</p></div>
        <div class="actions" style="align-items:flex-start">${urls.length ? urls.slice(0, 2).map((u) => `<div style="text-align:center"><img src="api/qr?t=${encodeURIComponent(u)}&token=${tok}" alt="QR code ${U.esc(u)}" width="170" height="170" style="background:#fff;border-radius:10px;padding:6px"><div style="margin-top:6px;font-size:.8rem;font-weight:600">${rotulo(u)}</div><div class="mono" style="font-size:.78rem">${U.esc(u)}</div></div>`).join('') : '<p class="muted">Nenhum endereço de rede encontrado.</p>'}</div></div>`;
    } catch (e) { el.innerHTML = U.pill(`Não foi possível consultar o servidor: ${e.message}`, 'crit'); }
  }

  AMC.Views.config = (main) => {
    const c = DB.data.config;
    const pg = AMC.page(main, 'Configurações', 'Parâmetros usados nos cálculos de SLA, pontualidade, retrabalho e auditoria.', '<button class="btn btn-primary" id="b-s">Salvar alterações</button>');
    pg.innerHTML = `<div class="tabs">${[['p', 'Parâmetros e metas'], ['cat', 'Catálogo de serviços / SLA'], ['chk', 'Checklist de auditoria'], ['usr', 'Usuários'], ['cid', 'Cidades']].map(([k, l], i) => `<button data-t="${k}" class="${i ? '' : 'on'}">${l}</button>`).join('')}</div>
      <section data-p="p" class="card"><div class="form-grid">
        <label class="f">Tolerância de pontualidade (min)<input type="number" min="0" data-c="toleranciaMin" value="${c.toleranciaMin}"></label>
        <label class="f">Janela de retrabalho/garantia (dias)<input type="number" min="1" data-c="janelaRetrabalhoDias" value="${c.janelaRetrabalhoDias}"></label>
        <label class="f">Faixa “Aprovada” (≥ pontos)<input type="number" min="0" max="100" data-c="faixaAprovada" value="${c.faixaAprovada}"></label>
        <label class="f">Faixa “Com ressalva” (≥ pontos)<input type="number" min="0" max="100" data-c="faixaRessalva" value="${c.faixaRessalva}"></label>
        <label class="f">Sinal mínimo aceitável (dBm)<input type="number" step="0.5" data-s="min" value="${c.sinal.min}"></label><label class="f">Sinal máximo aceitável (dBm)<input type="number" step="0.5" data-s="max" value="${c.sinal.max}"></label>
        <label class="f">Faixa ideal — de (dBm)<input type="number" step="0.5" data-s="idealMin" value="${c.sinal.idealMin}"></label><label class="f">Faixa ideal — até (dBm)<input type="number" step="0.5" data-s="idealMax" value="${c.sinal.idealMax}"></label>
        <label class="f">PIN padrão dos usuários<input data-c="pinPadrao" value="${U.esc(c.pinPadrao)}" pattern="\\d{4,8}" inputmode="numeric" ${AMC.Sync.ativo ? 'placeholder="•••• definido — digite para trocar"' : ''}></label>
      </div><div class="section-title">Metas (%)</div><div class="form-grid">${Object.entries({ conclusao: 'Conclusão', pontualidade: 'Pontualidade', sla: 'Dentro do SLA', completude: 'Registros completos', conformidade: 'Conformidade das instalações', retrabalho: 'Retrabalho máximo' }).map(([k, l]) => `<label class="f">${l}<input type="number" min="0" max="100" data-m="${k}" value="${c.metas[k]}"></label>`).join('')}</div>
      <div class="section-title">Assuntos que contam como retrabalho</div><div class="actions">${c.catalogo.map((x) => `<label class="pill"><input type="checkbox" data-rw="${U.esc(x.nome)}" ${c.assuntosRetrabalho.includes(x.nome) ? 'checked' : ''}> ${U.esc(x.nome)}</label>`).join('')}</div></section>
      <section data-p="cat" class="hidden"><div class="table-wrap"><table class="t"><thead><tr><th class="nosort">Serviço</th><th class="nosort">Categoria</th><th class="nosort">SLA de execução (min)</th><th class="nosort">Prioridade</th><th class="nosort"></th></tr></thead><tbody id="cat-b"></tbody></table></div><button class="btn" id="b-addcat" style="margin-top:10px">+ Serviço</button></section>
      <section data-p="chk" class="hidden"><p class="muted" style="margin-bottom:10px">A pontuação de cada instalação = soma dos pesos conformes ÷ soma dos pesos aplicáveis × 100. Item obrigatório sem evidência conta como não atendido.</p><div class="table-wrap"><table class="t"><thead><tr><th class="nosort">Item</th><th class="nosort">Peso</th><th class="nosort">Obrigatório</th></tr></thead><tbody>${c.checklist.map((it, i) => `<tr><td><input data-ck="${i}" data-f="nome" value="${U.esc(it.nome)}" style="width:100%"></td><td><input type="number" step="0.5" min="0" data-ck="${i}" data-f="peso" value="${it.peso}" style="width:80px"></td><td><input type="checkbox" data-ck="${i}" data-f="obrigatorio" ${it.obrigatorio ? 'checked' : ''}></td></tr>`).join('')}</tbody></table></div></section>
      <section data-p="usr" class="hidden"><div class="table-wrap"><table class="t"><thead><tr><th class="nosort">Nome</th><th class="nosort">Perfil</th><th class="nosort">Cidades</th><th class="nosort">PIN próprio</th><th class="nosort">Ativo</th></tr></thead><tbody id="usr-b"></tbody></table></div><button class="btn" id="b-addu" style="margin-top:10px">+ Usuário</button></section>
      <section data-p="cid" class="hidden card"><label class="f">Cidades atendidas (uma por linha)<textarea id="cid-t" rows="10">${U.esc(c.cidades.join('\n'))}</textarea></label></section>`;
    U.$$('[data-t]', pg).forEach((b) => (b.onclick = () => { U.$$('[data-t]', pg).forEach((x) => x.classList.toggle('on', x === b)); U.$$('[data-p]', pg).forEach((s) => s.classList.toggle('hidden', s.dataset.p !== b.dataset.t)); }));
    const cat = structuredClone(c.catalogo), usr = structuredClone(DB.data.usuarios);
    const cats = ['Instalação', 'Reparo', 'Serviço', 'Retirada', 'Comercial', 'Outros'];
    const drawCat = () => { U.$('#cat-b').innerHTML = cat.map((x, i) => `<tr><td><input data-i="${i}" data-f="nome" value="${U.esc(x.nome)}" style="width:100%"></td><td><select data-i="${i}" data-f="categoria">${U.opts(cats, x.categoria)}</select></td><td><input type="number" min="5" data-i="${i}" data-f="slaMin" value="${x.slaMin}" style="width:90px"></td><td><select data-i="${i}" data-f="prioridade">${U.opts(['baixa', 'normal', 'alta'], x.prioridade)}</select></td><td><button class="btn btn-sm btn-danger" data-rm="${i}">✕</button></td></tr>`).join('');
      U.$$('#cat-b [data-f]').forEach((el) => (el.onchange = () => { cat[el.dataset.i][el.dataset.f] = el.type === 'number' ? +el.value : el.value; }));
      U.$$('#cat-b [data-rm]').forEach((b) => (b.onclick = () => { cat.splice(+b.dataset.rm, 1); drawCat(); })); };
    const drawUsr = () => { U.$('#usr-b').innerHTML = usr.map((x, i) => `<tr><td><input data-i="${i}" data-f="nome" value="${U.esc(x.nome)}"></td><td><select data-i="${i}" data-f="papel">${U.opts(Object.entries(AMC.PAPEIS).map(([v, l]) => ({ v, l })), x.papel)}</select></td><td class="muted">${U.esc((x.cidades || []).join(', '))}</td><td><input data-i="${i}" data-f="pin" value="${U.esc(x.pin || '')}" placeholder="${x.temPin ? '•••• próprio' : 'padrão'}" style="width:110px" inputmode="numeric" pattern="\\d{4,8}"></td><td><input type="checkbox" data-i="${i}" data-f="ativo" ${x.ativo ? 'checked' : ''}></td></tr>`).join('');
      U.$$('#usr-b [data-f]').forEach((el) => (el.onchange = () => { usr[el.dataset.i][el.dataset.f] = el.type === 'checkbox' ? el.checked : el.value || null; })); };
    drawCat(); drawUsr();
    U.$('#b-addcat').onclick = () => { cat.push({ nome: 'Novo serviço', categoria: 'Serviço', slaMin: 60, prioridade: 'normal' }); drawCat(); };
    U.$('#b-addu').onclick = () => { usr.push({ id: U.uid('u'), nome: 'Novo usuário', papel: 'tecnico', ativo: true, cidades: [], pin: null }); drawUsr(); };
    U.$('#b-s').onclick = () => {
      if (U.$$('input:invalid', pg).length) { U.toast('Há campos inválidos.', 'err'); return; }
      U.$$('[data-c]', pg).forEach((el) => (c[el.dataset.c] = el.type === 'number' ? +el.value : el.value));
      U.$$('[data-s]', pg).forEach((el) => (c.sinal[el.dataset.s] = +el.value));
      U.$$('[data-m]', pg).forEach((el) => (c.metas[el.dataset.m] = +el.value));
      c.assuntosRetrabalho = U.$$('[data-rw]:checked', pg).map((x) => x.dataset.rw);
      U.$$('[data-ck]', pg).forEach((el) => (c.checklist[el.dataset.ck][el.dataset.f] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? +el.value : el.value));
      if (c.faixaRessalva > c.faixaAprovada) { U.toast('A faixa de ressalva deve ser menor que a de aprovação.', 'err'); return; }
      if (!usr.some((u) => u.ativo && ['gestor', 'supervisor'].includes(u.papel))) { U.toast('Mantenha ao menos um gestor/supervisor ativo.', 'err'); return; }
      c.catalogo = cat.filter((x) => x.nome.trim()); c.cidades = U.uniq(U.$('#cid-t').value.split('\n').map((x) => x.trim()));
      DB.data.usuarios = usr; AMC.Auth.user = usr.find((u) => u.id === AMC.Auth.user.id) || AMC.Auth.user;
      DB.log('config', 'Configurações alteradas'); DB.flush(); U.toast('Configurações salvas. Indicadores recalculados.', 'ok');
    };
  };

  AMC.Views.trilha = (main) => {
    const pg = AMC.page(main, 'Trilha de auditoria', 'Registro imutável de quem fez o quê e quando (logins, criação, edição, revisões, importações).', '<button class="btn" id="b-x">CSV</button>');
    let q = '';
    const draw = () => {
      const rows = DB.data.log.filter((l) => !q || U.norm(`${l.por} ${l.acao} ${l.detalhe}`).includes(U.norm(q)));
      pg.innerHTML = `<div class="filters"><input class="grow" type="search" id="q" placeholder="Filtrar por usuário, ação, registro…" value="${U.esc(q)}"></div><div id="t"></div>`;
      U.$('#q').oninput = U.debounce((e) => { q = e.target.value; draw(); U.$('#q').focus(); }, 300);
      U.table(U.$('#t'), [{ key: 'em', label: 'Quando', render: (l) => U.fdt(l.em) }, { key: 'por', label: 'Usuário', render: (l) => `${U.esc(l.por)} <span class="dim">${U.esc(AMC.PAPEIS[l.papel] || l.papel)}</span>` }, { key: 'acao', label: 'Ação', render: (l) => `<span class="mono">${U.esc(l.acao)}</span>` }, { key: 'detalhe', label: 'Detalhe', render: (l) => (l.ref ? `<a href="#${/^OS/.test(l.ref) ? 'os' : /^AU/.test(l.ref) ? 'auditoria' : 'ocorrencias'}/${l.ref}">${U.esc(l.detalhe)}</a>` : U.esc(l.detalhe)) }], rows, { pageSize: 50, sortKey: 'em' });
    };
    draw();
    U.$('#b-x').onclick = () => U.download(`amc-trilha-${U.today()}.csv`, U.toCSV(DB.data.log, [{ label: 'Quando', key: 'em' }, { label: 'Usuário', key: 'por' }, { label: 'Perfil', key: 'papel' }, { label: 'Ação', key: 'acao' }, { label: 'Detalhe', key: 'detalhe' }, { label: 'Ref', key: 'ref' }]), 'text/csv;charset=utf-8');
  };
})(window.AMC);
