> **Not a schema.** Error handling in the Java SDK. Server error bodies and codes are defined by each API: confirm them in the product's canonical docs.

# Java SDK — Errors

## Hierarchy

```
RuntimeException
└── ApiException                    getCode()
    ├── ApiHttpException            + getResponse()   (sinch.http() only, 2.5.0+)
    ├── ApiAuthException            code 401
    └── ApiMappingException
```

All of them are in `com.sinch.sdk.core.exceptions` and are **unchecked**: the compiler does not remind you to catch them. There is no per-product exception class: Numbers, SMS, Conversation and the rest all throw `ApiException`.

| Exception | Thrown when | Useful members |
|-----------|-------------|----------------|
| `ApiException` | A product method got an error status; the request could not be sent (DNS, connection refused, timeout); a required path parameter is `null` (code `400`, nothing sent). | `getCode()`, `getMessage()`, `getCause()` |
| `ApiHttpException` | `sinch.http()` got a status ≥ 400. Catch it **before** `ApiException`, its parent. | the above, plus `getResponse()` (status, headers, body still readable) |
| `ApiAuthException` | The OAuth token request failed (wrong `keyId`/`keySecret`, unreachable auth server), or a webhook signature could not be computed. `getCode()` is `401` even when the token request never got a response. | `getMessage()` |
| `ApiMappingException` | A Sinch Event payload could not be parsed ([sinch-events.md](sinch-events.md)). | `getMessage()`, `getCause()` |

```java
import com.sinch.sdk.core.exceptions.ApiException;

try {
  sinch.numbers().v1().get("+12025550100");
} catch (ApiException e) {
  if (e.getCode() == 404) {
    // not found
  } else if (e.getCode() == 0) {
    // no HTTP status: network failure or timeout, see getCause(); the outcome is unknown,
    // so check state before retrying a billable call
  } else {
    throw e;
  }
}
```

## Reading the error

- **`getCode()` is not always the HTTP status.** The SDK reads the error body and builds the exception from it:
  - Numbers and Conversation (`{"error": {"code", "message", "status"}}`): the `code` from the body, which normally equals the HTTP status; message `<status>: <message>`.
  - SMS (`{"code", "text"}`): the HTTP status; message `<code>: <text>`.
  - Verification (`{"errorCode", "message", "reference"}`): **the API's `errorCode`** (for example `40001`), not the HTTP status; message `<message> (reference=<reference>)`.
  - Voice v2 (problem details, `title` and `detail`): the HTTP status.
  - Anything else in JSON: the HTTP status and the status text.
- **`0` means no status.** Network failures and timeouts are wrapped as `ApiException(cause)` with `getCode() == 0`; the original `IOException` is `getCause()`.
- **Non-JSON error bodies lose the status.** When an error response is not JSON (an HTML page from a proxy or gateway, for example), the product method fails to parse it and throws an `ApiException` with `getCode() == 0` and a parser message. The status and body are not available. `sinch.http()` keeps both on `ApiHttpException.getResponse()`.
- There is no structured field for the API's error details: they are folded into `getMessage()`. Branch on `getCode()`, never on the message text, and treat the message as a log line that can contain personal data.
- After the configured retries, a `429` surfaces as `ApiException` with `getCode() == 429` ([init.md](init.md#retries-http-429)). A `429` from the OAuth server is also reported as `429`, not as `ApiAuthException`.
- An expired OAuth token (a `401` whose `WWW-Authenticate` header says `expired`) is refreshed and the call replayed once, transparently. Any other `401` reaches you.
- A `407` from a proxy means the proxy credentials are wrong or missing ([custom-transport.md](custom-transport.md)).

## What is *not* an `ApiException`

| Situation | What you get |
|-----------|--------------|
| Missing credentials, `projectId` or region | `NullPointerException` or `IllegalArgumentException` on the first call to that product, before any request ([init.md](init.md#create-the-client)). |
| Invalid `RetryConfiguration`, `TransportSettings`, `HttpProxyConfiguration` or `HttpRequestOptions` values | `IllegalArgumentException` from `build()`. |
| `sinch.http()` body without a `content-type` header | `IllegalArgumentException`, before any request ([http-client.md](http-client.md)). |
| `sinch.http()` with no usable credentials, or both an SMS service plan and application credentials without OAuth keys | `IllegalStateException`, before any request. |
| `nextPage()` after the last page | `NoSuchElementException` ([pagination.md](pagination.md)). |
| Invalid input (wrong value, missing required field) | Nothing on the client: the API rejects it with a `400` (`ApiException`). |
