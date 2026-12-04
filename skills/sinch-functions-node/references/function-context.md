> **Summary — not the spec.** This file orients you and links to the authoritative
> `developers.sinch.com` doc; it may lag, omit fields, or simplify nesting. Do **not**
> copy field names, nesting, encodings, or enums from here into shipped code without
> confirming them in the linked doc. See "Source of Truth" in this skill's SKILL.md.

# FunctionContext and the bundled Sinch SDK (Node.js)

The shape of the `context` object and how the bundled, pre-authenticated Sinch SDK clients are
exposed on it. Loaded on-demand from [SKILL.md](../SKILL.md). Canonical doc:
[Function context reference](https://developers.sinch.com/docs/functions/reference/function-context.md).
For the cache, storage, and database services, see [context-services.md](context-services.md).

## FunctionContext

Passed as the first argument to every handler:

```typescript
interface FunctionContext {
  config: FunctionConfig;         // projectId, functionName, environment, variables
  cache: IFunctionCache;          // key-value cache with TTL
  storage: IFunctionStorage;      // file/blob storage
  database: string;               // path to SQLite database file
  requestId?: string;             // tracing ID for this request
  timestamp?: string;             // ISO 8601 request timestamp
  env?: Record<string, string | undefined>;
  voice: VoiceClient;             // Voice API v2 — always present
  conversation?: ConversationService;  // pre-authenticated when configured
  sms?: SmsService;               // pre-authenticated when configured
  numbers?: NumbersService;       // pre-authenticated when configured
  assets(filename: string): Promise<string>;  // read files from assets/
}
```

*(Summary only — confirm exact property names and types against the authoritative [Function context reference](https://developers.sinch.com/docs/functions/reference/function-context.md) before implementing.)*

## The bundled SDK

**The official `@sinch/sdk-core` SDK is bundled and pre-authenticated for every product** — you never install it yourself or write auth code. These four clients are ready on `context` from environment variables the platform injects; if a product's credentials aren't set the property is `undefined` (except `context.voice`, always present, which reports missing credentials only when a request is sent) — always use optional chaining: `await context.sms?.batches.send(...)`. For any other product (Verification, Number Lookup, Fax, Elastic SIP Trunking, ...), construct that product's client yourself from the same project credentials — no extra npm dependency needed, since `@sinch/sdk-core` is already a dependency of `@sinch/functions-runtime` and resolvable from `node_modules`:

```typescript
import type { FunctionContext } from '@sinch/functions-runtime';
import { SinchClient } from '@sinch/sdk-core';

export function verificationClient(context: FunctionContext): SinchClient {
  return new SinchClient({
    projectId: context.config.requireVariable('PROJECT_ID'),
    keyId: context.config.requireVariable('PROJECT_ID_API_KEY'),
    keySecret: context.config.requireVariable('PROJECT_ID_API_SECRET'),
  });
}
```

See the `sinch-sdks` skill for the `SinchClient` constructor and the product skill (e.g. `sinch-verification-api`) for its API.

## Links

- [Function context reference](https://developers.sinch.com/docs/functions/reference/function-context.md)
- [Context object](https://developers.sinch.com/docs/functions/functions/concepts/context-object.md)
- [SDK environment variables](https://developers.sinch.com/docs/functions/reference/sdk-env-vars.md)
