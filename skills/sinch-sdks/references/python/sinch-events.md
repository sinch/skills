> **Not a schema.** Receiving webhooks with the Python SDK helpers. Signature schemes, header names, event types and payload fields are defined by each product's canonical docs: fetch the relevant webhook doc (via the product skill) before writing validation code, and treat what follows as orientation.

# Python SDK — Sinch Events

A Sinch Event is a request that Sinch sends to your server when something happens, such as an inbound message or a delivery report. The SDK helps with the two things you need to do when you receive one: **validate** that the request really comes from Sinch, and **parse** its body into a typed model. These helpers never call Sinch.

## Naming: the SDK does not use the spec's words

The API docs and OpenAPI specs talk about **webhooks** and **callbacks**. The SDK renames both concepts:

- A **webhook** is an **event**: `sinch_events`, `parse_event`, `validate_authentication_header`.
- A **callback** is an **event destination**: the place Sinch sends events to. You see it in names such as `event_destinations` and `event_destination_target`.

The rename also applies to parameter and field names: one that contains `webhook` becomes `event`, and one that contains `callback` becomes `event_destination`. For example, the SMS `send_sms` parameter `event_destination_target` is sent to the API as `callback_url`. You pass the SDK name; the SDK uses the original name on the wire.

What does **not** change is anything Sinch actually sends: header names (such as `x-sinch-webhook-signature`), keys in the payload and event type strings keep their original wording. So when the docs say "webhook" or "callback", look for "event" and "event destination" in the SDK, and keep the original words when you read headers or payloads yourself.

## Getting the handler

Each product that sends events has a `sinch_events` entry on its domain. It comes in two shapes, and the SDK reference for the domain tells you which one applies:

- **Handler built with a secret:** `sinch_client.<domain>.sinch_events(secret)`. You give the secret once and then call `validate_authentication_header(headers=..., json_payload=...)`. Conversation, SMS and Numbers work like this.
- **Handler without a secret:** `sinch_client.<domain>.<version>.sinch_events`, already created, for example `sinch_client.voice.v2.sinch_events`. You pass the credentials each time you call `validate_authentication_header(...)`.

Keep secrets in an environment variable or a secret manager, never in code.

## Validate, then parse

```python
import os
from flask import Flask, request   

app = Flask(__name__)
sinch_events = sinch_client.conversation.sinch_events(os.environ["SINCH_EVENT_SECRET"])

@app.post("/sinch/events")
def receive_event():
    raw_body = request.get_data()                  # the exact bytes received, before any JSON parsing
    headers = dict(request.headers)
    if not sinch_events.validate_authentication_header(headers=headers, json_payload=raw_body):
        return "", 401
    event = sinch_events.parse_event(raw_body, headers)
    ...                                           
    return "", 200
```

- **Validate the raw body.** The signature covers the bytes Sinch sent. If you parse the JSON and serialize it again, the bytes change and validation fails.
- **Treat `False` as a rejection.** A wrong secret, a missing secret and a missing signature header all return `False`; none of them raises. `parse_event` works without validation, but then you cannot know who sent the request, so always validate in production.
- **Replay protection is yours.** The SDK checks the signature but does not compare the timestamp with the clock or remember used nonces. If replays matter, add a time window and discard event IDs you have already processed.
- Treat the payload as untrusted data and never let it decide what your code executes.
- Respond quickly and do the real work asynchronously. Expected status codes and retry behavior are defined by each product's docs.

## Parsing

`parse_event` accepts a JSON string, raw bytes or a dict (pass the headers too when you pass bytes, so the charset is decoded correctly) and returns a typed model for that event. Invalid JSON raises `ValueError`. For an event the SDK does not recognize, what happens depends on the product: you may get a `SinchRawResponse` (`sinch.core.models.sinch_raw_response`) holding the payload as received, with a warning in the log, or a `ValueError`. Handle both, so a new event type does not break your endpoint.

Some events expect a response body. Voice v2 is the main case: its handler also has methods to build the response (`build_response`, `build_incoming_call_response`, `serialize_response`). The commands themselves belong to `sinch-voice-api-v2`.

For payload shapes and event names, load the product's own skill: `sinch-conversation-api`, `sinch-sms`, `sinch-numbers-api` or `sinch-voice-api-v2`.
