/* Persistência local (localStorage) com versão de esquema, trilha de auditoria e carga inicial
   a partir de data/seed.js. Toda escrita passa por AMC.DB.save() para manter o log consistente. */
(function (AMC) {
  'use strict';
  const U = AMC.U;
  const KEY = 'amc.db.v1';
  const SCHEMA = 1;

  // Catálogo de serviços: categoria + SLA de execução (minutos em campo) + prioridade.
  const CATALOGO = [
    ['Instalação de fibra óptica', 'Instalação', 120, 'normal'], ['Mudança de endereço', 'Instalação', 120, 'normal'],
    ['Instalação de Cristal TV', 'Instalação', 60, 'normal'], ['Viabilidade de instalação', 'Comercial', 30, 'baixa'],
    ['Sem conexão', 'Reparo', 60, 'alta'], ['Correção de sinal', 'Reparo', 60, 'alta'], ['Avaliação técnica', 'Reparo', 45, 'normal'],
    ['Troca de equipamento', 'Reparo', 45, 'alta'], ['Suporte Cristal TV', 'Reparo', 45, 'normal'], ['Rede mesh', 'Serviço', 60, 'normal'],
    ['Cabeamento', 'Serviço', 60, 'normal'], ['Padronização', 'Serviço', 45, 'baixa'], ['Mudança de cômodo', 'Serviço', 60, 'normal'],
    ['Repasse de drop', 'Serviço', 90, 'normal'], ['Troca de senha', 'Serviço', 15, 'baixa'], ['Migração de plano', 'Serviço', 30, 'baixa'],
    ['Mudança de titularidade', 'Serviço', 30, 'baixa'], ['Reativação', 'Serviço', 60, 'normal'],
    ['Retirada de equipamento', 'Retirada', 30, 'baixa'], ['Retirada de conector', 'Retirada', 30, 'baixa'], ['Não informado', 'Outros', 60, 'normal'],
  ];

  const DEFAULT_CONFIG = {
    empresa: 'Provedor de Internet', toleranciaMin: 15, janelaRetrabalhoDias: 30,
    assuntosRetrabalho: ['Sem conexão', 'Correção de sinal', 'Avaliação técnica', 'Troca de equipamento', 'Suporte Cristal TV'],
    catalogo: CATALOGO.map(([nome, categoria, slaMin, prioridade]) => ({ nome, categoria, slaMin, prioridade })),
    cidades: ['Jaguaquara', 'Maracás', 'Itiruçu', 'Lajedo do Tabocal', 'Cravolândia', 'Ubaíra', 'Jiquiriçá', 'Mutuípe', 'Laje', 'São Miguel das Matas'],
    // Checklist de instalação (auditoria de qualidade): peso e obrigatoriedade por item.
    checklist: [
      { id: 'etiqueta', nome: 'Foto da etiqueta e sinal na CTO', peso: 2, obrigatorio: true },
      { id: 'sinal_casa', nome: 'Sinal óptico na casa do cliente', peso: 2, obrigatorio: true },
      { id: 'teste_conexao', nome: 'Teste de conexão (velocidade)', peso: 1.5, obrigatorio: true },
      { id: 'plano', nome: 'Plano configurado conforme contrato', peso: 1, obrigatorio: true },
      { id: 'padronizacao', nome: 'Padronização (equipamento fixado, cabo organizado)', peso: 1, obrigatorio: true },
      { id: 'cristal', nome: 'Cristal TV configurado (se contratado)', peso: 0.5, obrigatorio: false },
      { id: 'cto', nome: 'CTO / caixa de projeto identificada', peso: 1, obrigatorio: true },
    ],
    faixaAprovada: 95, faixaRessalva: 75,
    sinal: { min: -27, max: -8, idealMin: -24, idealMax: -15 }, // dBm na ONU (GPON)
    metas: { pontualidade: 85, sla: 85, completude: 95, conformidade: 90, retrabalho: 5, conclusao: 95 },
    pinPadrao: '1234',
  };

  const empty = () => ({ schema: SCHEMA, criadoEm: U.nowISO(), seq: { os: 0, au: 0, oc: 0 }, ordens: [], auditorias: [], ocorrencias: [], usuarios: [], log: [], config: structuredClone(DEFAULT_CONFIG) });

  const DB = { data: null, key: KEY };
  DB.empty = () => empty();

  DB.load = () => {
    try { const raw = localStorage.getItem(DB.key); if (raw) { DB.data = JSON.parse(raw); DB.migrate(); return; } } catch (e) { console.warn('Base local corrompida, recriando.', e); }
    DB.reset(true);
  };
  DB.migrate = () => {
    const c = DB.data.config = Object.assign(structuredClone(DEFAULT_CONFIG), DB.data.config || {});
    c.metas = Object.assign({}, DEFAULT_CONFIG.metas, c.metas); c.sinal = Object.assign({}, DEFAULT_CONFIG.sinal, c.sinal);
    DB.data.schema = SCHEMA;
  };
  // Grava no navegador (cache offline no modo servidor) e agenda o envio ao servidor, se houver.
  const gravarLocal = () => {
    try { localStorage.setItem(DB.key, JSON.stringify(DB.data)); }
    catch (e) { U.toast('Armazenamento do navegador cheio. Exporte um backup e remova fotos antigas.', 'err'); console.error(e); }
  };
  const persist = () => { gravarLocal(); if (AMC.Sync && AMC.Sync.ativo) AMC.Sync.agendar(); };
  DB.save = U.debounce(persist, 150);
  DB.flush = persist;
  DB.flushSemSync = gravarLocal;

  DB.reset = (comSeed = true) => {
    DB.data = empty();
    if (comSeed && window.AMC_SEED) DB.importSeed(window.AMC_SEED);
    DB.seedUsers();
    DB.log('sistema', 'Base inicializada' + (comSeed && window.AMC_SEED ? ' com dados de exemplo das planilhas' : ''));
    persist();
  };

  DB.nextId = (tipo) => { const s = DB.data.seq; s[tipo] = (s[tipo] || 0) + 1; const pre = { os: 'OS', au: 'AU', oc: 'OC' }[tipo]; return `${pre}-${String(s[tipo]).padStart(5, '0')}`; };

  DB.log = (acao, detalhe, ref) => {
    const u = AMC.Auth && AMC.Auth.user;
    DB.data.log.unshift({ em: U.nowISO(), por: u ? u.nome : 'Sistema', papel: u ? u.papel : 'sistema', acao, detalhe, ref: ref || null });
    if (DB.data.log.length > 3000) DB.data.log.length = 3000;
  };

  const statusFromSeed = (o) => {
    if (/conclu/i.test(o.statusOriginal || '')) return 'concluida';
    if (o.inicio && o.fim) return 'concluida';
    if (o.inicio) return 'execucao';
    return 'pendente';
  };

  // Converte linhas já normalizadas (seed ou importação) em registros do sistema.
  DB.addOrdem = (o, { origem = 'app', silent = false } = {}) => {
    const rec = Object.assign({
      id: DB.nextId('os'), origem, data: U.today(), cidade: '', clienteId: null, cliente: '', assunto: 'Não informado', tecnicos: [],
      agendado: null, inicio: null, fim: null, status: 'agendada', seguiuRota: null, sinalDbm: null, cto: null, obs: '', fotos: [], geo: null,
      revisao: null, criadoEm: U.nowISO(), historico: [],
    }, o);
    if (!o.status) rec.status = origem === 'app' ? 'agendada' : statusFromSeed(rec);
    delete rec.statusOriginal;
    rec.historico = rec.historico.length ? rec.historico : [{ em: U.nowISO(), por: AMC.Auth?.user?.nome || 'Importação', acao: origem === 'app' ? 'OS aberta' : `Importada (${origem})` }];
    DB.data.ordens.push(rec);
    if (!silent) { DB.log('os.criar', `${rec.id} · ${rec.assunto} · ${rec.cliente || 's/ cliente'}`, rec.id); DB.save(); }
    return rec;
  };
  DB.addAuditoria = (a, { origem = 'app', silent = false } = {}) => {
    const itens = Object.assign({}, a.itens);
    if (!('cto' in itens)) itens.cto = a.cto && !/SEM/.test(a.cto) ? 'C' : (a.cto ? 'NC' : null);
    const rec = Object.assign({ id: DB.nextId('au'), origem, empresa: '', tipo: 'Instalação de fibra óptica', clienteId: null, cliente: '', cidade: '', data: U.today(), cto: null, obs: '', revisao: { status: 'pendente', por: null, em: null, nota: '' }, criadoEm: U.nowISO() }, a, { itens });
    DB.data.auditorias.push(rec);
    if (!silent) { DB.log('auditoria.criar', `${rec.id} · ${rec.cliente}`, rec.id); DB.save(); }
    return rec;
  };
  DB.addOcorrencia = (o, { silent = false } = {}) => {
    const rec = Object.assign({ id: DB.nextId('oc'), data: U.today(), hora: U.nowHM(), cidade: '', tipo: 'Outros', severidade: 'media', status: 'aberta', osId: null, tecnico: '', descricao: '', responsavel: '', prazo: null, criadoEm: U.nowISO(), timeline: [] }, o);
    rec.timeline = rec.timeline.length ? rec.timeline : [{ em: U.nowISO(), por: AMC.Auth?.user?.nome || 'Sistema', txt: 'Ocorrência registrada' }];
    DB.data.ocorrencias.push(rec);
    if (!silent) { DB.log('ocorrencia.criar', `${rec.id} · ${rec.tipo}`, rec.id); DB.save(); }
    return rec;
  };
  DB.update = (col, id, patch, acao) => {
    const r = DB.data[col].find((x) => x.id === id); if (!r) return null;
    Object.assign(r, patch);
    if (acao) { if (r.historico) r.historico.push({ em: U.nowISO(), por: AMC.Auth?.user?.nome, acao }); DB.log(`${col}.editar`, `${id} · ${acao}`, id); }
    DB.save(); return r;
  };
  DB.remove = (col, id) => { const i = DB.data[col].findIndex((x) => x.id === id); if (i < 0) return; DB.data[col].splice(i, 1); DB.log(`${col}.excluir`, id, id); DB.save(); };
  DB.get = (col, id) => DB.data[col].find((x) => x.id === id);

  DB.importSeed = (seed) => {
    (seed.ordens || []).forEach((o) => DB.addOrdem(o, { origem: 'planilha', silent: true }));
    (seed.auditorias || []).forEach((a) => DB.addAuditoria(a, { origem: 'planilha', silent: true }));
    // Ocorrências de exemplo derivadas dos próprios dados (registros sem baixa).
    const semBaixa = DB.data.ordens.filter((o) => o.status === 'pendente' && o.cliente).slice(0, 4);
    semBaixa.forEach((o, i) => DB.addOcorrencia({ data: o.data, cidade: o.cidade, osId: o.id, tecnico: o.tecnicos.join(', '), tipo: ['Cliente ausente', 'OS sem baixa no sistema', 'Falta de material', 'Acesso negado ao imóvel'][i], severidade: ['media', 'alta', 'media', 'baixa'][i], status: i === 0 ? 'resolvida' : 'aberta', descricao: `Exemplo gerado a partir da ${o.id} (${o.assunto}) — sem baixa registrada na planilha.` }, { silent: true }));
  };

  DB.seedUsers = () => {
    const tecs = U.uniq(DB.data.ordens.flatMap((o) => o.tecnicos)).sort();
    const base = [
      { nome: 'Supervisor Técnico', papel: 'supervisor', cidades: [] },
      { nome: 'Gestor de Operações', papel: 'gestor', cidades: [] },
      ...['Beto', 'Jordan'].map((n) => ({ nome: n, papel: 'terceirizado', cidades: [] })),
      ...tecs.map((n) => ({ nome: n, papel: 'tecnico', cidades: U.uniq(DB.data.ordens.filter((o) => o.tecnicos.includes(n)).map((o) => o.cidade)) })),
    ];
    DB.data.usuarios = base.map((u) => Object.assign({ id: U.uid('u'), ativo: true, pin: null }, u));
  };

  DB.cat = (assunto) => DB.data.config.catalogo.find((c) => c.nome === assunto) || { nome: assunto, categoria: 'Outros', slaMin: 60, prioridade: 'normal' };
  DB.tecnicos = () => DB.data.usuarios.filter((u) => u.papel === 'tecnico' && u.ativo).map((u) => u.nome);
  DB.cidades = () => U.uniq([...DB.data.config.cidades, ...DB.data.ordens.map((o) => o.cidade), ...DB.data.auditorias.map((a) => a.cidade)]);
  DB.usage = () => (localStorage.getItem(DB.key) || '').length * 2;

  AMC.DB = DB;
  AMC.DEFAULT_CONFIG = DEFAULT_CONFIG;
})(window.AMC);
