/* Utilitários compartilhados: DOM, formatação, datas, UI (toast/modal/tabela), exportação. */
window.AMC = window.AMC || {};
(function (AMC) {
  'use strict';
  const U = {};

  U.$ = (s, r = document) => r.querySelector(s);
  U.$$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  U.esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  U.uid = (p = 'id') => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  U.norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();
  U.initials = (n) => String(n || '?').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  U.debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  U.groupBy = (arr, fn) => arr.reduce((m, x) => { const k = fn(x); (m[k] = m[k] || []).push(x); return m; }, {});
  U.countBy = (arr, fn) => arr.reduce((m, x) => { const k = fn(x); m[k] = (m[k] || 0) + 1; return m; }, {});
  U.sum = (arr, fn = (x) => x) => arr.reduce((s, x) => s + (Number(fn(x)) || 0), 0);
  U.avg = (arr) => (arr.length ? U.sum(arr) / arr.length : null);
  U.median = (arr) => { if (!arr.length) return null; const s = [...arr].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  U.pct = (a, b) => (b ? (a / b) * 100 : null);
  U.uniq = (arr) => [...new Set(arr.filter((x) => x !== null && x !== undefined && x !== ''))];

  // ── Formatação pt-BR ──
  const nf = new Intl.NumberFormat('pt-BR');
  U.n = (v, d = 0) => (v === null || v === undefined || isNaN(v) ? '—' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }));
  U.int = (v) => (v === null || v === undefined ? '—' : nf.format(Math.round(v)));
  U.p = (v, d = 1) => (v === null || v === undefined || isNaN(v) ? '—' : `${U.n(v, d)}%`);
  U.dur = (min) => { if (min === null || min === undefined || isNaN(min)) return '—'; const m = Math.round(min); const h = Math.floor(Math.abs(m) / 60); const r = Math.abs(m) % 60; return `${m < 0 ? '-' : ''}${h ? `${h}h` : ''}${String(r).padStart(h ? 2 : 1, '0')}${h ? '' : 'min'}`; };

  // ── Datas (ISO yyyy-mm-dd, horário hh:mm) ──
  U.today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  U.nowHM = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  U.nowISO = () => new Date().toISOString();
  U.fd = (iso) => { if (!iso) return '—'; const [y, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
  U.fdt = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
  U.hm2min = (hm) => { if (!hm) return null; const m = /^(\d{1,2}):(\d{2})/.exec(hm); return m ? +m[1] * 60 + +m[2] : null; };
  U.dayDiff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  U.addDays = (iso, n) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  U.MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  U.fmes = (ym) => { if (!ym) return '—'; const [y, m] = ym.split('-'); return `${U.MESES[+m - 1]}/${y.slice(2)}`; };
  U.weekday = (iso) => ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][new Date(`${iso}T12:00:00`).getDay()];

  // ── Pílulas de status (ícone + rótulo; cor nunca sozinha) ──
  U.pill = (txt, tone = '', title = '') => `<span class="pill ${tone}" ${title ? `title="${U.esc(title)}"` : ''}>${tone ? '<i class="d"></i>' : ''}${U.esc(txt)}</span>`;
  U.scoreBar = (v, meta = 95) => {
    if (v === null || v === undefined) return '<span class="dim">—</span>';
    const c = v >= meta ? 'var(--good)' : v >= meta - 20 ? 'var(--warn)' : 'var(--crit)';
    return `<span class="score"><span class="track"><i style="width:${Math.max(2, Math.min(100, v))}%;background:${c}"></i></span><b class="num">${U.n(v, 0)}</b></span>`;
  };

  // ── Toast ──
  U.toast = (msg, kind = '') => {
    let box = U.$('.toasts');
    if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('role', 'status'); document.body.appendChild(box); }
    const t = document.createElement('div'); t.className = `toast ${kind}`; t.textContent = msg; box.appendChild(t);
    setTimeout(() => t.remove(), 3800);
  };

  // ── Modal: retorna {el, close}. body pode ser string HTML. ──
  U.modal = ({ title, body, footer = '', wide = false, onClose }) => {
    const ov = document.createElement('div'); ov.className = 'overlay';
    ov.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${U.esc(title)}">
      <div class="modal-h"><h3>${U.esc(title)}</h3><button class="btn btn-sm btn-ghost" data-x aria-label="Fechar">✕</button></div>
      <div class="modal-b">${body}</div>${footer ? `<div class="modal-f">${footer}</div>` : ''}</div>`;
    const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); onClose && onClose(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
    ov.querySelector('[data-x]').onclick = close;
    U.$$('[data-close]', ov).forEach((b) => (b.onclick = close));
    document.addEventListener('keydown', onKey);
    document.body.appendChild(ov);
    const first = ov.querySelector('input,select,textarea'); if (first) setTimeout(() => first.focus(), 30);
    return { el: ov, close };
  };
  U.confirm = (msg, { ok = 'Confirmar', danger = false } = {}) => new Promise((res) => {
    let done = false;
    const m = U.modal({ title: 'Confirmação', body: `<p>${U.esc(msg)}</p>`, footer: `<button class="btn" data-close>Cancelar</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${U.esc(ok)}</button>`, onClose: () => { if (!done) res(false); } });
    m.el.querySelector('[data-ok]').onclick = () => { done = true; m.close(); res(true); };
  });

  // ── Tabela ordenável e paginada ──
  // cols: [{key, label, render(row), sort(row)->valor, cls}] ; opts: {pageSize, onRow, empty}
  U.table = (el, cols, rows, opts = {}) => {
    const st = { sortKey: opts.sortKey || null, dir: opts.dir || -1, page: 0, size: opts.pageSize || 25 };
    const draw = () => {
      let data = rows;
      if (st.sortKey) {
        const c = cols.find((x) => x.key === st.sortKey);
        const f = c.sort || ((r) => r[c.key]);
        data = [...rows].sort((a, b) => { const x = f(a), y = f(b); if (x === y) return 0; if (x === null || x === undefined || x === '') return 1; if (y === null || y === undefined || y === '') return -1; return (x > y ? 1 : -1) * st.dir; });
      }
      const pages = Math.max(1, Math.ceil(data.length / st.size)); st.page = Math.min(st.page, pages - 1);
      const slice = data.slice(st.page * st.size, (st.page + 1) * st.size);
      el.innerHTML = `<div class="table-wrap"><table class="t"><thead><tr>${cols.map((c) => `<th class="${c.cls || ''} ${c.nosort ? 'nosort' : ''}" data-k="${c.key}" scope="col">${U.esc(c.label)}${st.sortKey === c.key ? (st.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr></thead>
        <tbody>${slice.length ? slice.map((r, i) => `<tr class="${opts.onRow ? 'click' : ''}" data-i="${i}">${cols.map((c) => `<td class="${c.cls || ''}">${c.render ? c.render(r) : U.esc(r[c.key] ?? '—')}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${cols.length}" class="empty">${opts.empty || 'Nenhum registro encontrado.'}</td></tr>`}</tbody></table></div>
        <div class="pager"><span>${U.int(data.length)} registro(s)</span>${pages > 1 ? `<span class="actions"><button class="btn btn-sm" data-p="-1" ${st.page ? '' : 'disabled'}>‹ Anterior</button><span class="num">${st.page + 1} / ${pages}</span><button class="btn btn-sm" data-p="1" ${st.page < pages - 1 ? '' : 'disabled'}>Próxima ›</button></span>` : ''}</div>`;
      U.$$('th', el).forEach((th) => th.onclick = () => { const c = cols.find((x) => x.key === th.dataset.k); if (c.nosort) return; if (st.sortKey === c.key) st.dir *= -1; else { st.sortKey = c.key; st.dir = -1; } draw(); });
      U.$$('[data-p]', el).forEach((b) => b.onclick = () => { st.page += +b.dataset.p; draw(); });
      if (opts.onRow) U.$$('tbody tr[data-i]', el).forEach((tr) => tr.onclick = (e) => { if (e.target.closest('button,a,input')) return; opts.onRow(slice[+tr.dataset.i]); });
      opts.afterDraw && opts.afterDraw(el, slice);
    };
    draw();
    return { redraw: draw };
  };

  // ── Exportação ──
  U.download = (name, content, type = 'text/plain;charset=utf-8') => {
    const blob = content instanceof Blob ? content : new Blob([content], { type });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  U.toCSV = (rows, cols) => {
    const q = (v) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    return '﻿' + [cols.map((c) => q(c.label)).join(';'), ...rows.map((r) => cols.map((c) => q(c.value ? c.value(r) : r[c.key])).join(';'))].join('\r\n');
  };
  U.exportXLSX = (name, sheets) => {
    if (!window.XLSX) { U.toast('Biblioteca de Excel não carregada (verifique a conexão).', 'err'); return; }
    const wb = XLSX.utils.book_new();
    sheets.forEach(({ nome, rows, cols }) => {
      const aoa = [cols.map((c) => c.label), ...rows.map((r) => cols.map((c) => (c.value ? c.value(r) : r[c.key]) ?? ''))];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), nome.slice(0, 31));
    });
    XLSX.writeFile(wb, name);
  };

  // Lê imagem e reduz (fotos de campo) para caber no armazenamento local.
  U.compressImage = (file, max = 640, q = 0.6) => new Promise((res, rej) => {
    const img = new Image(); const fr = new FileReader();
    fr.onload = () => { img.src = fr.result; }; fr.onerror = rej;
    img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', q)); };
    img.onerror = rej; fr.readAsDataURL(file);
  });

  U.formData = (form) => { const o = {}; new FormData(form).forEach((v, k) => { o[k] = typeof v === 'string' ? v.trim() : v; }); return o; };
  U.opts = (list, sel, { empty } = {}) => (empty !== undefined ? `<option value="">${U.esc(empty)}</option>` : '') + list.map((x) => { const v = typeof x === 'object' ? x.v : x; const l = typeof x === 'object' ? x.l : x; return `<option value="${U.esc(v)}" ${String(v) === String(sel ?? '') ? 'selected' : ''}>${U.esc(l)}</option>`; }).join('');

  AMC.U = U;
})(window.AMC);
