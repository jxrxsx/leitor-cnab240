# Leitor CNAB 240 · FEBRABAN

Leitor de arquivos CNAB 240 com interface web. Faça o upload de um arquivo de remessa
ou retorno e veja, para cada registro, os campos posicionados sobre as 240 colunas,
com descrição, conteúdo, formato e referência do manual.

O catálogo de layouts foi extraído do **Layout Padrão FEBRABAN 240 posições V11.0
(11/09/2026)** (`manual-cnab240-febraban-v11.0.pdf`), que está nesta pasta.

## Como usar

```bash
# na raiz do projeto
python3 -m http.server 3000
# abra http://localhost:3000
```

Não há dependências de runtime nem passo de build. O app é estático (HTML + CSS +
JavaScript com módulos ES) e funciona em GitHub Pages.

Na tela:

1. Clique em **Abrir arquivo** (ou arraste um `.txt`/`.rem`/`.ret`) — ou **Carregar exemplo**.
2. À esquerda ficam o resumo do arquivo, a validação e a árvore de registros.
3. Selecione um registro (header, lote, segmento, trailer).
4. No **Mapa de posições**, clique em um bloco ou caractere para ver o campo.
   A tabela abaixo lista todos os campos e também filtra por nome, código ou conteúdo.

O arquivo é lido só no navegador; nada é enviado a servidor.

## O que é validado

- Cada linha deve ter 240 posições.
- O arquivo deve começar com Header de Arquivo (tipo 0) e terminar com Trailer (tipo 9).
- Lotes sem header/trailer são sinalizados.
- Quantidade de registros no Trailer de Lote (posições 18–23) e no Trailer de Arquivo
  (lotes em 18–23, registros em 24–29) é comparada com a contagem real.
- Segmentos sem layout no catálogo são sinalizados e exibidos de forma genérica.

## Estrutura

```
index.html                      página única
styles.css                      estilos
src/app.js                      interface (upload, árvore, mapa de posições, tabela)
src/parser.js                   parser e validação (módulo ES, sem DOM)
src/catalog.js                  catálogo gerado a partir do PDF (não editar à mão)
samples/exemplo-pagamentos-cnab240.txt   arquivo de exemplo (remessa sintética)
tools/build_catalog.py          extrai os layouts do PDF e gera src/catalog.js
tools/make_sample.py            gera o arquivo de exemplo
tests/parser.test.mjs           testes do parser (node --test)
manual-cnab240-febraban-v11.0.pdf        manual FEBRABAN V11.0
```

## Regerar catálogo e exemplo

```bash
pip install pypdf
python3 tools/build_catalog.py   # lê o PDF e grava src/catalog.js
python3 tools/make_sample.py     # regrava samples/exemplo-pagamentos-cnab240.txt
```

O catálogo atual cobre: Header/Trailer de Arquivo; Header/Trailer de Lote por serviço;
e 52 chaves de segmento (A, B, C, D-01, D-02, E, F, G, H, I, I-11, J, J-52, K, L, M, N,
O, P, Q, R, S, T, U, W, X-01 a X-11, Y-01 a Y-05, Y-50 a Y-56, Z, Saldo Inicial/Final).

## Testes

```bash
node --test
```
