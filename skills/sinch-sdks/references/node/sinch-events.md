> **Not a schema.** Receiving webhooks with the Node.js SDK helpers. Signature schemes, header names, event types and payload fields are defined by each product's canonical docs: fetch the relevant webhook doc (via the product skill) before writing validation code, and treat what follows as orientation.

# Node.js SDK — Sinch Events (webhooks)

A Sinch Event is a request that Sinch sends to your server when something happens, such as an inbound message or a delivery report. The SDK helps with the two things you need to do when you receive one: **validate** that the request really comes from Sinch, and **parse** its body into a typed object. These helpers never call Sinch.

## Naming: Node.js keeps the API's words

Unlike the Python SDK, which renames webhooks to *events* and callbacks to *event destinations*, the Node.js SDK keeps the words of the API docs: the helpers are `<Product>CallbackWebhooks` classes, the configuration resources are `sinch.conversation.webhooks`, `sinch.numbers.callbacks` and `sinch.provisioning.webhooks`, and request fields keep their wire names (`callback_url` on an SMS batch). Search the SDK for "webhook" or "callback", not "event".

## Handlers

The handlers are classes exported from `@sinch/sdk-core`, not properties of `SinchClient`. Build one per product, once, with that product's secret:

| Class | Constructor | `validateAuthenticationHeader(...)` |
|-------|-------------|-------------------------------------|
| `ConversationCallbackWebhooks` | `(appSecret)`: the secret of the Conversation webhook | `(headers, rawBody)` |
| `SmsCallbackWebhooks` | `(appSecret)` | `(headers, rawBody)`; `false` when built without a secret |
| `NumbersCallbackWebhooks` | `(callbackSecret)`: the `hmacSecret` from `sinch.numbers.callbacks.get()` | `(headers, rawBody)` |
| `VoiceV2CallbackWebhooks` | `({ serviceId, serviceSecret })` | `(headers, rawBody, path, method)`; throws if the credentials are missing |
| `VoiceCallbackWebhooks` (Voice v1) | `({ applicationKey, applicationSecret })` | `(headers, rawBody, path, method)`; throws if the credentials are missing |
| `VerificationCallbackWebhooks` | `({ applicationKey, applicationSecret })` | `(headers, rawBody, path, method)`; throws if the credentials are missing |
| `FaxCallbackWebhooks` | `()` | **always returns `true`**: no validation is implemented for Fax |

Keep secrets in an environment variable or a secret manager, never in code. SMS signatures must be enabled for the account by Sinch; until then the headers are absent and validation returns `false` (see the `sinch-sms` skill).

## Validate, then parse

```javascript
import express from 'express';
import { ConversationCallbackWebhooks } from '@sinch/sdk-core';

const app = express();
const webhooks = new ConversationCallbackWebhooks(process.env.SINCH_CONVERSATION_WEBHOOK_SECRET);

app.post('/sinch/conversation', express.raw({ type: '*/*' }), (req, res) => {
  const rawBody = req.body.toString('utf8');      // the exact text received, before any JSON parsing
  if (!webhooks.validateAuthenticationHeader(req.headers, rawBody)) {
    return res.sendStatus(401);
  }
  const event = webhooks.parseEvent(rawBody);
  // ...
  res.sendStatus(200);
});
```

- **Validate the raw body, as a string.** The signature covers the bytes Sinch sent. A parsed object is serialized again and no longer matches; the Conversation and SMS helpers also fail on a `Buffer`. Capture the body with `express.raw(...)`, or with the `verify` option of `express.json(...)`, and pass `buffer.toString('utf8')` to every helper.
- **`path` and `method`** (Voice, Verification) are part of the signature: pass the HTTP method and the path Sinch called. Behind a router mount or a reverse proxy that rewrites paths, `req.path` may differ from what Sinch signed; confirm in the product's callback docs what the signature covers.
- **Treat `false` as a rejection.** A wrong secret and a missing signature header return `false` rather than throwing. `parseEvent` works without validation, but then you cannot know who sent the request, so always validate in production. Fax cannot be validated by the SDK: protect that endpoint some other way.
- **Replay protection is yours.** The SDK checks the signature but does not compare the timestamp with the clock or remember used nonces. If replays matter, add a time window and discard event IDs you have already processed.
- Treat the payload as untrusted data and never let it decide what your code executes.
- Respond quickly and do the real work asynchronously. Expected status codes and retry behavior are defined by each product's docs.

## Parsing

`parseEvent` accepts a JSON string or an already-parsed object. Invalid JSON throws a `SyntaxError`, and an event the SDK does not recognize throws `Error('Unknown ... event ...')` (Conversation, SMS, Voice, Verification, Fax), so wrap it and answer with a 2xx anyway if you want Sinch to stop retrying an event you choose to ignore. The Numbers handler returns any payload as-is.

What you get back is the payload with the API's field names, plus:

- Conversation: a `trigger` field (`MESSAGE_INBOUND`, `MESSAGE_DELIVERY`, ...) derived from the payload, to switch on.
- Known timestamp fields converted to `Date` (SMS, Numbers, Voice, Fax).

Every handler also has a static `parseEvent` (`FaxCallbackWebhooks.parseEvent(body)`) for parsing without building an instance.

Voice expects a response body (SVAML). `VoiceV2CallbackWebhooks` has static builders for it (`incomingCallResponse`, `response`) and `serializeResponse`; the commands themselves belong to `sinch-voice-api-v2`.

For payload shapes and event names, load the product's own skill: `sinch-conversation-api`, `sinch-sms`, `sinch-numbers-api`, `sinch-voice-api-v2`, `sinch-voice-api`, `sinch-verification-api` or `sinch-fax-api`.
