# O que falta, e de quem é

O estado de cada marco está no [PLANO.md](PLANO.md), seção 11. Aqui fica só o que
espera uma pessoa. Conferido em 24/12/2026.

## Decidir antes do M3

- 🔴 **Como se contabiliza um job que falhou depois de o provedor cobrar?** É o bloqueio 1
  da seção 14 do plano, e trava a tela de gasto.

## Conferir, porque a máquina não consegue

- **Quais provedores oferecem teto de gasto por chave.** Só dá para ver com uma conta aberta
  em cada um. Onde não houver, uma chave vazada tem dano ilimitado, e o cartão daquele
  provedor precisa dizer isso na tela.
- **Se o Imagen do Google foi mesmo desligado em 17/08/2026.** Lido em documentação de
  terceiro, nunca no Google.

## Rodar uma vez nesta máquina

O CI roda a suíte com um Postgres de verdade em todo pull request. No Windows do dono o Docker
Desktop não subiu em agosto, e ela ainda não rodou aqui:

```bash
docker compose up -d --wait postgres
npm run verificar
```

Ela cria e esvazia o banco `prumo_test`, e não toca no outro.
