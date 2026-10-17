# re: · app

App mobile (Expo) pra gerenciar uma conta Resend. Contexto, decisões e design: `../re:/HANDOFF.md` e o canvas linkado lá.

## Rodar

```bash
npm install
npx expo start --ios
```

Roda no Expo Go por enquanto. O login usa OAuth com PKCE (cliente de dev em `src/lib/config.ts`).

## Estrutura

- `src/app/` rotas (expo-router): `login`, `(tabs)/` com as 5 abas, `oauth/callback`
- `src/auth/` PKCE, tokens no SecureStore com refresh serializado
- `src/api/` cliente da API com limite próprio de requisições (4/s) e tipos da Resend
- `src/features/` hooks de dados por tela (TanStack Query)
- `src/theme/` tokens light/dark (dark padrão) · `src/i18n/` PT-BR e EN com troca ao vivo
