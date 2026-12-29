# Vevin Cloudflare Worker

This is the source currently deployed as the `vevin-ai` Worker.

## Required bindings

| Binding | Type | Purpose |
|---|---|---|
| `AI` | Workers AI | Generates assistant replies |
| `DB` | D1 database | Accounts, sessions, published sites and synced chats |
| `RATE_LIMITER` | Rate Limit | Limits requests |
| `APP_ORIGIN` | Plain text | Allowed website origin |
| `GOOGLE_CLIENT_ID` | Plain text | Google sign-in client ID |
| `APP_ACCESS_TOKEN` | Secret text | Existing secret binding retained in Cloudflare |

Do not put secret values in this repository.

## Deployment

The live Worker is managed in the Cloudflare dashboard. The D1 database is attached through the `DB` binding. Keep the binding names above unchanged when deploying this module.

## Chat data

Signed-in chat history is stored in D1 and synchronized through the authenticated `/chats/*` endpoints. Saved-memory functionality has been removed.
