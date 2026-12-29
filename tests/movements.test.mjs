import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import CATALOG from '../src/catalog.js';
import { parseCnab } from '../src/parser.js';
import { billingMovement, isBillingError } from '../src/billing.js';
import { buildMovements, movementsToCsv } from '../src/movements.js';

// ------------------------------------------------------------------ helpers ---

function line(parts) {
  const buf = new Array(240).fill(' ');
  for (const [start, text] of parts) {
    [...String(text)].forEach((ch, i) => {
      const pos = start - 1 + i;
      if (pos >= 0 && pos < 240) buf[pos] = ch;
    });
  }
  return buf.join('');
}

const z = (n, w) => String(n).padStart(w, '0');
const t = (s, w) => String(s).slice(0, w).padEnd(w, ' ');

function parsed(lines) {
  const data = parseCnab(lines.join('\r\n'), CATALOG);
  return { data, ...buildMovements(data) };
}

function headerArquivo(banco, tipo, nome = 'SICREDI') {
  return line([
    [1, banco], [4, '0000'], [8, '0'], [9, ' '.repeat(9)],
    [18, '2'], [19, '12345678000199'], [33, t('1', 20)],
    [53, '12345'], [58, '6'], [59, z(123456, 12)], [71, '7'], [72, ' '],
    [73, t('EMPRESA EXEMPLO LTDA', 30)], [103, t(nome, 30)], [133, ' '.repeat(10)],
    [143, tipo], [144, '19122026'], [152, '090000'], [158, '000001'], [164, '103'], [167, '01600'],
  ]);
}

function trailerArquivo(banco, registros, lotes = 1) {
  return line([
    [1, banco], [4, '9999'], [8, '9'], [9, ' '.repeat(9)],
    [18, z(lotes, 6)], [24, z(registros, 6)], [30, '000000'],
  ]);
}

function headerLoteCobranca(banco, operacao) {
  return line([
    [1, banco], [4, '0001'], [8, '1'], [9, operacao], [10, '01'], [12, '  '], [14, '040'], [17, ' '],
    [18, '2'], [19, z(12345678000199, 15)], [34, t('', 20)],
    [54, '12345'], [59, ' '], [60, z(123456, 12)], [72, '7'], [73, ' '],
    [74, t('EMPRESA EXEMPLO LTDA', 30)], [104, t('', 40)], [144, t('', 40)],
    [184, '00000001'], [192, '19122026'], [200, '00000000'],
  ]);
}

function trailerLoteCobranca(banco, qtd) {
  return line([[1, banco], [4, '0001'], [8, '5'], [9, ' '.repeat(9)], [18, z(qtd, 6)]]);
}

function segT(seq, codigo, doc, nome, cpf, motivo = '') {
  return line([
    [1, '748'], [4, '0001'], [8, '3'], [9, z(seq, 5)], [14, 'T'], [15, ' '], [16, codigo],
    [18, '12345'], [23, '6'], [24, z(123456, 12)], [36, '7'], [37, ' '],
    [38, t('1920000000000012345D', 20)], [58, '1'], [59, t(doc, 15)],
    [74, '19122026'], [82, z(150000, 15)], [97, '000'], [100, '00000'], [105, '0'],
    [106, t('', 25)], [131, '09'], [133, '1'], [134, t(cpf, 15)],
    [149, t(nome, 40)], [189, z(0, 10)], [199, z(0, 15)], [214, t(motivo, 10)],
  ]);
}

function segU(seq, codigo, pago, data) {
  return line([
    [1, '748'], [4, '0001'], [8, '3'], [9, z(seq, 5)], [14, 'U'], [15, ' '], [16, codigo],
    [18, z(0, 15)], [33, z(0, 15)], [48, z(0, 15)], [63, z(0, 15)],
    [78, z(pago, 15)], [93, z(pago, 15)], [108, z(0, 15)], [123, z(0, 15)],
    [138, data], [146, '20122026'], [166, z(0, 15)], [211, '000'], [214, z(0, 20)],
  ]);
}

function retornoCobranca() {
  return [
    headerArquivo('748', '2'),
    headerLoteCobranca('748', 'T'),
    segT(1, '06', 'DOC12345', 'MARIA DA SILVA', '00012345678901'),
    segU(2, '06', 150000, '19122026'),
    segT(3, '03', 'DOC99999', 'CARLOS PEREIRA', '00098765432100', '08'),
    segU(4, '03', 0, '19122026'),
    trailerLoteCobranca('748', 6),
    trailerArquivo('748', 8),
  ];
}

// -------------------------------------------------------------------- testes ---

test('retorno de cobrança: agrupa T + U e lê o código de movimento (banco 748)', () => {
  const { data, movements, totals } = parsed(retornoCobranca());
  assert.deepEqual(data.issues, []);
  assert.equal(movements.length, 2);
  assert.equal(totals.withError, 1);

  const [liquidacao, rejeitada] = movements;
  assert.equal(liquidacao.segment, 'T');
  assert.equal(liquidacao.segmentsLabel, 'T U');
  assert.equal(liquidacao.typeName, 'Cobrança');
  assert.equal(liquidacao.name, 'MARIA DA SILVA');
  assert.equal(liquidacao.cpfCnpj, '123.456.789-01');
  assert.equal(liquidacao.bank, '748');
  assert.equal(liquidacao.agency, '12345-6');
  assert.equal(liquidacao.account, '000000123456-7');
  assert.equal(liquidacao.amountFormatted, 'R$ 1.500,00');
  assert.equal(liquidacao.date, '19/12/2026');
  assert.equal(liquidacao.document, 'DOC12345');
  assert.equal(liquidacao.ourNumber, '1920000000000012345D');
  assert.equal(liquidacao.status.kind, 'ok');
  assert.equal(liquidacao.status.label, 'OK');
  assert.equal(liquidacao.status.title, '06 - Liquidação');
  assert.deepEqual(liquidacao.occurrences.codes, ['06']);

  assert.equal(rejeitada.lineNumber, 5);
  assert.equal(rejeitada.segmentsLabel, 'T U');
  assert.equal(rejeitada.name, 'CARLOS PEREIRA');
  assert.equal(rejeitada.cpfCnpj, '987.654.321-00');
  assert.equal(rejeitada.status.kind, 'warn');
  assert.equal(rejeitada.status.label, '03');
  assert.equal(rejeitada.status.title, '03 - Entrada rejeitada');
  assert.equal(rejeitada.occurrences.success, false);
  // sem valor pago na U, usa o valor do título da T
  assert.equal(rejeitada.amountFormatted, 'R$ 1.500,00');
});

test('tabela de movimentos de retorno: Sicredi para 748, FEBRABAN para os demais', () => {
  assert.equal(billingMovement('36', '748').text, 'Baixa rejeitada');
  assert.equal(billingMovement('36', '341').text, 'Confirmação de envio de e-mail/SMS');
  assert.equal(billingMovement('61', '748').text, 'Liquidação PIX');
  assert.equal(billingMovement('61', '341').text, 'Confirmação de Alteração do Valor Nominal do Título');
  assert.equal(billingMovement('P1', '341').text, 'Confirmado COM QrCode');
  assert.equal(billingMovement('06', '748').text, 'Liquidação');
  assert.equal(isBillingError('Entrada rejeitada'), true);
  assert.equal(isBillingError('Liquidação'), false);
});

test('remessa de cobrança: agrupa P + Q + R + S em um movimento', () => {
  const segP = line([
    [1, '748'], [4, '0001'], [8, '3'], [9, '00001'], [14, 'P'], [15, ' '], [16, '01'],
    [18, '12345'], [23, '6'], [24, z(123456, 12)], [36, '7'], [37, ' '],
    [38, t('1920000000000098765D', 20)], [58, '1'], [63, t('DOC987654321', 15)],
    [78, '31122026'], [86, z(250000, 15)], [101, '12345'], [106, '6'],
    [107, '01'], [109, 'N'], [110, '01122026'], [118, '2'], [221, '3'], [222, '00'],
    [224, '2'], [225, '000'], [228, '09'], [230, z(0, 10)],
  ]);
  const segQ = line([
    [1, '748'], [4, '0001'], [8, '3'], [9, '00002'], [14, 'Q'], [15, ' '], [16, '01'],
    [18, '1'], [19, t('00012345678901', 15)], [34, t('PEDRO SOUZA', 40)],
    [74, t('RUA EXEMPLO, 100', 40)], [114, t('CENTRO', 15)], [129, '01001000'], [134, '000'],
    [137, t('SAO PAULO', 15)], [152, 'SP'], [154, ' '], [210, '000'],
  ]);
  const segR = line([
    [1, '748'], [4, '0001'], [8, '3'], [9, '00003'], [14, 'R'], [15, ' '], [16, '01'],
    [18, '0'], [19, '0'], [162, z(0, 8)],
  ]);
  const segS = line([
    [1, '748'], [4, '0001'], [8, '3'], [9, '00004'], [14, 'S'], [15, ' '], [16, '01'],
    [18, '1'], [19, '01'], [21, t('MENSAGEM DE TESTE', 80)],
  ]);
  const lines = [
    headerArquivo('748', '1'),
    headerLoteCobranca('748', 'R'),
    segP, segQ, segR, segS,
    trailerLoteCobranca('748', 6),
    trailerArquivo('748', 8),
  ];
  const { data, movements, totals } = parsed(lines);
  assert.deepEqual(data.issues, []);
  assert.equal(movements.length, 1);
  assert.equal(totals.hasSegmentA, false);

  const m = movements[0];
  assert.equal(m.lineNumber, 3);
  assert.equal(m.segment, 'P');
  assert.equal(m.segmentsLabel, 'P Q R S');
  assert.equal(m.typeName, 'Cobrança');
  assert.equal(m.name, 'PEDRO SOUZA');
  assert.equal(m.cpfCnpj, '123.456.789-01');
  assert.equal(m.bank, '748');
  assert.equal(m.agency, '12345-6');
  assert.equal(m.account, '000000123456-7');
  assert.equal(m.amountFormatted, 'R$ 2.500,00');
  assert.equal(m.date, '31/12/2026');
  assert.equal(m.document, 'DOC987654321');
  assert.equal(m.ourNumber, '1920000000000098765D');
  assert.equal(m.status.label, '—');
  assert.equal(m.occurrences.success, null);
});

test('extrato: cada E é um movimento e o lote usa o header 3.3.2', () => {
  const hdrLote = line([
    [1, '341'], [4, '0001'], [8, '1'], [9, 'E'], [10, '04'], [12, '01'], [14, '033'], [17, ' '],
    [18, '2'], [19, '12345678000199'], [33, t('1', 20)],
    [53, '12345'], [58, '6'], [59, z(123456, 12)], [71, '7'], [72, ' '],
    [73, t('EMPRESA EXEMPLO LTDA', 30)],
    [143, '19122026'], [151, z(0, 18)], [169, ' '], [170, ' '], [171, 'BRL'], [174, z(1, 5)],
  ]);
  const segE = line([
    [1, '341'], [4, '0001'], [8, '3'], [9, '00001'], [14, 'E'], [15, '   '],
    [18, '2'], [19, '12345678000199'], [33, t('1', 20)],
    [53, '12345'], [58, '6'], [59, z(123456, 12)], [71, '7'], [72, ' '],
    [73, t('EMPRESA EXEMPLO LTDA', 30)],
    [109, '001'], [112, '01'], [114, t('PIX', 20)], [134, ' '],
    [135, '19122026'], [143, '19122026'], [151, z(150000, 18)], [169, 'D'],
    [170, '000'], [173, '0000'], [177, t('PAGAMENTO FORNECEDOR', 25)], [202, t('DOC-001', 39)],
  ]);
  const trailerLote = line([
    [1, '341'], [4, '0001'], [8, '5'], [9, ' '.repeat(9)],
    [18, '2'], [19, '12345678000199'], [33, t('1', 20)],
    [53, '12345'], [58, '6'], [59, z(123456, 12)], [71, '7'], [72, ' '],
    [73, t('EMPRESA EXEMPLO LTDA', 30)],
    [143, '19122026'], [151, z(0, 18)], [169, ' '], [170, ' '], [171, z(3, 6)],
    [177, z(150000, 18)], [195, z(0, 18)],
  ]);
  const lines = [headerArquivo('341', '2', 'BANCO EXEMPLO S.A.'), hdrLote, segE, trailerLote, trailerArquivo('341', 5)];
  const { data, movements, totals } = parsed(lines);
  assert.deepEqual(data.issues, []);
  assert.equal(data.lotes[0].header.layoutTitle.includes('Extrato'), true);
  assert.equal(movements.length, 1);
  assert.equal(totals.hasSegmentA, false);

  const m = movements[0];
  assert.equal(m.segment, 'E');
  assert.equal(m.typeName, 'Extrato');
  assert.equal(m.name, 'PAGAMENTO FORNECEDOR');
  assert.equal(m.cpfCnpj, '12.345.678/0001-99');
  assert.equal(m.bank, '341');
  assert.equal(m.agency, '12345-6');
  assert.equal(m.account, '000000123456-7');
  assert.equal(m.amountFormatted, 'R$ 1.500,00');
  assert.equal(m.date, '19/12/2026');
  assert.equal(m.document, 'DOC-001');
  assert.equal(m.status.label, '—');
});

test('tributos: agrupa O + W + Z e usa as ocorrências G059 do complemento', () => {
  const hdrLote = line([
    [1, '341'], [4, '0001'], [8, '1'], [9, 'C'], [10, '22'], [12, '01'], [14, '012'], [17, ' '],
    [18, '2'], [19, '12345678000199'], [33, t('1', 20)],
    [53, '12345'], [58, '6'], [59, z(123456, 12)], [71, '7'], [72, ' '],
    [73, t('EMPRESA EXEMPLO LTDA', 30)],
  ]);
  const segO = line([
    [1, '341'], [4, '0001'], [8, '3'], [9, '00001'], [14, 'O'], [15, '0'], [16, '00'],
    [18, '12345678901234567890123456789012345678901234'],
    [62, t('ENEL DISTRIBUICAO', 30)], [92, '19122026'], [100, '19122026'],
    [108, z(200000, 15)], [123, t('NF-1', 20)], [143, t('123456789', 20)],
  ]);
  const segW = line([
    [1, '341'], [4, '0001'], [8, '3'], [9, '00002'], [14, 'W'], [15, '1'], [16, '1'],
    [17, t('INFO 1', 80)], [231, '00'],
  ]);
  const segZ = line([
    [1, '341'], [4, '0001'], [8, '3'], [9, '00003'], [14, 'Z'], [15, '   '],
    [15, t('AUTENTICACAO', 64)], [79, t('PROTOCOLO', 25)],
  ]);
  const trailerLote = line([[1, '341'], [4, '0001'], [8, '5'], [9, ' '.repeat(9)], [18, z(5, 6)]]);
  const lines = [headerArquivo('341', '2', 'BANCO EXEMPLO S.A.'), hdrLote, segO, segW, segZ, trailerLote, trailerArquivo('341', 7)];
  const { movements } = parsed(lines);
  assert.equal(movements.length, 1);

  const m = movements[0];
  assert.equal(m.segmentsLabel, 'O W Z');
  assert.equal(m.typeName, 'Tributo');
  assert.equal(m.name, 'ENEL DISTRIBUICAO');
  assert.equal(m.amountFormatted, 'R$ 2.000,00');
  assert.equal(m.date, '19/12/2026');
  assert.equal(m.document, 'NF-1');
  assert.equal(m.ourNumber, '123456789');
  assert.equal(m.status.kind, 'ok');
  assert.equal(m.status.label, 'OK');
  assert.equal(m.status.title, '00 - Crédito ou Débito Efetivado');
});

test('J + J-52 em lote de pagamentos usa a regra do próprio segmento', () => {
  const hdrLote = line([
    [1, '341'], [4, '0001'], [8, '1'], [9, 'C'], [10, '98'], [12, '01'], [14, '046'], [17, ' '],
    [18, '2'], [19, '12345678000199'], [33, t('1', 20)],
    [53, '12345'], [58, '5'], [59, z(123456, 12)], [71, '4'], [72, ' '],
    [73, t('EMPRESA EXEMPLO LTDA', 30)],
  ]);
  const segJ = line([
    [1, '341'], [4, '0001'], [8, '3'], [9, '00001'], [14, 'J'], [15, '0'], [16, '00'],
    [18, '23793381286000000033360000000000010000000001'],
    [62, t('BANCO EXEMPLO S.A.', 30)], [92, '19122026'], [100, z(150000, 15)],
    [115, z(0, 15)], [130, z(0, 15)], [145, '19122026'], [153, z(148000, 15)],
    [168, z(0, 15)], [183, t('REF-1', 20)], [203, t('123456789', 20)], [223, '09'], [231, '00'],
  ]);
  const segJ52 = line([
    [1, '341'], [4, '0001'], [8, '3'], [9, '00002'], [14, 'J'], [15, ' '], [16, '00'], [18, '52'],
    [20, '1'], [21, t('00012345678901', 15)], [36, t('JOAO DA SILVA', 40)],
    [76, '2'], [77, t('12345678000199', 15)], [92, t('EMPRESA EXEMPLO LTDA', 40)],
  ]);
  const trailerLote = line([[1, '341'], [4, '0001'], [8, '5'], [9, ' '.repeat(9)], [18, z(4, 6)]]);
  const lines = [headerArquivo('341', '2', 'BANCO EXEMPLO S.A.'), hdrLote, segJ, segJ52, trailerLote, trailerArquivo('341', 6)];
  const { data, movements } = parsed(lines);
  assert.equal(movements.length, 1);

  const m = movements[0];
  assert.equal(m.segment, 'J');
  assert.equal(m.segmentsLabel, 'J J-52');
  assert.equal(m.typeName, 'Pagamento de título');
  assert.equal(m.name, 'BANCO EXEMPLO S.A.');
  assert.equal(m.cpfCnpj, '123.456.789-01');
  assert.equal(m.amountFormatted, 'R$ 1.480,00');
  assert.equal(m.date, '19/12/2026');
  assert.equal(m.document, 'REF-1');
  assert.equal(m.ourNumber, '123456789');
  assert.equal(m.status.kind, 'ok');
  assert.equal(m.status.label, 'OK');
});

test('exemplos de cobrança e extrato em samples/ são lidos sem problemas', () => {
  const read = (name) => readFileSync(new URL(`../samples/${name}`, import.meta.url), 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.length > 0);

  const retorno = parsed(read('exemplo-cobranca-retorno-cnab240.txt'));
  assert.deepEqual(retorno.data.issues, []);
  assert.equal(retorno.movements.length, 2);
  assert.equal(retorno.movements[0].segmentsLabel, 'T U');
  assert.equal(retorno.movements[0].status.title, '06 - Liquidação');
  assert.equal(retorno.movements[0].status.kind, 'ok');
  assert.equal(retorno.movements[1].status.title, '03 - Entrada rejeitada');
  assert.equal(retorno.movements[1].status.kind, 'warn');

  const remessa = parsed(read('exemplo-cobranca-remessa-cnab240.txt'));
  assert.deepEqual(remessa.data.issues, []);
  assert.equal(remessa.movements.length, 1);
  assert.equal(remessa.movements[0].segmentsLabel, 'P Q R S');
  assert.equal(remessa.movements[0].name, 'PEDRO SOUZA');
  assert.equal(remessa.movements[0].amountFormatted, 'R$ 2.500,00');
  assert.equal(remessa.movements[0].date, '31/12/2026');
  assert.equal(remessa.movements[0].status.label, '—');

  const extrato = parsed(read('exemplo-extrato-cnab240.txt'));
  assert.deepEqual(extrato.data.issues, []);
  assert.equal(extrato.movements.length, 1);
  assert.equal(extrato.movements[0].segment, 'E');
  assert.equal(extrato.movements[0].typeName, 'Extrato');
  assert.equal(extrato.movements[0].name, 'PAGAMENTO FORNECEDOR');
  assert.equal(extrato.movements[0].amountFormatted, 'R$ 1.500,00');
  assert.equal(extrato.movements[0].date, '19/12/2026');
  assert.equal(extrato.movements[0].status.label, '—');
});

test('CSV inclui o tipo e a lista de segmentos do movimento', () => {
  const { movements } = parsed(retornoCobranca());
  const csv = movementsToCsv(movements);
  const [header, first] = csv.split('\r\n');
  assert.ok(header.startsWith('Linha;Tipo;Lote;Sequência;Segmento;Nome;'));
  assert.ok(first.includes(';Cobrança;1;00001;T U;MARIA DA SILVA;'));
});
