# Resend falsa

Uma API da Resend que roda no Mac, com uma conta gerada bem maior do que qualquer conta real que a gente tenha. Serve para testar o app com volume e contar requisições por ação (o orçamento do `PLANO-1.0.md`). Não tem dependências.

## Rodar

```bash
npm run fake-resend
```

Em outro terminal, o app apontando para ela (só vale em dev; build de release ignora):

```bash
EXPO_PUBLIC_API_BASE=http://localhost:8790 EXPO_PUBLIC_RELAY_URL=mock npx expo start --dev-client
```

No simulador do iOS, `localhost` funciona. Num aparelho físico, use o IP da rede que o servidor mostra ao subir (`http://192.168.x.x:8790`).

O login abre a página da Resend falsa, com seis times:

| Time | Para testar |
|---|---|
| Volume | 5 mil contatos, 2 mil emails, 500 suppressions, 32 domínios (um em cada status), 300 recebidos, 400+ threads, 120 templates, 60 broadcasts, 40 automações com runs, 1.500 logs, 300 entregas de webhook |
| Pequeno | Uma conta comum (2% do volume) |
| Vazio | Todos os estados vazios |
| Só envio | Escopo `emails:send`: tudo menos enviar responde 401 `restricted_api_key` |
| Demo · loja (PT) / Demo · store (EN) | Screenshots das lojas (`st-StoreShots`): marca fictícia Lumen, 3 bounces na última hora em `atlas.example`, 4 threads não lidas, `news.lumen.example` verificando, key `prod-vercel` usada há 4 min, broadcast enviando. Conteúdo em `demo.mjs` |

Todo endereço e domínio gerado é um nome reservado (`example.com/.org/.net`, `*.example`, `*.test`), então nenhum é de alguém de verdade. Os horários do time demo são relativos a quando o servidor sobe: reinicie (ou chame `__reset`) logo antes de capturar.

Os dados saem de uma semente fixa: a mesma semente gera sempre a mesma conta. As escritas ficam na memória e somem quando o servidor reinicia (ou com `curl -s localhost:8790/__reset`).

## Contar requisições

Cada requisição aparece no terminal. Para medir uma ação, marque antes e depois:

```bash
curl -s -X POST "localhost:8790/__mark?label=antes"
```

(faça a ação no app)

```bash
curl -s -X POST "localhost:8790/__mark?label=abrir-app"
```

O servidor imprime quantas requisições houve desde a marca anterior, agrupadas por rota, com quantos 429 e quantas rotas não simuladas. A resposta em JSON traz o mesmo resumo.

## O que imita da Resend

- Os caminhos e formatos que `app/src/api` usa, com paginação por cursor (`limit` de 1 a 100, `after`/`before`, `has_more`). Domínios, API keys e segmentos sem `limit` voltam inteiros.
- OAuth 2.1 com PKCE: JWT de 15 min com `team_id`, refresh token que rotaciona, e **reusar um refresh antigo revoga o grant inteiro**, como na Resend.
- Limite de 10 req/s por time, com `ratelimit-*`, `retry-after` e 429 de verdade, mais latência de ~120 ms.
- `User-Agent` obrigatório (403 sem ele), `Idempotency-Key` (mesma chave e outro corpo dá 409) e batch com `x-batch-validation: permissive`.
- Mudanças com o tempo: email enviado vira `delivered` em 5 s, domínio verificado fica `verified` em 20 s (nomes com "fail" falham), broadcast enviado vira `sent` em 15 s e importação termina em 20 s.
- Métricas por hora geradas com curva diária e ruído, iguais entre execuções.

Rota que o app chama e a Resend falsa não conhece responde 404 e aparece como `NÃO SIMULADO` no terminal.

## Configuração

| Variável | Padrão | |
|---|---|---|
| `PORT` | 8790 | |
| `FAKE_SCALE` | 1 | Multiplica o tamanho do time Volume (2 = 10 mil contatos) |
| `FAKE_SEED` | 42 | Outra semente, outra conta |
| `FAKE_LATENCY_MS` | 120 | 0 desliga |
| `FAKE_RATE` | 10 | Requisições por segundo por time |
| `FAKE_TOKEN_TTL` | 900 | Vida do access token, em segundos. Use 60 para testar o refresh |
| `FAKE_QUIET` | | `1` mostra só os resumos das marcas |

Para simular o acesso revogado no dashboard da Resend: `curl -s -X POST "localhost:8790/__revoke?team=team_volume"`. Os tokens daquele time passam a dar 401 e o refresh dá `invalid_grant`, até entrar de novo.

## Conferir a própria Resend falsa

Com o servidor no ar:

```bash
node scripts/fake-resend/check.mjs
```

Ele faz login como o app, percorre as rotas que o app usa e testa paginação, idempotência, limite de requisições e as regras do refresh token.

## Limites

É uma imitação. Um campo que a Resend devolve diferente do que está aqui não aparece nesse teste, então cada tela ainda precisa de uma passada com uma conta real. Não envia email, não dispara webhook e não guarda nada em disco.
