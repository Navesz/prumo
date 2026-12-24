# Prumo

## O que é

Duas partes, no mesmo repositório:

- **O índice de preços**, no ar: quanto cada provedor cobra por uma imagem em cada
  modelo de IA, com fonte e data. Página estática no GitHub Pages, lida uma vez
  por dia por um workflow, com os dados abertos em `catalog.json`.
- **O estúdio**, por construir: o usuário cola **as próprias chaves de API** e
  dispara o mesmo prompt em vários modelos ao mesmo tempo, com o custo de cada
  imagem na tela antes de gastar e teto de gasto imposto pelo banco. O dinheiro
  vai direto ao provedor: não há margem no meio.

## Estado

Existe: índice, contas e sessões, cofre de chaves, teto de gasto. **Nada gera
imagem**: sem adaptador de provedor, fila, worker, galeria ou extrato. O estado de
cada marco está no `PLANO.md` §11, e só lá. Antes de afirmar que o Prumo faz X,
confira X no disco.

Legenda: ✅ provado · 🧪 decidido mas não medido · 🔴 bloqueia código. O estúdio
inteiro é 🧪 — tratar 🧪 como ✅ é o erro que a marcação existe para evitar.

## Stack

Node 24 LTS · TypeScript ~6 strict · Fastify 5 · oRPC + Zod · Kysely + pg ·
PostgreSQL 17 · React 19 · Vite 8 · TanStack Query · Tailwind 4 · Vitest ·
oxlint · dependency-cruiser. Docker Compose com 2 serviços (`prumo` + postgres).
Por instalar, quando o estúdio pedir: sharp em pool `piscina`, TanStack Router.
Sem Redis: a fila é tabela.

## Arquitetura

**Um binário Node** servindo HTTP hoje, e worker + SSE quando o estúdio existir,
papel escolhido por `PRUMO_PAPEL=api|worker|tudo`. Código separável por fronteira,
deploy único.

```
apps/web/        a página, a mesma no site público e na instância
packages/catalog/   a conta do preço e o formato do catalog.json, sem dependência
packages/contract/  o contrato oRPC + Zod, validação de resposta ligada
apps/server/src/
  http/ → app/ → domain/
          ↘ db/ (Kysely; UnitOfWork abre a única transação do caso de uso)
          ↘ providers/ · vault/
  collectors/      leem as páginas de preço, sem chave
```

Import só desce. `domain/` e `app/` **não** importam cliente HTTP, S3 nem `fs` —
é a fronteira que impõe "nenhum I/O externo dentro da transação". `providers/`
não importa `db/` nem `domain/`.

Fila, por construir: tabela `tarefa` (outbox escrita na mesma transação do fato, ordenada por
prazo — EDF, não FIFO, porque a URL da BFL expira em 10 min) e `slot_provedor`
(limite de concorrência como linha disputada), ambas por `FOR UPDATE SKIP
LOCKED`. LISTEN/NOTIFY → uma conexão SSE por aba.

## Invariantes que mais pegam

- **Dinheiro é `bigint` em nano-USD** (1 = 1e-9 USD). Nunca float, nunca centavo:
  existe imagem a US$ 0,0005.
- **Zero chamada HTTP dentro de transação.** Deadlock reinicia a transação e
  repete a chamada paga: duas imagens, duas cobranças.
- **`axios` é proibido no projeto inteiro.** O erro dele carrega
  `config.headers`; um `console.error(err)` publica a chave do usuário no log.
- **Nenhuma rota revela chave**, nem mascarada. A UI mostra os quatro últimos
  caracteres.
- **Teto é UPDATE condicional** (`... AND gasto + reservado + custo <= teto`),
  nunca checagem prévia. Zero linhas afetadas = estourou.
- **Toda mutação carrega `commandId`** do cliente, com INSERT em
  `processed_commands` na primeira linha da transação.
- **Todo preço carrega `source`, `collectedAt` e `method`**; acima de 30 dias sai
  do ranking. O que não foi entendido inteiro não vira preço (`adr/0015`).
- **O destino de toda chamada de saída é lista fechada em código.** Não existe
  coluna `base_url`: endpoint vindo de dado editável exfiltra credencial.
- **Toda regra nova nasce com uma violação plantada** que prova que ela reprova.

O cofre cifra as chaves (AES-256-GCM, DEK por credencial, KEK em `PRUMO_KEK`),
mas **quem hospeda consegue lê-las**. É cofre de confiança no operador, não de
sigilo, e isso vai escrito na tela de cadastro de chave.

## Verificação

```bash
node .ai/gerar.mjs --verificar
node ferramental/verificar/verificar.mjs
```

"Terminei" significa que isso passou. Não é opinião.

## Onde está a verdade

| Assunto                      | Fonte                                               |
| ---------------------------- | --------------------------------------------------- |
| plano, marcos, escopo        | `PLANO.md` (§11 é o único lugar do estado de marco) |
| banco, as 21 tabelas         | `docs/ESQUEMA.md`                                   |
| formato do `catalog.json`    | `packages/catalog/README.md`                        |
| provedores e armadilhas      | `docs/PROVEDORES.md`                                |
| regras para agentes          | `.ai/politica.md` (gera CLAUDE.md e AGENTS.md)      |
| decisão que diverge do plano | `adr/`                                              |
| tarefa em andamento          | `.ai/estado/tarefa-ativa.md`                        |

Idioma: código, API, commits, issues e documentação em inglês. A lista fechada do
que fica em português está na `.ai/politica.md`, regra 11. A conversa **não** é fonte de verdade.
