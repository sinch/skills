> **Not a schema.** Orientation for installing, initializing and configuring the Python SDK (`sinch`). Before stating a parameter name, accepted value, default or signature in shipped code or prose, confirm it in the [Python SDK docs](https://developers.sinch.com/docs/sdks/python) or the [SDK reference](https://developers.sinch.com/sdk/sinch-sdk-python/latest).

# Python SDK — Installation, Initialization and Configuration

Related: [architecture.md](architecture.md) (client → domain → method map). To upgrade from 1.x, follow the SDK's [MIGRATION_GUIDE](https://github.com/sinch/sinch-sdk-python/blob/main/MIGRATION_GUIDE.md).

## Install

```bash
pip install sinch
```

- Python 3.9–3.14. Dependencies: `requests` (default transport) and `pydantic>=2`.
- **Synchronous client only.** The async client was removed in 2.0.0. In an async app, run SDK calls in a thread or executor.
- **Server-side only.** Never ship the SDK, or its credentials, in browser, mobile or desktop code.
- Check [PyPI](https://pypi.org/project/sinch/) for the current release before pinning; the version to recommend lives in the `sinch-sdks` SKILL.md.

> **No application key and secret in 2.x.** The client authenticates only with project access keys (`project_id`, `key_id`, `key_secret`) or an SMS service plan, so it has no `application_key` or `application_secret`. The APIs that needed them, Voice API v1 and Verification, were removed in 2.0.0. What to do instead:
>
> - **Voice:** use Voice API v2 (`sinch_client.voice.v2`), which works with project access keys.
> - **Existing code that uses either:** keep it on `sinch<2`.

## Create the client

`SinchClient` takes one of two kinds of credentials, depending on the API you call. Never hardcode them: read them from environment variables or a secret manager. The `sinch-authentication` skill covers every auth method.

**Project access keys** (`project_id`, `key_id`, `key_secret`) work for Numbers, Number Lookup, Voice API v2 and the Conversation API. Create them in the Sinch dashboard; `key_secret` is shown only once.

```python
import os
from sinch import SinchClient

sinch_client = SinchClient(
    project_id=os.environ["SINCH_PROJECT_ID"],
    key_id=os.environ["SINCH_KEY_ID"],
    key_secret=os.environ["SINCH_KEY_SECRET"],
)
```

The Conversation API also needs a `conversation_region`; see [Regions](#regions).

**An SMS service plan** (`service_plan_id` and `sms_api_token`, plus `sms_region`) is for the SMS API. SMS also accepts project access keys, but only in the `us` and `eu` regions, and projects created after 2026-04-15 get `401` with them. A service plan works in every SMS region.

```python
sms_client = SinchClient(
    service_plan_id=os.environ["SINCH_SERVICE_PLAN_ID"],
    sms_api_token=os.environ["SINCH_SMS_API_TOKEN"],
    sms_region="us",
)
```

To use both in one client, pass both sets of credentials. SMS calls then use the service plan and every other API uses the project access keys.

If credentials or `project_id` are missing, the SDK raises `ValidationException` before sending anything. A missing region raises `ValueError` in the same way (see [errors.md](errors.md)).

## Regions

Each region is read when its API is first called, and accepts either a plain string or the matching enum from `sinch.core.enums` (enums since 2.3.0).

| Parameter | Used by | Enum | Values *(confirm in the docs)* |
|-----------|---------|------|--------------------------------|
| `conversation_region` | Conversation API (required) | `ConversationRegionEnum` | `us`, `eu`, `br` |
| `sms_region` | SMS API (required) | `SmsRegionEnum` | `us`, `eu`, `au`, `br`, `ca` |
| `voice_region` | Voice API v2 (optional) | `VoiceRegionEnum` | `GLOBAL` (default), `NORTH_AMERICA`, `SOUTH_AMERICA`, `EUROPE`, `ASIA_PACIFIC`, `AUSTRALIA` |

- When one client uses both SMS and Conversation, set both regions to the same value; mismatches cause delivery failures.
- Numbers and Number Lookup have no region parameter.
- With `voice_region=GLOBAL`, requests go to the global Voice endpoint, which uses the region the request is made from. Voice resources are regionalized, so to query or manage the resources of a specific region you must set `voice_region` to that region. *(Confirm this behavior in the Voice API v2 docs.)*
- Regions can also be assigned on `sinch_client.configuration` (for example `configuration.conversation_region = "eu"`); do it before the first call to that API. The SDK derives the regional host itself, so never build regional URLs by hand for SDK calls.

```python
from sinch.core.enums import VoiceRegionEnum

sinch_client = SinchClient(
    project_id=..., key_id=..., key_secret=...,
    conversation_region="eu",
    voice_region=VoiceRegionEnum.EUROPE,
)
```

## Optional settings

Everything below is optional and passed to `SinchClient(...)`. The values are then readable and assignable on `sinch_client.configuration`.

| Parameter | Default | What it does |
|-----------|---------|--------------|
| `retry_configuration` | `RetryConfiguration()` | HTTP 429 retry policy ([Retries](#retries-http-429)). |
| `transport_settings` | none | `TransportSettings` with `timeout_seconds` and `use_sinch_auth` ([Transport settings](#transport-settings)). |
| `logger` / `logger_name` | logger `Sinch` | Logger the SDK writes to ([Logging](#logging)). |
| `transform_kwargs_casing` | `True` | Casing of extra fields ([below](#extra-fields-casing-transform_kwargs_casing)). Recommended `False` for new code. |

## Retries (HTTP 429)

```python
from sinch import SinchClient
from sinch.core.clients.retry_configuration import RetryConfiguration
from sinch.core.enums import RetryPolicy

sinch_client = SinchClient(
    project_id=..., key_id=..., key_secret=...,
    retry_configuration=RetryConfiguration(
        retry_policy=RetryPolicy.BACKOFF,
        max_retries=5,
        backoff_growth=2,
    ),
)
```

| Field | Default | Rule |
|-------|---------|------|
| `retry_policy` | `RetryPolicy.DEFAULT` | `DEFAULT`: honor `Retry-After`, else exponential backoff. `RETRY_AFTER`: retry only when `Retry-After` is usable, otherwise give up. `BACKOFF`: ignore `Retry-After`, full-jitter exponential backoff. `NONE`: never retry. |
| `max_retries` | `3` | Retries after the first attempt. Must be ≥ 0. |
| `backoff_growth` | `4` | Backoff ceiling is `1s × backoff_growth^attempt`, wait is random in `[0, ceiling]`. Must be ≥ 1. |

- Applies only to `429`, to every API call and to OAuth token requests (token retries since 2.1.0, all calls since 2.2.0).
- When retries run out, the last `429` surfaces as the domain exception (check `response_status_code == 429`; see [errors.md](errors.md)).
- Set `RetryPolicy.NONE` when an outer layer (gateway, task queue) already retries, so retries do not multiply.
- Invalid values raise `ValueError` at construction.
- Retries sleep in-process; a rate-limited loop of many calls can block a long time. Bound your own loops and treat a timeout as unknown, not failed.

## Transport settings

```python
from sinch.core.clients.transport_settings import TransportSettings

sinch_client = SinchClient(
    project_id=..., key_id=..., key_secret=...,
    transport_settings=TransportSettings(timeout_seconds=30),
)
```

| Field | Default | Rule |
|-------|---------|------|
| `timeout_seconds` | `60` | HTTP I/O timeout, connect and read. `0` disables it. Negative or non-numeric raises `ValueError`. |
| `use_sinch_auth` | `True` | `False`: the SDK adds no `Authorization` header and needs no credentials |

- The timeout is **10 seconds** when you do not pass `transport_settings`. Once you pass `TransportSettings(...)`, its own `timeout_seconds` applies instead, which defaults to **60 seconds**, even if you only set `use_sinch_auth`. Set `timeout_seconds` explicitly if the value matters.
- `Configuration.connection_timeout` is deprecated (emits `DeprecationWarning`; removed in 3.0). Assigning it rebuilds `transport_settings` and keeps `use_sinch_auth`.

## Logging

```python
import logging
sinch_client = SinchClient(..., logger_name="myapp.sinch")  # or logger=logging.getLogger("myapp")
```

- Default logger is `Sinch`. `logger_name` takes precedence over `logger`.
- To silence the SDK, attach a `logging.NullHandler()` to its logger.
- **Do not enable `DEBUG` in production:** the default transport logs full request and response bodies, which can contain phone numbers and message content. The `Authorization` header is masked in `HttpRequest.__repr__`, but bodies are not.

## Extra fields casing (`transform_kwargs_casing`)

Models declare only the fields the API defines. Any other keyword you pass is an *extra field*: it is sent in the request body, and extra keys in a response become attributes.

- `True` (default): extras are converted to the API's casing standard.
- `False` (since 2.2.0): extras pass through unchanged. The flag is transitional and will be removed in 3.0, when pass-through becomes the only behavior.

For new code, set `transform_kwargs_casing=False` and pass extra fields in the API's own casing.

## Not available in 2.x

- Voice API v1 (callouts, conferences, applications) and Verification.
- Voice number assignment through Voice v2 (use the dashboard).
- Products without a Python SDK domain (Fax, Elastic SIP Trunking, Provisioning, 10DLC): use `sinch_client.http`.
