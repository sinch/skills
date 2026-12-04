> **Summary — not the spec.** This file orients you and links to the authoritative
> `developers.sinch.com` doc; it may lag, omit fields, or simplify nesting. Do **not**
> copy field names, nesting, encodings, or enums from here into shipped code without
> confirming them in the linked doc. See "Source of Truth" in this skill's SKILL.md.

# Voice v2 call model (Node.js)

The event → handler → injected builder model, the live-leg rule, and the non-obvious
behaviours that aren't visible from the types. Loaded on-demand from [SKILL.md](../SKILL.md).
For the full `CommandBuilder`/`VoiceClient` method set and argument shapes, use IntelliSense
against the `.d.ts` JSDoc under `node_modules/@sinch/functions-runtime/dist`, or the
[Node.js runtime guide](https://developers.sinch.com/docs/functions/functions/runtimes/nodejs.md)
— this file is not a method catalogue. Realtime agents are summarised in SKILL.md's
"Connecting a call to an AI agent", not repeated here.

## The model

`onCall` maps each CloudEvent to a lifecycle handler and hands it `(call, builder, context, request)`.
`call` is flat and typed per slot; `builder` is a `CommandBuilder` already primed with the call —
chain commands onto it and return it, never hand-write the JSON.

| Event | `onCall` handler | Can return |
|---|---|---|
| `call.incoming` | `incoming` | A flow (commands to run) or nothing (`204`) |
| `call.answered` | `answered` | A flow or nothing |
| `call.menu`, `call.webhook.*` | `manage` | A flow or nothing |
| `call.hangup`, `call.failed` | `completed` | Nothing — the call already ended |
| anything unclaimed | `fallback` | A flow or nothing |
| a named `webhook` command | the matching entry in the `webhooks` map | A flow or nothing |

`onCall` also takes a `webhooks` map, keyed by the name a `webhook` command was raised under, and a `fallback` for anything unclaimed. Each handler is called as `(call, builder, context, request)` — `call` is flat (`call.from`, `call.callId`, `call.event`) and typed per slot: `incoming` gets an `IncomingCall`, `manage` a `MenuCall` whose `menu` is guaranteed once `call.event === 'call.menu'`, `completed` a `CompletedCall`. Return the builder (`.build()` is optional) and the runtime emits the wire body; return nothing and it answers `204`. `call.call` — how the call was read before this flatten — is **deprecated**, not gone: it still compiles and still returns `call` itself, but it never appears on the wire. Read fields directly off `call`; new code should not use `call.call`.

The builder's `dialPhone`, `dialSip`, `dialStream` and `dialRelay` put another party on the call: they bridge the caller to the new leg and end each leg when the other goes. Because the builder knows the call, they fill in what used to be written by hand — the leg names, the bridge, the teardown, and `from`. They never answer the call: `answer()` stays explicit. `onNoAnswer` covers busy, rejected, timed-out and failed at once, and takes a whole flow. `dialAgent` bridges to a SIP-based AI agent (ElevenLabs, Grok) the same way — see "Connecting a call to an AI agent" in SKILL.md.

## The live-leg rule

`bridgeTo` and every `dial*` verb (`dialPhone`, `dialSip`, `dialStream`, `dialRelay`, `dialAgent`)
**never answer the call** — answering commits billing and forfeits ringback, so an inbound call
that should be answered first says so explicitly with `answer()`. Because the builder is primed
with the call, the dial verbs fill in what would otherwise be hand-written: the leg name, the
bridge, the teardown on either side hanging up, and a `from` default. `onNoAnswer` covers busy,
rejected, timed-out and failed at once, and takes a whole flow.

## Non-obvious behaviours

- **`say` + `hangup` rides on `onFinish`** — TTS/audio plays out before the leg tears down; a
  `hangup()` right after `say()` does not cut the message off.
- **`amd` is all-or-nothing** — one result for the whole detection window, not a stream of
  partial signals.
- **`dial*` doesn't answer** — see the live-leg rule above.
- **`webhook()` blocks** the flow until the named webhook resolves as `call.webhook.<name>` in
  the `manage` handler.
- **`'voice-relay'` has no `'relay'` alias** — `realtimeAgent`'s Voice Relay provider is spelled
  `'voice-relay'`; a template still using `'relay'` fails to compile.
- **`callName`, `webhookName`, `recordingName` must be unique for the whole session**, ended
  legs included; a flow that repeats across requests (e.g. a menu the caller retries) must vary
  them rather than reuse the same literal.
- **Dial helpers default the leg name and it repeats within a reply** — `dialPhone`/`bridgeTo`/
  `dial*` default the leg name (destination, agent, stream, relay), and a second dial in the same
  reply gets `destination-2`, not a new name. Pass `legName` to control it, e.g. when dialling
  again from a later `manage`/webhook reply.
- **Plain `transferTo*` sends no `callName` unless you pass one, and Voice v2 does not end the
  other leg on hangup by itself.** A dial issued from the webhook reply is wired by the runtime
  (the caller's `onHangup` ends the dialled leg), but a transfer issued from a later reply is
  not — pass `legName` and hang that leg up yourself once the caller's call completes. Built-in
  realtime agents name their transfer leg `transfer-1` and do this already; only one transfer per
  call is supported.
- **Voice webhooks are served at the function root and `/webhook/voice` only** — no other path.

## Examples

**IVR menu:**

```typescript
import { onCall } from '@sinch/functions-runtime/voice';

export const voiceWebhook = onCall({
  incoming: (call, builder) =>
    builder
      .answer()
      .menu('main', (m) =>
        m
          .prompt('Press 1 for sales, 2 for support.')
          .maxLength(1)
          .option('1', (c) => c.say('Connecting to sales.').dialPhone('+15551111111'))
          .option('2', (c) => c.say('Connecting to support.').dialPhone('+15552222222'))
          .onFail((c) => c.say('Goodbye!').hangup()),
      ),
});
```

**Agent handoff:**

```typescript
import { onCall } from '@sinch/functions-runtime/voice';

export const voiceWebhook = onCall({
  incoming: (call, builder) => builder.answer().dialAgent('grok', '+15550001234'),
});
```

## Placing calls with context.voice

`context.voice` is the v2 client, authenticated with the project Access Key pair (`PROJECT_ID_API_KEY` / `PROJECT_ID_API_SECRET`). It dials, bridges legs, attaches a WebSocket media stream to a live call, and patches a call that is already up: `call`, `callWithStream`, `bridge`, `transfer*` (`transferToPhone`, `transferToSip`, `transferToStream`, `transferToRelay`, `transferToAgent`), `patch`.

```typescript
await context.voice.call('+15559876543', {
  from: '+15551234567',
  onAnswer: (c) => c.say('Your appointment is confirmed.').hangup(),
});
```

**Escape hatch — `context.voice.raw`.** For a call-create shape this client does not model, build a flow with `context.voice.flows.*` and post it verbatim with `raw`; it is already authenticated, so no auth boilerplate is needed. `raw` only covers call creation (`POST /calls`) — it does not reach other Voice API v2 endpoints.

```typescript
import { toCallBody } from '@sinch/functions-runtime/voice';

const flow = context.voice.flows.call('+15559876543', { from: '+15551234567' });
await context.voice.raw(toCallBody(flow));
```

Everything a voice function needs imports from `@sinch/functions-runtime/voice` (`./voice/v2` is the same entry under its older name).

## Webhook signatures

v2 events are signed by the service. Each carries `Authorization: service <serviceId>:<signature>` and an `x-timestamp`, signed with the per-service secret over the raw body, the content type, the timestamp and the path. The runtime verifies that signature under the `WEBHOOK_PROTECTION` modes (`never`, `deploy`, `always`) as soon as `VOICE_SERVICE_SECRET` holds the Base64 secret, and rejects a failing request with `401`.

Deploys set `VOICE_SERVICE_SECRET` for each Voice v2 service. Locally it is unset, so a function with protection on logs one warning per process and serves the webhook. Leave protection on; do not set it to `never`. List `voiceWebhook` in `auth` for Basic auth on the endpoint.

## Links

- [Voice API 2.0 documentation](https://developers.sinch.com/docs/voice-2.0)
- `sinch-voice-api-v2` skill — REST contract and body shapes
