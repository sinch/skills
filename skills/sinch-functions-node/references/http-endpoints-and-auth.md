> **Summary — not the spec.** This file orients you and links to the authoritative
> `developers.sinch.com` doc; it may lag, omit fields, or simplify nesting. Do **not**
> copy field names, nesting, encodings, or enums from here into shipped code without
> confirming them in the linked doc. See "Source of Truth" in this skill's SKILL.md.

# HTTP endpoints, routing, auth, and project layout (Node.js)

How URL paths map to exports, how to write custom HTTP endpoints, how to protect handlers, and
how to split a function across files or hook startup. Loaded on-demand from
[SKILL.md](../SKILL.md). Canonical docs:
[Handlers](https://developers.sinch.com/docs/functions/functions/concepts/handlers.md),
[Add a custom HTTP endpoint](https://developers.sinch.com/docs/functions/functions/guides/add-a-custom-endpoint.md),
[Protect your function](https://developers.sinch.com/docs/functions/functions/guides/protect-your-function.md).

## Endpoint routing

The last URL path segment maps to the export name. Voice v2 is the exception: every `call.*` event for the service is posted to the function root and dispatched by its event name, so `voiceWebhook` is the only export the platform needs. Conversation webhooks and custom HTTP endpoints can be either on the default export or as named `export async function` declarations.

| URL Path | Export Called | Type | Rule |
|---|---|---|---|
| `POST /` with a `call.*` event body | `voiceWebhook` | Voice v2 | Routed by the event name in the body, not by path |
| `POST /webhook/conversation` | `conversationWebhook` | Conversation webhook | Either style. `/webhook/<service>` → `<service>Webhook` (camelCase + `Webhook` suffix) |
| `GET /status` | `status` | Custom HTTP | Either style |
| `GET /api/health` | `health` | Custom HTTP | Last path segment wins: `/api/v2/users` → `users` |
| `GET /` | `default` or `home` | Custom HTTP root | `home` is the TypeScript-friendly alias |

*(Summary only — confirm exact path-to-export rules against the authoritative [Handlers](https://developers.sinch.com/docs/functions/functions/concepts/handlers.md) doc before implementing.)*

## Custom HTTP endpoints

Any export that isn't a voice callback is a custom endpoint:

```typescript
import type { FunctionContext, FunctionRequest, FunctionResponse } from '@sinch/functions-runtime';

export async function health(context: FunctionContext, request: FunctionRequest): Promise<FunctionResponse> {
  return { statusCode: 200, body: { status: 'healthy', uptime: process.uptime() } };
}

export async function webhook(context: FunctionContext, request: FunctionRequest): Promise<FunctionResponse> {
  if (request.method !== 'POST') return { statusCode: 400, body: { error: 'POST only' } };
  return { statusCode: 200, body: { received: true } };
}
```

## Protecting handlers

Any handler can require authentication except `/health`, which **always bypasses auth** — it serves platform liveness probes. `voiceWebhook` does accept `auth`, which is how you lock the v2 endpoint down while service secrets are unavailable. Auth is **fail-closed**: a handler listed in `auth` rejects a request with no or bad credentials rather than falling through to letting it in.

Export an `auth` array listing the handlers to protect (an array entry can also be a static asset path, e.g. `'public/admin.html'`; unlisted static files stay public):

```typescript
export const auth = ['webhook', 'admin']; // or '*' for every handler, incl. named static assets

export async function webhook(context, request) {
  return { received: request.body }; // only reachable with valid credentials
}
```

Credentials are your project's API key and secret, injected automatically as `PROJECT_ID_API_KEY` and `PROJECT_ID_API_SECRET` — no setup required; export `ADMIN_USER`/`ADMIN_PASSWORD` as a second variable/secret pair to accept an alternative sign-in as well. A rejected request gets one of two things: a browser navigating there is redirected to a built-in, branded `/login` page; anything else (curl, a script, `fetch()`) gets a `401` JSON body with no `WWW-Authenticate` header, so a browser never pops its own Basic Auth dialog — `curl -u user:pass` still works, since Basic credentials are sent pre-emptively. Signing in via `/login` sets an HttpOnly session cookie instead of sending Basic on every request; `POST /logout` clears it. Export your own `login`/`logout` handler to replace the built-in ones. *(Summary only — confirm exact variable names against the authoritative [Protect your function](https://developers.sinch.com/docs/functions/functions/guides/protect-your-function.md) guide before implementing.)*

To gate a page behind login, put it in `protected/` instead of listing it in `auth`. `auth` remains for gating function exports, and existing `public/` paths listed in `auth` keep working.

```bash
curl -u $API_KEY:$API_SECRET https://your-function-url/webhook
```

In local dev, auth is skipped unless you start `sinch functions dev` with the env vars set.

## Multi-file functions

`function.ts` is the entry point. Use `.js` extensions in imports (NodeNext resolution):

```typescript
import { onCall } from '@sinch/functions-runtime/voice';
import { onIncoming } from './voice.js';
import { handleMessage } from './conversation.js';

export const voiceWebhook = onCall({ incoming: onIncoming });

// Conversation webhooks and custom endpoints can be named exports.
export async function conversationWebhook(context, req) { return handleMessage(context, req); }
```

## Setup hook

Optional startup initialization and WebSocket endpoints:

```typescript
export function setup(runtime) {
  runtime.onStartup(async (context) => { /* init DB, warm cache */ });
  runtime.onWebSocket('/stream', (ws, req) => { /* handle audio frames */ });
}
```

## Links

- [Handlers (URL-to-export mapping)](https://developers.sinch.com/docs/functions/functions/concepts/handlers.md)
- [Add a custom HTTP endpoint](https://developers.sinch.com/docs/functions/functions/guides/add-a-custom-endpoint.md)
- [Protect your function (Basic Auth)](https://developers.sinch.com/docs/functions/functions/guides/protect-your-function.md)
- [Node.js runtime guide](https://developers.sinch.com/docs/functions/functions/runtimes/nodejs.md)
