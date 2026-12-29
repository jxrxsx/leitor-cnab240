import CATALOG from './catalog.js';
import { parseCnab, formatNumeric } from './parser.js';
import { buildMovements, formatDate, movementsToCsv, normalizeSearch } from './movements.js';

const root = document.getElementById('app');

const ICONS = {
  upload: '<svg viewBox="0 0 24 24"><path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 20h16"/></svg>',
  table: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18"/><path d="M9 10v10"/></svg>',
  file: '<svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  download: '<svg viewBox="0 0 24 24"><path d="M12 4v12"/><path d="m7 11 5 5 5-5"/><path d="M4 20h16"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
};

const COLUMNS = [
  { key: 'lineNumber', label: 'Linha' },
  { key: 'name', label: 'Nome' },
  { key: 'cpfCnpj', label: 'CPF/CNPJ' },
  { key: 'bank', label: 'Banco' },
  { key: 'agency', label: 'Agência' },
  { key: 'account', label: 'Conta' },
  { key: 'amount', label: 'Valor', cls: 'text-right' },
  { key: 'document', label: 'Documento' },
  { key: 'status', label: 'Status' },
];

const PAGE_SIZES = [25, 50, 100, 250];
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

const state = {
  data: null,
  fileName: '',
  movements: [],
  totals: null,
  view: 'movimentos',
  query: '',
  lotFilter: 'todos',
  occFilter: 'todos',
  page: 1,
  pageSize: 50,
  sort: 'lineNumber',
  asc: true,
  selectedId: null,
  message: 'Pronto para importar um arquivo.',
};

// ---------------------------------------------------------------- helpers ---

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function formatTime(raw) {
  const v = String(raw ?? '').trim();
  return /^\d{6}$/.test(v) ? `${v.slice(0, 2)}:${v.slice(2, 4)}:${v.slice(4, 6)}` : '';
}

function setMessage(text) {
  state.message = text;
  const el = root.querySelector('.topbar p');
  if (el) el.textContent = text;
}

function displayFieldValue(field) {
  const value = String(field.value ?? '').trim();
  if (!value) return '—';
  if (field.type === 'Num' && field.decimals != null && field.decimals > 0) {
    return formatNumeric(field.value, field.decimals);
  }
  if (/^Data\b/i.test(field.label) && /^\d{8}$/.test(value)) return formatDate(value) || value;
  return value.replace(/\s+/g, ' ');
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.left = '-9999px';
  document.body.appendChild(area);
  area.select();
  document.execCommand('copy');
  area.remove();
}

// ---------------------------------------------------------------- carga ---

async function loadFile(file) {
  if (!file) return;
  try {
    const buffer = await file.arrayBuffer();
    const text = new TextDecoder('windows-1252').decode(buffer);
    loadText(text, file.name);
  } catch (err) {
    console.error(err);
    setMessage(`Não foi possível ler o arquivo: ${err.message || err}`);
  }
}

async function loadSample() {
  try {
    const response = await fetch(new URL('../samples/exemplo-pagamentos-cnab240.txt', import.meta.url));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const buffer = await response.arrayBuffer();
    const text = new TextDecoder('windows-1252').decode(buffer);
    loadText(text, 'exemplo-pagamentos-cnab240.txt');
  } catch (err) {
    console.error(err);
    setMessage(`Não foi possível carregar o exemplo: ${err.message || err}`);
  }
}

function loadText(text, name) {
  const data = parseCnab(text, CATALOG);
  const built = buildMovements(data);
  state.data = data;
  state.fileName = name || 'arquivo';
  state.movements = built.movements;
  state.totals = built.totals;
  state.view = 'movimentos';
  state.query = '';
  state.lotFilter = 'todos';
  state.occFilter = 'todos';
  state.page = 1;
  state.sort = 'lineNumber';
  state.asc = true;
  state.selectedId = null;
  state.message = data.summary.totalRegistros
    ? `${data.summary.totalRegistros} registro(s) importado(s). ${built.movements.length} movimento(s).`
    : 'O arquivo está vazio.';
  renderAll();
}

// ------------------------------------------------------------ sidebar ---

function sidebarHtml() {
  const d = state.data;
  const s = d?.summary;
  const bancoNome = s ? String(s.bancoNome || '').trim() : '';
  const brandTitle = bancoNome || 'Leitor CNAB 240';
  const brandSub = s && s.banco ? `Banco ${s.banco}` : `FEBRABAN V${CATALOG.version}`;
  const tipo = s?.remessaRetorno === '1' ? 'Remessa' : s?.remessaRetorno === '2' ? 'Retorno' : '—';
  const geracao = s ? [formatDate(s.dataGeracao), formatTime(s.horaGeracao)].filter(Boolean).join(' ') : '';
  const segments = state.totals ? Object.entries(state.totals.segments) : [];

  return `
    <div class="brand">
      <span class="brand-mark">240</span>
      <div><strong>${esc(brandTitle)}</strong><small>${esc(brandSub)}</small></div>
    </div>
    <label class="drop-zone">
      <input id="file-input" type="file" accept=".txt,.rem,.ret,.cnab,.240,text/plain" />
      <span class="icon">${ICONS.upload}</span>
      <strong>Selecionar CNAB</strong>
      <small>ou arraste .txt, .rem, .ret</small>
    </label>
    <nav class="nav">
      <button type="button" data-view="movimentos" class="${state.view === 'movimentos' ? 'active' : ''}"><span class="icon">${ICONS.table}</span>Movimentos</button>
      <button type="button" data-view="estrutura" class="${state.view === 'estrutura' ? 'active' : ''}"><span class="icon">${ICONS.file}</span>Estrutura</button>
    </nav>
    <div class="side-section">
      <span class="side-title">Arquivo</span>
      <div class="side-row"><span>Empresa</span><strong>${esc(s?.empresa || '—')}</strong></div>
      <div class="side-row"><span>Tipo</span><strong>${esc(tipo)}</strong></div>
      <div class="side-row"><span>Geração</span><strong>${esc(geracao || '—')}</strong></div>
      <div class="side-row"><span>Lotes</span><strong>${d ? d.lotes.length : '—'}</strong></div>
      <div class="side-row"><span>Registros</span><strong>${d ? d.summary.totalRegistros : '—'}</strong></div>
    </div>
    ${segments.length ? `<div class="side-section side-segments">
      <span class="side-title">Segmentos (detalhe)</span>
      ${segments.map(([seg, count]) => `<div class="side-row"><span>Segmento ${esc(seg)}</span><strong>${count}</strong></div>`).join('')}
    </div>` : ''}
    <button type="button" class="ghost-button" id="sample-btn">Carregar exemplo</button>
    <small class="version">Fonte: FEBRABAN 240 · V${esc(CATALOG.version)}</small>
  `;
}

// -------------------------------------------------------------- views ---

function statsHtml() {
  const d = state.data;
  const totals = state.totals;
  const items = [
    ['Registros', d ? d.summary.totalRegistros : 0, 'Total lido do arquivo'],
    ['Movimentos', totals ? totals.count : 0, 'Detalhes agrupados'],
    ['Valor', brl.format(totals ? totals.value : 0), 'Soma dos valores'],
    ['Ocorrências', totals ? totals.withError : 0, 'Com código de erro'],
  ];
  return items
    .map(([label, value, hint]) => `<section class="stat"><span>${esc(label)}</span><strong>${esc(value)}</strong><small>${esc(hint)}</small></section>`)
    .join('');
}

function emptyHtml() {
  return `
    <section class="empty">
      <span class="icon">${ICONS.file}</span>
      <h2>Abra um arquivo CNAB 240</h2>
      <p>Selecione um arquivo na barra lateral ou arraste-o para a janela. A leitura acontece só no navegador.</p>
      <p>Use <strong>Carregar exemplo</strong> para ver uma remessa de pagamentos.</p>
    </section>
  `;
}

function filteredMovements() {
  const query = normalizeSearch(state.query);
  const list = state.movements.filter((m) => {
    if (state.lotFilter !== 'todos' && m.lot !== state.lotFilter) return false;
    const hasError = m.occurrences.success === false;
    if (state.occFilter === 'com' && !hasError) return false;
    if (state.occFilter === 'sem' && hasError) return false;
    if (query && !m.searchText.includes(query)) return false;
    return true;
  });

  const key = state.sort;
  const dir = state.asc ? 1 : -1;
  list.sort((a, b) => {
    let va = sortValue(a, key);
    let vb = sortValue(b, key);
    let cmp;
    if (typeof va === 'number' && typeof vb === 'number') {
      cmp = va - vb;
    } else {
      va = String(va ?? '').toLowerCase();
      vb = String(vb ?? '').toLowerCase();
      cmp = va < vb ? -1 : va > vb ? 1 : 0;
    }
    return cmp * dir || a.lineNumber - b.lineNumber;
  });
  return list;
}

function sortValue(movement, key) {
  if (key === 'amount' || key === 'lineNumber') return movement[key];
  if (key === 'status') return movement.occurrences.success === false ? 1 : 0;
  return movement[key] || '';
}

function thHtml(column) {
  const active = state.sort === column.key;
  const cls = ['sortable', column.cls || '', active ? 'sort-active' : ''].filter(Boolean).join(' ');
  return `<th class="${cls}" data-sort="${column.key}" title="Ordenar por ${esc(column.label)}">${esc(column.label)}${active ? (state.asc ? ' ▲' : ' ▼') : ''}</th>`;
}

function rowHtml(m) {
  const selected = state.selectedId === m.id ? ' selected' : '';
  const issue = m.occurrences.success === false ? ' issue' : '';
  const title = m.status.title;
  const segs = m.segmentsLabel ? ` · ${esc(m.segmentsLabel)}` : '';
  return `
    <tr class="${selected}${issue}" data-movement="${esc(m.id)}" title="${esc(title)}">
      <td>${m.lineNumber}</td>
      <td><strong>${esc(m.name || '—')}</strong><small>Lote ${esc(m.lotLabel || '—')} · Seq ${esc(m.sequence || '—')}${segs}</small></td>
      <td>${esc(m.cpfCnpj || '—')}</td>
      <td>${esc(m.bank || '—')}</td>
      <td>${esc(m.agency || '—')}</td>
      <td>${esc(m.account || '—')}</td>
      <td class="text-right"><strong>${esc(m.amountFormatted || '—')}</strong><small>${esc(m.date || '')}</small></td>
      <td>${esc(m.document || m.ourNumber || '—')}</td>
      <td><span class="badge ${m.status.kind}">${esc(m.status.label)}</span></td>
    </tr>
  `;
}

function tableHtml(list) {
  const total = list.length;
  const totalPages = Math.max(1, Math.ceil(total / state.pageSize));
  if (state.page > totalPages) state.page = totalPages;
  const start = (state.page - 1) * state.pageSize;
  const items = list.slice(start, start + state.pageSize);
  const rows = items.map(rowHtml).join('');
  const emptyText = state.movements.length
    ? 'Nenhum movimento corresponde aos filtros.'
    : 'O arquivo não tem registros de detalhe.';

  return `
    <div class="table-shell">
      <table>
        <thead><tr>${COLUMNS.map(thHtml).join('')}</tr></thead>
        <tbody>${rows || `<tr><td colspan="${COLUMNS.length}" class="muted-cell">${emptyText}</td></tr>`}</tbody>
      </table>
    </div>
    <div class="pagination">
      <span>${total} de ${state.movements.length} movimento${state.movements.length === 1 ? '' : 's'}</span>
      <div>
        <button type="button" data-page="prev" ${state.page <= 1 ? 'disabled' : ''}>Anterior</button>
        <strong>${state.page} / ${totalPages}</strong>
        <button type="button" data-page="next" ${state.page >= totalPages ? 'disabled' : ''}>Próxima</button>
      </div>
    </div>
  `;
}

function toolbarHtml(hasResults) {
  const lots = [...new Set(state.movements.map((m) => m.lot))]
    .filter(Boolean)
    .sort((a, b) => Number(a) - Number(b) || a.localeCompare(b));
  const lotOptions = lots
    .map((lot) => {
      const label = String(lot).replace(/^0+(?=\d)/, '');
      return `<option value="${esc(lot)}" ${state.lotFilter === lot ? 'selected' : ''}>Lote ${esc(label)}</option>`;
    })
    .join('');

  return `
    <div class="toolbar">
      <label class="search-box">
        <span class="icon">${ICONS.search}</span>
        <input id="search" type="search" value="${esc(state.query)}" placeholder="Buscar por nome, CPF/CNPJ, banco, agência, conta, valor, documento..." autocomplete="off" />
      </label>
      <select id="lot-filter" aria-label="Filtrar por lote">
        <option value="todos" ${state.lotFilter === 'todos' ? 'selected' : ''}>Todos os lotes</option>
        ${lotOptions}
      </select>
      <select id="occ-filter" aria-label="Filtrar por ocorrência de retorno" title="Filtrar por ocorrência de retorno">
        <option value="todos" ${state.occFilter === 'todos' ? 'selected' : ''}>Todas</option>
        <option value="com" ${state.occFilter === 'com' ? 'selected' : ''}>Com erro</option>
        <option value="sem" ${state.occFilter === 'sem' ? 'selected' : ''}>Sem erro</option>
      </select>
      <select id="page-size" aria-label="Itens por página">
        ${PAGE_SIZES.map((n) => `<option value="${n}" ${state.pageSize === n ? 'selected' : ''}>${n}/pág</option>`).join('')}
      </select>
      <button type="button" class="icon-button" id="export-csv" title="Exportar CSV" ${hasResults ? '' : 'disabled'}>${ICONS.download}</button>
    </div>
  `;
}

function movementsViewHtml() {
  if (!state.data) return emptyHtml();
  const list = filteredMovements();
  return toolbarHtml(list.length > 0) + `<div id="movements-content">${tableHtml(list)}</div>`;
}

function fieldCardHtml(title, record) {
  const fields = (record.fields || [])
    .map((f) => {
      const pos = f.from === f.to ? `${f.from}` : `${f.from}-${f.to}`;
      return `<div title="Posição ${pos}"><span>${esc(f.label)}</span><strong>${esc(displayFieldValue(f))}</strong></div>`;
    })
    .join('');
  return `<section class="info-card"><h3>${esc(title)}</h3><div class="field-grid">${fields}</div></section>`;
}

function structureViewHtml() {
  if (!state.data) return emptyHtml();
  const d = state.data;
  const cards = [];
  if (d.fileHeader) cards.push(fieldCardHtml('Header do arquivo', d.fileHeader));
  for (const lot of d.lotes) {
    if (lot.header) cards.push(fieldCardHtml(`Header do lote ${lot.numero}`, lot.header));
  }
  for (const lot of d.lotes) {
    if (lot.trailer) cards.push(fieldCardHtml(`Trailer do lote ${lot.numero}`, lot.trailer));
  }
  if (d.fileTrailer) cards.push(fieldCardHtml('Trailer do arquivo', d.fileTrailer));
  if (!cards.length) {
    return `<section class="empty"><h2>Sem registros de estrutura</h2><p>O arquivo não tem header ou trailer reconhecidos.</p></section>`;
  }
  return `<div class="cards-grid">${cards.join('')}</div>`;
}

function viewHtml() {
  return state.view === 'estrutura' ? structureViewHtml() : movementsViewHtml();
}

// ------------------------------------------------------------- details ---

function occurrenceHtml(movement) {
  const o = movement.occurrences;
  if (o.success === null) return '';
  const items = o.descriptions.map((d) => `<li><b>${esc(d.code)}</b><span>${esc(d.text)}</span></li>`).join('');
  if (o.success) {
    return `<div class="occurrence-ok"><span>Ocorrência de retorno</span><ul>${items}</ul></div>`;
  }
  return `<div class="occurrence-alert"><span>Ocorrência de retorno</span><strong>${esc(o.codes.join(' '))}</strong><ul>${items}</ul></div>`;
}

function recordHtml(record) {
  const fields = (record.fields || [])
    .map((f) => {
      const pos = f.from === f.to ? `${f.from}` : `${f.from}-${f.to}`;
      return `<div>
        <span>${pos}</span>
        <strong>${esc(f.label)}</strong>
        <em>${esc(displayFieldValue(f))}</em>
        <code>${esc(f.value || '')}</code>
      </div>`;
    })
    .join('');
  const segmentSuffix = record.segmentKey && !String(record.layoutTitle).includes(`Segmento ${record.segmentKey}`)
    ? ` · Segmento ${esc(record.segmentKey)}`
    : '';
  return `
    <section class="detail-record">
      <h3>Linha ${record.lineNumber} · ${esc(record.layoutTitle)}${segmentSuffix}</h3>
      <div class="field-table">${fields}</div>
      <details>
        <summary>Linha bruta do arquivo</summary>
        <pre>${esc(record.raw)}</pre>
      </details>
    </section>
  `;
}

function detailsHtml() {
  const m = state.selectedId ? state.movements.find((x) => x.id === state.selectedId) : null;
  if (!m) return '';
  const o = m.occurrences;
  const serviceText = m.serviceCode ? `${m.serviceCode}${m.serviceName ? ` - ${m.serviceName}` : ''}` : '—';
  const formText = m.paymentFormCode ? `${m.paymentFormCode}${m.paymentFormName ? ` - ${m.paymentFormName}` : ''}` : '—';
  const rows = [
    ['Linha do arquivo', m.lineNumber],
    ['Tipo', m.typeName || '—'],
    ['Lote / sequência', `${m.lotLabel || '—'}${m.sequence ? ` / ${m.sequence}` : ''}`],
    ['Segmentos', m.segmentsLabel || m.segment || '—'],
    ['CPF/CNPJ', m.cpfCnpj || '—'],
    ['Banco', m.bank || '—'],
    ['Agência / conta', `${m.agency || '—'} / ${m.account || '—'}`],
    ['Valor', m.amountFormatted || '—'],
    ['Data', m.date || '—'],
    ['Documento', m.document || '—'],
    ['Nosso número', m.ourNumber || '—'],
    ['Tipo de serviço', serviceText],
    ['Forma de lançamento', formText],
    ['Ocorrências', o.codes.length ? o.codes.join(' ') : '—'],
  ];

  return `
    <div class="details-header">
      <div><span>Movimento selecionado</span><strong>${esc(m.name || `Movimento ${m.lineNumber}`)}</strong></div>
      <button type="button" class="icon-button" id="close-details" title="Fechar">${ICONS.close}</button>
    </div>
    <div class="details-actions">
      <button type="button" id="copy-summary"><span class="icon">${ICONS.copy}</span>Copiar resumo</button>
    </div>
    <div class="summary-list">
      ${rows.map(([label, value]) => `<div><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join('')}
    </div>
    ${occurrenceHtml(m)}
    ${m.records.map(recordHtml).join('')}
  `;
}

function movementLine(m) {
  return [
    `Linha ${m.lineNumber}`,
    `Lote ${m.lotLabel || '—'}${m.sequence ? ` Seq ${m.sequence}` : ''}`,
    m.typeName || '',
    m.segmentsLabel ? `Segmentos ${m.segmentsLabel}` : '',
    m.name || 'Sem nome',
    m.cpfCnpj || 'CPF/CNPJ nao informado',
    `Banco ${m.bank || '-'}`,
    `Ag ${m.agency || '-'}`,
    `Conta ${m.account || '-'}`,
    m.amountFormatted || '',
    m.date ? `Data ${m.date}` : '',
    m.document ? `Doc ${m.document}` : '',
    m.occurrences.success === false
      ? `Ocorrencias ${m.occurrences.codes.join(' ')}`
      : m.occurrences.success
        ? 'Sem erro'
        : '',
  ]
    .filter(Boolean)
    .join(' | ');
}

async function copySummary() {
  const m = state.movements.find((x) => x.id === state.selectedId);
  if (!m) return;
  try {
    await copyText(movementLine(m));
    setMessage('Resumo do movimento copiado.');
  } catch (err) {
    setMessage(`Não foi possível copiar: ${err.message || err}`);
  }
}

// ------------------------------------------------------------- render ---

function renderDetails() {
  const host = root.querySelector('#details');
  const shell = root.querySelector('#shell');
  if (!host) return;
  host.innerHTML = detailsHtml();
  if (shell) shell.classList.toggle('has-details', !!state.selectedId);
}

function syncNav() {
  root.querySelectorAll('.nav [data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === state.view);
  });
}

function renderAll() {
  root.innerHTML = `
    <div class="app-shell" id="shell">
      <aside class="sidebar" id="sidebar">${sidebarHtml()}</aside>
      <main class="main">
        <header class="topbar">
          <div>
            <span class="eyebrow">Leitor CNAB 240 · FEBRABAN V${esc(CATALOG.version)}</span>
            <h1>${esc(state.fileName || 'Análise local de remessa e retorno')}</h1>
          </div>
          <p>${esc(state.message)}</p>
        </header>
        <div class="stats-grid" id="stats">${statsHtml()}</div>
        <div id="view">${viewHtml()}</div>
      </main>
      <aside class="details-panel" id="details"></aside>
    </div>
  `;
  renderDetails();
}

function renderMovementsContent() {
  const list = filteredMovements();
  const host = root.querySelector('#movements-content');
  if (host) host.innerHTML = tableHtml(list);
  const exportBtn = root.querySelector('#export-csv');
  if (exportBtn) exportBtn.disabled = list.length === 0;
}

function switchView(view) {
  state.view = view === 'estrutura' ? 'estrutura' : 'movimentos';
  state.page = 1;
  syncNav();
  const host = root.querySelector('#view');
  if (host) host.innerHTML = viewHtml();
}

function selectMovement(id) {
  state.selectedId = id;
  root.querySelectorAll('#movements-content tr[data-movement]').forEach((tr) => {
    tr.classList.toggle('selected', tr.dataset.movement === String(id));
  });
  renderDetails();
}

function exportCsv() {
  const list = filteredMovements();
  if (!list.length) return;
  const csv = `\uFEFF${movementsToCsv(list)}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
  const link = document.createElement('a');
  link.href = url;
  link.download = `cnab240-movimentos-${stamp}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
  setMessage(`${list.length} movimento(s) exportado(s) para CSV.`);
}

// ------------------------------------------------------------- eventos ---

root.addEventListener('click', (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;

  const viewBtn = target.closest('[data-view]');
  if (viewBtn) {
    switchView(viewBtn.dataset.view);
    return;
  }

  const sortTh = target.closest('th[data-sort]');
  if (sortTh) {
    const key = sortTh.dataset.sort;
    if (state.sort === key) state.asc = !state.asc;
    else {
      state.sort = key;
      state.asc = true;
    }
    renderMovementsContent();
    return;
  }

  const pageBtn = target.closest('[data-page]');
  if (pageBtn && !pageBtn.disabled) {
    const totalPages = Math.max(1, Math.ceil(filteredMovements().length / state.pageSize));
    state.page = pageBtn.dataset.page === 'prev'
      ? Math.max(1, state.page - 1)
      : Math.min(totalPages, state.page + 1);
    renderMovementsContent();
    return;
  }

  const row = target.closest('tr[data-movement]');
  if (row) {
    selectMovement(row.dataset.movement);
    return;
  }

  if (target.closest('#close-details')) {
    selectMovement(null);
    return;
  }
  if (target.closest('#copy-summary')) {
    copySummary();
    return;
  }
  if (target.closest('#export-csv')) {
    exportCsv();
    return;
  }
  if (target.closest('#sample-btn')) {
    loadSample();
  }
});

root.addEventListener('change', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;

  if (target.id === 'file-input') {
    const file = target.files?.[0];
    target.value = '';
    if (file) loadFile(file);
  } else if (target.id === 'lot-filter') {
    state.lotFilter = target.value;
    state.page = 1;
    renderMovementsContent();
  } else if (target.id === 'occ-filter') {
    state.occFilter = target.value;
    state.page = 1;
    renderMovementsContent();
  } else if (target.id === 'page-size') {
    state.pageSize = Number(target.value) || 50;
    state.page = 1;
    renderMovementsContent();
  }
});

root.addEventListener('input', (event) => {
  const target = event.target;
  if (target instanceof HTMLElement && target.id === 'search') {
    state.query = target.value;
    state.page = 1;
    renderMovementsContent();
  }
});

let dragDepth = 0;
window.addEventListener('dragenter', (event) => {
  if (!event.dataTransfer || !Array.from(event.dataTransfer.types || []).includes('Files')) return;
  dragDepth += 1;
  root.querySelector('.drop-zone')?.classList.add('dragging');
});
window.addEventListener('dragover', (event) => {
  event.preventDefault();
});
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) root.querySelector('.drop-zone')?.classList.remove('dragging');
});
window.addEventListener('drop', (event) => {
  event.preventDefault();
  dragDepth = 0;
  root.querySelector('.drop-zone')?.classList.remove('dragging');
  const file = event.dataTransfer?.files?.[0];
  if (file) loadFile(file);
});

renderAll();
