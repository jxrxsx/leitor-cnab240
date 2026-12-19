import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import CATALOG from '../src/catalog.js';
import { parseCnab, formatNumeric, segmentKey, toLines } from '../src/parser.js';

const samplePath = new URL('../samples/exemplo-pagamentos-cnab240.txt', import.meta.url);
const sampleText = fs.readFileSync(samplePath, 'latin1');

test('lê o exemplo de remessa de pagamentos sem problemas', () => {
  const r = parseCnab(sampleText, CATALOG);
  assert.equal(r.summary.totalLines, 7);
  assert.equal(r.summary.totalLotes, 1);
  assert.equal(r.summary.totalDetalhes, 3);
  assert.equal(r.summary.linhasInvalidas, 0);
  assert.deepEqual(r.issues, []);

  const lot = r.lotes[0];
  assert.equal(lot.numero, '0001');
  assert.equal(lot.service, '98');
  assert.ok(lot.header);
  assert.ok(lot.trailer);
  assert.deepEqual(lot.records.map((x) => x.segmentKey), ['A', 'B', 'C']);

  assert.equal(r.records[0].kind, 'fileHeader');
  assert.equal(r.records[0].fields.length, 24);
  assert.equal(r.records[1].kind, 'lotHeader');
  assert.equal(r.records[r.records.length - 1].kind, 'fileTrailer');
});

test('mapeia campos do Segmento A nas posições corretas', () => {
  const r = parseCnab(sampleText, CATALOG);
  const segA = r.records.find((x) => x.segmentKey === 'A');
  const byCode = Object.fromEntries(segA.fields.map((f) => [f.code, f]));

  assert.equal(byCode['05.3A'].value, 'A');
  assert.equal(byCode['05.3A'].from, 14);
  assert.equal(byCode['15.3A'].from, 44);
  assert.equal(byCode['15.3A'].to, 73);
  assert.equal(byCode['15.3A'].value.trim(), 'JOAO DA SILVA');
  assert.equal(byCode['17.3A'].value, '19122026');
  assert.equal(byCode['20.3A'].from, 120);
  assert.equal(byCode['20.3A'].to, 134);
  assert.equal(byCode['20.3A'].decimals, 2);
  assert.equal(byCode['20.3A'].value, '000000000150000');
  assert.equal(formatNumeric(byCode['20.3A'].value, 2), '1.500,00');

  // os campos cobrem 1..240 sem lacunas
  let prev = 0;
  for (const f of segA.fields) {
    assert.equal(f.from, prev + 1, `lacuna antes de ${f.code}`);
    prev = f.to;
  }
  assert.equal(prev, 240);
});

test('identifica o segmento pela posição 14 e pelo código complementar', () => {
  const mk = (parts) => {
    const buf = new Array(240).fill(' ');
    for (const [start, text] of Object.entries(parts)) {
      [...text].forEach((ch, i) => (buf[Number(start) - 1 + i] = ch));
    }
    return buf.join('');
  };
  assert.equal(segmentKey(mk({ 14: 'A' }), '98'), 'A');
  assert.equal(segmentKey(mk({ 14: 'X', 16: '05' }), '98'), 'X-05');
  assert.equal(segmentKey(mk({ 14: 'Y', 18: '53' }), '01'), 'Y-53');
  assert.equal(segmentKey(mk({ 14: 'J', 18: '52' }), '98'), 'J-52');
  assert.equal(segmentKey(mk({ 14: 'D', 16: '02' }), '35'), 'D-02');
  assert.equal(segmentKey(mk({ 14: 'I', 18: '11' }), '25'), 'I-11');
});

test('aponta erro quando a linha não tem 240 posições', () => {
  const lines = toLines(sampleText);
  lines[2] = lines[2].slice(0, 200);
  const r = parseCnab(lines.join('\r\n'), CATALOG);
  assert.equal(r.summary.linhasInvalidas, 1);
  assert.ok(r.issues.some((i) => i.lineNumber === 3 && i.level === 'error' && /200 posições/.test(i.message)));
});

test('aponta divergência entre trailer e quantidade de registros', () => {
  const lines = toLines(sampleText);
  // trailer do arquivo (linha 7): quantidade de registros (posições 24-29) = 000099
  lines[6] = lines[6].slice(0, 23) + '000099' + lines[6].slice(29);
  const r = parseCnab(lines.join('\r\n'), CATALOG);
  assert.ok(r.issues.some((i) => i.lineNumber === 7 && /informa 99 registro/.test(i.message)));
});

test('catálogo tem os registros essenciais', () => {
  assert.ok(CATALOG.fileHeader);
  assert.ok(CATALOG.fileTrailer);
  assert.ok(CATALOG.lotHeaderDefault);
  assert.ok(CATALOG.lotTrailerDefault);
  for (const key of ['A', 'B', 'C', 'J', 'J-52', 'P', 'Q', 'R', 'S', 'T', 'U', 'O', 'N', 'W', 'Y-01', 'Y-03', 'Y-50', 'Y-56', 'Z', 'E', 'F', 'G', 'H', 'K', 'L', 'M', 'D', 'I', 'X-01', 'X-11']) {
    assert.ok(CATALOG.segments[key], `segmento ${key} ausente no catálogo`);
  }
  assert.equal(CATALOG.version, '11.0');
});
