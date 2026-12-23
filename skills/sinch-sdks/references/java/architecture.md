> **Not a schema.** Orientation to how the Java SDK is organized and named. Method names, parameters, enum values and wire field names change between releases: confirm them in the [SDK reference (Javadoc)](https://javadoc.io/doc/com.sinch.sdk/sinch-sdk-java/latest/index.html) and the product's canonical API docs before writing code that depends on them.

# Java SDK — Architecture and Conventions

Calls are reached through the client by domain, then API version, then resource and method: `sinch.conversation().v1().messages().send(...)` is domain `conversation`, version `v1`, resource `messages`, method `send`. Every accessor is a method call with `()`. Some versions also expose methods directly (`sinch.numbers().v1().rent(...)`, `sinch.lookup().v2().lookup(...)`), so use the domain map below to find the exact path.

## Domain map

| Path from `SinchClient` | Product | Resources / methods (v2.6.0) |
|-------------------------|---------|------------------------------|
| `conversation().v1()` | Conversation API | `apps`, `capability`, `consents`, `contacts`, `conversations`, `eventDestinations`, `events`, `messages`, `projectSettings`, `transcoding`, `templates().v2()`; `sinchEvents` |
| `sms().v1()` | SMS API | `batches`, `deliveryReports`, `groups`, `inbounds`; `sinchEvents` |
| `numbers().v1()` | Numbers API | flat methods `list`, `get`, `update`, `release`, `checkAvailability`, `searchForAvailableNumbers`, `rent`, `rentAny`, emergency-address methods; resources `regions`, `eventDestinations`; `sinchEvents` |
| `lookup().v2()` | Number Lookup v2 | `lookup` |
| `voice().v2()` | Voice API v2 (preview) | `calls` (with `calls().logs()`, 2.6.0+), `batches`, `sessions`, `services`, `svaml` (`describe`, `validateCall` and `validateBatch` 2.6.0+; `validate` is deprecated); `sinchEvents` |
| `voice().v1()` | Voice API v1 | `callouts`, `calls`, `conferences`, `applications`; `sinchEvents` |
| `verification().v1()` | Verification API | `verificationStart`, `verificationReport`, `verificationStatus` (Email methods since 2.6.0, Private Preview); `sinchEvents` |
| `http()` | any Sinch API | `get`, `post`, `put`, `patch`, `delete`, `postFormData` — see [http-client.md](http-client.md) |

Not covered by a domain: Fax, Elastic SIP Trunking, Provisioning, Porting, Number Order, Imported Numbers, 10DLC. Use `sinch.http()`.

### Naming: webhooks are Sinch Events

Like the Python SDK, the Java SDK renames the API's **webhook** to **Sinch Event** and **callback** to **event destination**: `sinchEvents()`, `eventDestinations()`, and request fields such as SMS `setEventDestinationTarget(...)`, sent on the wire as `callback_url`. Headers and payload keys keep the API's words. See [sinch-events.md](sinch-events.md).

### When a method is missing

New resources and methods arrive in minor releases. If a method does not compile, upgrade before assuming it is unsupported; for a field or endpoint the SDK does not model yet, use `sinch.http()`.

## Inputs

```java
import com.sinch.sdk.domains.numbers.models.v1.request.ActiveNumberUpdateRequest;

sinch.numbers().v1().update(
    "+12025550100",                               // path parameter: a method argument
    ActiveNumberUpdateRequest.builder()           // request body: a model built with a builder
        .setDisplayName("Support line")
        .build());
```

- **Path parameters** are method arguments. **Request bodies** are models built with `<Model>.builder()...build()`. **Query parameters** of list methods are a `<Operation>QueryParameters` model, also built with a builder.
- **Java names, wire names on the wire.** Setters and getters are camelCase Java names; the SDK serializes them to the API's own field names (`setEventDestinationTarget` → `callback_url`). Copy names from the SDK reference, not from the API docs or another SDK.
- **Omitted versus `null`.** A setter you never call sends nothing. Calling a setter with `null` can send an explicit `null` on some models: leave the setter out when you mean "not set".
- **Path segments are URL-encoded** by the SDK (an E.164 `+` is safe). Query parameter models are encoded too.
- **No client-side validation.** Builders accept missing required fields; the API answers with a `400` (`ApiException`).
- Timestamps are `java.time.Instant`.
- Some products have helpers that build a request for you: Voice v2 `com.sinch.sdk.domains.voice.models.v2.helpers` (since 2.4.0: `Destination`, `CommandsSequenceCreator`, `Calls`, `Menu`, `CallBehaviorHelper`, `SinchEventResponses`, `VoiceName`). The commands themselves belong to the `sinch-voice-api-v2` skill.

### Idempotency (Voice API v2)

Voice v2 `calls().start`, the two `calls().interact...` methods, `batches().start`, `services().create` and `services().update` send an `Idempotency-Key` header. If you do not set one on the request (`setIdempotencyKey(...)`), the SDK generates a UUID **per method call** and reuses it on that call's own `429` retries. If you retry a billable start yourself, set your own key and reuse it.

## Enums and constants

- Most API values (number types, channels, statuses) are **dynamic enums**: classes extending `EnumDynamic` with constants (`NumberType.LOCAL`) and `from(String)`. A value the SDK does not know yet is still parsed, so a newer API value does not break deserialization. Compare with `equals`, not `==`, and do not use them in a `switch`.
- SDK settings are classes in `com.sinch.sdk.models`: `ConversationRegion`, `SMSRegion`, `VoiceRegion` (v1), `RetryPolicy`.
- Do not copy value lists from memory: confirm them in the API docs.

## Outputs

- A method returns a model (an interface with getters), `void` for empty responses, or a `...ListResponse` for list operations ([pagination.md](pagination.md)).
- A field absent from the response is `null`. Check before unboxing `Boolean` and `Integer` getters.
- **Unknown response fields are dropped.** Fields added by a newer API version are ignored by the mapper and cannot be read from the model; use `sinch.http()` to get the raw JSON.
- Polymorphic responses and events are typed by their interface: branch with `instanceof` (or a pattern-matching `switch` on Java 21+).

## Internals worth knowing

- Every call goes `public method → service implementation → HttpClientApache → Apache HttpClient 5`. The client prepares the request, adds `User-Agent` and authentication (OAuth2 token, SMS API token or application signature), retries `429`, and refreshes an expired OAuth token once (on a `401` whose `WWW-Authenticate` header says `expired`). The transport is not pluggable ([custom-transport.md](custom-transport.md)).
- Services are created lazily on first access and are thread-safe to share. Each product fetches and caches its own OAuth token; tokens are renewed only when the server reports them expired.
- Create the client once and reuse it; call `close()` on shutdown ([init.md](init.md#close-the-client)).
- Classes in `...adapters` and `...internal` packages, and anything Javadoc marks "Internal use", are not public API and change without notice.
