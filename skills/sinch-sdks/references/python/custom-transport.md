> **Not a schema.** Replacing or tuning the Python SDK's HTTP transport (proxies, `httpx`, TLS, test doubles). Confirm class and field names in the [SDK reference](https://developers.sinch.com/sdk/sinch-sdk-python/latest) before shipping.

# Python SDK — Custom transport

The default transport is `HTTPTransportRequests` (built on `requests`). Before writing a subclass, check whether you only need to configure it: it keeps its session at `sinch_client.configuration.transport.http_session`, a standard `requests.Session`, so proxies, `verify`, CA bundles and adapters can be set there, and `requests` also honors the usual proxy environment variables.

## Contract

Subclass `HTTPTransport` (`sinch.core.ports.http_transport`) and implement one method, `send_request`:

```python
import httpx
from sinch.core.models.http_headers import HttpHeaders
from sinch.core.models.http_request import HttpRequest
from sinch.core.models.http_response import HTTPResponse
from sinch.core.ports.http_transport import HTTPTransport


class ProxyTransport(HTTPTransport):
    def __init__(self, sinch, proxy_url):
        super().__init__(sinch)                      # required
        self.http_client = httpx.Client(proxy=proxy_url)

    def send_request(self, request_data: HttpRequest) -> HTTPResponse:
        response = self.http_client.request(
            method=request_data.method,
            url=request_data.url + request_data.query_parameters,
            content=request_data.content.as_bytes() if request_data.content is not None else None,
            headers=request_data.headers.multi_items(),
            timeout=request_data.timeout_seconds or None,   # 0 or None = no timeout
        )
        return HTTPResponse(
            status=response.status_code,
            headers=HttpHeaders(response.headers.multi_items()),
            content=response.content,                       # raw bytes, unparsed
        )


sinch_client = SinchClient(project_id=..., key_id=..., key_secret=...)
sinch_client.configuration.transport = ProxyTransport(sinch_client, proxy_url=os.environ["PROXY_URL"])
```

Assign the transport **after** creating the client; the client builds the default one first. Credentials for the proxy belong in environment variables or a secret manager, not in code.

## What `send_request` receives and must return

`HttpRequest` (already prepared **and authenticated**):

| Field | Meaning |
|-------|---------|
| `method` | HTTP method string. |
| `url` | Absolute URL, no query string. |
| `query_parameters` | URL-encoded query **including the leading `?`**, or `""`. |
| `headers` | `HttpHeaders`: case-insensitive, keeps repeated headers; use `.multi_items()` to forward them. |
| `content` | `HttpContent` or `None`; `.as_bytes()` gives the bytes to send. `Content-Type` is already set. |
| `timeout_seconds` | Effective timeout; `0` or `None` means none. Your transport must apply it. |

Return `HTTPResponse(status=..., headers=..., content=<bytes>)`. Do **not** raise for 4xx/5xx and do not parse JSON: the SDK maps status codes to domain exceptions and parses the body itself.

## What the base class still does for you

`HTTPTransport.request()` wraps your `send_request` with request preparation (`User-Agent`, timeout), authentication, `429` retries, one automatic token refresh on an expired-token `401`, and response handling. OAuth token requests also go through your transport, so a proxy applies to them too. Don't reimplement any of that.

## Testing without the network

The same mechanism makes a fake transport for unit tests: return canned `HTTPResponse` objects and record `request_data` to assert on URL, query and body. Set `TransportSettings(use_sinch_auth=False)` so no credentials or token call are needed. This verifies your code at the **mock-contract** level only; it proves nothing about the live API.

## Deprecated names (removed in 3.0)

If you maintain a 2.x transport, migrate these (CHANGELOG 2.5.0); they still work until 3.0, but most only warn in type checkers, so a clean test run does not prove you are done:

| Deprecated | Use instead |
|------------|-------------|
| `HttpRequest.http_method` | `method` |
| `HttpRequest.request_body` | `content` (`HttpContent`) |
| `HttpRequest.query_params` (dict) | `query_parameters` (encoded string) |
| `HttpRequest.auth` | the `Authorization` header |
| `HTTPResponse.status_code` | `status` |
| `HTTPResponse.body` (parsed) | `content.as_json()`; construct with `content=<bytes>` |
| `HTTPTransport.deserialize_json_response` | `HTTPResponse.content.as_json()` |
| Overriding `send(endpoint)` (deprecated since 2.1) | implement `send_request(request_data)` |

Only **synchronous** transports are supported; an async client cannot be plugged in.
