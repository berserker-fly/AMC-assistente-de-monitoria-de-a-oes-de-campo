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

Há três formas de rodar. As três usam o mesmo aplicativo.

| Forma | Para quem | Dados |
|---|---|---|
| **Instalador Windows** (`AMC-Instalador-1.1.0.exe`) | Escritório: um computador vira o servidor da equipe | Banco SQLite em `%APPDATA%\A.M.C\dados`, compartilhado por todos os aparelhos |
| **Servidor na nuvem** (Docker) | Técnicos no 4G, várias cidades | Banco SQLite no volume `/dados`, com HTTPS |
| **Só o navegador** (arquivos estáticos) | Demonstração ou uso individual | `localStorage` de cada aparelho |

### 1. Instalador Windows (servidor no escritório)

**Jeito mais fácil:** dê dois cliques em `Instalar-AMC.exe`. Ele instala e abre o A.M.C sozinho, sem perguntas e sem senha de administrador. Na primeira vez, se o Windows perguntar sobre o Firewall, clique em *Permitir acesso* para os celulares conseguirem se conectar.

O instalador completo (`AMC-Instalador-1.1.0.exe`) é para o técnico de TI. Ele oferece as opções abaixo.

Execute `AMC-Instalador-1.1.0.exe`. Ele pede permissão de administrador e permite:

- escolher a pasta;
- criar atalhos no Menu Iniciar e na Área de Trabalho;
- liberar as portas 8787–8797 no Firewall, só para redes privadas e de domínio;
- iniciar o A.M.C junto com o Windows (opcional).

Ao abrir pela primeira vez, o programa pergunta se deve carregar os dados de exemplo das planilhas.

- O A.M.C continua rodando na **bandeja do sistema**, ao lado do relógio, quando a janela é fechada. Assim os celulares continuam conectados.
- **Primeiro acesso:** usuário **Administrador**, PIN **1234**. Troque o PIN em *Configurações*.
- **Celulares:** em *Importar / Exportar → Servidor* aparecem o endereço na rede (ex.: `http://192.168.0.10:8787`) e um QR code. O técnico lê o QR code no mesmo Wi-Fi e usa *Adicionar à tela inicial*.
- **Backups:** são automáticos, um por dia, e os últimos 14 ficam em `%APPDATA%\A.M.C\dados\backups`. Também dá para baixar o arquivo `.sqlite` pela tela do servidor.
- **Desinstalar:** o banco de dados é mantido, a menos que você marque *Apagar também o banco de dados*.

Para gerar o instalador:

```bash
npm ci
npm run dist:win          # no Windows (electron-builder + NSIS)
npm run dist:win:linux    # no Linux/macOS, sem Wine (makensis + build/amc.nsi)
npm run dist:linux        # AppImage e .deb
```

O workflow `.github/workflows/release.yml` gera os instaladores de Windows, Linux e macOS a cada tag `v*` ou pelo botão *Run workflow*.

### Acesso pela internet (4G) de graça, com o computador do escritório

Para os técnicos usarem pelo 4G sem pagar servidor, o A.M.C usa o **Tailscale Funnel** (gratuito). Ele cria um endereço HTTPS fixo, como `https://escritorio.tail1234.ts.net`, que leva até o computador do escritório. Os celulares **não** instalam nada.

1. No computador do escritório, troque o PIN do Administrador (*Configurações → Usuários*).
2. Clique no ícone do A.M.C ao lado do relógio e escolha **Acesso pela internet (4G)…**.
3. Siga as janelas: baixar e instalar o Tailscale, entrar com uma conta Google, Microsoft ou GitHub, e clicar em **Enable** na página que abrir.
4. O endereço da internet aparece com um QR code em *Importar / Exportar*. Os técnicos leem o QR code e instalam o app.

O computador do escritório precisa ficar ligado e com internet. Com o HTTPS, o GPS e o uso sem sinal funcionam no celular.

### 2. Servidor na nuvem (técnicos pelo 4G)

O navegador do celular só libera **GPS, câmera e instalação como app** em endereço **HTTPS**. Por isso, para uso em campo, o recomendado é um servidor na nuvem (uma VPS de 1 GB basta):

```bash
AMC_DOMINIO=amc.suaempresa.com.br docker compose up -d
```

O Caddy obtém o certificado HTTPS automaticamente. Antes, aponte o domínio para o IP da VPS e libere as portas 80 e 443.

Sem Docker, também funciona assim:

```bash
npm ci --omit=dev
PORT=8787 AMC_DATA_DIR=/var/lib/amc node server/server.js
```

Coloque esse servidor atrás de um proxy com HTTPS. `AMC_EXEMPLO=1` carrega os dados de exemplo na primeira execução.

### 3. Só o navegador

```bash
python3 -m http.server 8080
```

Abra `http://localhost:8080`. Sem o servidor, o A.M.C detecta o modo local e cada navegador guarda a sua própria base.

### Como funciona o tempo real e o modo offline

- Toda alteração vai para o servidor em menos de 1 segundo. Os outros aparelhos recebem na hora, por *Server-Sent Events*. O indicador no menu lateral mostra *Sincronizado*, *Enviando* ou *Sem conexão · N pendentes*.
- **Sem sinal no campo:** o técnico continua trabalhando. As alterações ficam guardadas no celular, inclusive se ele fechar o app, e são enviadas quando a conexão volta. Para abrir o app sem internet, ele precisa estar instalado por HTTPS (PWA).
- **Conflitos:** se duas pessoas editarem a mesma OS ao mesmo tempo, vale a versão gravada primeiro no servidor, e quem perdeu é avisado. Números de OS criados offline em dois aparelhos são renumerados pelo servidor, sem sobrescrever nada.
- **Segurança:**
  - os PINs ficam guardados com hash scrypt;
  - as sessões usam token, e só o hash do token fica no banco;
  - depois de 5 PINs errados, o login fica bloqueado por 5 minutos;
  - as permissões são checadas **no servidor**: o técnico só altera as próprias OS e não valida a si mesmo, o terceirizado só altera os registros da própria empresa, e só o supervisor exclui registros e muda configurações;
  - tentativas negadas ficam registradas na trilha de auditoria.

**Acesso de demonstração** (com os dados de exemplo): escolha o usuário e use o PIN `1234`. Para trocar o PIN, vá em *Configurações*.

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
js/core/sync.js       sincronização com o servidor (offline-first, tempo real)
server/               servidor Node + SQLite (sql.js), API, permissões, backups, testes
desktop/main.js       aplicativo Windows/Linux/macOS (Electron) com o servidor embutido
build/                ícones, roteiro NSIS do instalador, licença
sw.js, manifest       PWA: instalar no celular e abrir sem internet
Dockerfile, docker-compose.yml, deploy/Caddyfile   implantação na nuvem com HTTPS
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

- **Rede local sem HTTPS:** pelo endereço `http://192.168…` o celular sincroniza normalmente, mas o navegador bloqueia o GPS e a instalação offline. Para o trabalho em campo, use o servidor na nuvem com HTTPS.
- **Instalador gerado no Linux** (`dist:win:linux`): o `A.M.C.exe` fica com o ícone padrão do Electron, porque trocar o ícone exige Wine. O instalador, os atalhos e o Painel de Controle usam o ícone do A.M.C. O build pelo GitHub Actions no Windows não tem essa limitação.
- **Assinatura de código:** o instalador não é assinado. O Windows SmartScreen pode mostrar o aviso *Editor desconhecido*, e para continuar é preciso clicar em *Mais informações → Executar assim mesmo*. Para distribuir em larga escala, assine com um certificado de code signing.
- **SheetJS 0.18.5** é a última versão publicada no npm e tem um aviso de *prototype pollution* ao ler arquivos manipulados de propósito (CVE-2023-30533). Aqui ela só lê planilhas da própria equipe, dentro do navegador. Para produção, atualize para a versão 0.20+ distribuída em cdn.sheetjs.com.
- **Fotos** são comprimidas (640 px) e ficam dentro do registro. Para volumes grandes, mova as fotos para um armazenamento de objetos (S3/MinIO).
- **Integrações sugeridas:** ERP/sistema de OS do provedor (IXC, SGP, MK-Auth etc.) via API, leitura de sinal direto da OLT e rotas por GPS.
