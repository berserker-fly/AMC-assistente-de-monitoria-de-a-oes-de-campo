#!/usr/bin/env python3
"""Gera data/seed.js a partir das planilhas originais (instalações terceirizadas + controle de OS).

Uso:  python3 tools/gerar_seed.py <planilha_terceirizada_1.xlsx> [...] <controle_os.xlsx> --saida data/seed.js
      O nome do responsável terceirizado é deduzido do nome do arquivo ("... - BETO - 2026.xlsx").

Limpezas aplicadas (problemas encontrados nas planilhas reais):
  * blocos lado a lado (Instalação | Mudança de endereço) detectados pelo cabeçalho "ID";
  * linhas de totalização ("TOTAL 35 O.S", "QUANTIDADE"...) e cabeçalhos repetidos descartados;
  * datas digitadas como texto ("1O/03/2026", "19/082026") recuperadas;
  * código de CTO "02.13.08" que o Excel converteu em data (2008-08-05) restaurado para dd.mm.aa;
  * cidades com grafias diferentes (JAGAUAQUARA, Maracas, ". CRAVOLÂNDIA") unificadas;
  * "TIEGO E UELINTON", "CARLOS/VALDEMAR" separados em técnicos individuais;
  * nomes de clientes pseudonimizados (LGPD): primeiro nome + iniciais, ID mantido.
"""
import datetime as dt, difflib, json, re, sys, unicodedata, os
import openpyxl

def strip_acc(s):
    return ''.join(c for c in unicodedata.normalize('NFD', s) if unicodedata.category(c) != 'Mn')

def key(s):
    return re.sub(r'[^A-Z0-9 ]', ' ', strip_acc(str(s or '')).upper()).split()

CIDADES = {
    'JAGUAQUARA': 'Jaguaquara', 'JAGAUAQUARA': 'Jaguaquara', 'ITIRUCU': 'Itiruçu', 'LAJEDO': 'Lajedo do Tabocal',
    'MARACAS': 'Maracás', 'CRAVOLANDIA': 'Cravolândia', 'UBAIRA': 'Ubaíra', 'JIQUIRICA': 'Jiquiriçá',
    'MUTUIPE': 'Mutuípe', 'LAJE': 'Laje', 'SAO': 'São Miguel das Matas', 'ITAQUARA': 'Itaquara', 'SANTA': 'Santa Inês',
}
def cidade(v):
    k = key(v)
    if not k: return None
    if k[0] in CIDADES: return CIDADES[k[0]]
    perto = difflib.get_close_matches(k[0], CIDADES.keys(), n=1, cutoff=0.8)
    return CIDADES[perto[0]] if perto else None  # valor irreconhecível vira "cidade não informada"

ASSUNTOS = [  # (padrão normalizado, nome canônico)
    ('INSTALACAO DE FIBRA', 'Instalação de fibra óptica'), ('INSTALACAO DE CRISTAL', 'Instalação de Cristal TV'),
    ('SUPORTE AO CRISTAL', 'Suporte Cristal TV'), ('SEM CONEXAO', 'Sem conexão'), ('AVALIACAO', 'Avaliação técnica'),
    ('RETIRADA DE CONECTOR', 'Retirada de conector'), ('RETIRADA', 'Retirada de equipamento'),
    ('TROCA DE EQUIP', 'Troca de equipamento'), ('MUDANCA DE ENDERECO', 'Mudança de endereço'),
    ('VERIFICACAO', 'Viabilidade de instalação'), ('CORRECAO DE SINAL', 'Correção de sinal'),
    ('TITULARIDADE', 'Mudança de titularidade'), ('PADRONIZACAO', 'Padronização'), ('CABEAMENTO', 'Cabeamento'),
    ('REPASSE', 'Repasse de drop'), ('SENHA', 'Troca de senha'), ('REATIVA', 'Reativação'),
    ('COMODO', 'Mudança de cômodo'), ('REDE M', 'Rede mesh'), ('MIGRACAO', 'Migração de plano'),
]
def assunto(v):
    k = ' '.join(key(v))
    if not k: return 'Não informado'
    for p, n in ASSUNTOS:
        if p in k: return n
    return str(v).strip().capitalize()

def tecnicos(v):
    if not v: return []
    parts = re.split(r'\s+E\s+|/|,|;', strip_acc(str(v)).upper().strip())
    return [p.strip().title() for p in parts if p.strip()]

def mascara(nome):
    nome = re.sub(r'^[\s\-\.]*(\d+\s*-\s*)?[\s\-\.]*', '', str(nome or '')).strip(' .-')
    nome = re.sub(r'AGENDA$', '', nome).strip()
    ws = nome.split()
    if not ws: return ''
    ini = [w[0].upper() + '.' for w in ws[1:] if w.upper() not in ('DE', 'DA', 'DO', 'DOS', 'DAS', 'E')]
    return ' '.join([ws[0].capitalize()] + ini)

def data(v, ano_ref=2026):
    if isinstance(v, dt.datetime): d = v.date()
    elif isinstance(v, dt.date): d = v
    elif isinstance(v, str):
        s = v.strip().upper().replace('O', '0')
        m = re.match(r'(\d{1,2})/(\d{1,2})/?(\d{4})$', s) or re.match(r'(\d{1,2})/(\d{2})(\d{4})$', s)
        if not m: return None
        try: d = dt.date(int(m[3]), int(m[2]), int(m[1]))
        except ValueError: return None
    else: return None
    return d.isoformat()

def cto(v):
    if v is None: return None
    if isinstance(v, dt.datetime):  # Excel leu "05.08.08" como 05/08/2008
        return f'{v.day:02d}.{v.month:02d}.{v.year % 100:02d}'
    s = str(v).strip().upper()
    if s.startswith('SEM'): return 'SEM IDENTIFICAÇÃO'
    return s or None

def chk(v):
    """Item do checklist -> 'C' conforme, 'NC' não conforme, 'NA'/None não informado + observação."""
    if v is None: return None, None
    s = ' '.join(key(v))
    if s in ('SIM', 'S', 'OK'): return 'C', None
    if s in ('NAO', 'N'): return 'NC', None
    return 'NC', str(v).strip()

PADR_OBS = lambda o: o if o is None else o.capitalize()

def campo_bloco(header):
    m = {}
    for i, h in enumerate(header):
        k = ' '.join(key(h))
        if not k: continue
        if k == 'ID': m['id'] = i
        elif k == 'CIDADE': m['cidade'] = i
        elif k == 'CLIENTE': m['cliente'] = i
        elif k == 'DATA': m['data'] = i
        elif 'ETIQUETA' in k: m['etiqueta'] = i
        elif 'CASA' in k: m['sinal_casa'] = i
        elif 'CONEXAO' in k: m['teste_conexao'] = i
        elif k == 'PLANO': m['plano'] = i
        elif 'PADRONIZ' in k: m['padronizacao'] = i
        elif 'CRISTAL' in k: m['cristal'] = i
        elif k in ('CT', 'CTO') or 'CAIXA' in k or 'CTO' in k: m['cto'] = i
        elif 'OBSERVA' in k: m['obs'] = i
    return m

def ler_terceirizada(path, empresa):
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    out = []
    for ws in wb.worksheets:
        rows = [list(r) for r in ws.iter_rows(values_only=True)]
        hi = next((i for i, r in enumerate(rows[:6]) if r and any(' '.join(key(c)) == 'ID' for c in r)), None)
        if hi is None: continue
        header = rows[hi]
        ids = [i for i, c in enumerate(header) if ' '.join(key(c)) == 'ID']
        blocos = [(ids[0], ids[1] if len(ids) > 1 else len(header), 'Instalação de fibra óptica')]
        if len(ids) > 1: blocos.append((ids[1], len(header), 'Mudança de endereço'))
        for ini, fim, tipo in blocos:
            m = {k: v + ini for k, v in campo_bloco(header[ini:fim]).items()}
            for r in rows[hi + 1:]:
                r = r + [None] * (len(header) - len(r))
                g = lambda k: r[m[k]] if k in m else None
                cli, d, i = g('cliente'), data(g('data')), g('id')
                if not cli or ' '.join(key(cli)) == 'CLIENTE': continue
                if not isinstance(i, (int, float)) and not d: continue  # linhas de totalização
                if re.match(r'^\s*\d+\s+[A-Z]', str(cli)) and not d: continue
                itens, obs = {}, []
                for c in ('etiqueta', 'sinal_casa', 'teste_conexao', 'plano', 'padronizacao', 'cristal'):
                    if c not in m: continue
                    s, o = chk(g(c))
                    if c == 'cristal' and s == 'NC' and not o: s = 'NA'  # "NÃO" = cliente sem Cristal TV contratado
                    itens[c] = s
                    if o: obs.append(f'{c}: {o.capitalize()}')
                if g('obs'): obs.append(str(g('obs')).strip())
                cid_raw = re.match(r'^\s*(\d{4,6})', str(cli))
                cid = int(i) if isinstance(i, (int, float)) else (int(cid_raw[1]) if cid_raw else None)
                out.append({
                    'empresa': empresa, 'tipo': tipo, 'clienteId': cid, 'cliente': mascara(cli),
                    'cidade': cidade(g('cidade')), 'data': d, 'cto': cto(g('cto')), 'itens': itens,
                    'obs': '; '.join(obs) or None, 'aba': ws.title.strip(),
                })
    return out

def hhmm(v):
    if v is None: return None
    if isinstance(v, (dt.time, dt.datetime)): return f'{v.hour:02d}:{v.minute:02d}'
    if isinstance(v, float) and 0 <= v < 1:
        mm = round(v * 1440); return f'{mm // 60:02d}:{mm % 60:02d}'
    m = re.match(r'(\d{1,2})[:hH](\d{2})', str(v).strip())
    return f'{int(m[1]):02d}:{m[2]}' if m else None

def ler_os(path):
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    out = []
    for ws in wb.worksheets:
        rows = [list(r) for r in ws.iter_rows(values_only=True)]
        if not rows or len(rows[0]) < 10 or 'TECNICO' not in ' '.join(key(' '.join(str(c) for c in rows[0]))): continue
        nome_aba = cidade(ws.title.split('-')[0])
        for r in rows[1:]:
            r = r + [None] * (13 - len(r))
            if not any(r[2:6]): continue
            cli = str(r[2] or '').strip()
            mm = re.match(r'^(\d{3,6})\s*-?\s*(.*)$', cli)
            rota = ' '.join(key(r[12]))
            out.append({
                'cidade': cidade(r[0]) or nome_aba, 'data': data(r[1]),
                'clienteId': int(mm[1]) if mm else None, 'cliente': mascara(mm[2] if mm else cli) or None,
                'assunto': assunto(r[3]), 'tecnicos': tecnicos(r[4]), 'agendado': hhmm(r[5]),
                'inicio': hhmm(r[6]), 'fim': hhmm(r[7]),
                'statusOriginal': str(r[9]).strip() if r[9] else None,
                'seguiuRota': {'SIM': 'S', 'NAO': 'N', 'INCONCLUSIVO': 'I'}.get(rota),
            })
    return out

def main(a):
    saida = 'data/seed.js'
    if '--saida' in a:
        saida = a[a.index('--saida') + 1]; a = [x for x in a if x not in ('--saida', saida)]
    terc, oss = [], []
    for p in a:
        n = os.path.basename(p).upper()
        if 'TERCEIRIZ' in n:
            emp = re.search(r'TERCEIRIZADAS?_*-_*([A-Z]+)', n.replace(' ', '_'))
            terc += ler_terceirizada(p, (emp[1] if emp else 'Terceirizada').title())
        else:
            oss += ler_os(p)
    payload = {'geradoEm': dt.datetime.now().isoformat(timespec='seconds'), 'auditorias': terc, 'ordens': oss}
    with open(saida, 'w', encoding='utf-8') as f:
        f.write('/* Gerado por tools/gerar_seed.py — dados de exemplo pseudonimizados (LGPD). */\n')
        f.write('window.AMC_SEED = ' + json.dumps(payload, ensure_ascii=False, separators=(',', ':')) + ';\n')
    print(f'{len(terc)} auditorias, {len(oss)} OS -> {saida}')

if __name__ == '__main__':
    main(sys.argv[1:])
