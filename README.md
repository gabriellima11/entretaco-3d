# Calculadora Impressão 3D

Site estático (HTML, CSS e JavaScript puros, sem build) para precificar peças
impressas em 3D, gerar orçamentos e organizar a produção.

## Estrutura

```
index.html            Marcação de todas as páginas (sem CSS nem JS embutidos)
css/
  base.css            Variáveis de cor (claro/escuro), reset e tipografia
  layout.css          Menu de navegação e cabeçalho
  calculator.css      Calculadora, importação do fatiador e resultado
  channels.css        Comparador de canais e conversor de filamento
  method.css          Seção "Como calculamos"
  dates.css           Datas comemorativas
  quote.css           Gerador de orçamento
  guides.css          Guias, cartão de cuidados e perguntas frequentes
  footer.css          Rodapé
  theme.css           Camada visual "Oficina colorida"
  utilities.css       Classes utilitárias (u-*), carregadas por último
js/
  theme-init.js       Tema claro/escuro (síncrono, antes da primeira pintura)
  core.js             Utilitários compartilhados (App.core)
  calculator.js       Calculadora de preço (App.calculator)
  slicer-import.js    Leitura de G-code e 3MF
  dates.js            Datas comemorativas e avisos
  quote-pdf.js        Desenho do PDF do orçamento (App.quotePdf)
  quote.js            Gerador de orçamento (App.quote)
  channels.js         Comparador de canais de venda
  converter.js        Conversor de filamento
  guides.js           Guia de materiais e de acabamento
  care-card.js        Cartão de cuidados da peça
  router.js           Navegação por #hash e menu (carregado por último)
```

A ordem dos arquivos CSS segue a cascata original; a ordem dos scripts em
`index.html` respeita as dependências (todos com `defer`).

## Convenções

- Cada script é um módulo IIFE com `"use strict"`, publicado no namespace
  `window.App`. Nada além de `App` é criado no escopo global.
- Os módulos conversam por eventos do `document`:
  - `calc:change` — recalculou o preço; `detail` é o resumo da calculadora.
  - `route:change` — trocou de página; `detail` é o nome da página.
- Nomes de variáveis e funções em inglês; textos da interface em português.
- IDs do HTML e chaves do `localStorage` (`calc3d-v1`, `orc-*`, `canais`,
  `conv`, `acab`, `cartao`, `tema`) foram mantidos para não perder dados já
  salvos no navegador.
- Formatação com Prettier (`.prettierrc.json`) e `.editorconfig`.

## Bibliotecas externas

Carregadas sob demanda pelo cdnjs: jsPDF 2.5.1 (PDFs) e JSZip 3.10.1 (3MF).

## Publicar na Vercel

O site é estático e não precisa de build.

1. Crie um repositório no GitHub com o conteúdo desta pasta (o `index.html`
   fica na raiz).
2. Na Vercel: **Add New → Project**, importe o repositório.
3. Em **Framework Preset**, escolha **Other**. Deixe Build Command e Output
   Directory em branco e clique em **Deploy**.

Sem GitHub, também dá para usar a CLI: `npm i -g vercel` e, dentro da pasta,
`vercel --prod`.

Observação: os dados (orçamentos, marca, configurações) ficam no
`localStorage` de cada navegador. Os dados salvos na versão do claude.ai não
passam para o endereço da Vercel.
