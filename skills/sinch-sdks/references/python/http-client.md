> **Not a schema.** The low-level HTTP client of the Python SDK (`sinch_client.http`, since 2.5.0). The URL, body and query of every call come from the product's canonical API docs, which you must fetch first; this file only explains the client.

# Python SDK — Low-level HTTP client

Use `sinch_client.http` for Sinch APIs that have no SDK domain or an endpoint the SDK does not cover yet, as long as the API uses **project-level authentication** (OAuth2 with project access keys). This is the recommended route instead of adding a separate HTTP library. For anything the SDK covers, prefer the domain method.

## What the SDK does for you, and what stays yours

| SDK handles | You handle |
|-------------|------------|
| Authentication, token cache and expired-token refresh | The full absolute **URL**, including the regional host and any `project_id` |
| `429` retries ([init.md](init.md#retries-http-429)) | The **query string** (pre-encoded; only a missing leading `?` is added) |
| Timeout and `User-Agent` header | **Body encoding** for `str`/`bytes` bodies, and the `Content-Type` header |
| Raising `HttpException` for status ≥ 400 | **Parsing** (no response model), **pagination**, and any request validation |

The URL is sent untouched and not validated. `project_id` is **not** required on the client, because it is part of the URL you pass.

## Authentication

By default (`use_sinch_auth=True`) the SDK injects the `Authorization` header from the client credentials, **replacing any `Authorization` header you pass**. The scheme is picked from those credentials: OAuth2 when `key_id` and `key_secret` are set (they win over everything else); otherwise the SMS service-plan token when `service_plan_id` and `sms_api_token` are set. Verified: with both sets, OAuth is used. Authentication is a Tier B fact per API: confirm the scheme in the product docs.

If the API needs a different scheme (for example Basic auth), pass your own `Authorization` header and set `use_sinch_auth=False` so the SDK leaves it untouched. You can set it per call or for the whole client:

```python
from sinch.core.clients.request_options import RequestOptions
from sinch.core.clients.transport_settings import TransportSettings

# Per call: only this request skips SDK authentication
sinch_client.http.post(
    url, body=JsonBody(payload),
    headers={"Authorization": f"Basic {os.environ['MY_API_CREDENTIAL']}"},
    options=RequestOptions(use_sinch_auth=False),
)

# Per client: no request is authenticated by the SDK, and no SDK credentials are needed
sinch_client = SinchClient(transport_settings=TransportSettings(timeout_seconds=30, use_sinch_auth=False))
```

Keep the credential value in an environment variable or secret manager, never in source.

## Methods

```python
from urllib.parse import urlencode

response = sinch_client.http.get(
    f"https://numbers.api.sinch.com/v1/projects/{project_id}/activeNumbers",
    query_params=urlencode({"regionCode": "US", "type": "LOCAL", "pageSize": 5}),
    headers={"accept": "application/json"},
)
data = response.content.as_json()
```

| Method | Body |
|--------|------|
| `get(url, ...)`, `delete(url, ...)` | none |
| `post(url, body=None, ...)`, `put(...)`, `patch(...)` | `HttpBody`, `str` or `bytes` |
| `post_form_data(url, form_params, ...)` | mapping sent as `multipart/form-data`; `None` values are skipped |

Keyword arguments for all of them: `query_params` (string), `headers` (mapping or `(name, value)` pairs for repeated headers) and `options` (`RequestOptions`).

### Bodies

```python
from sinch.core.models.http_body import JsonBody, UrlEncodedBody, MultipartBody, FilePart

sinch_client.http.post(url, body=JsonBody({"number": "+14045001000"}))   # sets Content-Type
sinch_client.http.post(url, body='{"a": 1}', headers={"content-type": "application/json"})
```

- An `HttpBody` (`JsonBody`, `UrlEncodedBody`, `MultipartBody`, `FilePart`) is encoded by the SDK, which **sets** `Content-Type` and replaces any you passed.
- A `str` or `bytes` body **requires** a `Content-Type` header, otherwise `ValidationException` (verified). Strings are encoded with that header's charset, UTF-8 by default.

### Per-call options

```python
from sinch.core.clients.request_options import RequestOptions
from sinch.core.clients.retry_configuration import RetryConfiguration
from sinch.core.enums import RetryPolicy

sinch_client.http.get(url, options=RequestOptions(
    timeout_seconds=10,
    retry_configuration=RetryConfiguration(retry_policy=RetryPolicy.NONE),
))
```

An option left as `None` falls back to the client setting. `RequestOptions` also takes `use_sinch_auth` ([Authentication](#authentication)). A custom transport must read `HttpRequest.timeout_seconds` for the timeout to apply ([custom-transport.md](custom-transport.md)).

## Response

`HTTPResponse` (`sinch.core.models.http_response`) has `status`, `headers` (case-insensitive, multi-valued) and `content`, fully buffered:

- `content.as_json()`: parsed JSON, cached; `None` for an empty body; raises `json.JSONDecodeError` for invalid JSON.
- `content.as_string()`: decoded with the `Content-Type` charset, else UTF-8.
- `content.as_bytes()`: raw bytes.

A status ≥ 400 raises `HttpException` (message is only `"Error <status>"`); the response stays readable on `err.http_response`. Use `err.response_status_code` to branch ([errors.md](errors.md)). Calls made this way carry a `User-Agent` auxiliary flag ending in `http`.

