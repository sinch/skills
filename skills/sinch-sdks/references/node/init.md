> **Not a schema.** Orientation for installing, initializing and configuring the Node.js SDK (`@sinch/sdk-core`). Before stating a parameter name, accepted value, default or signature in shipped code or prose, confirm it in the [Node.js SDK docs](https://developers.sinch.com/docs/sdks/node) or the [SDK reference](https://developers.sinch.com/sdk/sinch-sdk-node/latest/index.html).

# Node.js SDK — Installation, Initialization and Configuration

Related: [architecture.md](architecture.md) (client → domain → method map). Read the [CHANGELOG](https://github.com/sinch/sinch-sdk-node/blob/main/packages/sdk-core/CHANGELOG.md) before upgrading: minor releases have carried breaking changes.

## Install

```bash
npm install @sinch/sdk-core
```

- Node.js 18, 20 or 22. Dependencies: `node-fetch` 2 (transport) and `form-data`.
- **Promise-based.** Every API call is `async`; there is no synchronous variant.
- **ESM and CommonJS** both work: `import { SinchClient } from '@sinch/sdk-core'` or `const { SinchClient } = require('@sinch/sdk-core')`.
- **Server-side only.** Never ship the SDK, or its credentials, in browser, mobile or desktop code.
- `@sinch/sdk-core` bundles every product package (`@sinch/conversation`, `@sinch/numbers`, ...) and the shared HTTP layer `@sinch/sdk-client`. A product package can be installed alone and its service built directly (for example `new NumbersService(params)`), but import client types and helpers from `@sinch/sdk-core` or `@sinch/sdk-client`: since 1.5.0 product packages no longer re-export them.
- Check [npm](https://www.npmjs.com/package/@sinch/sdk-core) for the current release before pinning; the version to recommend lives in the `sinch-sdks` SKILL.md.

## Create the client

`SinchClient` takes up to three kinds of credentials, depending on the API you call. Never hardcode them: read them from environment variables or a secret manager. The `sinch-authentication` skill covers every auth method.

**Project access keys** (`projectId`, `keyId`, `keySecret`) work for Conversation, Numbers, Number Lookup, Voice API v2, Fax, Provisioning, Elastic SIP Trunking and SMS in the `us` and `eu` regions. Create them in the Sinch dashboard; `keySecret` is shown only once.

```javascript
import { SinchClient } from '@sinch/sdk-core';

const sinch = new SinchClient({
  projectId: process.env.SINCH_PROJECT_ID,
  keyId: process.env.SINCH_KEY_ID,
  keySecret: process.env.SINCH_KEY_SECRET,
});
```

The Conversation API also needs a `conversationRegion`; see [Regions](#regions).

**Application credentials** (`applicationKey`, `applicationSecret`) are for Voice API **v1** and Verification, which sign each request with them. Voice API v2 does not use them.

```javascript
const sinch = new SinchClient({
  applicationKey: process.env.SINCH_APPLICATION_KEY,
  applicationSecret: process.env.SINCH_APPLICATION_SECRET,
});
```

**An SMS service plan** (`servicePlanId` and `apiToken`, plus `smsRegion`) is for the SMS API. SMS also accepts project access keys, but only in the `us` and `eu` regions, and projects created after 2026-04-15 get `401` with them. A service plan works in every SMS region.

```javascript
const sinch = new SinchClient({
  servicePlanId: process.env.SINCH_SERVICE_PLAN_ID,
  apiToken: process.env.SINCH_API_TOKEN,
  smsRegion: 'au',
});
```

To use several APIs from one client, pass every set of credentials they need. Each product uses only its own: when `servicePlanId` and `apiToken` are both set, SMS uses them and ignores the project keys (the SDK logs a warning); every other project-scoped API keeps using the access keys.

**Validation is lazy.** The constructor only checks `timeoutSeconds`. Missing credentials, a missing `projectId` or an invalid retry setting throw a plain `Error` (`Invalid configuration for the <API> API: ...`) on the **first call** to that product, before any request is sent. Make one cheap read-only call at startup if you want to fail fast.

## Regions

| Parameter | Used by | Values *(confirm in the docs)* | When omitted |
|-----------|---------|--------------------------------|--------------|
| `conversationRegion` | Conversation API, templates | `us`, `eu`, `br` | `us`, with a deprecation warning; required in SDK v2 |
| `smsRegion` | SMS API | `us`, `eu`, `au`, `br`, `ca` | `us`, with a deprecation warning; required in SDK v2 |
| `voiceRegion` | Voice API **v1** only | `''` (global), `use1`, `euc1`, `sae1`, `apse1`, `apse2` | global endpoint |

- Each accepts a string or the exported constant (`ConversationRegion.EUROPE`, `SmsRegion.AUSTRALIA`, `VoiceRegion.EUROPE`). An unknown value is only logged as a warning, and the request is then sent to a host that may not exist.
- Always set `conversationRegion` and `smsRegion` explicitly. When one client uses both SMS and Conversation, set them to the same region; mismatches cause delivery failures.
- **Voice API v2 has no region parameter.** It calls `https://voice.api.sinch.com` by default; set `voiceV2Hostname` to target a regional endpoint taken from the Voice v2 docs.
- Numbers, Number Lookup, Fax, Provisioning and Elastic SIP Trunking have no region parameter.
- Every product also takes a hostname override (`numbersHostname`, `conversationHostname`, `smsHostname`, `authHostname`, ...). An override replaces the region, so use it for mock servers and proxies, not to pick a region.
- To change settings after construction, call `setRegion`, `setCredentials` or `setHostname` on the product service (`sinch.sms.setRegion('eu')`). That product rebuilds its HTTP client; the others are unaffected.

## Optional settings

Everything below is optional and passed to `new SinchClient({...})` next to the credentials.

| Parameter | Default | What it does |
|-----------|---------|--------------|
| `retryPolicy`, `maxRetryCount`, `exponentialBackoff` | `DEFAULT`, `3`, `4` | HTTP 429 retry policy ([Retries](#retries-http-429)). |
| `timeoutSeconds` | `60` | HTTP I/O timeout ([Timeout](#timeout)). |
| `useSinchAuth` | `true` | `false`: the SDK adds no authentication ([Disable SDK authentication](#disable-sdk-authentication)). |
| `logger` | `console` | Logger the SDK writes to; `null` silences it ([Logging](#logging)). |
| `requestPlugins`, `responsePlugins` | none | Hooks on every request and response ([custom-transport.md](custom-transport.md)). |

## Retries (HTTP 429)

```javascript
import { SinchClient, RetryPolicy } from '@sinch/sdk-core';

const sinch = new SinchClient({
  /* credentials */
  retryPolicy: RetryPolicy.BACKOFF,
  maxRetryCount: 5,
  exponentialBackoff: 2,
});
```

| Field | Default | Rule |
|-------|---------|------|
| `retryPolicy` | `RetryPolicy.DEFAULT` | `DEFAULT`: honor `Retry-After`, else exponential backoff. `RETRY_AFTER`: retry only when `Retry-After` is usable, otherwise give up. `BACKOFF`: ignore `Retry-After`, full-jitter exponential backoff. `NONE`: never retry. |
| `maxRetryCount` | `3` | Retries after the first attempt. Non-negative integer. |
| `exponentialBackoff` | `4` | Backoff ceiling is `1000 ms × exponentialBackoff^attempt`; the wait is random in `[0, ceiling]`. Positive number. |

- Applies only to `429`, on OAuth token requests (since 1.5.0) and on every API call (since 1.6.0). `Retry-After` may be seconds or an HTTP date; 0–250 ms of jitter is added.
- When retries run out, the last `429` is thrown like any other failure (`RequestFailedError` with `statusCode === 429`, or `ApiHttpError` from `sinch.http`; see [errors.md](errors.md)).
- The policy is per client. Product methods cannot override it per call; `sinch.http` can ([http-client.md](http-client.md#per-call-options)).
- Set `RetryPolicy.NONE` when an outer layer (gateway, queue) already retries, so retries do not multiply.
- Retries wait inside the awaited promise. Bound your own loops and treat a timeout as unknown, not failed.

## Timeout

`timeoutSeconds` (since 1.6.0) is the HTTP I/O timeout, default **60**. It applies to each attempt (a retried call can take longer in total) and to OAuth token requests. `0` disables it. A negative or non-finite value throws when the client is constructed. A timeout is thrown as `EmptyResponseError` with a `network timeout` message; the request may still have reached Sinch, so check state before retrying a billable call.

## Disable SDK authentication

With `useSinchAuth: false` (since 1.6.0) the SDK adds no `Authorization` header, whatever the product (OAuth2, SMS API token, application signing), and requires no credentials (since 1.9.0; before, only OAuth2 was disabled). The values used to build URLs are still required: `projectId` for OAuth2 APIs, or `servicePlanId` and `apiToken` for the SMS service-plan URL. Supply your own header with a request plugin ([custom-transport.md](custom-transport.md)) or per call on `sinch.http`.

## Logging

```javascript
const text = (message) => (typeof message === 'function' ? message() : message);

const sinch = new SinchClient({
  /* credentials */
  logger: {
    debug: () => {},                                // dropped in production
    info: (message) => appLogger.info(text(message)),
    warn: (message) => appLogger.warn(text(message)),
    error: (message) => appLogger.error(text(message)),
  },
});
```

- A logger is any object with `debug`, `info`, `warn` and `error`. Each receives a `string` or a `() => string` (call the function only when the level is enabled), so an adapter is needed for loggers such as Winston that would print the function itself. The SDK prefixes messages with `[Sinch SDK][<Level>]`.
- Omitted: messages go to `console`, **including `debug`**, which Node always prints. `logger: null` silences the SDK.
- At `debug`, every non-2xx response is logged with its method, full URL and response headers (not bodies). URLs can contain phone numbers (Numbers paths, for example), so in production use a level-aware logger with `debug` off.
- Warnings cover defaulted or unknown regions, ignored credentials and deprecations. Read them during development.

## Not available in 1.9.0

- No SDK domain for Porting, Number Order, Imported Numbers, 10DLC, or most of Provisioning: use `sinch.http` ([http-client.md](http-client.md)).
- Elastic SIP Trunking (`sinch.elasticSipTrunking`) is deprecated since 1.6.0 and will be removed in SDK v2: use `sinch.http` for new code.
