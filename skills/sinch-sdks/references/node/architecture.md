> **Not a schema.** Orientation to how the Node.js SDK is organized and named. Method names, parameters, enum values and wire field names change between releases: confirm them in the [SDK docs](https://developers.sinch.com/docs/sdks/node) and the product's canonical API docs before writing code that depends on them.

# Node.js SDK — Architecture and Conventions

Calls are reached through the client by domain, usually followed by a resource and a method: `sinch.conversation.messages.send(...)` is domain `conversation`, resource `messages`, method `send`. Some domains also expose methods directly (`sinch.numbers.rent(...)`, `sinch.numberLookup.lookup(...)`) and Voice adds a version (`sinch.voice.v2.calls.start(...)`), so use the domain map below to find the exact path.

## Domain map

| Property on `SinchClient` | Product | Resources / methods (v1.10.0) |
|---------------------------|---------|------------------------------|
| `conversation` | Conversation API | `app`, `capability`, `consents`, `contact`, `conversation`, `events`, `messages`, `projectSettings`, `templatesV1`, `templatesV2`, `transcoding`, `webhooks` (singular names) |
| `sms` | SMS API | `batches`, `deliveryReports`, `groups`, `inbounds` |
| `numbers` | Numbers API | flat methods `list`, `get`, `update`, `release`, `checkAvailability`, `searchForAvailableNumbers`, `rent`, `rentAny`, emergency-address methods; resources `availableRegions`, `callbacks` (`availableNumber` and `activeNumber` are deprecated duplicates) |
| `numberLookup` | Number Lookup v2 | `lookup` |
| `voice.v2` | Voice API v2 (preview) | `calls` (with `calls.logs`), `batches`, `sessions`, `services`, `svaml` |
| `voice` | Voice API v1 | `callouts`, `calls`, `conferences`, `applications` |
| `verification` | Verification API | `verifications`, `verificationStatus` |
| `fax` | Fax API | `faxes`, `services`, `coverPages`, `blockRules`, `faxToEmail` (`emails` is a deprecated alias) |
| `provisioning` | Provisioning API (partial) | `webhooks`, `rcs.accounts` (activities and comments only) |
| `elasticSipTrunking` | Elastic SIP Trunking (deprecated) | `sipTrunks`, `sipEndpoints`, `accessControlList`, `credentialLists`, `countryPermissions`, `phoneNumbers`, `calls`, `callBlockingRules`, `projects` |
| `http` | any Sinch API | `get`, `post`, `put`, `patch`, `delete`, `postFormData` — see [http-client.md](http-client.md) |

Webhook helpers are classes, not client properties: see [sinch-events.md](sinch-events.md). Not covered by a domain: Porting, Number Order, Imported Numbers, 10DLC and most of Provisioning. Use `sinch.http`.

### When a method is missing

New resources and methods arrive in minor releases. If `sinch.<domain>.<resource>` is `undefined` or TypeScript reports the method as missing, upgrade before assuming it is unsupported.

## Inputs

Every method takes **one object** (usually typed `<Operation>RequestData`):

```javascript
await sinch.numbers.update({
  phoneNumber: '+12025550100',                 // path parameter
  updateActiveNumberRequestBody: {             // request body
    displayName: 'Support line',
  },
});
```

- **Path and query parameters** are top-level keys named exactly as in the API spec, so their casing follows the API: `phoneNumber` and `regionCode` (Numbers), `batch_id` and `page_size` (SMS), even dotted keys such as `'numberPattern.pattern'`.
- **The request body** goes under one key named after the operation, ending in `RequestBody`: `sendMessageRequestBody`, `createCallRequestBody`, `updateActiveNumberRequestBody`. The key is in the SDK's camelCase; the object inside it is sent as JSON **untouched**.
- **No casing conversion.** Field names inside bodies, and in responses, are the API's own wire names: `app_id` and `channel_identities` in Conversation, `delivery_report` in SMS, `displayName` in Numbers. Copy them from the API docs, not from another SDK.
- **Types only, no runtime validation.** The interfaces help in TypeScript, but nothing is checked at runtime: a missing required field produces a request with `undefined` in the URL or a body without that field, and the API answers with an error. Extra fields are sent as given.
- **Path and query values are not URL-encoded.** A `+` or `&` in a query value reaches the server raw (a `+` reads as a space, an `&` starts a new parameter). Encode such values yourself with `encodeURIComponent`.
- `Date` objects are accepted where the model declares `Date` and are serialized to ISO 8601.
- Some operations have helpers that fill a discriminator for you, for example `sinch.conversation.messages.sendTextMessage(...)` or `sinch.sms.batches.sendTextMessage(...)`. They take the same object as `send`.

### Idempotency (Voice API v2)

Voice v2 `calls.start`, `calls.interactByCallId`, `calls.interactByCallName`, `batches.start`, `services.create` and `services.update` send an `Idempotency-Key` header. If you do not pass `'Idempotency-Key'` in the request object, the SDK generates a new UUID **for every call**, so retrying the same operation yourself creates a new call or batch. When you retry a billable start, pass your own key and reuse it.

## Enums and constants

- SDK settings are exported constants: `RetryPolicy`, `ConversationRegion`, `SmsRegion`, `VoiceRegion`.
- API values (channels, number types, statuses) are TypeScript string-literal types or enums from each product package. Pass the plain string (`'SMS'`, `'LOCAL'`), and do not copy value lists from memory: confirm them in the API docs.

## Outputs

- A method returns a `Promise` of a plain object typed with the response interface, `void` for empty responses, or an `ApiListPromise` for list operations ([pagination.md](pagination.md)). File downloads differ: Fax `faxes.downloadContent` returns `{ fileName, buffer }`, and the CSV exports (Fax `faxes.exportList`, Elastic SIP Trunking `calls.export`) return `{ fileName, data }`.
- Response objects are plain JSON with the API's field names; extra fields from newer API versions are kept.
- **Date revival.** Every string value that parses as a date becomes a `Date`, at any depth. This also hits free-text fields: a `displayName` of `'2026-01-05'` comes back as a `Date`. Guard string fields that users control with `String(value)` or check `instanceof Date`.
- A 2xx response with an empty body resolves to `{}`, even where the method is typed `void`.

## Internals worth knowing

- Every call goes `public method → product API class → ApiFetchClient → node-fetch`. Request plugins add `User-Agent` and authentication (OAuth2 token, SMS API token or application signature); the client then retries `429`, refreshes an expired OAuth token once (on a `401` whose `www-authenticate` header says `expired`), and response plugins raise errors. Hooks are covered in [custom-transport.md](custom-transport.md).
- Each product builds its HTTP client on first use and caches it, together with its OAuth token (refreshed 60 seconds before the expiry read from the token; concurrent calls share one refresh).
- Create the client once and reuse it. A new client per request fetches a new token every time.
- Classes and functions marked `@internal` in the SDK reference (lazy clients, `ApiFetchClient`, the HTTP transport) are not public API and change without notice.
