'use strict';
/* Acesso pela internet (4G) sem custo, via Tailscale Funnel.
   O Tailscale (gratuito) cria um endereço HTTPS fixo, como https://escritorio.tail1234.ts.net,
   que leva até o servidor A.M.C deste computador. Os celulares NÃO precisam instalar nada.
   Este módulo só chama o programa "tailscale" já instalado; não depende do Electron. */
const { execFile, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

function acharTailscale() {
  const c = process.platform === 'win32'
    ? [path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Tailscale', 'tailscale.exe'), path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Tailscale', 'tailscale.exe')]
    : ['/usr/bin/tailscale', '/usr/local/bin/tailscale', '/opt/homebrew/bin/tailscale', '/Applications/Tailscale.app/Contents/MacOS/Tailscale'];
  if (process.env.AMC_TAILSCALE) c.unshift(process.env.AMC_TAILSCALE);
  return c.find((p) => { try { return fs.statSync(p).isFile(); } catch (_) { return false; } }) || null;
}

const rodar = (bin, args, ms = 20000) => new Promise((ok) => {
  execFile(bin, args, { timeout: ms, windowsHide: true }, (e, out, err) => ok({ ok: !e, out: String(out || ''), err: String(err || (e && e.message) || '') }));
});

/** { instalado, conectado, host, url, ativo, porta } */
async function estado() {
  const bin = acharTailscale();
  if (!bin) return { instalado: false };
  const st = await rodar(bin, ['status', '--json']);
  let s = {}; try { s = JSON.parse(st.out); } catch (_) { /* serviço parado */ }
  const conectado = s.BackendState === 'Running';
  const host = ((s.Self && s.Self.DNSName) || '').replace(/\.$/, '');
  let ativo = false, porta = null;
  if (conectado && host) {
    const f = await rodar(bin, ['funnel', 'status', '--json']);
    try {
      const j = JSON.parse(f.out || '{}');
      ativo = Object.entries(j.AllowFunnel || {}).some(([k, v]) => v && k.startsWith(host));
      const web = (j.Web || {})[`${host}:443`];
      const alvo = web && web.Handlers && web.Handlers['/'] && web.Handlers['/'].Proxy;
      const m = /:(\d+)\/?$/.exec(alvo || ''); if (m) porta = +m[1];
    } catch (_) { /* sem configuração */ }
  }
  return { instalado: true, conectado, host, url: host ? `https://${host}` : null, ativo, porta };
}

/** Liga o Funnel apontando para a porta local do A.M.C.
    Na primeira vez o Tailscale pede para autorizar o Funnel no site: abrimos o link (abrirLink) e esperamos. */
async function ligar(porta, abrirLink, ms = 5 * 60000) {
  const r = await ligarCom(['funnel', '--bg', '--yes', String(porta)], abrirLink, ms);
  // versões antigas do Tailscale não conhecem --yes
  if (!r.ok && /flag provided but not defined/i.test(r.erro || '')) return ligarCom(['funnel', '--bg', String(porta)], abrirLink, ms);
  return r;
}

function ligarCom(args, abrirLink, ms) {
  const bin = acharTailscale();
  if (!bin) return Promise.resolve({ ok: false, erro: 'Tailscale não está instalado.' });
  return new Promise((ok) => {
    const p = spawn(bin, args, { windowsHide: true });
    let saida = '', abriu = false;
    const ler = (b) => {
      saida += b.toString();
      const m = /https:\/\/login\.tailscale\.com\/\S+/.exec(saida);
      if (m && !abriu) { abriu = true; abrirLink(m[0]); }
    };
    p.stdout.on('data', ler); p.stderr.on('data', ler);
    const t = setTimeout(() => { p.kill(); ok({ ok: false, erro: 'Tempo esgotado esperando a autorização no site do Tailscale.' }); }, ms);
    p.on('error', (e) => { clearTimeout(t); ok({ ok: false, erro: e.message }); });
    p.on('close', (cod) => {
      clearTimeout(t);
      if (cod === 0) return ok({ ok: true });
      const negado = /access is denied|permission denied|must be run as|operator/i.test(saida);
      ok({ ok: false, erro: negado ? 'O Windows não deixou o A.M.C configurar o Tailscale. Feche o A.M.C, clique com o botão direito no ícone dele e escolha “Executar como administrador”, depois tente de novo.' : (saida.trim().split('\n').slice(-3).join(' ') || `código ${cod}`) });
    });
  });
}

async function desligar() {
  const bin = acharTailscale();
  if (!bin) return { ok: true };
  const r = await rodar(bin, ['funnel', '--https=443', 'off']);
  return { ok: r.ok, erro: r.err };
}

module.exports = { acharTailscale, estado, ligar, desligar };
