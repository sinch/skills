> **Not a schema.** The low-level HTTP client of the Node.js SDK (`sinch.http`, since 1.9.0). The URL, body and query of every call come from the product's canonical API docs, which you must fetch first; this file only explains the client.

# Node.js SDK — Low-level HTTP client

Use `sinch.http` for Sinch APIs that have no SDK domain (Porting, Number Order, Imported Numbers, 10DLC, most of Provisioning), for Elastic SIP Trunking in new code, or for an endpoint the SDK does not cover yet, as long as the API uses **project-level authentication** (OAuth2 with project access keys). This is the recommended route instead of adding `axios` or a hand-written `fetch` wrapper. For anything the SDK covers, prefer the domain method.

## What the SDK does for you, and what stays yours

| SDK handles | You handle |
|-------------|------------|
| Authentication, token cache and expired-token refresh | The full absolute **URL**, including the regional host and any `projectId` |
| `429` retries ([init.md](init.md#retries-http-429)) | **Encoding** of path segments and query values |
| Timeout and `User-Agent` header | **Serializing** the body (`JSON.stringify`) and setting `content-type` |
| Throwing `ApiHttpError` for status ≥ 400 | **Parsing**, field names (raw API names, no `Date` revival), **pagination**, request validation |

The URL is sent as given and not validated. `projectId` is **not** required on the client, because it is part of the URL you pass.

## Authentication

The scheme is picked from the client credentials:

1. `keyId` and `keySecret` set: **OAuth2**, and every other credential is ignored.
2. Otherwise exactly one of: `apiToken` (SMS service-plan token) or `applicationKey` + `applicationSecret` (Voice v1 / Verification request signing). Setting both is a configuration error.
3. None of them: configuration error, unless `useSinchAuth` is `false`.

Configuration errors reject the first `sinch.http` call, before any request is sent. Authentication is a Tier B fact per API: confirm the scheme in the product docs.

While SDK authentication is on, it **replaces any `Authorization` header you pass**. If the API needs another scheme (for example Basic auth), disable SDK authentication and pass your own header:

```javascript
// Per call: only this request skips SDK authentication
await sinch.http.get(url, {
  headers: { authorization: `Basic ${process.env.MY_API_CREDENTIAL}` },
  options: { useSinchAuth: false },
});

// Per client: no request is authenticated by the SDK, and no SDK credentials are needed
const sinch = new SinchClient({ useSinchAuth: false });
```

A call can disable authentication but not enable it: with `useSinchAuth: false` on the client, no call is authenticated. Keep the credential value in an environment variable or secret manager, never in source.

## Methods

```javascript
const projectId = process.env.SINCH_PROJECT_ID;

const response = await sinch.http.get(
  `https://numbers.api.sinch.com/v1/projects/${projectId}/activeNumbers`,
  {
    queryParams: new URLSearchParams({ regionCode: 'US', type: 'LOCAL', pageSize: '5' }),
    headers: { accept: 'application/json' },
  },
);
const data = await response.content.asJson();
```

| Method | Body |
|--------|------|
| `get(url, params?)`, `delete(url, params?)` | none |
| `post(url, body?, params?)`, `put(...)`, `patch(...)` | `string`, `Buffer` or `Uint8Array` |
| `postFormData(url, form, params?)` | a `form-data` instance or a record of `string` / `Buffer` fields, sent as `multipart/form-data` |

`params` holds `queryParams`, `headers` (a record, arrays for repeated headers, or an `HttpHeaders`) and `options` ([Per-call options](#per-call-options)).

### URL and query string

- **Nothing is encoded for you.** Encode each path segment you interpolate with `encodeURIComponent` (a `+` in an E.164 number, an ID with `/`).
- `queryParams` accepts a `URLSearchParams`, which encodes values, or a string, which is sent **untouched** except for a leading `?` added when missing. Prefer `URLSearchParams`: in a string, `+46` is read by the server as ` 46`.

### Bodies

```javascript
await sinch.http.post(url, JSON.stringify({ number: '+14045001000' }), {
  headers: { 'content-type': 'application/json' },
});
```

- A body **requires** a `content-type` header; without it the call rejects before sending.
- Bytes are sent untouched. A string is encoded with the `charset` of `content-type` (`utf-8`, `ascii`, `latin1`), UTF-8 when there is none or it is unknown.
- `HttpHelpers.fromFile(path)` reads a file into a `Buffer` to send as a body.
- `postFormData` buffers the whole form so it can be replayed on retry, and sets `content-type` with its boundary. Streams are not supported (the call rejects). A record sends `Buffer` fields without a file name; when the API needs one, build a `form-data` instance: `form.append('file', buffer, { filename: 'doc.pdf', contentType: 'application/pdf' })`.

### Per-call options

```javascript
import { RetryPolicy } from '@sinch/sdk-core';

await sinch.http.get(url, {
  options: { timeoutSeconds: 10, retryPolicy: RetryPolicy.NONE },
});
```

`options` takes `useSinchAuth`, `timeoutSeconds`, `retryPolicy`, `maxRetryCount` and `exponentialBackoff`. An option left `undefined` falls back to the client setting.

## Response

`HttpResponse` has `status`, `headers` and `content`:

- `headers` is an `HttpHeaders`: case-insensitive, multi-valued. Read a header with `headers.getAll('x-name')[0]`; there is no `get`. Also `has(name)` and `entries()`.
- `content` parses the body lazily, once: `await content.asJson()` (`undefined` for an empty body, `SyntaxError` for invalid JSON), `await content.asString()` (decoded with the `content-type` charset, else UTF-8), `await content.asBytes()` (a `Buffer`), or `content.asStream()` to download a large body without buffering it. After `asStream()`, the buffered readers throw.

A status ≥ 400 throws `ApiHttpError` (message `HTTP <status>` with the call context). Its body is already buffered, so `error.response.content.asJson()` still works; branch on `error.statusCode` ([errors.md](errors.md)). Calls made this way carry `http` as the implementation flag in their `User-Agent`.
