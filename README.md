# Vevin online setup

The frontend is static and can be hosted on GitHub Pages. The online AI proxy is a separate Cloudflare Worker; GitHub Pages cannot run server code or protect API keys.

## Setup (no software installation)
1. Publish index.html, manifest.json and sw.js from this branch using GitHub Pages (Settings > Pages > Deploy from a branch). Note the exact origin, e.g. https://YOURNAME.github.io (no path).
2. Create a Cloudflare Worker in the Cloudflare dashboard, and paste worker.js into its editor. Deploy.
3. In the Worker settings add secrets OPENAI_API_KEY (your own OpenAI API key) and APP_ACCESS_TOKEN (a long, random private token). Add variable APP_ORIGIN with the exact origin of your website, no trailing slash. Optional OPENAI_MODEL selects an available chat completions model; default gpt-4o-mini.
4. Configure a Cloudflare Workers rate limiting binding named RATE_LIMITER in the Worker configuration (namespace ID unique to your app, e.g. 10 requests per 60 seconds). The Worker deliberately refuses requests without this binding. See Cloudflare Workers rate limiting binding documentation for current setup. Limits are per Cloudflare location, not a guaranteed global spending cap.
5. Open your website, click the gear, enter the Worker HTTPS URL and private access token. The token stays in memory for the current tab; the URL is saved locally. Never enter your OpenAI API key in the website.
6. Test with a simple question. Check Worker logs and API billing if it fails. API usage may cost money; configure provider spending limits and monitor usage.

## Security and limitations
This is a private single-user prototype, not a public account system. Anyone with the shared access token can use the proxy. CORS is not authentication; the token is required. Rotate it if exposed. For public registration, implement individual accounts, server-side sessions, per-user quotas and abuse protection before launch. Chat history is stored in browser localStorage and can be cleared with New chat; online messages are sent to the AI provider. Do not enter sensitive information. Local AI needs WebGPU, internet for initial model download, and sufficient memory; offline availability depends on browser cache and device support. Basic mode uses fixed replies. The online API requires internet and an API account. No live deployment or end-to-end test has been performed.
