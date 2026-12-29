# Leitor CNAB 240 · FEBRABAN

Leitor de arquivos CNAB 240 com interface web. Faça o upload de um arquivo de remessa
ou retorno e veja os movimentos do arquivo em uma tabela. Cada movimento reúne os
segmentos de um mesmo registro de negócio: em pagamentos, o Segmento A e os
complementos (B, C…); em cobrança, o Segmento P (remessa) com Q, R, S e Y-… ou o
Segmento T (retorno) com U e Y-…; e assim por diante, conforme o serviço do lote.
Clique em um movimento para ver os campos posicionais de cada registro.

O catálogo de layouts foi extraído do **Layout Padrão FEBRABAN 240 posições V11.0
(11/09/2026)** (`manual-cnab240-febraban-v11.0.pdf`), que está nesta pasta. Os códigos
de ocorrência de pagamento (G059), as formas de lançamento (G029) e os movimentos de
retorno de cobrança (C044) também vêm do manual FEBRABAN. O leitor foi conferido
contra os manuais do Sicredi: **Cobrança CNAB 240 (v1.8, 26/09/2022)** e
**Pagamentos CNAB 240 (v2.3, 07/2024)**. Os layouts seguem o padrão FEBRABAN e, para
arquivos do Sicredi (banco 748), os códigos de movimento de retorno do manual do
Sicredi (inclusive P1, P2, P3, P6, 61 e 91) têm prioridade.

## Como usar

```bash
# na raiz do projeto
python3 -m http.server 3000
# abra http://localhost:3000
```

Não há dependências de runtime nem passo de build. O app é estático (HTML + CSS +
JavaScript com módulos ES) e funciona em GitHub Pages.

Na tela:

1. Clique em **Selecionar CNAB** (ou arraste um `.txt`/`.rem`/`.ret`) — ou **Carregar exemplo**
   (remessa de pagamentos). Em `samples/` há também exemplos de cobrança (remessa e
   retorno) e de extrato.
2. **Movimentos**: tabela com linha, nome, CPF/CNPJ, banco, agência, conta, valor, data,
   documento e status. Use a busca, o filtro de lote, o filtro de ocorrência, a ordenação
   por coluna, a paginação e o botão de exportar CSV.
3. Clique em um movimento para abrir o painel de detalhes: tipo, segmentos, resumo,
   ocorrências de retorno e os campos posicionais dos registros do grupo (posição, nome,
   valor e conteúdo bruto).
4. **Estrutura**: cards com Header de Arquivo, Header de Lote, Trailer de Lote e
   Trailer de Arquivo.

O arquivo é lido só no navegador; nada é enviado a servidor.

## Segmentos e agrupamento

O lote (Header de Lote, tipo 1) define o serviço e a seção do manual. Cada seção tem
segmentos que abrem um movimento e segmentos que o complementam:

| Seção | Serviço | Inicia o movimento | Complementos |
| --- | --- | --- | --- |
| 3.1.2 | Pagamentos (crédito, TED, OP, Pix, folha…) | A | B, C, X-01, Z |
| 3.1.3 | Pagamento de títulos de cobrança / QR Code Pix | J | J-52, X-02, Z |
| 3.1.4 | Pagamento de tributos | O ou N | W, Z, B |
| 3.1.5 | Duplicatas (consulta D-01 / pagamento D-02) | D-01 ou D-02 | X-10, X-11, Z |
| 3.2.2 | Títulos em cobrança (remessa P / retorno T) | P ou T | Q, R, S, U, X-03, X-04, Y-… |
| 3.2.3 | Boleto de pagamento eletrônico | G | H, X-05, Y-… |
| 3.2.4 | Alegação do pagador | Y-02 | — |
| 3.3.2 | Extrato de conta corrente (conciliação) | E | X-06, X-07 |
| 3.4.2 | Débito em conta corrente | A | B, C, Z |
| 3.5.2 | Vendor | K | L, M, N |
| 3.6.2 | Custódia de cheques | D | — |
| 3.7.2 | Extrato para gestão de caixa | F | I, X-08, X-09 |
| 3.8.2 | Empréstimo por consignação | H | — |
| 3.9.2 | Compror / Compror Rotativo | A | B, C, I, J, Z |

O leitor usa as posições do layout do FEBRABAN V11.0 e aceita os layouts do Sicredi,
que seguem o mesmo padrão (segmentos A, B, J, J-52, O, W, N, Z para pagamentos;
P, Q, R, S, Y, T, U para cobrança). Quando o serviço não está mapeado, os segmentos
conhecidos (A, P, T, J, O, N, G, E, F, K, D, D-01, D-02, H, Y-02) continuam abrindo
movimentos e os demais entram como complemento. Se um segmento não pertence à regra
do lote, o leitor usa a seção do próprio segmento (ex.: J e J-52 em um lote de
pagamentos).

As colunas são preenchidas com o que o segmento oferece:

- **Pagamentos (A/B/C)**: nome, CPF/CNPJ e conta do favorecido, valor e data do pagamento,
  ocorrências G059 (posições 231–240).
- **Cobrança (P/Q/R/S/T/U)**: pagador (nome, CPF/CNPJ), nosso número, número do documento,
  valor do título ou valor pago, vencimento ou data da ocorrência; no retorno, o status
  usa o Código de Movimento Retorno (posições 16–17 do T).
- **Extrato (E/F)**: histórico do lançamento como nome, valor, data do lançamento,
  número do documento e conta da empresa.
- **Tributos (O/N/W/Z), títulos (J/J-52), duplicatas (D-01/D-02), boleto (G/H),
  vendor (K/L/M/N), custódia (D) e consignação (H)**: nome, inscrição, valor, data,
  documento e ocorrências conforme os campos existirem no movimento.

Todos os registros de cada movimento aparecem no painel de detalhes com posição,
rótulo e conteúdo bruto, e a busca procura também por tipo, segmentos e ocorrências.

## Ocorrências e movimentos de retorno

- **Pagamentos, tributos, títulos de cobrança e duplicatas**: o campo de ocorrências
  (posições 231–240) é lido em grupos de 2 caracteres. O status fica **OK** quando todos
  os códigos indicam operação efetivada (`00`, `03`, `BD`, `BE`, `BF`, `BN` a `BS`).
  Caso contrário, a coluna mostra os códigos e o painel de detalhes traduz cada um com
  a tabela G059 do manual. O campo vazio fica como **—**.
- **Cobrança (retorno T/U)**: o status usa o Código de Movimento Retorno (posições
  16–17). A descrição vem do manual do Sicredi (item 7.1) para o banco 748 e da tabela
  C044 do FEBRABAN para os demais bancos; códigos de rejeição ficam em **Com erro**.
  O motivo da ocorrência (posições 214–223 do T) permanece visível nos campos do registro.
- **Extrato**: sem código de ocorrência; o status fica **—**.

## Estrutura

```
index.html                      página
styles.css                      estilos
src/app.js                      interface (upload, movimentos, detalhes, estrutura, CSV)
src/movements.js                agrupa os detalhes em movimentos e extrai as colunas (sem DOM)
src/billing.js                  códigos de movimento de retorno de cobrança (FEBRABAN C044 + Sicredi)
src/parser.js                   parser e validação de estrutura (módulo ES, sem DOM)
src/catalog.js                  catálogo gerado a partir do PDF (não editar à mão)
src/occurrences.js              códigos de ocorrência G059 extraídos do PDF (não editar à mão)
src/domains.js                  formas de lançamento G029 extraídas do PDF (não editar à mão)
samples/exemplo-pagamentos-cnab240.txt         exemplo: remessa de pagamentos (A/B/C)
samples/exemplo-cobranca-remessa-cnab240.txt   exemplo: remessa de cobrança (P/Q/R/S)
samples/exemplo-cobranca-retorno-cnab240.txt   exemplo: retorno de cobrança (T/U)
samples/exemplo-extrato-cnab240.txt            exemplo: extrato de conta (E)
tools/build_catalog.py          extrai os layouts do PDF e gera src/catalog.js
tools/make_sample.py            gera o exemplo de pagamentos
tools/make_samples.mjs          gera os exemplos de cobrança e extrato (Node)
tests/parser.test.mjs           testes do parser (node --test)
tests/movements.test.mjs        testes de agrupamento, extração e códigos de retorno
manual-cnab240-febraban-v11.0.pdf        manual FEBRABAN V11.0
```

O parser continua checando a estrutura do arquivo (240 posições, header/trailer,
contadores de lote e arquivo) e devolve os achados em `issues`. A interface não mostra
painel de auditoria; esses dados ficam disponíveis para quem usar o parser como módulo.

## Regerar catálogo e exemplo

```bash
pip install pypdf
python3 tools/build_catalog.py   # lê o PDF e grava src/catalog.js
python3 tools/make_sample.py     # regrava samples/exemplo-pagamentos-cnab240.txt
node tools/make_samples.mjs      # regrava os exemplos de cobrança e extrato
```

O catálogo atual cobre: Header/Trailer de Arquivo; Header/Trailer de Lote por serviço
(14 seções, inclusive o extrato 3.3.2); e 52 chaves de segmento (A, B, C, D, D-01,
D-02, E, F, G, H, I, I-11, J, J-52, K, L, M, N, O, P, Q, R, S, T, U, W, X-01 a X-11,
Y-01 a Y-05, Y-50 a Y-56, Z, Saldo Inicial/Final). Todos os serviços do manual (G025)
estão mapeados para a sua seção.

## Manuais do Sicredi

- Cobrança: <https://www.sicredi.com.br/media/produtos/filer_public/2022/09/26/manual_cnab_240_1-8_260922.pdf>
- Pagamentos: <https://marca.sicredi.com.br/media/brandplace/filer_public/2024/07/22/media_produtos_manual_pagamentos_cnab-240-v2-3.pdf>

## Testes

```bash
node --test
```
