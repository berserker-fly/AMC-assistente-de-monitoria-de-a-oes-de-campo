'use strict';
/* Monta a base de exemplo no servidor executando o MESMO código do aplicativo (js/core/utils.js +
   store.js) num contexto isolado. Assim as regras de importação (status, CTO, usuários, ocorrências
   de exemplo) existem num lugar só e o servidor não diverge do app. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function baseDeExemplo(raizApp, comDados = true) {
  const mem = {};
  const window = {};
  const ctx = vm.createContext({
    window, console, structuredClone, Intl, Date, Math, JSON, setTimeout, clearTimeout,
    localStorage: { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    document: { querySelector: () => null, querySelectorAll: () => [], createElement: () => ({}) },
  });
  ctx.window = ctx; // os scripts usam window.AMC e window.AMC_SEED
  const carregar = (rel) => vm.runInContext(fs.readFileSync(path.join(raizApp, rel), 'utf8'), ctx, { filename: rel });
  if (comDados) carregar('data/seed.js');
  carregar('js/core/utils.js');
  carregar('js/core/store.js');
  ctx.AMC.DB.reset(comDados);
  return JSON.parse(JSON.stringify(ctx.AMC.DB.data));
}

module.exports = { baseDeExemplo };
