import CATALOG from './catalog.js';

/** Texto do arquivo -> linhas sem CR/BOM. Linhas vazias no fim são removidas. */
export function normalizeText(text) {
  return String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

export function toLines(text) {
  const lines = normalizeText(text).split('\n');
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/** Fatia 1-based inclusiva, sem lançar erro se a linha for curta. */
export function cut(line, from, to) {
  return line.slice(from - 1, to);
}

export function sectionForService(catalog, service) {
  return (catalog.serviceSection && catalog.serviceSection[service]) || null;
}

function pickVariant(variants, section) {
  if (!variants || !variants.length) return null;
  return variants.find((v) => v.section === section) || variants[0];
}

/**
 * Chave do segmento de um registro tipo 3.
 * X-nn: posições 16-17 | Y-nn: 18-19 | J-52: 18-19 | D-01/D-02: 16-17 | I-11: 18-19
 */
export function segmentKey(line, service) {
  const seg = line[13] || '';
  if (!seg) return '';
  if (seg === 'X') return 'X-' + cut(line, 16, 17).trim();
  if (seg === 'Y') return 'Y-' + cut(line, 18, 19).trim();
  if (seg === 'J') {
    const k = cut(line, 18, 19).trim();
    return k === '52' ? 'J-52' : 'J';
  }
  if (seg === 'D') {
    const k = cut(line, 16, 17).trim();
    return k === '01' || k === '02' ? 'D-' + k : 'D';
  }
  if (seg === 'I') {
    return cut(line, 18, 19).trim() === '11' ? 'I-11' : 'I';
  }
  return seg;
}

const GENERIC_FIELD = {
  code: '',
  label: 'Registro sem layout no catálogo (conteúdo bruto)',
  from: 1,
  to: 240,
  digits: 240,
  decimals: null,
  type: 'Alfa',
  default: '',
  ref: '',
};

function genericLayout(title) {
  return { title, section: null, sectionName: '', fields: [GENERIC_FIELD] };
}

/** Escolhe o layout (tabela de campos) para um registro. */
export function layoutForRecord(catalog, { line, tipo, service }) {
  const section = sectionForService(catalog, service);
  const secName = (section && catalog.sections && catalog.sections[section]) || '';
  if (tipo === '0') {
    return { layout: catalog.fileHeader, section: null, sectionName: '' };
  }
  if (tipo === '9') {
    return { layout: catalog.fileTrailer, section: null, sectionName: '' };
  }
  if (tipo === '1') {
    const layout = (section && catalog.lotHeader[section]) || catalog.lotHeaderDefault;
    return { layout: layout || genericLayout('Registro Header de Lote'), section, sectionName: secName };
  }
  if (tipo === '5') {
    const layout = (section && catalog.lotTrailer[section]) || catalog.lotTrailerDefault;
    return { layout: layout || genericLayout('Registro Trailer de Lote'), section, sectionName: secName };
  }
  if (tipo === '3') {
    const key = segmentKey(line, service);
    const variant = pickVariant(catalog.segments[key], section);
    return {
      layout: variant || genericLayout('Segmento ' + (key || '?') + ' (sem layout no catálogo)'),
      section: variant ? variant.section : section,
      sectionName: variant ? variant.sectionName : secName,
      segmentKey: key,
    };
  }
  if (tipo === '2') {
    const variant = pickVariant(catalog.segments['SALDO-INICIAL'], section);
    return { layout: variant || genericLayout('Registro Inicial do Lote'), section, sectionName: secName };
  }
  if (tipo === '4') {
    const variant = pickVariant(catalog.segments['SALDO-FINAL'], section);
    return { layout: variant || genericLayout('Registro Final do Lote'), section, sectionName: secName };
  }
  return { layout: genericLayout('Tipo de registro desconhecido (' + (tipo || '?') + ')'), section, sectionName: secName };
}

function buildFields(line, layout) {
  return layout.fields.map((def, index) => ({
    index,
    code: def.code,
    label: def.label || '(campo sem nome no manual)',
    from: def.from,
    to: def.to,
    digits: def.digits,
    decimals: def.decimals,
    type: def.type,
    default: def.default,
    ref: def.ref,
    value: cut(line, def.from, def.to),
  }));
}

const KIND_LABELS = {
  fileHeader: 'Header de Arquivo',
  fileTrailer: 'Trailer de Arquivo',
  lotHeader: 'Header de Lote',
  lotTrailer: 'Trailer de Lote',
  detail: 'Detalhe',
  lotInitial: 'Registro Inicial do Lote',
  lotFinal: 'Registro Final do Lote',
  unknown: 'Desconhecido',
};

/** Converte um valor Numérico com decimais em texto pt-BR (ex.: 000000001500000 -> 1.500,00). */
export function formatNumeric(value, decimals) {
  if (decimals == null) return null;
  const digits = value.replace(/\D/g, '');
  if (!digits) return null;
  const padded = digits.padStart(decimals + 1, '0');
  const intPart = (padded.slice(0, padded.length - decimals) || '0').replace(/^0+(?=\d)/, '');
  const decPart = padded.slice(padded.length - decimals);
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decimals > 0 ? grouped + ',' + decPart : grouped;
}

/**
 * Faz o parse completo do arquivo.
 * @param {string} text conteúdo do arquivo
 * @param {object} catalog catálogo (padrão: catalog.js)
 */
export function parseCnab(text, catalog = CATALOG) {
  const lines = toLines(text);
  const records = [];
  const issues = [];
  const lotMap = new Map();
  let service = '';
  let lastServiceSection = null;

  const addIssue = (lineNumber, level, message) => issues.push({ lineNumber, level, message });

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const lineNumber = i + 1;
    const length = raw.length;
    const tipo = raw.length >= 8 ? raw[7] : '';
    const lote = raw.length >= 7 ? raw.slice(3, 7) : '';
    const banco = raw.length >= 3 ? raw.slice(0, 3) : '';
    const isDetail = tipo === '3';

    if (length !== 240) {
      addIssue(lineNumber, 'error', `Linha com ${length} posições. O padrão exige 240.`);
    }

    if (tipo === '1') {
      const s = cut(raw, 10, 11);
      if (/^\d{2}$/.test(s)) service = s;
    }

    const { layout, section, sectionName, segmentKey: sk } = layoutForRecord(catalog, { line: raw, tipo, service });
    if (tipo === '1' || tipo === '3' || tipo === '5') {
      if (section) lastServiceSection = section;
    }

    let kind = 'unknown';
    if (tipo === '0') kind = 'fileHeader';
    else if (tipo === '9') kind = 'fileTrailer';
    else if (tipo === '1') kind = 'lotHeader';
    else if (tipo === '5') kind = 'lotTrailer';
    else if (tipo === '3') kind = 'detail';
    else if (tipo === '2') kind = 'lotInitial';
    else if (tipo === '4') kind = 'lotFinal';

    const record = {
      lineNumber,
      raw,
      length,
      banco,
      lote,
      tipo,
      kind,
      kindLabel: KIND_LABELS[kind],
      segmento: isDetail ? (raw[13] || '') : '',
      segmentKey: sk || '',
      service: (tipo === '1' || isDetail || tipo === '5') ? service : '',
      section: section || null,
      sectionName: sectionName || '',
      layoutTitle: layout.title,
      layoutGeneric: layout === null || layout.title === undefined,
      fields: buildFields(raw, layout),
      issues: [],
    };

    if (isDetail && !sk) {
      addIssue(lineNumber, 'warn', 'Não foi possível identificar o segmento (posição 14 vazia).');
    }
    if (isDetail && sk && !catalog.segments[sk]) {
      record.issues.push('Segmento ' + sk + ' sem layout no catálogo.');
      addIssue(lineNumber, 'warn', `Segmento "${sk}" não encontrado no catálogo. Campos exibidos de forma genérica.`);
    }
    if (kind === 'unknown') {
      addIssue(lineNumber, 'warn', `Tipo de registro desconhecido: "${tipo}".`);
    }

    records.push(record);

    if (lote && lote !== '0000' && lote !== '9999') {
      if (!lotMap.has(lote)) {
        lotMap.set(lote, {
          numero: lote,
          service: '',
          serviceName: '',
          section: null,
          sectionName: '',
          header: null,
          trailer: null,
          records: [],
        });
      }
      const lot = lotMap.get(lote);
      if (tipo === '1') {
        lot.header = record;
        lot.service = service;
        lot.serviceName = (catalog.services && catalog.services[service]) || '';
        lot.section = lastServiceSection;
        lot.sectionName = (lot.section && catalog.sections && catalog.sections[lot.section]) || '';
      } else if (tipo === '5') {
        lot.trailer = record;
      } else {
        lot.records.push(record);
      }
    }
  }

  const lotes = Array.from(lotMap.values());
  const first = records[0];
  const last = records[records.length - 1];

  // ---- validações estruturais ----
  if (records.length === 0) {
    addIssue(0, 'error', 'Arquivo vazio.');
  } else {
    if (!first || first.tipo !== '0') addIssue(first ? first.lineNumber : 1, 'error', 'O arquivo não começa com o Header de Arquivo (tipo 0).');
    if (!last || last.tipo !== '9') addIssue(last ? last.lineNumber : records.length, 'error', 'O arquivo não termina com o Trailer de Arquivo (tipo 9).');
    if (first && first.tipo === '0' && !cut(first.raw, 144, 151).trim()) addIssue(first.lineNumber, 'warn', 'Data de geração vazia no Header de Arquivo.');
  }

  for (const lot of lotes) {
    if (!lot.header) addIssue(lot.records[0] ? lot.records[0].lineNumber : 0, 'error', `Lote ${lot.numero} sem Header de Lote (tipo 1).`);
    if (!lot.trailer) addIssue(lot.records[lot.records.length - 1] ? lot.records[lot.records.length - 1].lineNumber : 0, 'warn', `Lote ${lot.numero} sem Trailer de Lote (tipo 5).`);
    if (lot.trailer) {
      // A posição da quantidade de registros varia por serviço (ex.: 18-23 em
      // pagamentos/cobrança, 171-176 no extrato de conciliação, 16-21 na consignação).
      const countField = (lot.trailer.fields || []).find(
        (f) => /qtde|qtd|quantidade/i.test(f.label) && /registros/i.test(f.label)
      );
      const informed = countField ? String(countField.value || '').trim() : '';
      const count = lot.records.length + (lot.header ? 1 : 0) + 1;
      if (/^\d+$/.test(informed) && Number(informed) !== count) {
        addIssue(lot.trailer.lineNumber, 'warn', `Trailer do lote ${lot.numero} informa ${Number(informed)} registros, mas o lote tem ${count}.`);
      }
    }
  }

  const fileTrailer = records.find((r) => r.kind === 'fileTrailer') || null;
  if (fileTrailer) {
    const informedLots = cut(fileTrailer.raw, 18, 23);
    const informedRecs = cut(fileTrailer.raw, 24, 29);
    if (/^\d{6}$/.test(informedLots) && Number(informedLots) !== lotes.length) {
      addIssue(fileTrailer.lineNumber, 'warn', `Trailer do arquivo informa ${Number(informedLots)} lote(s), mas o arquivo tem ${lotes.length}.`);
    }
    if (/^\d{6}$/.test(informedRecs) && Number(informedRecs) !== records.length) {
      addIssue(fileTrailer.lineNumber, 'warn', `Trailer do arquivo informa ${Number(informedRecs)} registro(s), mas o arquivo tem ${records.length}.`);
    }
  }

  const fileHeader = records.find((r) => r.kind === 'fileHeader') || null;
  const summary = {
    banco: fileHeader ? cut(fileHeader.raw, 1, 3) : '',
    bancoNome: fileHeader ? cut(fileHeader.raw, 103, 132).trim() : '',
    empresa: fileHeader ? cut(fileHeader.raw, 73, 102).trim() : '',
    dataGeracao: fileHeader ? cut(fileHeader.raw, 144, 151) : '',
    horaGeracao: fileHeader ? cut(fileHeader.raw, 152, 157) : '',
    remessaRetorno: fileHeader ? cut(fileHeader.raw, 143, 143) : '',
    totalLines: lines.length,
    totalLotes: lotes.length,
    totalRegistros: records.length,
    totalDetalhes: records.filter((r) => r.kind === 'detail').length,
    linhasInvalidas: records.filter((r) => r.length !== 240).length,
  };

  return {
    catalogVersion: catalog.version,
    catalogDate: catalog.date,
    records,
    lotes,
    fileHeader,
    fileTrailer,
    issues,
    summary,
  };
}

export { CATALOG };
