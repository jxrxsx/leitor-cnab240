import { formatNumeric } from './parser.js';
import OCCURRENCES from './occurrences.js';
import { PAYMENT_FORMS } from './domains.js';
import { billingMovement, isBillingError } from './billing.js';

// Códigos de ocorrência G059 que indicam operação efetivada com sucesso
// (descrições "Efetivad(a)" ou "com Sucesso" no manual FEBRABAN).
export const SUCCESS_CODES = new Set([
  '00', '03', 'BD', 'BE', 'BF', 'BN', 'BO', 'BP', 'BQ', 'BR', 'BS',
]);

// Regras de agrupamento por seção do lote (serviço do header de lote).
// starters: segmentos que iniciam um movimento; complements: segmentos que
// pertencem ao movimento aberto pelo último starter.
const SECTION_RULES = {
  '3.1.2': { type: 'Pagamento', starters: ['A'], complements: ['B', 'C', 'X-01', 'Z'] },
  '3.1.3': { type: 'Pagamento de título', starters: ['J'], complements: ['J-52', 'X-02', 'Z'] },
  '3.1.4': { type: 'Tributo', starters: ['O', 'N'], complements: ['W', 'Z', 'B'] },
  '3.1.5': { type: 'Duplicata', starters: ['D-01', 'D-02'], complements: ['X-10', 'X-11', 'Z'] },
  '3.2.2': {
    type: 'Cobrança',
    starters: ['P', 'T'],
    complements: ['Q', 'R', 'S', 'U', 'X-03', 'X-04'],
    complementPrefixes: ['Y-'],
  },
  '3.2.3': { type: 'Boleto eletrônico', starters: ['G'], complements: ['H', 'X-05'], complementPrefixes: ['Y-'] },
  '3.2.4': { type: 'Alegação do pagador', starters: ['Y-02'], complements: [] },
  '3.3.2': { type: 'Extrato', starters: ['E'], complements: ['X-06', 'X-07'] },
  '3.4.2': { type: 'Débito em conta', starters: ['A'], complements: ['B', 'C', 'Z'] },
  '3.5.2': { type: 'Vendor', starters: ['K'], complements: ['L', 'M', 'N'] },
  '3.6.2': { type: 'Custódia de cheques', starters: ['D'], complements: [] },
  '3.7.2': { type: 'Extrato para gestão de caixa', starters: ['F'], complements: ['I', 'X-08', 'X-09'] },
  '3.8.2': { type: 'Empréstimo por consignação', starters: ['H'], complements: [] },
  '3.9.2': { type: 'Compror', starters: ['A'], complements: ['B', 'C', 'I', 'J', 'Z'] },
};

// Usado quando o lote não tem seção conhecida (serviço fora do catálogo).
const DEFAULT_STARTERS = new Set([
  'A', 'P', 'T', 'J', 'O', 'N', 'G', 'E', 'F', 'K', 'D', 'D-01', 'D-02', 'H', 'Y-02',
]);

const EXTRATO_SECTIONS = new Set(['3.3.2', '3.7.2']);

const PATTERNS = {
  name: [
    /Nome do (?:Favorecido|Pagador|Sacado|Cedente|Benefici[áa]rio(?! Final)|Contribuinte)/i,
    /Nome do Comprador/i,
    /Nome da Concession[áa]ria/i,
    /\bNome\b/i,
  ],
  historic: /Descri[çc][ãa]o Hist[óo]rico/i,
  cpfCnpj: /CPF\s*\/\s*CNPJ/i,
  bank: /C[óo]digo do Banco do (?:Favorecido|Pagador|Sacado)|C[óo]digo do Banco na Conta do D[ée]bito/i,
  agency: /Ag\. Mantenedora|C[óo]digo (?:da )?Ag[êe]ncia/i,
  agencyDv: /D[íi]gito Verificador da Ag[êe]ncia/i,
  account: /N[úu]mero da Conta Corrente/i,
  accountAlt: /Conta Corrente para D[ée]bito/i,
  accountDv: /D[íi]gito Verificador da Conta\b/i,
  amount: [
    /Valor (?:Pago|L[íi]quido)|Vlr (?:Pago|L[íi]quido)|Valor do (?:Total do )?(?:Pagamento|Lan[çc]amento|D[ée]bito|Real)|Valor (?:do )?Lan[çc]amento/i,
    /Valor (?:Nominal|do T[íi]tulo|da Duplicata)(?: do T[íi]tulo)?/i,
    /\bValor\b/i,
  ],
  date: [
    /Data (?:do Pagamento|do D[ée]bito|do Lan[çc]amento|Real|da Ocorr[êe]ncia|do Cr[ée]dito|da Baixa|da Captura)/i,
    /(?:^|\b)Vencimento\b/i,
    /(?:^|\s)Data\b/i,
  ],
  document: /N[º°] do Docum\.? Atribu[íi]do p\/ Empresa|Seu N[úu]mero|Seu n[úu]mero|N[º°] do Doc(?:to|um)\.? Atribu[íi]do pela Empresa|N[º°] do Documento|N[úu]mero do Documento|N[º°] Documento/i,
  nossoNumero: /Nosso N[úu]mero|Nosso-N[úu]mero|N[º°] do Doc(?:to|um)\.? Atribu[íi]do pelo Banco/i,
  movementCode: /Movimento Retorno/i,
  tipoServico: /Tipo do Servi[çc]o|Tipo de Servi[çc]o/i,
  formaLancamento: /Forma de Lan[çc]amento/i,
};

function clean(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ');
}

function ruleFor(section) {
  return SECTION_RULES[section] || null;
}

function isStarter(rule, key) {
  if (!key) return false;
  if (!rule) return DEFAULT_STARTERS.has(key);
  return rule.starters.includes(key);
}

function isComplement(rule, key) {
  if (!key) return false;
  if (!rule) return !DEFAULT_STARTERS.has(key);
  if (rule.complements.includes(key)) return true;
  return (rule.complementPrefixes || []).some((prefix) => key.startsWith(prefix));
}

function findInFields(fields, pattern, accept) {
  for (const field of fields || []) {
    if (pattern.test(field.label) && (!accept || accept(field))) return field;
  }
  return null;
}

function findField(records, pattern, accept) {
  for (const rec of records) {
    const field = findInFields(rec.fields, pattern, accept);
    if (field) return field;
  }
  return null;
}

function findByPatterns(records, patterns, accept) {
  for (const pattern of patterns) {
    const field = findField(records, pattern, accept);
    if (field) return field;
  }
  return null;
}

function hasValue(field) {
  return !!clean(field?.value);
}

function findName(records, section) {
  const patterns = EXTRATO_SECTIONS.has(section) ? [PATTERNS.historic, ...PATTERNS.name] : PATTERNS.name;
  return clean(findByPatterns(records, patterns, hasValue)?.value);
}

/** Localiza o par "Tipo de Inscrição" + "Número de Inscrição" (pagador, favorecido, sacado…). */
function findInscricao(records) {
  for (const strict of [true, false]) {
    let tipo = null;
    for (const rec of records) {
      for (const field of rec.fields || []) {
        const label = field.label || '';
        if (/Tipo de Inscri[çc][ãa]o/i.test(label)) {
          if (strict && (/Empresa/i.test(label) || /Benefici[áa]rio Final/i.test(label))) {
            tipo = null;
            continue;
          }
          tipo = clean(field.value);
          continue;
        }
        if (tipo === null) continue;
        if (!/Inscri[çc][ãa]o/i.test(label) || /Tipo de Inscri/i.test(label)) continue;
        if (!/N[úu]mero|N[º°]/i.test(label)) continue;
        const numero = clean(field.value);
        if (numero) return { tipo, numero };
      }
    }
  }
  return null;
}

function findValueField(records) {
  const accept = (allowZero) => (field) => {
    if (field.type !== 'Num' || field.decimals !== 2) return false;
    const raw = String(field.value ?? '').trim();
    if (!/^\d+$/.test(raw)) return false;
    return allowZero || Number(raw) > 0;
  };
  return (
    findByPatterns(records, PATTERNS.amount, accept(false)) ||
    findByPatterns(records, PATTERNS.amount, accept(true))
  );
}

function findDateField(records) {
  const accept = (field) => {
    const raw = String(field.value ?? '').trim();
    return /^\d{8}$/.test(raw) && !/^0+$/.test(raw);
  };
  return findByPatterns(records, PATTERNS.date, accept);
}

function findOccurrenceField(records) {
  let fallback = null;
  for (const rec of records) {
    for (const field of rec.fields || []) {
      if (field.from !== 231 || field.to !== 240) continue;
      if (!/ocorr/i.test(field.label || '')) continue;
      if (!fallback) fallback = field;
      if (hasValue(field)) return field;
    }
  }
  return fallback;
}

function billingOccurrences(records, bank) {
  const field = findField(records, PATTERNS.movementCode, (f) => /^[0-9A-Za-z]{2}$/.test(clean(f.value)));
  if (!field) return null;
  const code = clean(field.value).toUpperCase();
  const info = billingMovement(code, bank);
  const text = info?.text || 'Código de movimento não catalogado nos manuais FEBRABAN/Sicredi.';
  const error = !!info?.text && isBillingError(info.text);
  return {
    raw: code,
    codes: [code],
    success: info?.text ? !error : null,
    descriptions: [{ code, text }],
  };
}

/** Texto para comparação na busca: minúsculas e sem acentos. */
export function normalizeSearch(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** DDMMAAAA -> DD/MM/AAAA. Retorna '' para valor inválido ou zerado. */
export function formatDate(raw) {
  const v = String(raw ?? '').trim();
  if (!/^\d{8}$/.test(v) || /^0+$/.test(v)) return '';
  return `${v.slice(0, 2)}/${v.slice(2, 4)}/${v.slice(4, 8)}`;
}

/** Aplica máscara de CPF (tipo 1) ou CNPJ (tipo 2) quando o tamanho confere. */
export function formatCnpjCpf(tipo, raw) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits) return '';
  if (tipo === '1') {
    // O campo tem 14 posições; o CPF pode vir com zeros à esquerda.
    const cpf = digits.replace(/^0+(?=\d)/, '');
    return cpf.length === 11 ? cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : cpf;
  }
  if (tipo === '2' && digits.length === 14) {
    return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  }
  return digits;
}

/** Valor numérico com 2 decimais -> { amount, text: 'R$ 1.500,00' }. */
export function moneyFromRaw(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits) return { amount: 0, text: '' };
  return { amount: Number(digits) / 100, text: `R$ ${formatNumeric(digits, 2)}` };
}

/**
 * Campo de ocorrências (10 posições, até 5 códigos de 2 caracteres).
 * success = null quando o campo está vazio.
 */
export function parseOccurrences(raw) {
  const compact = String(raw ?? '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  if (!compact) return { raw: '', codes: [], success: null, descriptions: [] };
  const parts = [];
  for (let i = 0; i < compact.length; i += 2) parts.push(compact.slice(i, i + 2));
  const codes = [...new Set(parts)];
  return {
    raw: compact,
    codes,
    success: codes.every((code) => SUCCESS_CODES.has(code)),
    descriptions: codes.map((code) => ({
      code,
      text: OCCURRENCES[code] || 'Código não catalogado no manual FEBRABAN.',
    })),
  };
}

function occurrenceStatus(occurrences) {
  if (occurrences.success === null) {
    if (occurrences.codes.length) {
      return {
        label: occurrences.codes.join(' '),
        kind: 'neutral',
        title: occurrences.descriptions.map((d) => `${d.code} - ${d.text}`).join(' | '),
      };
    }
    return { label: '—', kind: 'neutral', title: 'Sem ocorrência de retorno' };
  }
  if (occurrences.success) {
    const first = occurrences.descriptions[0];
    return { label: 'OK', kind: 'ok', title: first ? `${first.code} - ${first.text}` : 'OK' };
  }
  return {
    label: occurrences.codes.join(' '),
    kind: 'warn',
    title: occurrences.descriptions.map((d) => `${d.code} - ${d.text}`).join(' | '),
  };
}

function countSegments(records) {
  const counts = {};
  for (const rec of records) {
    if (rec.kind !== 'detail') continue;
    const key = rec.segmentKey || rec.segmento || '?';
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

/**
 * Agrupa os registros de detalhe em movimentos, por lote.
 * Cada segmento "starter" da seção do lote (A, P, T, J, O, N, G, E, F, K, D,
 * D-01, D-02, H, Y-02) abre um movimento; os segmentos complementares do lote
 * (B, C, Q, R, S, U, J-52, W, Z, Y-nn…) entram no movimento aberto.
 */
function groupDetails(data) {
  const lotByNum = new Map((data.lotes || []).map((lot) => [lot.numero, lot]));
  const groups = [];
  let current = null;
  let currentLot = null;
  let currentRule = null;

  for (const rec of data.records || []) {
    if (rec.kind !== 'detail') {
      current = null;
      currentLot = null;
      currentRule = null;
      continue;
    }
    if (rec.lote !== currentLot) {
      current = null;
      currentLot = rec.lote;
      const lot = lotByNum.get(rec.lote) || null;
      currentRule = ruleFor(lot?.section || rec.section);
    }
    const key = rec.segmentKey || rec.segmento || '';
    // Se o segmento não pertence à regra do lote (ex.: J/J-52 em lote com
    // serviço de pagamentos), usa a regra da seção do próprio segmento.
    if (currentRule && !isStarter(currentRule, key) && !isComplement(currentRule, key)) {
      const own = ruleFor(rec.section);
      if (own && isStarter(own, key)) currentRule = own;
    }
    if (current && isComplement(currentRule, key) && !isStarter(currentRule, key)) {
      current.push(rec);
    } else {
      current = [rec];
      groups.push({ records: current, rule: currentRule });
    }
  }

  return groups.map(({ records, rule }) => {
    const main = records[0];
    const lot = lotByNum.get(main.lote) || null;
    const section = lot?.section || main.section || null;
    return { records, main, lot, section, rule: rule || ruleFor(section) };
  });
}

function buildMovement({ records: recs, main, lot, section, rule }, index, data) {
  const lotFields = lot?.header?.fields || [];

  const name = findName(recs, section);

  let cpfCnpj = '';
  const cpfField = findField(recs, PATTERNS.cpfCnpj, hasValue);
  if (cpfField) {
    cpfCnpj = clean(cpfField.value);
  } else {
    const inscricao = findInscricao(recs);
    if (inscricao) cpfCnpj = formatCnpjCpf(inscricao.tipo, inscricao.numero);
  }

  const bank = clean(findField(recs, PATTERNS.bank, hasValue)?.value) || clean(data.summary?.banco);
  const agency = clean(findField(recs, PATTERNS.agency, (f) => hasValue(f) && !/D[íi]gito/i.test(f.label))?.value);
  const agencyDv = clean(findField(recs, PATTERNS.agencyDv, hasValue)?.value);
  const account = clean(
    (findField(recs, PATTERNS.account, hasValue) || findField(recs, PATTERNS.accountAlt, hasValue))?.value
  );
  const accountDv = clean(findField(recs, PATTERNS.accountDv, hasValue)?.value);
  const agencyFull = agency ? `${agency}${agencyDv ? `-${agencyDv}` : ''}` : '';
  const accountFull = account ? `${account}${accountDv ? `-${accountDv}` : ''}` : '';

  const money = moneyFromRaw(findValueField(recs)?.value);
  const date = formatDate(findDateField(recs)?.value);
  const document = clean(findField(recs, PATTERNS.document, hasValue)?.value);
  const ourNumber = clean(findField(recs, PATTERNS.nossoNumero, hasValue)?.value);

  const occurrenceField = findOccurrenceField(recs);
  let occurrences;
  if (occurrenceField) {
    occurrences = parseOccurrences(occurrenceField.value);
  } else if (section === '3.2.2') {
    occurrences = billingOccurrences(recs, data.summary?.banco) || parseOccurrences('');
  } else {
    occurrences = parseOccurrences('');
  }
  const status = occurrenceStatus(occurrences);

  const serviceCode = lot?.service || clean(findInFields(lotFields, PATTERNS.tipoServico)?.value);
  const serviceName = lot?.serviceName || '';
  const paymentFormCode = clean(findInFields(lotFields, PATTERNS.formaLancamento)?.value);
  const paymentFormName = PAYMENT_FORMS[paymentFormCode] || '';

  const lotLabel = String(main.lote || '').replace(/^0+(?=\d)/, '');
  const sequence = String(main.raw || '').slice(8, 13).trim();
  const segment = main.segmentKey || main.segmento || '';
  const segments = [...new Set(recs.map((r) => r.segmentKey || r.segmento || '').filter(Boolean))];
  const segmentsLabel = segments.join(' ');
  const typeName = rule?.type || '';

  const searchText = normalizeSearch(
    [
      main.lineNumber,
      lotLabel,
      sequence,
      name,
      cpfCnpj,
      bank,
      agencyFull,
      accountFull,
      money.text,
      date,
      document,
      ourNumber,
      segment,
      segmentsLabel,
      typeName,
      serviceCode,
      serviceName,
      paymentFormCode,
      paymentFormName,
      occurrences.codes.join(' '),
      ...occurrences.descriptions.map((d) => d.text),
      status.label,
      status.title,
    ].join(' ')
  );

  return {
    id: `m-${index + 1}`,
    lineNumber: main.lineNumber,
    lot: main.lote,
    lotLabel,
    sequence,
    segment,
    segments,
    segmentsLabel,
    typeName,
    name,
    cpfCnpj,
    bank,
    agency: agencyFull,
    account: accountFull,
    amount: money.amount,
    amountFormatted: money.text,
    date,
    document,
    ourNumber,
    occurrences,
    status,
    serviceCode,
    serviceName,
    paymentFormCode,
    paymentFormName,
    records: recs,
    searchText,
  };
}

/**
 * Agrupa os registros de detalhe em movimentos e extrai as colunas da tabela.
 * Cobre os segmentos do catálogo FEBRABAN 240 (e os usados pelo manual Sicredi).
 */
export function buildMovements(data) {
  const records = data.records || [];
  const groups = groupDetails(data);
  const movements = groups.map((group, index) => buildMovement(group, index, data));

  const totals = {
    count: movements.length,
    value: movements.reduce((sum, m) => sum + (m.amount || 0), 0),
    withError: movements.filter((m) => m.occurrences.success === false).length,
    withOccurrence: movements.filter((m) => m.occurrences.success !== null || m.occurrences.codes.length > 0).length,
    segments: countSegments(records),
    hasSegmentA: records.some((r) => r.kind === 'detail' && r.segmentKey === 'A'),
  };

  return { movements, totals };
}

const CSV_COLUMNS = [
  ['Linha', (m) => m.lineNumber],
  ['Tipo', (m) => m.typeName],
  ['Lote', (m) => m.lotLabel],
  ['Sequência', (m) => m.sequence],
  ['Segmento', (m) => m.segmentsLabel || m.segment],
  ['Nome', (m) => m.name],
  ['CPF/CNPJ', (m) => m.cpfCnpj],
  ['Banco', (m) => m.bank],
  ['Agência', (m) => m.agency],
  ['Conta', (m) => m.account],
  ['Valor', (m) => (m.amount ? m.amount.toFixed(2).replace('.', ',') : '')],
  ['Data', (m) => m.date],
  ['Documento', (m) => m.document],
  ['Nosso número', (m) => m.ourNumber],
  ['Ocorrências', (m) => m.occurrences.codes.join(' ')],
  ['Descrição das ocorrências', (m) => m.occurrences.descriptions.map((d) => d.text).join(' | ')],
];

function csvCell(value) {
  const text = String(value ?? '');
  return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Gera o CSV dos movimentos informados (separador ';'). */
export function movementsToCsv(movements) {
  const lines = [CSV_COLUMNS.map(([title]) => csvCell(title)).join(';')];
  for (const m of movements) {
    lines.push(CSV_COLUMNS.map(([, get]) => csvCell(get(m))).join(';'));
  }
  return lines.join('\r\n');
}
