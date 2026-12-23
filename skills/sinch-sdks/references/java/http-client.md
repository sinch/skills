> **Not a schema.** The low-level HTTP client of the Java SDK (`SinchClient.http()`, since 2.5.0). The URL, body and query of every call come from the product's canonical API docs, which you must fetch first; this file only explains the client.

# Java SDK — Low-level HTTP client

Use `sinch.http()` for Sinch APIs that have no SDK domain (Fax, Elastic SIP Trunking, Provisioning, Porting, Number Order, Imported Numbers, 10DLC) or an endpoint the SDK does not cover yet, as long as the API uses **project-level authentication** (OAuth2 with project access keys). This is the recommended route instead of adding OkHttp or a hand-written `HttpURLConnection` wrapper. For anything the SDK covers, prefer the domain method.

## What the SDK does for you, and what stays yours

| SDK handles | You handle |
|-------------|------------|
| Authentication, token cache and expired-token refresh | The full absolute **URL**, including the regional host and any `projectId` |
| `429` retries ([init.md](init.md#retries-http-429)) | **Encoding** of path segments and query values |
| Timeout, proxy and `User-Agent` header | **Serializing** the body and setting `content-type` (and `accept`) |
| Throwing `ApiHttpException` for status ≥ 400 | **Parsing**, field names (raw API names), **pagination**, request validation |

The URL is sent as given and not validated. `projectId` is **not** required on the client, because it is part of the URL you pass.

## Authentication

The scheme is picked from the client credentials:

1. `keyId` and `keySecret` set: **OAuth2**, and every other credential is ignored.
2. Otherwise exactly one of: an SMS service plan (`servicePlanId` + `apiToken`, sent as a bearer token) or application credentials (Voice v1 / Verification request signing). Setting both throws `IllegalStateException`.
3. None of them: `IllegalStateException`, unless SDK authentication is off.

These errors are thrown by the call, before any request is sent. Authentication is a Tier B fact per API: confirm the scheme in the product docs. A signed request (application credentials) only supports a `String` body; a `byte[]`, `File` or form body throws `IllegalArgumentException`.

While SDK authentication is on, it **replaces any `Authorization` header you pass**. If the API needs another scheme (for example Basic auth), turn SDK authentication off and pass your own header:

```java
import com.sinch.sdk.http.HttpCallParameters;
import com.sinch.sdk.http.HttpRequestOptions;
import java.util.Collections;

// Per call: only this request skips SDK authentication
sinch.http().get(url, HttpCallParameters.builder()
    .setHeaders(Collections.singletonMap("authorization", "Basic " + System.getenv("MY_API_CREDENTIAL")))
    .setOptions(HttpRequestOptions.builder().setUseSinchAuth(false).build())
    .build());

// Per client: TransportSettings.builder().setUseSinchAuth(false) — no call is authenticated, no credentials needed
```

A call can also turn authentication **on** with `setUseSinchAuth(true)` when the client has it off. Keep the credential value in an environment variable or secret manager, never in source.

## Methods

```java
import com.sinch.sdk.core.http.transport.HttpResponse;
import java.util.Map;

String projectId = System.getenv("SINCH_PROJECT_ID");

HttpResponse response = sinch.http().get(
    "https://numbers.api.sinch.com/v1/projects/" + projectId + "/activeNumbers",
    HttpCallParameters.builder()
        .setQueryParameters("regionCode=US&type=LOCAL&pageSize=5")
        .setHeaders(Collections.singletonMap("accept", "application/json"))
        .build());
Map<String, Object> data = response.getContent().asMap();
```

| Method | Body |
|--------|------|
| `get(url)`, `get(url, params)`, `delete(url)`, `delete(url, params)` | none |
| `post(url, body, params)`, `put(...)`, `patch(...)` | `String`, `byte[]` or `File` (streamed from disk) |
| `postFormData(url, formParameters, params)` | `Map<String, ?>` sent as `multipart/form-data` |

`params` is an `HttpCallParameters` (or `null`) holding the query string, headers and `options` ([Per-call options](#per-call-options)). `setHeaders` takes a `Map<String, String>`, or an `HttpHeaders` (`com.sinch.sdk.core.http.transport`) for repeated headers.

### URL and query string

- **Nothing is encoded for you.** Encode each path segment you build into the URL (a `/` inside an ID, for example) and each query value: `URLEncoder.encode(value, "UTF-8")`, or a URI builder.
- `setQueryParameters` takes the already-encoded query string; it is appended untouched, with a leading `?` added when missing. In a raw string, `+46` is read by the server as ` 46`: encode it as `%2B46`.

### Bodies

```java
sinch.http().post(url, "{\"number\":\"+14045001000\"}", HttpCallParameters.builder()
    .setHeaders(Collections.singletonMap("content-type", "application/json"))
    .build());
```

- A body **requires** a `content-type` header; without it the call throws `IllegalArgumentException` before sending.
- `byte[]` and `File` are sent untouched. A `String` is encoded with the `charset` of `content-type`, UTF-8 when there is none. Build JSON with your own mapper (Jackson is on the classpath).
- `postFormData`: a `File` or `byte[]` value is sent as a binary part, a `Collection` as several parts with the same name, `null` is omitted, and anything else as its `toString()`. The SDK sets `content-type` with the boundary and ignores yours.

### Per-call options

```java
import com.sinch.sdk.models.RetryConfiguration;
import com.sinch.sdk.models.RetryPolicy;

HttpRequestOptions options = HttpRequestOptions.builder()
    .setTimeoutSeconds(10)
    .setRetryConfiguration(RetryConfiguration.builder().setRetryPolicy(RetryPolicy.NONE).build())
    .build();
```

`HttpRequestOptions` takes `useSinchAuth`, `timeoutSeconds` (`0` disables it) and `retryConfiguration` (replaces the client's whole policy). An option left unset falls back to the client setting. The per-call timeout applies to waiting for a pooled connection and for the response; the connect timeout stays the client one.

## Response

`HttpResponse` (`com.sinch.sdk.core.http.transport`) has `getStatus()`, `getReasonPhrase()`, `getHeaders()` and `getContent()`, fully loaded in memory:

- `getHeaders()` is a read-only `HttpHeaders`: case-insensitive, multi-valued. `getFirst(name)` (an `Optional`), `getAll(name)`, `contains(name)`, `toMap()`.
- `getContent()`: `asString()` (decoded with the `content-type` charset, else UTF-8), `asBytes()`, `asStream()`, or `asMap()` for a JSON object (nested objects are maps, arrays are lists; throws `ApiException` if the body is not a JSON object). For a typed result, map `asString()` with your own Jackson `ObjectMapper`.

A status ≥ 400 throws `ApiHttpException` ([errors.md](errors.md)): `getCode()` is the status, the message is taken from the body when it is a known Sinch error shape, and `getResponse()` keeps the full response. Calls made this way carry `http` as an extra flag in their `User-Agent`.
