/* Importação de planilhas (.xlsx/.xls/.csv) nos dois layouts usados pela equipe:
   1) "Base planilha instalações terceirizadas" — blocos Instalação | Mudança de endereço, 1 aba por mês;
   2) "Controle de ordens de serviço agendadas" — 1 aba por cidade, colunas Data/Cliente/Assunto/Técnico...
   Mesma lógica de limpeza de tools/gerar_seed.py (datas digitadas, CTO convertida em data, cidades, equipes). */
(function (AMC) {
  'use strict';
  const U = AMC.U;
  const I = {};
  const words = (s) => U.norm(s).replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  const key = (s) => words(s).join(' ');

  const CIDADES = { JAGUAQUARA: 'Jaguaquara', ITIRUCU: 'Itiruçu', LAJEDO: 'Lajedo do Tabocal', MARACAS: 'Maracás', CRAVOLANDIA: 'Cravolândia', UBAIRA: 'Ubaíra', JIQUIRICA: 'Jiquiriçá', MUTUIPE: 'Mutuípe', LAJE: 'Laje', SAO: 'São Miguel das Matas', ITAQUARA: 'Itaquara', SANTA: 'Santa Inês' };
  const lev = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
  I.cidade = (v) => {
    const w = words(v)[0]; if (!w) return null;
    if (CIDADES[w]) return CIDADES[w];
    const cfg = (AMC.DB.data?.config.cidades || []).find((c) => U.norm(c).split(' ')[0] === w); if (cfg) return cfg;
    let best = null, bd = 9; Object.keys(CIDADES).forEach((k) => { const d = lev(w, k); if (d < bd) { bd = d; best = k; } });
    return bd <= Math.max(1, Math.floor(best.length * 0.2)) ? CIDADES[best] : null;
  };
  const ASSUNTOS = [['INSTALACAO DE FIBRA', 'Instalação de fibra óptica'], ['INSTALACAO DE CRISTAL', 'Instalação de Cristal TV'], ['SUPORTE AO CRISTAL', 'Suporte Cristal TV'], ['SEM CONEXAO', 'Sem conexão'], ['AVALIACAO', 'Avaliação técnica'], ['RETIRADA DE CONECTOR', 'Retirada de conector'], ['RETIRADA', 'Retirada de equipamento'], ['TROCA DE EQUIP', 'Troca de equipamento'], ['MUDANCA DE ENDERECO', 'Mudança de endereço'], ['VERIFICACAO', 'Viabilidade de instalação'], ['CORRECAO DE SINAL', 'Correção de sinal'], ['TITULARIDADE', 'Mudança de titularidade'], ['PADRONIZACAO', 'Padronização'], ['CABEAMENTO', 'Cabeamento'], ['REPASSE', 'Repasse de drop'], ['SENHA', 'Troca de senha'], ['REATIVA', 'Reativação'], ['COMODO', 'Mudança de cômodo'], ['REDE M', 'Rede mesh'], ['MIGRACAO', 'Migração de plano']];
  I.assunto = (v) => { const k = key(v); if (!k) return 'Não informado'; const f = ASSUNTOS.find(([p]) => k.includes(p)); return f ? f[1] : String(v).trim().replace(/^./, (c) => c.toUpperCase()); };
  I.tecnicos = (v) => (v ? U.norm(v).split(/\s+E\s+|\/|,|;/).map((x) => x.trim()).filter(Boolean).map((x) => x.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase())) : []);
  I.mascara = (nome, mascarar = true) => {
    let n = String(nome || '').replace(/^[\s\-.]*(\d+\s*-\s*)?[\s\-.]*/, '').replace(/AGENDA$/i, '').trim().replace(/[\s.\-]+$/, '');
    if (!mascarar) return n;
    const ws = n.split(/\s+/).filter(Boolean); if (!ws.length) return '';
    return [ws[0][0].toUpperCase() + ws[0].slice(1).toLowerCase(), ...ws.slice(1).filter((w) => !['DE', 'DA', 'DO', 'DOS', 'DAS', 'E'].includes(w.toUpperCase())).map((w) => `${w[0].toUpperCase()}.`)].join(' ');
  };
  const pad = (n) => String(n).padStart(2, '0');
  I.data = (v) => {
    if (v instanceof Date && !isNaN(v)) return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
    if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 864e5)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; }
    if (typeof v !== 'string') return null;
    const s = v.trim().toUpperCase().replace(/O/g, '0');
    const m = /^(\d{1,2})\/(\d{1,2})\/?(\d{4})$/.exec(s) || /^(\d{1,2})\/(\d{2})(\d{4})$/.exec(s);
    if (!m) return null; const d = new Date(+m[3], +m[2] - 1, +m[1]);
    return d.getDate() === +m[1] ? `${m[3]}-${pad(m[2])}-${pad(m[1])}` : null;
  };
  I.cto = (v) => {
    if (v === null || v === undefined || v === '') return null;
    if (v instanceof Date) return `${pad(v.getDate())}.${pad(v.getMonth() + 1)}.${pad(v.getFullYear() % 100)}`; // Excel converteu "05.08.08" em data
    const s = String(v).trim().toUpperCase(); return s.startsWith('SEM') ? 'SEM IDENTIFICAÇÃO' : s || null;
  };
  I.hhmm = (v) => {
    if (v === null || v === undefined || v === '') return null;
    if (v instanceof Date) return `${pad(v.getHours())}:${pad(v.getMinutes())}`;
    if (typeof v === 'number' && v >= 0 && v < 1) { const mm = Math.round(v * 1440); return `${pad(Math.floor(mm / 60))}:${pad(mm % 60)}`; }
    const m = /(\d{1,2})[:hH](\d{2})/.exec(String(v)); return m ? `${pad(m[1])}:${m[2]}` : null;
  };
  const chk = (v) => { if (v === null || v === undefined || v === '') return [null, null]; const s = key(v); if (['SIM', 'S', 'OK'].includes(s)) return ['C', null]; if (['NAO', 'N'].includes(s)) return ['NC', null]; return ['NC', String(v).trim()]; };
  const campo = (h) => {
    const k = key(h); if (!k) return null;
    if (k === 'ID') return 'id'; if (k === 'CIDADE') return 'cidade'; if (k === 'CLIENTE') return 'cliente'; if (k === 'DATA') return 'data';
    if (k.includes('ETIQUETA')) return 'etiqueta'; if (k.includes('CASA')) return 'sinal_casa'; if (k.includes('CONEXAO')) return 'teste_conexao';
    if (k === 'PLANO') return 'plano'; if (k.includes('PADRONIZ')) return 'padronizacao'; if (k.includes('CRISTAL')) return 'cristal';
    if (k === 'CT' || k.includes('CTO') || k.includes('CAIXA')) return 'cto'; if (k.includes('OBSERVA')) return 'obs'; return null;
  };

  I.detect = (rows) => {
    const head = rows.slice(0, 6).map((r) => (r || []).map(key).join('|')).join('||');
    if (head.includes('TECNICO') && head.includes('ASSUNTO')) return 'os';
    if (head.includes('CLIENTE') && (head.includes('PADRONIZ') || head.includes('ETIQUETA'))) return 'terceirizada';
    return null;
  };

  I.parseTerceirizada = (rows, empresa, aba, mascarar) => {
    const out = []; const hi = rows.slice(0, 6).findIndex((r) => (r || []).some((c) => key(c) === 'ID')); if (hi < 0) return out;
    const header = rows[hi]; const ids = header.map((c, i) => (key(c) === 'ID' ? i : -1)).filter((i) => i >= 0);
    const blocos = [[ids[0], ids[1] ?? header.length, 'Instalação de fibra óptica']]; if (ids.length > 1) blocos.push([ids[1], header.length, 'Mudança de endereço']);
    blocos.forEach(([ini, fim, tipo]) => {
      const m = {}; for (let i = ini; i < fim; i++) { const c = campo(header[i]); if (c && !(c in m)) m[c] = i; }
      rows.slice(hi + 1).forEach((r) => {
        r = r || []; const g = (k) => (k in m ? r[m[k]] : null);
        const cli = g('cliente'), d = I.data(g('data')), id = g('id');
        if (!cli || key(cli) === 'CLIENTE') return;
        if (typeof id !== 'number' && !d) return; // linhas de totalização
        const itens = {}, obs = [];
        ['etiqueta', 'sinal_casa', 'teste_conexao', 'plano', 'padronizacao', 'cristal'].forEach((c) => { if (!(c in m)) return; let [s, o] = chk(g(c)); if (c === 'cristal' && s === 'NC' && !o) s = 'NA'; /* "NÃO" = sem Cristal TV contratado */ itens[c] = s; if (o) obs.push(`${c}: ${o}`); });
        if (g('obs')) obs.push(String(g('obs')).trim());
        const cidRaw = /^\s*(\d{4,6})/.exec(String(cli));
        out.push({ empresa, tipo, clienteId: typeof id === 'number' ? Math.trunc(id) : cidRaw ? +cidRaw[1] : null, cliente: I.mascara(cli, mascarar), cidade: I.cidade(g('cidade')), data: d, cto: I.cto(g('cto')), itens, obs: obs.join('; ') || null, aba });
      });
    });
    return out;
  };

  I.parseOS = (rows, aba, mascarar) => {
    const cidAba = I.cidade(aba.split('-')[0]);
    return rows.slice(1).filter((r) => r && r.slice(2, 6).some((v) => v !== null && v !== undefined && v !== '')).map((r) => {
      const cli = String(r[2] || '').trim(); const mm = /^(\d{3,6})\s*-?\s*(.*)$/.exec(cli); const rota = key(r[12]);
      return { cidade: I.cidade(r[0]) || cidAba, data: I.data(r[1]), clienteId: mm ? +mm[1] : null, cliente: I.mascara(mm ? mm[2] : cli, mascarar) || null, assunto: I.assunto(r[3]), tecnicos: I.tecnicos(r[4]), agendado: I.hhmm(r[5]), inicio: I.hhmm(r[6]), fim: I.hhmm(r[7]), statusOriginal: r[9] ? String(r[9]).trim() : null, seguiuRota: { SIM: 'S', NAO: 'N', INCONCLUSIVO: 'I' }[rota] || null };
    });
  };

  // Lê arquivo e devolve prévia {ordens, auditorias, abas:[{nome,tipo,n}]}.
  I.readFile = async (file, { empresa, mascarar = true } = {}) => {
    if (!window.XLSX) throw new Error('Biblioteca XLSX não carregada.');
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array', cellDates: true });
    const emp = empresa || (/TERCEIRIZADAS?[\s_-]*-[\s_]*([A-Za-zÀ-ú]+)/i.exec(file.name.replace(/_/g, ' ')) || [])[1] || 'Terceirizada';
    const res = { ordens: [], auditorias: [], abas: [], empresa: emp.charAt(0).toUpperCase() + emp.slice(1).toLowerCase() };
    wb.SheetNames.forEach((nome) => {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, raw: true, defval: null });
      const tipo = I.detect(rows);
      if (tipo === 'os') { const x = I.parseOS(rows, nome, mascarar); res.ordens.push(...x); res.abas.push({ nome, tipo: 'Ordens de serviço', n: x.length }); }
      else if (tipo === 'terceirizada') { const x = I.parseTerceirizada(rows, res.empresa, nome.trim(), mascarar); res.auditorias.push(...x); res.abas.push({ nome, tipo: 'Instalações terceirizadas', n: x.length }); }
      else res.abas.push({ nome, tipo: 'Ignorada (layout não reconhecido)', n: 0 });
    });
    return res;
  };

  // Chaves de deduplicação: evita duplicar ao reimportar a mesma planilha.
  I.keyOS = (o) => [o.clienteId || o.cliente, o.data, o.assunto, o.agendado || o.inicio || ''].join('|');
  I.keyAU = (a) => [a.empresa, a.tipo, a.clienteId || a.cliente, a.data].join('|');
  I.commit = (prev) => {
    const DB = AMC.DB; const ko = new Set(DB.data.ordens.map(I.keyOS)); const ka = new Set(DB.data.auditorias.map(I.keyAU));
    let no = 0, na = 0, dup = 0;
    prev.ordens.forEach((o) => { const k = I.keyOS(o); if (ko.has(k)) { dup++; return; } ko.add(k); DB.addOrdem(o, { origem: 'importação', silent: true }); no++; });
    prev.auditorias.forEach((a) => { const k = I.keyAU(a); if (ka.has(k)) { dup++; return; } ka.add(k); DB.addAuditoria(a, { origem: 'importação', silent: true }); na++; });
    // novos técnicos viram usuários
    const known = new Set(DB.data.usuarios.map((u) => U.norm(u.nome)));
    U.uniq(prev.ordens.flatMap((o) => o.tecnicos)).forEach((t) => { if (!known.has(U.norm(t))) DB.data.usuarios.push({ id: U.uid('u'), nome: t, papel: 'tecnico', ativo: true, cidades: [], pin: null }); });
    DB.log('importacao', `${no} OS e ${na} auditorias importadas (${dup} duplicadas ignoradas)`);
    DB.flush();
    return { no, na, dup };
  };

  AMC.Importer = I;
})(window.AMC);
