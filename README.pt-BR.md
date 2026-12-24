# Prumo

**Quanto cada provedor cobra por uma imagem de IA, com a fonte e a data de cada preço.**

**[Abrir o índice de preços](https://navesz.github.io/prumo/?lang=pt)** · [Read in English](README.md)

<a href="https://navesz.github.io/prumo/?lang=pt">
  <picture>
    <source media="(max-width: 600px) and (prefers-reduced-motion: reduce)" srcset="docs/media/price-index-phone.pt-BR.png">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/price-index.pt-BR.png">
    <source media="(max-width: 600px)" srcset="docs/media/price-index-phone.pt-BR.gif">
    <img src="docs/media/price-index.pt-BR.gif" alt="O índice de preços, lido em 24 de dezembro de 2026. O tamanho muda de 1024 × 1024 para 512 × 512, e o FLUX.1 [dev] vai para a primeira linha: US$ 2,25 por mil imagens na DeepInfra e US$ 25,00 na fal.ai, 11 vezes o preço. Em 1536 × 1536 são 3,7 vezes.">
  </picture>
</a>

O mesmo modelo pode custar mais em um provedor do que em outro. Uma imagem de 1024×1024 do
FLUX.2 [klein] 9B custa **US$ 0,006** na [fal](https://fal.ai/models/fal-ai/flux-2/klein/9b/llms.txt)
e **US$ 0,015** na [DeepInfra](https://deepinfra.com/black-forest-labs/FLUX-2-klein-9b), 2,5
vezes o preço. As duas páginas foram lidas em 24/12/2026.

## Preço é fórmula

Não existe um "preço por imagem" único para comparar. Este é o FLUX.1 [dev], no mesmo dia:

| Uma imagem  | [DeepInfra](https://deepinfra.com/black-forest-labs/FLUX-1-dev) | [fal](https://fal.ai/models/fal-ai/flux/dev)   | Diferença |
| ----------- | --------------------------------------------------------------- | ---------------------------------------------- | --------- |
| **a regra** | US$ 0,009 × (largura ÷ 1024) × (altura ÷ 1024) × (passos ÷ 25)  | US$ 0,025 por megapixel, arredondado para cima |           |
| 512 × 512   | US$ 0,00225                                                     | US$ 0,025                                      | 11×       |
| 1024 × 1024 | US$ 0,009                                                       | US$ 0,025                                      | 2,8×      |
| 1536 × 1536 | US$ 0,02025                                                     | US$ 0,075                                      | 3,7×      |

A DeepInfra anunciou que deixa de servir este modelo em 31/01/2027, e a página avisa ao lado
do preço. O Prumo guarda a regra e calcula o custo no seu tamanho. Para um número estar na
página:

- Ele tem fonte, a data em que foi lido e como foi lido. Depois de 30 dias, sai do ranking.
- Preço escrito em palavras só conta quando o texto inteiro foi entendido. Senão, a linha
  fica sem preço e [diz por quê](adr/0015-a-price-is-read-whole-or-not-at-all.md) (em inglês).
- Duas ofertas só são comparadas quando são o mesmo modelo, para o mesmo trabalho.

Os preços são o que os provedores publicam. Nenhum foi comparado com uma fatura: confira a
fonte antes de gastar.

## O que funciona hoje

- **O índice de preços.** Em 24/12/2026: 608 modelos na fal, na DeepInfra e no OpenRouter, 469
  deles com o custo de uma imagem, 15 vendidos por dois dos três. Um workflow lê os
  provedores uma vez por dia.
- **Os dados**, de uso livre: [abaixo](#usar-os-dados).
- **A sua própria cópia**, no Docker: o mesmo índice, mais contas, um cofre cifrado para as
  suas chaves de provedor e um teto de gasto por mês e por dia.

## O que ainda não funciona

- **Ele ainda não gera imagem.** Isso é o estúdio, que vem a seguir: um prompt enviado a vários
  modelos com as suas chaves, o custo na tela antes do clique e um banco que recusa o que
  passaria do teto. O cofre e o teto estão prontos e testados. Enquanto o estúdio não existe,
  nada no Prumo gasta. O desenho está no [PLANO.md](PLANO.md), da seção 5 à 8.
- **Dez provedores ainda não são lidos:** Replicate, Runware, Black Forest Labs, OpenAI, Google,
  KIE.ai, WaveSpeed, Together, Novita e Segmind.

## Usar os dados

Tudo que está na página está em um arquivo, sob CC BY 4.0. O formato está em
[packages/catalog](packages/catalog/README.md) (em inglês), e o `history.json` tem cada mudança.

<!-- data: o CI roda este bloco em todo pull request, contra a página que ele montou -->

```bash
curl -s https://navesz.github.io/prumo/catalog.json |
  jq -r '.models[] | select(.model == "flux.2-klein-9b" and .tasks[0] == "text-to-image")
         | [.usdPerImage, .provider, .collectedAt[:10]] | @tsv' | sort -n
```

```text
0.006   fal         2026-12-24
0.015   deepinfra   2026-12-24
```

## Rodar a sua cópia

Precisa de Docker com Compose v2 e de um Node recente, para escrever o arquivo `.env`.

<!-- quick-start: o CI roda este bloco em todo pull request, da terceira linha em diante -->

```bash
git clone https://github.com/Navesz/prumo.git
cd prumo
node scripts/create-env.mjs      # escreve o .env com dois segredos novos
docker compose up -d --wait
```

Abra <http://localhost:3000>. A primeira conta que você cria é a dona da instância, e o
cadastro fecha depois dela. O índice começa vazio. Isto preenche, sem chave nenhuma:

<!-- fill: o CI roda este bloco em todo pull request, com respostas gravadas -->

```bash
docker compose exec prumo node scripts/coletar.mjs
```

- **A `PRUMO_KEK`, no `.env`, abre todas as chaves guardadas.** Se ela se perder, elas se
  perdem. Guarde uma cópia longe do backup do banco, porque os dois juntos são o cofre inteiro.
- **De outra máquina**, o índice abre em qualquer endereço e o login exige HTTPS. O
  [.env.example](.env.example) diz o que configurar.
- **Sem Node**, copie o `.env.example` para `.env` e preencha `PRUMO_KEK` e `PRUMO_PEPPER` com
  `openssl rand -base64 32`, uma execução para cada.

## Antes de colar uma chave

**Quem hospeda uma instância consegue ler as chaves guardadas nela.** A cifra protege contra um
banco vazado ou um backup perdido. Não protege você do operador, nem de quem invadir o
servidor. Crie uma chave só para o Prumo, com limite de gasto no provedor se ele tiver, e
revogue lá quando parar de usar. O [SECURITY.md](SECURITY.md) (em inglês) tem o modelo de
ameaça e onde avisar de uma falha.

## Contribuir

- **Um preço errado:** [abra este formulário](https://github.com/Navesz/prumo/issues/new?template=price_correction.yml)
  com a página que diz outra coisa.
- **Um provedor que não é lido:** [este aqui](https://github.com/Navesz/prumo/issues/new?template=new_provider.yml).
- **Código:** o [CONTRIBUTING.md](CONTRIBUTING.md) tem os comandos e as regras, e a pasta
  [adr/](adr/README.md) tem as decisões, os dois em inglês. O plano é o [PLANO.md](PLANO.md).

O código está sob [Apache-2.0](LICENSE) e os preços sob [CC BY 4.0](LICENSE-DATA). O que vem de
terceiros está no [THIRD_PARTY.md](THIRD_PARTY.md).
