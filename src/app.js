import CATALOG from './catalog.js';
import { parseCnab, formatNumeric, cut } from './parser.js';

const $ = (sel) => document.querySelector(sel);
const els = {
  empty: $('#empty'),
  dropzone: $('#dropzone'),
  workspace: $('#workspace'),
  fileInput: $('#file-input'),
  sampleBtn: $('#sample-btn'),
  summary: $('#summary'),
  issues: $('#issues'),
  tree: $('#tree'),
  recordHead: $('#record-head'),
  fieldDetail: $('#field-detail'),
  stripScroll: $('#strip-scroll'),
  ruler: $('#ruler'),
  chars: $('#chars'),
  blocks: $('#blocks'),
  filter: $('#field-filter'),
  fieldsBody: $('#fields-body'),
  manualVersion: $('#manual-version'),
  toast: $('#toast'),
};

const state = {
  data: null,
  fileName: '',
  recordLine: null,
  fieldIndex: null,
  filter: '',
};

// ---------------------------------------------------------------- helpers ---

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function displayChar(ch) {
  return ch === ' ' ? '·' : ch;
}

function formatDate(iso) {
  // 19122026 -> 19/12/2026
  if (!/^\d{8}$/.test(iso)) return iso || '—';
  return `${iso.slice(0, 2)}/${iso.slice(2, 4)}/${iso.slice(4)}`;
}

function formatTime(hhmmss) {
  if (!/^\d{6}$/.test(hhmmss)) return hhmmss || '—';
  return `${hhmmss.slice(0, 2)}:${hhmmss.slice(2, 4)}:${hhmmss.slice(4)}`;
}

let toastTimer = null;
function toast(message) {
  els.toast.textContent = message;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 3200);
}

function hueFor(index) {
  return Math.round((index * 137.508 + 210) % 360);
}

function recordHref(rec) {
  return `${rec.layoutTitle} · ${rec.code || 's/ código'}`;
}

// ------------------------------------------------------------- carregar ---

async function loadFromFile(file) {
  if (!file) return;
  try {
    const buf = await file.arrayBuffer();
    const text = new TextDecoder('windows-1252').decode(buf);
    loadText(text, file.name);
  } catch (err) {
    console.error(err);
    toast('Não foi possível ler o arquivo: ' + err.message);
  }
}

async function loadSample() {
  try {
    const res = await fetch(new URL('../samples/exemplo-pagamentos-cnab240.txt', import.meta.url));
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const buf = await res.arrayBuffer();
    const text = new TextDecoder('windows-1252').decode(buf);
    loadText(text, 'exemplo-pagamentos-cnab240.txt');
  } catch (err) {
    console.error(err);
    toast('Não foi possível carregar o exemplo: ' + err.message);
  }
}

function loadText(text, name) {
  const data = parseCnab(text, CATALOG);
  if (!data.records.length) {
    toast('O arquivo está vazio.');
    return;
  }
  state.data = data;
  state.fileName = name || 'arquivo';
  state.fieldIndex = null;
  state.filter = '';
  els.filter.value = '';
  const first = data.records.find((r) => r.kind === 'fileHeader') || data.records[0];
  state.recordLine = first.lineNumber;
  els.empty.classList.add('hidden');
  els.workspace.classList.remove('hidden');
  renderAll();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// --------------------------------------------------------------- render ---

function renderAll() {
  renderSummary();
  renderIssues();
  renderTree();
  renderRecord();
}

function renderSummary() {
  const { data, fileName } = state;
  const s = data.summary;
  const tipo = s.remessaRetorno === '1' ? 'Remessa' : s.remessaRetorno === '2' ? 'Retorno' : '—';
  const lotes = data.lotes.length;
  els.summary.innerHTML = `
    <h2>Arquivo</h2>
    <div class="file-name" title="${esc(fileName)}">${esc(fileName)}</div>
    <dl>
      <dt>Banco</dt><dd>${esc(s.banco || '—')}${s.bancoNome ? ' · ' + esc(s.bancoNome) : ''}</dd>
      <dt>Empresa</dt><dd>${esc(s.empresa || '—')}</dd>
      <dt>Geração</dt><dd>${esc(formatDate(s.dataGeracao))} ${esc(s.horaGeracao ? formatTime(s.horaGeracao) : '')}</dd>
      <dt>Tipo</dt><dd>${tipo}</dd>
    </dl>
    <div class="stats">
      <div class="stat"><b>${lotes}</b><span>lote${lotes === 1 ? '' : 's'}</span></div>
      <div class="stat"><b>${s.totalRegistros}</b><span>registro${s.totalRegistros === 1 ? '' : 's'}</span></div>
      <div class="stat ${s.linhasInvalidas ? 'bad' : ''}"><b>${s.linhasInvalidas}</b><span>linha${s.linhasInvalidas === 1 ? '' : 's'} fora do padrão</span></div>
    </div>
  `;
}

function renderIssues() {
  const issues = state.data.issues;
  const errors = issues.filter((i) => i.level === 'error').length;
  const warns = issues.length - errors;
  let body;
  if (!issues.length) {
    body = '<ul class="issue-list"><li class="issue ok">Nenhum problema de estrutura encontrado no arquivo.</li></ul>';
  } else {
    const items = issues
      .slice()
      .sort((a, b) => (a.lineNumber || 0) - (b.lineNumber || 0))
      .map(
        (i) => `<li class="issue ${i.level}">${i.lineNumber ? `<span class="ln">L${i.lineNumber}</span>` : ''}<span>${esc(i.message)}</span></li>`
      )
      .join('');
    body = `<ul class="issue-list">${items}</ul>`;
  }
  els.issues.innerHTML = `<h2>Validação${issues.length ? `<span class="count">${errors} erro${errors === 1 ? '' : 's'} · ${warns} aviso${warns === 1 ? '' : 's'}</span>` : ''}</h2>${body}`;
}

function treeItem(rec, { indent = false } = {}) {
  const active = rec.lineNumber === state.recordLine ? ' active' : '';
  const indentCls = indent ? ' detail' : '';
  let badge = `Tipo ${esc(rec.tipo)}`;
  let title = '';
  let sub = '';
  if (rec.kind === 'fileHeader' || rec.kind === 'fileTrailer') {
    title = rec.kindLabel;
    sub = rec.layoutTitle;
  } else if (rec.kind === 'lotHeader') {
    title = `Lote ${esc(rec.lote)} · Serviço ${esc(rec.service || '??')}`;
    sub = state.data.catalogServiceName(rec) || rec.layoutTitle;
  } else if (rec.kind === 'lotTrailer') {
    title = `Trailer do lote ${esc(rec.lote)}`;
    sub = rec.layoutTitle;
  } else if (rec.kind === 'detail') {
    badge = `Seg. ${esc(rec.segmentKey || rec.segmento || '?')}`;
    title = `Segmento ${esc(rec.segmentKey || rec.segmento || '?')}`;
    sub = rec.layoutTitle.replace(/^Registro Detalhe\s*[-–]?\s*/i, '');
  } else {
    title = rec.kindLabel;
    sub = rec.layoutTitle;
  }
  const flag = rec.issues && rec.issues.length ? ' ⚠' : '';
  return `<button type="button" class="tree-item ${rec.kind}${indentCls}${active}" data-line="${rec.lineNumber}">
      <span class="ln">L${rec.lineNumber}</span>
      <span class="name"><b>${esc(title)}${flag}</b><small>${esc(sub)}</small></span>
      <span class="badge">${badge}</span>
    </button>`;
}

function renderTree() {
  const data = state.data;
  // binding auxiliar usado por treeItem
  data.catalogServiceName = (rec) => {
    const lot = data.lotes.find((l) => l.numero === rec.lote);
    return lot ? lot.serviceName : '';
  };
  const parts = [];
  let lastLote = null;
  for (const rec of data.records) {
    const isDetailLike = rec.kind === 'detail' || rec.kind === 'lotInitial' || rec.kind === 'lotFinal';
    if (isDetailLike && lastLote !== rec.lote) {
      // não deveria acontecer (detalhe antes do header), mas mantém a ordem
      parts.push('<div class="tree-sep"></div>');
      lastLote = rec.lote;
    }
    if (rec.kind === 'lotHeader') {
      if (parts.length) parts.push('<div class="tree-sep"></div>');
      lastLote = rec.lote;
    }
    if (rec.kind === 'fileTrailer' && parts.length) parts.push('<div class="tree-sep"></div>');
    parts.push(treeItem(rec, { indent: isDetailLike }));
  }
  els.tree.innerHTML = `<h2>Registros</h2><div class="tree-inner">${parts.join('')}</div>`;
}

function currentRecord() {
  if (!state.data) return null;
  return state.data.records.find((r) => r.lineNumber === state.recordLine) || null;
}

function renderRecord() {
  const rec = currentRecord();
  if (!rec) return;

  // ---- cabeçalho do registro
  const chips = [];
  chips.push(`<span class="chip">Linha ${rec.lineNumber}</span>`);
  chips.push(`<span class="chip">Tipo ${esc(rec.tipo)} · ${esc(rec.kindLabel)}</span>`);
  if (rec.lote && rec.lote !== '0000' && rec.lote !== '9999') chips.push(`<span class="chip">Lote ${esc(rec.lote)}</span>`);
  if (rec.segmentKey) chips.push(`<span class="chip seg">Segmento ${esc(rec.segmentKey)}</span>`);
  if (rec.service) {
    const svc = CATALOG.services[rec.service] || '';
    chips.push(`<span class="chip num">Serviço ${esc(rec.service)}${svc ? ' · ' + esc(svc) : ''}</span>`);
  }
  if (rec.sectionName) chips.push(`<span class="chip">${esc(rec.sectionName)}</span>`);
  if (rec.length !== 240) chips.push(`<span class="chip" style="background:#fdeef0;color:#c0283a">${rec.length} posições</span>`);
  const notes = (rec.issues || []).map((m) => `<div class="note">⚠ ${esc(m)}</div>`).join('');
  els.recordHead.innerHTML = `<h2>${esc(rec.layoutTitle)}</h2><div class="chips">${chips.join('')}</div>${notes}`;

  renderStrip(rec);
  renderFieldDetail(rec);
  renderFieldsTable(rec);
}

function renderStrip(rec) {
  // régua: 1, 11, 21, ... 231
  let ruler = '';
  for (let start = 1; start <= 240; start += 10) {
    ruler += `<span class="tick">${start}</span>`;
  }
  els.ruler.innerHTML = ruler;

  // caracteres
  let chars = '';
  for (let col = 1; col <= 240; col++) {
    const ch = col <= rec.raw.length ? rec.raw[col - 1] : ' ';
    const isSpace = ch === ' ';
    chars += `<span class="ch${isSpace ? ' space' : ''}" data-col="${col}">${esc(displayChar(ch))}</span>`;
  }
  els.chars.innerHTML = chars;

  // blocos de campos
  let blocks = '';
  rec.fields.forEach((f, i) => {
    const left = (f.from - 1) * 10;
    const width = (f.to - f.from + 1) * 10;
    const narrow = width < 34 ? ' narrow' : '';
    const numCls = f.type === 'Num' ? ' num' : '';
    const title = `${f.code || '—'} · ${f.label} · posições ${f.from}–${f.to} · ${f.type}${f.decimals != null ? ' ' + f.digits + ',' + f.decimals : ' ' + f.digits}`;
    blocks += `<button type="button" class="fblock${numCls}${narrow}" data-index="${i}" title="${esc(title)}"
        style="left:${left}px;width:${width}px;--hue:${hueFor(i)}">
        <span class="fb-code">${esc(f.code || '—')}</span>
        <span class="fb-label">${esc(f.label)}</span>
      </button>`;
  });
  els.blocks.innerHTML = blocks;

  els.stripScroll.scrollLeft = 0;
  applySelection(rec);
}

function renderFieldDetail(rec) {
  const f = state.fieldIndex != null ? rec.fields[state.fieldIndex] : null;
  if (!f) {
    els.fieldDetail.innerHTML = `<p class="placeholder">Selecione um campo no mapa de posições ou na tabela abaixo para ver os detalhes. O registro tem <b>${rec.fields.length}</b> campo${rec.fields.length === 1 ? '' : 's'} mapeado${rec.fields.length === 1 ? '' : 's'} no manual.</p>`;
    return;
  }
  const interpretable = f.type === 'Num' && f.decimals != null && f.decimals > 0;
  const interpreted = interpretable ? formatNumeric(f.value, f.decimals) : null;
  const shownValue = f.value.length ? f.value.replace(/ /g, '␣') : '';
  const fmt = f.type === 'Num'
    ? `Numérico · ${f.digits}${f.decimals != null ? ' inteiros + ' + f.decimals + ' decimais' : ' dígitos'}`
    : `Alfanumérico · ${f.digits} posiç${f.digits === 1 ? 'ão' : 'ões'}`;
  const meta = [];
  meta.push(`<span>Posição: <b>${f.from}${f.to !== f.from ? '–' + f.to : ''}</b></span>`);
  meta.push(`<span>Formato: <b>${esc(fmt)}</b></span>`);
  meta.push(`<span>Default: <b>${f.default ? esc(f.default) : '—'}</b></span>`);
  meta.push(`<span>Referência no manual: <b>${f.ref ? esc(f.ref) : '—'}</b></span>`);
  if (interpreted != null) meta.push(`<span>Valor interpretado: <b class="fd-interp">${esc(interpreted)}</b></span>`);

  els.fieldDetail.innerHTML = `
    <div class="fd-top">
      <span class="fd-code">${esc(f.code || 'sem código')}</span>
      <span class="fd-pos">pos. ${f.from}${f.to !== f.from ? '–' + f.to : ''} (${f.to - f.from + 1})</span>
      <h3>${esc(f.label)}</h3>
    </div>
    <div class="fd-value">${shownValue ? esc(shownValue) : '<span style="color:#a3aec4">(vazio)</span>'}</div>
    <div class="fd-meta">${meta.join('')}</div>
  `;
}

function renderFieldsTable(rec) {
  const q = state.filter.trim().toLowerCase();
  const rows = [];
  rec.fields.forEach((f, i) => {
    if (q) {
      const hay = `${f.code} ${f.label} ${f.value} ${f.from} ${f.to} ${f.ref}`.toLowerCase();
      if (!hay.includes(q)) return;
    }
    const selected = state.fieldIndex === i ? ' class="sel"' : '';
    const rawVal = f.value.replace(/ /g, '·');
    const empty = f.value.trim() === '';
    const fmt = f.type === 'Num'
      ? `Num ${f.digits}${f.decimals != null ? ',' + f.decimals : ''}`
      : `Alfa ${f.digits}`;
    rows.push(`<tr data-index="${i}"${selected}>
        <td class="code">${esc(f.code || '—')}</td>
        <td class="pos">${f.from}${f.to !== f.from ? '–' + f.to : ''}</td>
        <td class="desc">${esc(f.label)}</td>
        <td class="val${empty ? ' empty' : ''}" title="${esc(f.value)}">${empty ? '(vazio)' : esc(rawVal)}</td>
        <td class="fmt">${esc(fmt)}</td>
        <td class="ref">${esc(f.ref || '—')}</td>
      </tr>`);
  });
  els.fieldsBody.innerHTML = rows.length
    ? rows.join('')
    : `<tr><td colspan="6" class="empty-row">Nenhum campo corresponde ao filtro "${esc(state.filter)}".</td></tr>`;
}

// ----------------------------------------------------------- seleção ------

function applySelection(rec) {
  // blocos
  els.blocks.querySelectorAll('.fblock').forEach((el) => {
    el.classList.toggle('sel', Number(el.dataset.index) === state.fieldIndex);
  });
  // caracteres
  const sel = state.fieldIndex != null ? rec.fields[state.fieldIndex] : null;
  els.chars.querySelectorAll('.ch').forEach((el) => {
    const col = Number(el.dataset.col);
    el.classList.toggle('sel', !!sel && col >= sel.from && col <= sel.to);
  });
  // linhas da tabela
  els.fieldsBody.querySelectorAll('tr[data-index]').forEach((tr) => {
    tr.classList.toggle('sel', Number(tr.dataset.index) === state.fieldIndex);
  });
}

function selectField(index, { scrollTable = false, scrollStrip = false } = {}) {
  const rec = currentRecord();
  if (!rec) return;
  state.fieldIndex = index;
  applySelection(rec);
  renderFieldDetail(rec);

  if (scrollStrip && index != null) {
    const f = rec.fields[index];
    const left = (f.from - 1) * 10;
    const right = f.to * 10;
    const box = els.stripScroll;
    const pad = 24;
    if (left - pad < box.scrollLeft) {
      box.scrollTo({ left: Math.max(0, left - pad), behavior: 'smooth' });
    } else if (right + pad > box.scrollLeft + box.clientWidth) {
      box.scrollTo({ left: right + pad - box.clientWidth, behavior: 'smooth' });
    }
  }
  if (scrollTable && index != null) {
    const tr = els.fieldsBody.querySelector(`tr[data-index="${index}"]`);
    if (tr) {
      const wrap = tr.closest('.table-wrap');
      const top = tr.offsetTop;
      if (top < wrap.scrollTop + 34 || top + tr.offsetHeight > wrap.scrollTop + wrap.clientHeight) {
        wrap.scrollTo({ top: Math.max(0, top - 40), behavior: 'smooth' });
      }
    }
  }
}

function selectRecord(lineNumber) {
  if (state.recordLine === lineNumber) return;
  state.recordLine = lineNumber;
  state.fieldIndex = null;
  state.filter = '';
  els.filter.value = '';
  renderTree();
  renderRecord();
}

// ------------------------------------------------------------- eventos ---

els.fileInput.addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  loadFromFile(file);
  e.target.value = '';
});

els.sampleBtn.addEventListener('click', loadSample);

['dragenter', 'dragover'].forEach((evt) => {
  els.dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    els.dropzone.classList.add('drag');
  });
});
['dragleave', 'drop'].forEach((evt) => {
  els.dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    els.dropzone.classList.remove('drag');
  });
});
els.dropzone.addEventListener('drop', (e) => {
  const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  loadFromFile(file);
});
// impede o navegador de abrir o arquivo se solto fora da área
['dragover', 'drop'].forEach((evt) => {
  window.addEventListener(evt, (e) => {
    e.preventDefault();
    if (evt === 'drop' && e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0] && state.data) {
      // fora da dropzone (que está oculta): ainda assim carrega
      loadFromFile(e.dataTransfer.files[0]);
    }
  });
});

els.tree.addEventListener('click', (e) => {
  const btn = e.target.closest('.tree-item');
  if (!btn) return;
  selectRecord(Number(btn.dataset.line));
});

els.blocks.addEventListener('click', (e) => {
  const btn = e.target.closest('.fblock');
  if (btn) selectField(Number(btn.dataset.index), { scrollTable: true });
});

els.blocks.addEventListener('mouseover', (e) => {
  const btn = e.target.closest('.fblock');
  const rec = currentRecord();
  if (!btn || !rec) return;
  const f = rec.fields[Number(btn.dataset.index)];
  els.chars.querySelectorAll('.ch.hover').forEach((el) => el.classList.remove('hover'));
  for (let c = f.from; c <= f.to; c++) {
    const el = els.chars.querySelector(`.ch[data-col="${c}"]`);
    if (el) el.classList.add('hover');
  }
});
els.blocks.addEventListener('mouseout', () => {
  els.chars.querySelectorAll('.ch.hover').forEach((el) => el.classList.remove('hover'));
});

els.chars.addEventListener('click', (e) => {
  const ch = e.target.closest('.ch');
  const rec = currentRecord();
  if (!ch || !rec) return;
  const col = Number(ch.dataset.col);
  const idx = rec.fields.findIndex((f) => col >= f.from && col <= f.to);
  if (idx >= 0) selectField(idx, { scrollTable: true });
});

els.fieldsBody.addEventListener('click', (e) => {
  const tr = e.target.closest('tr[data-index]');
  if (!tr) return;
  selectField(Number(tr.dataset.index), { scrollStrip: true });
});

els.filter.addEventListener('input', () => {
  state.filter = els.filter.value;
  const rec = currentRecord();
  if (rec) renderFieldsTable(rec);
});

// inicialização
if (els.manualVersion && CATALOG.version) {
  els.manualVersion.textContent = 'V' + CATALOG.version;
}
