> **Not a schema.** Receiving webhooks with the Java SDK helpers. Signature schemes, header names, event types and payload fields are defined by each product's canonical docs: fetch the relevant webhook doc (via the product skill) before writing validation code, and treat what follows as orientation.

# Java SDK — Sinch Events (webhooks)

A Sinch Event is a request that Sinch sends to your server when something happens, such as an inbound message or a delivery report. The SDK helps with the two things you need to do when you receive one: **validate** that the request really comes from Sinch, and **parse** its body into a typed model. These helpers never call Sinch.

## Naming: the SDK does not use the spec's words

The API docs talk about **webhooks** and **callbacks**. The Java SDK, like the Python SDK, calls a webhook a **Sinch Event** and a callback an **event destination**: `sinchEvents()`, `eventDestinations()` (Conversation and Numbers configuration resources), and request fields such as SMS `setEventDestinationTarget(...)`, sent as `callback_url`. Header names (such as `x-sinch-webhook-signature`), payload keys and event type strings keep their original wording.

## Handlers

Each product has a `sinchEvents()` on its versioned service. It needs no network and, except for Voice v1 and Verification, no client credentials, so `new SinchClient()` without configuration is enough to receive events.

| Handler | `validateAuthenticationHeader(...)` | Parse result |
|---------|-------------------------------------|--------------|
| `conversation().v1().sinchEvents()` | `(secret, headers, body)`: the secret of the Conversation webhook | `ConversationSinchEvent` |
| `sms().v1().sinchEvents()` | `(secret, headers, body)` | `SmsSinchEvent` |
| `numbers().v1().sinchEvents()` | `(secret, headers, body)`: the `hmacSecret` of the Numbers event destination | `NumberSinchEvent` |
| `voice().v2().sinchEvents()` | `(serviceId, serviceSecret, method, path, headers, body)` | `VoiceSinchEvent` (Voice v2) |
| `voice().v1().sinchEvents()` | `(method, path, headers, body)`: signed with the **client's** application credentials | `VoiceSinchEvent` (Voice v1) |
| `verification().v1().sinchEvents()` | `(method, path, headers, body)`: signed with the **client's** application credentials | `VerificationSinchEvent` |

`headers` is a `Map<String, String>` (looked up case-insensitively) and `body` the raw body as a `String`. Getting the Voice v1 or Verification handler from a client without `applicationKey` and `applicationSecret` throws. Keep secrets in an environment variable or a secret manager, never in code. SMS signatures must be enabled for the account by Sinch; until then the headers are absent and validation returns `false` (see the `sinch-sms` skill).

## Validate, then parse

```java
import com.sinch.sdk.core.exceptions.ApiAuthException;
import com.sinch.sdk.domains.conversation.api.v1.SinchEventsService;
import com.sinch.sdk.domains.conversation.models.v1.sinchevents.ConversationSinchEvent;

@PostMapping(value = "/sinch/conversation", consumes = MediaType.APPLICATION_JSON_VALUE)
public ResponseEntity<Void> conversationEvent(
    @RequestHeader Map<String, String> headers, @RequestBody String body) {  // the exact text received

  SinchEventsService sinchEvents = sinchClient.conversation().v1().sinchEvents();
  boolean valid;
  try {
    valid = sinchEvents.validateAuthenticationHeader(secret, headers, body);
  } catch (ApiAuthException e) {          // unsupported algorithm header
    valid = false;
  }
  if (!valid) {
    return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
  }
  ConversationSinchEvent event = sinchEvents.parseEvent(body);
  // ...
  return ResponseEntity.ok().build();
}
```

- **Validate the raw body, as a `String`.** The signature covers the bytes Sinch sent. Bind the body as `String` (Spring `@RequestBody String`, JAX-RS `String` entity); a body bound to a POJO and serialized again no longer matches.
- **`method` and `path`** (Voice, Verification) are part of the signature: pass the HTTP method and the path Sinch called. Behind a servlet context path, a router mount or a reverse proxy that rewrites paths, the path your controller sees may differ from what Sinch signed; confirm in the product's callback docs what the signature covers.
- **Treat `false` as a rejection, and catch `ApiAuthException`.** A wrong or missing secret and a missing signature header return `false`. An HMAC algorithm header the JVM does not know throws `ApiAuthException` instead. `parseEvent` works without validation, but then you cannot know who sent the request, so always validate in production.
- **Replay protection is yours.** The SDK checks the signature but does not compare the timestamp with the clock or remember used nonces. If replays matter, add a time window and discard event IDs you have already processed.
- Treat the payload as untrusted data and never let it decide what your code executes.
- Respond quickly and do the real work asynchronously. Expected status codes and retry behavior are defined by each product's docs.

## Parsing

`parseEvent(String)` returns the product's event interface; branch on the concrete type with `instanceof` (or a pattern-matching `switch` on Java 21+), or, for Voice v2, on `event.getEvent()` (a `SinchEventType`). Invalid JSON throws `ApiMappingException`, and so does, at least for Conversation, an event type the SDK does not know yet. Catch it and still answer with a 2xx if you want Sinch to stop retrying an event you choose to ignore. Its message contains the **whole payload**: do not log it as-is if events carry personal data.

Field names in the parsed models are the SDK's Java names, timestamps are `Instant`, and unknown fields are dropped.

Voice expects a response body (SVAML). Voice v2 handlers have `serializeResponse(...)`, and since 2.4.0 `SinchEventResponses` and `CommandsSequenceCreator` in `com.sinch.sdk.domains.voice.models.v2.helpers` build the response; Verification has `serializeResponse(...)` for the start-verification event. The commands themselves belong to `sinch-voice-api-v2`.

For payload shapes and event names, load the product's own skill: `sinch-conversation-api`, `sinch-sms`, `sinch-numbers-api`, `sinch-voice-api-v2`, `sinch-voice-api` or `sinch-verification-api`.
