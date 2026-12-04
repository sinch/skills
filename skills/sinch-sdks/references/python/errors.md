> **Not a schema.** Error handling in the Python SDK. Server error bodies and codes are defined by each API: confirm them in the product's canonical docs.

# Python SDK — Errors

## Hierarchy

```
Exception
└── SinchException                      sinch.core.exceptions
    ├── ValidationException             sinch.core.exceptions
    ├── NumbersException                └── NumberNotFoundException
    ├── ConversationException
    ├── SmsException
    ├── NumberLookupException
    ├── VoiceException
    ├── HttpException
    └── AuthenticationException
```

`SinchException(message, response, is_from_server)` exposes `is_from_server`, `response_status_code` and `http_response` (the `HTTPResponse`, `None` for client-side errors). Catch `SinchException` to handle everything the SDK raises on purpose.

| Exception | Import from | Raised when |
|-----------|-------------|-------------|
| `SinchException`, `ValidationException` | `sinch.core.exceptions` | Base class; `ValidationException` is a client-side failure (missing `key_id`/`key_secret`, missing `project_id`, bad `sinch.http` body). `is_from_server` is `False`, no request was sent. |
| `NumbersException`, `NumberNotFoundException` | `sinch.domains.numbers.api.v1.exceptions` | Numbers errors (status ≥ 400). |
| `ConversationException` | `sinch.domains.conversation.api.v1.exceptions` (also `sinch.domains.conversation.exceptions`) | Conversation errors (status ≥ 400). |
| `SmsException` | `sinch.domains.sms.api.v1.exceptions` | SMS errors (status ≥ 400). |
| `NumberLookupException` | `sinch.domains.number_lookup.exceptions` | Number Lookup errors. |
| `VoiceException` | `sinch.domains.voice.api.v2.exceptions` | Voice v2 errors; also has `error_type` and `instance`. |
| `HttpException` | `sinch.domains.http.api.v1.exceptions` | Any status ≥ 400 from `sinch_client.http`. |
| `AuthenticationException` | `sinch.domains.authentication.exceptions` | The OAuth token request failed. |


## What is *not* a `SinchException`

| Situation | What you get |
|-----------|--------------|
| Missing `conversation_region` / `sms_region` | `ValueError`, raised before any request. |
| Invalid input arguments | `pydantic.ValidationError` (a `ValueError`), raised before any request. |
| Invalid `RetryConfiguration` / `TransportSettings` values | `ValueError` at construction. |
| `2xx` body that does not fit the response model | `ValueError("Invalid response structure: ...")`. |
| Webhook payload that cannot be parsed | `ValueError` ([sinch-events.md](sinch-events.md)). |
| Network failures (DNS, connect, timeout) with the default transport | `requests.exceptions.RequestException` subclasses, unwrapped. A custom transport raises whatever it raises. |
| Unparsable JSON in an error or success body | `SinchException("Error while parsing json response ...")`. |
