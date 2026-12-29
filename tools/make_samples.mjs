#!/usr/bin/env node
/**
 * Gera arquivos CNAB 240 sintéticos de exemplo em samples/:
 * cobrança (remessa e retorno) e extrato. Usa as posições do Layout Padrão
 * FEBRABAN 240 (V11.0) e os layouts do Manual CNAB 240 do Sicredi.
 * Uso: node tools/make_samples.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import CATALOG from '../src/catalog.js';
import { parseCnab } from '../src/parser.js';
import { buildMovements } from '../src/movements.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'samples');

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

function segP(seq) {
  return line([
    [1, '748'], [4, '0001'], [8, '3'], [9, z(seq, 5)], [14, 'P'], [15, ' '], [16, '01'],
    [18, '12345'], [23, '6'], [24, z(123456, 12)], [36, '7'], [37, ' '],
    [38, t('1920000000000098765D', 20)], [58, '1'], [63, t('DOC987654321', 15)],
    [78, '31122026'], [86, z(250000, 15)], [101, '12345'], [106, '6'],
    [107, '01'], [109, 'N'], [110, '01122026'], [118, '2'], [221, '3'], [222, '00'],
    [224, '2'], [225, '000'], [228, '09'], [230, z(0, 10)],
  ]);
}

function segQ(seq) {
  return line([
    [1, '748'], [4, '0001'], [8, '3'], [9, z(seq, 5)], [14, 'Q'], [15, ' '], [16, '01'],
    [18, '1'], [19, t('00012345678901', 15)], [34, t('PEDRO SOUZA', 40)],
    [74, t('RUA EXEMPLO, 100', 40)], [114, t('CENTRO', 15)], [129, '01001000'], [134, '000'],
    [137, t('SAO PAULO', 15)], [152, 'SP'], [154, ' '], [210, '000'],
  ]);
}

function segR(seq) {
  return line([
    [1, '748'], [4, '0001'], [8, '3'], [9, z(seq, 5)], [14, 'R'], [15, ' '], [16, '01'],
    [18, '0'], [19, '0'], [162, z(0, 8)],
  ]);
}

function segS(seq) {
  return line([
    [1, '748'], [4, '0001'], [8, '3'], [9, z(seq, 5)], [14, 'S'], [15, ' '], [16, '01'],
    [18, '1'], [19, '01'], [21, t('MENSAGEM DE TESTE', 80)],
  ]);
}

// Extrato de conta corrente (seção 3.3.2 do manual FEBRABAN).
const BANCO_EXTRATO = '748';

function headerLoteExtrato() {
  return line([
    [1, BANCO_EXTRATO], [4, '0001'], [8, '1'], [9, 'E'], [10, '04'], [12, '01'], [14, '033'], [17, ' '],
    [18, '2'], [19, '12345678000199'], [33, t('1', 20)],
    [53, '12345'], [58, '6'], [59, z(123456, 12)], [71, '7'], [72, ' '],
    [73, t('EMPRESA EXEMPLO LTDA', 30)],
    [143, '19122026'], [151, z(0, 18)], [169, ' '], [170, ' '], [171, 'BRL'], [174, z(1, 5)],
  ]);
}

function segE(seq) {
  return line([
    [1, BANCO_EXTRATO], [4, '0001'], [8, '3'], [9, z(seq, 5)], [14, 'E'], [15, '   '],
    [18, '2'], [19, '12345678000199'], [33, t('1', 20)],
    [53, '12345'], [58, '6'], [59, z(123456, 12)], [71, '7'], [72, ' '],
    [73, t('EMPRESA EXEMPLO LTDA', 30)],
    [109, '001'], [112, '01'], [114, t('PIX', 20)], [134, ' '],
    [135, '19122026'], [143, '19122026'], [151, z(150000, 18)], [169, 'D'],
    [170, '000'], [173, '0000'], [177, t('PAGAMENTO FORNECEDOR', 25)], [202, t('DOC-001', 39)],
  ]);
}

function trailerLoteExtrato() {
  return line([
    [1, BANCO_EXTRATO], [4, '0001'], [8, '5'], [9, ' '.repeat(9)],
    [18, '2'], [19, '12345678000199'], [33, t('1', 20)],
    [53, '12345'], [58, '6'], [59, z(123456, 12)], [71, '7'], [72, ' '],
    [73, t('EMPRESA EXEMPLO LTDA', 30)],
    [143, '19122026'], [151, z(0, 18)], [169, ' '], [170, ' '], [171, z(3, 6)],
    [177, z(150000, 18)], [195, z(0, 18)],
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

function remessaCobranca() {
  return [
    headerArquivo('748', '1'),
    headerLoteCobranca('748', 'R'),
    segP(1), segQ(2), segR(3), segS(4),
    trailerLoteCobranca('748', 6),
    trailerArquivo('748', 8),
  ];
}

function extrato() {
  return [
    headerArquivo(BANCO_EXTRATO, '2'),
    headerLoteExtrato(),
    segE(1),
    trailerLoteExtrato(),
    trailerArquivo(BANCO_EXTRATO, 5),
  ];
}

function save(name, lines) {
  for (const [i, l] of lines.entries()) {
    if (l.length !== 240) throw new Error(`${name}: linha ${i + 1} com ${l.length} posições`);
    if (!/^[\x20-\x7e]*$/.test(l)) throw new Error(`${name}: linha ${i + 1} com caractere fora do ASCII`);
  }
  writeFileSync(join(OUT, name), lines.join('\r\n') + '\r\n', 'ascii');
  const data = parseCnab(lines.join('\r\n'), CATALOG);
  const { movements } = buildMovements(data);
  if (data.issues.length) throw new Error(`${name}: ${data.issues.length} problema(s) no parser`);
  console.log(`${name}: ${lines.length} linhas, ${movements.length} movimento(s)`);
  for (const m of movements) {
    console.log(`  linha ${m.lineNumber}: ${m.segmentsLabel} | ${m.name} | ${m.amountFormatted} | ${m.date} | ${m.status.title}`);
  }
}

mkdirSync(OUT, { recursive: true });
save('exemplo-cobranca-remessa-cnab240.txt', remessaCobranca());
save('exemplo-cobranca-retorno-cnab240.txt', retornoCobranca());
save('exemplo-extrato-cnab240.txt', extrato());
