> **Not a schema.** Orientation to how the Python SDK is organized and named. Method names, parameters, enum values and wire field names change between releases: confirm them in the [SDK docs](https://developers.sinch.com/docs/sdks/python) and the product's canonical API docs before writing code that depends on them.

# Python SDK — Architecture and Conventions

Calls are reached through the client by domain, usually followed by a resource and a method: `sinch_client.conversation.messages.send(...)` is domain `conversation`, resource `messages`, method `send`. Some domains are shorter (`sinch_client.number_lookup.lookup(...)`, `sinch_client.numbers.rent(...)`) and Voice adds a version (`sinch_client.voice.v2.calls.start(...)`), so use the domain map below to find the exact path.

## Domain map

| Attribute on `SinchClient` | Product | Resources / methods (v2.6.0) |
|----------------------------|---------|------------------------------|
| `conversation` | Conversation API | `apps`, `capability`, `consents`, `contacts`, `conversations`, `event_destinations`, `events`, `messages`, `project_settings`, `transcoding`, `templates`; `sinch_events(secret)` |
| `sms` | SMS API | `batches`, `delivery_reports`, `inbounds`, `groups`; `sinch_events(secret)` |
| `numbers` | Numbers API | flat methods `list`, `get`, `update`, `release`, `check_availability`, `rent`, `rent_any`, `search_for_available_numbers`; resources `regions`, `event_destinations`; `sinch_events(secret)` |
| `number_lookup` | Number Lookup v2 | `lookup` |
| `voice.v2` | Voice API v2 (preview) | `calls` (with `calls.logs`), `batches`, `sessions`, `services`, `svaml`; `sinch_events` |
| `http` | any Sinch API | `get`, `post`, `put`, `patch`, `delete`, `post_form_data` — see [http-client.md](http-client.md) |
| `authentication` | OAuth token | `get_auth_token()`, `set_auth_token()`; treat tokens as secrets |
| `configuration` | client settings | see [init.md](init.md) |

Not covered by a domain: Voice v1, Verification, Fax, Elastic SIP Trunking, Provisioning, 10DLC. Use `sinch_client.http` or the product's REST API.

### When a method is missing

New resources arrive in minor releases. If `sinch_client.conversation.<resource>` raises `AttributeError`, upgrade before assuming it is unsupported.

## Inputs

- Parameters are plain keyword arguments in `snake_case`. Nested objects are passed as dicts, usually typed with `TypedDict`s named `...Dict`, so IDEs can check them. Dict keys inside nested inputs are `snake_case` too.
- You always pass the `snake_case` name. The SDK serializes it to whatever casing the API expects, which can be `snake_case` or `camelCase` depending on the API.
- Reserved words get a trailing underscore: `from_` (SMS sender, Voice call filters).
- Unknown keywords are accepted as extra fields and sent in the request body. Their casing rules are in [init.md](init.md).
- Input is validated by pydantic before anything is sent. Invalid input raises `pydantic.ValidationError` (a `ValueError`), **not** a `SinchException`, and no request is made.

### Omitted versus `None` (`UNSET`)

Newer endpoints (Conversation, Voice v2) distinguish "not passed" from "set to null":

```python
from sinch.core.sentinel import UNSET   # not exported from sinch.core itself

sinch_client.conversation.event_destinations.update(
    event_destination_id="...",
    target="https://example.com/hook",
    secret=None,    # sends "secret": null (clears it)
    # secret omitted or UNSET: field not sent
)
```

An omitted parameter and `UNSET` send nothing, and an explicit `None` sends `null`. Conversation `update` also builds `update_mask` from the fields you passed. Older endpoints (Numbers, SMS) keep the legacy behavior where `None` means omitted, until 3.0.


## Enums and literals

- Enums for SDK-level settings live in `sinch.core.enums`: `ConversationRegionEnum`, `SmsRegionEnum`, `VoiceRegionEnum`, `RetryPolicy`.
- API values (channels, triggers, message types) are typed as `Literal` aliases such as `ConversationChannelType`. Pass the plain string (`"SMS"`), and do not copy value lists from memory: confirm them in the API docs.

## Outputs

- A method can return a **pydantic v2 model** (can be accessed by attribute access or `.model_dump()`), `None` (empty responses such as delete), or a **`Paginator`** for list operations ([pagination.md](pagination.md)).
- Datetimes in responses are already parsed to `datetime` objects.
- Response models allow extra fields: unknown keys from newer API versions stay readable as attributes.
- Union responses and event payloads that match no known variant are returned as `SinchRawResponse` (since 2.3.0) instead of raising; the SDK logs a warning. Check `isinstance(x, SinchRawResponse)` (`sinch.core.models.sinch_raw_response`) when handling events or polymorphic responses.


## Internals worth knowing

- Every call goes `public method → endpoint object → HTTPTransport.request()`. The transport prepares the request, adds `User-Agent`, authenticates (OAuth2, or the SMS token), retries `429`, refreshes an expired token once, then lets the endpoint raise a domain exception or parse the model. Replace the transport to change HTTP behavior ([custom-transport.md](custom-transport.md)).
- Default transport: `HTTPTransportRequests`, built on `requests.Session`, reachable at `sinch_client.configuration.transport.http_session`.
- The client is synchronous: every call blocks until the response arrives or the timeout expires. In async code, run SDK calls in a thread or executor.
- Create the client once and reuse it. It caches the OAuth token and keeps one HTTP session, so a new client per request fetches a new token every time.
- Private modules (anything under `internal/`, names starting `_`) are not API; import models and exceptions from the paths documented in [errors.md](errors.md) and the SDK reference.
