> **Not a schema.** Error handling in the Node.js SDK. Server error bodies and codes are defined by each API: confirm them in the product's canonical docs.

# Node.js SDK — Errors

## Hierarchy

```
Error
└── GenericError
    ├── RequestFailedError          statusCode, data, responseHeaders
    │   ├── ApiHttpError            + response   (sinch.http only, 1.9.0+)
    │   └── ResponseJSONParseError
    └── EmptyResponseError
```

All of them are exported from `@sinch/sdk-core`. There is no per-product error class: Numbers, SMS, Conversation and the rest all throw the classes above. Every product method returns a promise, so errors arrive as rejections: use `try`/`await`/`catch` or `.catch()`.

| Error | Thrown when | Useful members |
|-------|-------------|----------------|
| `RequestFailedError` | A product method got a non-2xx status, or the OAuth token request failed (`apiName: OAuth2Api`, usually `401` for wrong `keyId`/`keySecret`). | `statusCode`, `data`, `responseHeaders` (lower-case keys) |
| `ApiHttpError` | `sinch.http` got a status ≥ 400. Check it **before** `RequestFailedError`, its parent. | the above, plus `response` (an `HttpResponse` whose body is still readable) |
| `ResponseJSONParseError` | A 2xx response whose body is not valid JSON. | `statusCode`, `data` (the raw text, JSON-encoded) |
| `EmptyResponseError` | The request never got a response: DNS or connection failure, or a timeout (`network timeout at: ...`). | `message` only |
| `GenericError` | Base class; catch it to handle everything the SDK throws on purpose. | `message` |

```javascript
import { RequestFailedError, EmptyResponseError } from '@sinch/sdk-core';

try {
  await sinch.numbers.get({ phoneNumber: '+12025550100' });
} catch (error) {
  if (error instanceof RequestFailedError) {
    const body = error.data ? JSON.parse(error.data) : undefined;   // data is a JSON string
    console.error(`Sinch returned ${error.statusCode}`, body);
  } else if (error instanceof EmptyResponseError) {
    // no response: the outcome is unknown, check state before retrying a billable call
  } else {
    throw error;
  }
}
```

## Reading the error

- **`data` is a string**, not an object: the response body parsed, then serialized again with `JSON.stringify(body, null, 2)`. `JSON.parse(error.data)` to read fields.
- **Empty and non-JSON error bodies are lost on product methods.** When an error response is empty or not JSON (an HTML page from a proxy or gateway, for example), `data` is `'{}'`. Rely on `statusCode`. `sinch.http` keeps the raw body on `error.response`, and its `data` is `undefined` for an empty body.
- **`message`** has the form `[apiName: ...] [operationId: ...] [baseUrl: <host/path>] [errorType: SDK] [status: <code>] <status text>`. It carries the request URL, which can contain phone numbers or IDs, so treat it like a log line with personal data. Branch on `statusCode`, never on the message text.
- After the configured retries, a `429` surfaces as `RequestFailedError` (or `ApiHttpError`) with `statusCode === 429` ([init.md](init.md#retries-http-429)).
- An expired OAuth token (a `401` whose `www-authenticate` header says `expired`) is refreshed and the call replayed once, transparently. Any other `401` reaches you.

## What is *not* a `GenericError`

| Situation | What you get |
|-----------|--------------|
| Missing credentials or `projectId`, invalid retry settings | `Error('Invalid configuration ...')`, on the first call to that product, before any request. |
| Invalid `timeoutSeconds` | `Error`, thrown by the `SinchClient` constructor. |
| `sinch.http` body without a `content-type` header; ambiguous credentials for `sinch.http` | `Error`, as a rejected promise, before any request ([http-client.md](http-client.md)). |
| Webhook payload that cannot be parsed | `SyntaxError` from `JSON.parse`, or `Error('Unknown ... event ...')` ([sinch-events.md](sinch-events.md)). |
| Voice or Verification webhook handler built without its credentials | `Error`, thrown by `validateAuthenticationHeader`. |
| Invalid input (wrong type, missing field) | Nothing on the client: there is no runtime validation, so the API rejects it with a `400` (`RequestFailedError`). |
