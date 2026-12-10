/* Camada de gráficos (ECharts). Paleta categórica validada para daltonismo (ordem fixa, nunca ciclada),
   cores de status reservadas, marcas finas, tooltip em todo gráfico. */
(function (AMC) {
  'use strict';
  const U = AMC.U;
  const C = { inst: [] };
  const PAL = {
    dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
    light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  };
  C.STATUS = { good: '#0aac23', warn: '#fbb315', serious: '#f18a59', crit: '#dc3c3d' };
  const mode = () => document.documentElement.dataset.mode === 'light' ? 'light' : 'dark';
  C.pal = () => PAL[mode()];
  // Cor fixa por entidade (empresa, cidade…) para não repintar quando filtros mudam.
  const fixed = {};
  C.colorFor = (domain, key, order) => {
    fixed[domain] = fixed[domain] || {};
    if (!(key in fixed[domain])) { const i = order ? order.indexOf(key) : Object.keys(fixed[domain]).length; fixed[domain][key] = i < 0 || i > 7 ? null : i; }
    const i = fixed[domain][key]; return i === null ? (mode() === 'dark' ? '#6f7a91' : '#9aa3b2') : C.pal()[i];
  };

  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const base = () => ({
    textStyle: { fontFamily: css('--ff'), color: css('--text2') },
    grid: { left: 8, right: 16, top: 28, bottom: 8, containLabel: true },
    tooltip: { trigger: 'axis', backgroundColor: css('--surface3'), borderColor: css('--border2'), textStyle: { color: css('--text'), fontSize: 12 }, axisPointer: { type: 'line', lineStyle: { color: css('--border2') } }, confine: true },
    legend: { top: 0, left: 0, icon: 'roundRect', itemWidth: 10, itemHeight: 10, textStyle: { color: css('--text2'), fontSize: 11 } },
  });
  const axis = (extra = {}) => Object.assign({ axisLine: { lineStyle: { color: css('--border2') } }, axisTick: { show: false }, axisLabel: { color: css('--text3'), fontSize: 11 }, splitLine: { lineStyle: { color: css('--border') } } }, extra);

  C.mount = (el, option) => {
    if (!window.echarts) { el.innerHTML = '<div class="empty">Biblioteca de gráficos indisponível (sem internet?).</div>'; return null; }
    const ch = echarts.init(el, null, { renderer: 'canvas' });
    ch.setOption(option);
    C.inst.push(ch);
    return ch;
  };
  C.disposeAll = () => { C.inst.forEach((c) => c.dispose()); C.inst = []; };
  window.addEventListener('resize', U.debounce(() => C.inst.forEach((c) => c.resize()), 120));

  const barRound = (horizontal) => (horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]);

  // Barras horizontais ordenadas (ranking por categoria).
  C.hbar = (el, items, { color, valueFmt = U.int, onClick, name = 'Quantidade' } = {}) => {
    const data = [...items].sort((a, b) => a.v - b.v);
    const o = base();
    Object.assign(o, {
      legend: { show: false },
      grid: { left: 8, right: 44, top: 4, bottom: 4, containLabel: true },
      tooltip: { ...o.tooltip, trigger: 'item', formatter: (p) => `${U.esc(p.name)}<br><b>${valueFmt(p.value)}</b>` },
      xAxis: axis({ type: 'value', splitLine: { show: false }, axisLabel: { show: false }, axisLine: { show: false } }),
      yAxis: axis({ type: 'category', data: data.map((d) => d.k), axisLabel: { color: css('--text2'), fontSize: 11, width: 150, overflow: 'truncate' } }),
      series: [{ type: 'bar', name, data: data.map((d) => ({ value: d.v, itemStyle: d.color ? { color: d.color } : undefined })), barMaxWidth: 16, itemStyle: { color: color || C.pal()[0], borderRadius: barRound(true) }, label: { show: true, position: 'right', color: css('--text2'), fontSize: 11, formatter: (p) => valueFmt(p.value) } }],
    });
    const ch = C.mount(el, o); if (ch && onClick) ch.on('click', (p) => onClick(p.name)); return ch;
  };

  // Colunas (uma série) ou empilhadas (várias). series: [{name, data:[...], color}]
  C.columns = (el, cats, series, { stacked = false, valueFmt = U.int, onClick, catFmt = (x) => x, yName } = {}) => {
    const o = base();
    Object.assign(o, {
      legend: series.length > 1 ? o.legend : { show: false },
      grid: { ...o.grid, top: series.length > 1 ? 30 : 12 },
      tooltip: { ...o.tooltip, axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(127,127,127,.08)' } }, valueFormatter: valueFmt },
      xAxis: axis({ type: 'category', data: cats, axisLabel: { color: css('--text3'), fontSize: 11, formatter: catFmt, interval: cats.length <= 14 ? 0 : 'auto' } }),
      yAxis: axis({ type: 'value', name: yName, nameTextStyle: { color: css('--text3'), fontSize: 11 } }),
      series: series.map((s, i) => ({ type: 'bar', name: s.name, data: s.data, stack: stacked ? 't' : undefined, barMaxWidth: 28, barGap: '12%', itemStyle: { color: s.color || C.pal()[i], borderRadius: stacked && i < series.length - 1 ? 0 : barRound(false), borderColor: css('--surface'), borderWidth: stacked ? 1 : 0 } })),
    });
    const ch = C.mount(el, o); if (ch && onClick) ch.on('click', (p) => onClick(p.name, p.seriesName)); return ch;
  };

  // Linhas (tendência). Meta opcional como linha de referência tracejada.
  C.lines = (el, cats, series, { valueFmt = U.int, meta, catFmt = (x) => x, yMax, yMin, area = false } = {}) => {
    const o = base();
    Object.assign(o, {
      legend: series.length > 1 ? o.legend : { show: false },
      grid: { ...o.grid, top: series.length > 1 ? 30 : 14 },
      tooltip: { ...o.tooltip, valueFormatter: valueFmt },
      xAxis: axis({ type: 'category', data: cats, boundaryGap: false, axisLabel: { color: css('--text3'), fontSize: 11, formatter: catFmt } }),
      yAxis: axis({ type: 'value', max: yMax, min: yMin, axisLabel: { color: css('--text3'), fontSize: 11, formatter: (v) => valueFmt(v) } }),
      series: series.map((s, i) => ({
        type: 'line', name: s.name, data: s.data, smooth: 0.25, symbol: 'circle', symbolSize: 7, showSymbol: cats.length < 40, connectNulls: true,
        lineStyle: { width: 2, color: s.color || C.pal()[i] }, itemStyle: { color: s.color || C.pal()[i], borderColor: css('--surface'), borderWidth: 2 },
        areaStyle: area && series.length === 1 ? { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: (s.color || C.pal()[i]) + '44' }, { offset: 1, color: (s.color || C.pal()[i]) + '00' }] } } : undefined,
        markLine: i === 0 && meta !== undefined ? { symbol: 'none', silent: true, lineStyle: { type: 'dashed', color: css('--text3'), width: 1 }, label: { formatter: `Meta ${valueFmt(meta)}`, color: css('--text3'), fontSize: 10, position: 'insideEndTop' }, data: [{ yAxis: meta }] } : undefined,
      })),
    });
    return C.mount(el, o);
  };

  // Mapa de calor (ex.: dia da semana × hora). Rampa sequencial de um só matiz.
  C.heat = (el, xs, ys, cells, { valueFmt = U.int } = {}) => {
    const o = base();
    const max = Math.max(1, ...cells.map((c) => c[2]));
    Object.assign(o, {
      grid: { left: 8, right: 8, top: 8, bottom: 40, containLabel: true },
      tooltip: { ...o.tooltip, trigger: 'item', formatter: (p) => `${ys[p.value[1]]} · ${xs[p.value[0]]}<br><b>${valueFmt(p.value[2])}</b>` },
      xAxis: axis({ type: 'category', data: xs, splitArea: { show: false } }), yAxis: axis({ type: 'category', data: ys }),
      visualMap: { min: 0, max, calculable: false, orient: 'horizontal', left: 'center', bottom: 0, itemHeight: 120, itemWidth: 10, textStyle: { color: css('--text3'), fontSize: 10 }, inRange: { color: mode() === 'dark' ? ['#1a2233', '#1757ac', '#338ced', '#9dc8f7'] : ['#eef4fd', '#9dc8f7', '#338ced', '#0f4a96'] } },
      series: [{ type: 'heatmap', data: cells, itemStyle: { borderColor: css('--surface'), borderWidth: 2, borderRadius: 3 }, emphasis: { itemStyle: { borderColor: css('--text'), borderWidth: 1 } } }],
    });
    return C.mount(el, o);
  };

  // Rosca para composição de status (≤ 4 fatias, com rótulos diretos).
  C.donut = (el, items, { valueFmt = U.int } = {}) => {
    const o = base();
    const tot = U.sum(items, (x) => x.v);
    Object.assign(o, {
      tooltip: { ...o.tooltip, trigger: 'item', formatter: (p) => `${U.esc(p.name)}<br><b>${valueFmt(p.value)}</b> (${U.p(p.percent)})` },
      legend: { ...o.legend, top: 'auto', bottom: 0, left: 'center' },
      series: [{ type: 'pie', radius: ['52%', '74%'], center: ['50%', '45%'], avoidLabelOverlap: true, itemStyle: { borderColor: css('--surface'), borderWidth: 2, borderRadius: 4 },
        label: { show: true, position: 'center', formatter: () => `{a|${U.int(tot)}}\n{b|total}`, rich: { a: { fontSize: 22, fontWeight: 700, color: css('--text') }, b: { fontSize: 11, color: css('--text3') } } },
        emphasis: { label: { show: true } }, labelLine: { show: false },
        data: items.map((x) => ({ name: x.k, value: x.v, itemStyle: { color: x.color } })) }],
    });
    return C.mount(el, o);
  };

  // Histograma (distribuição de atraso/duração) com faixas fixas.
  C.hist = (el, values, bins, { color, onClick } = {}) => {
    const counts = bins.map((b) => values.filter((v) => v >= b.min && v < b.max).length);
    return C.columns(el, bins.map((b) => b.l), [{ name: 'OS', data: counts.map((v, i) => ({ value: v, itemStyle: bins[i].color ? { color: bins[i].color } : undefined })), color }], { onClick });
  };

  AMC.Charts = C;
})(window.AMC);
