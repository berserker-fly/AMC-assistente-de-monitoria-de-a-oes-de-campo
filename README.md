# A.M.C — Assistente de Monitoramento de Campo

Sistema web para o **setor técnico de provedores de telecom (FTTH)**: registra ordens de serviço e ocorrências de campo e permite que o supervisor **acompanhe e audite** o trabalho dos técnicos próprios e das equipes terceirizadas.

Foi construído a partir das planilhas que a equipe já usa:

| Planilha original | Vira no A.M.C |
|---|---|
| *Controle de ordens de serviço agendadas* (uma aba por cidade) | **Ordens de serviço** com pontualidade, SLA, duração e retrabalho calculados automaticamente |
| *Base planilha instalações terceirizadas — Beto / Jordan* (uma aba por mês) | **Auditoria de qualidade** com checklist ponderado, nota de 0 a 100 e revisão do supervisor |
| Colunas "Cumpriu SLA", "Cumpriu horário de saída", "Seguiu rota" (quase sempre vazias) | Calculadas pelo sistema, sem preenchimento manual |
| Totais digitados no rodapé de cada aba | **Painel** com indicadores, metas e gráficos atualizados em tempo real |

## Como usar

Não precisa instalar nada nem montar build. Os dados ficam salvos no navegador (`localStorage`).

```bash
python3 -m http.server 8080
```

Depois abra `http://localhost:8080`. Também funciona publicado em qualquer hospedagem estática (GitHub Pages, Netlify, servidor interno).

**Acesso de demonstração:** escolha o usuário e use o PIN `1234`. Dá para trocar o PIN em *Configurações*.

| Perfil | O que vê |
|---|---|
| Gestor / Supervisor | Tudo: painel, alertas, OS, auditoria, desempenho, terceirizadas, importação, configurações e trilha de auditoria |
| Técnico de campo | **Minha agenda** (no celular): iniciar e finalizar a OS com horário, GPS, sinal óptico, CTO e fotos; registrar ocorrências; ver o próprio desempenho |
| Terceirizado | Registrar instalações e mudanças com o checklist de qualidade (substitui a planilha mensal) |

## Módulos

- **Painel:** OS, conclusão, pontualidade, SLA, tempo médio em campo, retrabalho, registros completos, conformidade das instalações e ocorrências, sempre comparados à meta. Gráficos de volume diário por categoria, assunto, cidade, distribuição de atraso, mapa de calor dia × hora, conformidade mensal por terceirizada e itens do checklist que mais falham. Filtros por período, cidade e técnico.
- **Ordens de serviço:** cadastro, edição, busca, filtros de exceção (atraso, SLA estourado, retrabalho, registro incompleto, aguardando revisão), exportação em CSV e Excel, histórico de cada OS e validação ou contestação pelo supervisor.
- **Minha agenda (modo campo):** tela pensada para o celular. Botões *A caminho → Iniciar → Finalizar* registram os horários reais. O GPS é capturado ao iniciar. Ao finalizar, o técnico informa o sinal em dBm (com alerta quando está fora da faixa), a CTO, a solução aplicada e as fotos. Instalação só é concluída com foto. Visita improdutiva gera reagendamento e ocorrência automaticamente.
- **Auditoria de qualidade:** checklist com peso por item. A nota define o resultado: *Aprovada* (≥ 95), *Com ressalva* (≥ 75) ou *Reprovada*. Para cada instalação o sistema mostra os atendimentos posteriores do cliente, o que revela retrabalho. Há validação em lote das 100% conformes, uma fila de revisão de OS com as exceções primeiro e o **sorteio de vistorias em campo**, que inclui sempre as reprovadas mais uma amostra das aprovadas e exporta o roteiro.
- **Ocorrências:** rompimento de fibra, CTO cheia, cliente ausente, falta de material, acidente etc. Cada uma tem severidade com prazo (crítica 4 h, alta 24 h, média 48 h, baixa 72 h), responsável, linha do tempo e vínculo com a OS.
- **Central de alertas:** OS sem baixa, atraso maior que 1 h, execução acima de 2× o SLA, retrabalho em garantia, sinal fora da faixa, instalação reprovada, agendamento vencido, ocorrência com prazo vencido e problemas de qualidade dos dados.
- **Desempenho técnico:** ranking pelo índice 0–100 (pontualidade 30%, SLA 30%, registro completo 20%, ausência de retrabalho 20%), com scorecard individual. Técnicos com menos de 5 OS no período aparecem marcados como *amostra pequena* e ficam fora do ranking.
- **Terceirizadas:** comparativo de volume, conformidade por item, CTO não identificada e retrabalho pós-instalação atribuído a cada empresa.
- **Importar / Exportar:** importa os `.xlsx` atuais (os dois layouts são reconhecidos sozinhos, com prévia e sem duplicar registros). Também faz backup e restauração em JSON e exporta tudo para Excel.
- **Configurações:** SLA por tipo de serviço, tolerância de pontualidade, janela de garantia, assuntos que contam como retrabalho, pesos do checklist, faixas de aprovação, faixa de sinal óptico, metas, usuários e cidades.
- **Trilha de auditoria:** registro de quem fez o quê e quando (login, criação, edição, revisões e importações).

## Melhorias em relação às planilhas

Problemas encontrados nos dados reais e como o sistema trata cada um:

1. **Código de CTO convertido em data pelo Excel:** `05.08.08` virava 05/08/2008. O valor original é restaurado no formato `dd.mm.aa`, e o formulário valida o formato `00.00.00`.
2. **Datas digitadas como texto** (`1O/03/2026` com a letra O, `19/082026`) são recuperadas. Datas impossíveis (2024, 2027 numa planilha de 2026) viram alerta de qualidade de dados.
3. **Cidades escritas de várias formas** (`JAGAUAQUARA`, `Maracas`, `. CRAVOLÂNDIA`) são unificadas por um dicionário com busca aproximada.
4. **Equipes em um único campo** (`TIEGO E UELINTON`, `CARLOS/VALDEMAR`) são separadas por técnico, para que cada um seja medido.
5. **Linhas de total e cabeçalhos repetidos** no meio das abas são descartados na importação. Os totais passam a ser calculados.
6. **Padronização em texto livre** ("equipamento no móvel", "no rack") vira *não conforme* com o texto preservado na observação.
7. **Célula vazia no checklist** passa a contar como *sem evidência*, e não como aprovada.
8. **"Cristal TV = NÃO"** é tratado como *não se aplica* (cliente sem o serviço contratado), não como falha do técnico.
9. **SLA, pontualidade e rota**, que eram preenchidos à mão e ficavam quase sempre vazios, agora são calculados.
10. **Retrabalho:** reparo (sem conexão, avaliação, troca de equipamento, correção de sinal, suporte Cristal TV) para o mesmo cliente até 30 dias depois de uma instalação, mudança ou outro reparo. Esse cruzamento entre as planilhas não era possível antes.
11. **LGPD:** os nomes de clientes são pseudonimizados (primeiro nome + iniciais) e o ID do cliente é mantido. Na importação é possível desativar essa opção.

## Estrutura

```
index.html            shell da aplicação
css/app.css           tema escuro/claro e layout responsivo
js/core/utils.js      formatação pt-BR, modal, tabela, exportação
js/core/store.js      persistência, catálogo de serviços, configuração padrão, trilha
js/core/metrics.js    cálculo de SLA/pontualidade/retrabalho, índice do técnico, alertas
js/core/charts.js     gráficos (ECharts) com paleta acessível a daltônicos
js/core/importer.js   leitura dos .xlsx da equipe (SheetJS)
js/app.js             login por perfil, rotas, filtros globais
js/views/*.js         telas
data/seed.js          dados de exemplo gerados das planilhas
tools/gerar_seed.py   regenera data/seed.js a partir das planilhas
vendor/               ECharts 5.5.1 e SheetJS 0.18.5 locais (funciona sem internet em campo)
```

Para regenerar os dados de exemplo com planilhas novas:

```bash
pip install openpyxl
python3 tools/gerar_seed.py "BASE ... - BETO - 2026.xlsx" "BASE ... - Jordan - 2026.xlsx" "Controle de ordem de serviços agendadas.xlsx" --saida data/seed.js
```

## Limitações e próximos passos

- **Armazenamento local:** cada navegador tem a sua própria base. Para que técnicos e supervisor compartilhem os dados em tempo real, o próximo passo é um backend (por exemplo Supabase ou PostgreSQL com API REST). A camada `AMC.DB` já concentra todas as leituras e escritas, então a troca fica isolada nela.
- **Autenticação:** o login por PIN serve para demonstração e separação de perfis. Não é segurança de verdade. Em produção use autenticação no servidor.
- **SheetJS 0.18.5** é a última versão publicada no npm e tem um aviso de *prototype pollution* ao ler arquivos manipulados de propósito (CVE-2023-30533). Aqui ela só lê planilhas da própria equipe, dentro do navegador. Para produção, atualize para a versão 0.20+ distribuída em cdn.sheetjs.com.
- **Fotos** são comprimidas (640 px) para caber no `localStorage`, que tem cerca de 5 MB. Com backend, devem ir para armazenamento de objetos.
- **Integrações sugeridas:** ERP/sistema de OS do provedor (IXC, SGP, MK-Auth etc.) via API, leitura de sinal direto da OLT e rotas por GPS.
