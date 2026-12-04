> **Summary — not the spec.** This file orients you and links to the authoritative
> `developers.sinch.com` doc; it may lag, omit fields, or simplify nesting. Do **not**
> copy field names, nesting, encodings, or enums from here into shipped code without
> confirming them in the linked doc. See "Source of Truth" in this skill's SKILL.md.

# Voice v2 call model (C#)

The event → override → injected builder model, the live-leg rule, and the non-obvious
behaviours that aren't visible from the types. Loaded on-demand from [SKILL.md](../SKILL.md).
For the full `CommandBuilder`/`Client` method set and argument shapes, use the XML docs shipped
in the `Sinch.Functions.Runtime` NuGet package (IntelliSense), or the
[C# runtime guide](https://developers.sinch.com/docs/functions/functions/runtimes/csharp.md)
— this file is not a method catalogue.

## The model

`SinchVoiceController` routes each CloudEvent to a virtual `On*` method; override only the ones
you answer. Each gets a `CommandBuilder` already primed with the call — chain commands onto it
and return it (it converts to `CallFlow` implicitly), never hand-write the JSON.

| Event | Override | Can return |
|---|---|---|
| `call.incoming` | `OnIncoming(Call, CommandBuilder)` | A `CallFlow` or `CallFlow.None` |
| `call.answered` | `OnAnswered(Call, CommandBuilder)` | A `CallFlow` or `CallFlow.None` |
| `call.menu` | `OnMenu(Call, MenuInput?, CommandBuilder)` | A `CallFlow` or `CallFlow.None` |
| `call.webhook.<name>` | `OnWebhook(string, Call, CommandBuilder)` | A `CallFlow` or `CallFlow.None` |
| `call.hangup`, `call.failed` | `OnCompleted(string, Call)` | Nothing — the call already ended |
| anything else | `OnOther(string, Call, CommandBuilder)` | A `CallFlow` or `CallFlow.None` |

Each has an `...Async` twin (`OnIncomingAsync` returns `Task<CallFlow>`, `OnCompletedAsync`
returns `Task`) for handlers that await something first. Anything not overridden defaults to
`CallFlow.None`, which answers `204`. `call` is the parsed call, with `CallId`, `FromNumber`, `ToNumber`, `Direction`, `CallResult` and more. Read menu input from `menu?.MenuName` and `menu?.Input`. A handler reaches the cache, storage and request headers through the controller's own `Context` and `Request` properties.

An inbound call reaches the function through a Voice v2 service. A phone number is bound to a service by its RTC application id, which is the service id.

## Builder commands

- **Connecting the caller**: use `DialPhone`, `DialSip`, `DialStream`, `DialRelay` or `DialAgent`. Each one bridges the caller to the new party and hangs up both sides together when either leaves. None of them answers the call, so call `Answer()` first. `BridgeToOptions` sets `Timeout`, `MaxDuration`, `From` and `OnNoAnswer`. `OnNoAnswer` covers busy, rejected, timed-out and failed at once.
- **Menus**: `AddOption(digits, flow)` takes literal DTMF (`0`-`9`, `*`, `#`), and `Match(pattern, flow)` takes a regular expression. `Menu(name, new MenuOptions { ... })` builds the same menu from an object. The menu runs the matching option inside the call, so `OnMenu` usually just logs.
- **Other commands**: `Say`, `Play`, `Answer`, `Hangup`, `Pause`, `StopMessages`, `Amd`, `Webhook`, `StartRecording`, `StopRecording` and `GotoMenu`. The lower-level `Dial`, `BridgeCall` and `BridgeTo` are there for managing bridges yourself. See the sections below for the live-leg rule, non-obvious behaviours (AMD, `Say`+`Hangup` timing, the Voice Relay provider spelling), and an IVR/agent-handoff example.

## The live-leg rule

`BridgeTo` and every `Dial*` verb (`DialPhone`, `DialSip`, `DialStream`, `DialRelay`,
`DialAgent`) **never answer the call** — answering commits billing and forfeits ringback, so an
inbound call that should be answered first says so explicitly with `Answer()`. Because the
builder is primed with the call, the dial verbs fill in what would otherwise be hand-written:
the leg name, the bridge, the teardown when either side hangs up, and a `From` default.
`BridgeToOptions.OnNoAnswer` covers busy, rejected, timed-out and failed at once.

## Non-obvious behaviours

- **`Say` + `Hangup` rides on `onFinish`** — TTS/audio plays out before the leg tears down; a
  `Hangup()` right after `Say()` does not cut the message off.
- **`Amd` is all-or-nothing** — one result for the whole detection window, not a stream of
  partial signals.
- **`Dial*` doesn't answer** — see the live-leg rule above.
- **`Webhook()` blocks** the flow until the named webhook resolves as `call.webhook.<name>` in
  `OnWebhook`.
- **`'voice-relay'` has no `'relay'` alias** — the Node runtime's `realtimeAgent` provider is
  spelled `'voice-relay'`; the C# equivalent is `UseVoiceRelay()`.
- **`CallName`, `WebhookName`, `RecordingName` must be unique for the whole session**, ended
  legs included; a flow that repeats across requests (e.g. a menu the caller retries) must vary
  them rather than reuse the same literal.
- **Dial helpers default the leg name and it repeats within a reply** — `DialPhone`/`BridgeTo`/
  `Dial*` default the leg name (destination, agent, stream, relay), and a second dial in the same
  reply gets `destination-2`, not a new name. Pass `legName` to control it, e.g. when dialling
  again from a later `OnWebhook` reply.
- **Plain `TransferTo*` sends no `CallName` unless you pass one, and Voice v2 does not end the
  other leg on hangup by itself.** A dial issued from the webhook reply is wired by the runtime
  (the caller's hangup ends the dialled leg), but a transfer issued from a later reply is not —
  pass a leg name and hang that leg up yourself once the caller's call completes in
  `OnCompleted`. Built-in realtime agents name their transfer leg `transfer-1` and do this
  already; only one transfer per call is supported.
- **Voice webhooks are served at the function root and `/webhook/voice` only** — no other path.

## Examples

**IVR menu:**

```csharp
protected override CallFlow OnIncoming(Call call, CommandBuilder builder) =>
    builder
        .Answer()
        .Menu("main", m => m
            .Prompt("Press 1 for sales, 2 for support.")
            .MaxLength(1)
            .AddOption("1", c => c.Say("Connecting to sales.").DialPhone("+15551111111"))
            .AddOption("2", c => c.Say("Connecting to support.").DialPhone("+15552222222"))
            .OnFail(c => c.Say("Goodbye!").Hangup()));
```

**Agent handoff:**

```csharp
protected override CallFlow OnIncoming(Call call, CommandBuilder builder) =>
    builder.Answer().DialAgent(AgentProvider.ElevenLabs, "+15550001234");
```

## Placing calls with Context.Voice

`Context.Voice` is `SinchFunctions.Voice.V2.Client`, authenticated with the project Access Key pair (`PROJECT_ID_API_KEY` / `PROJECT_ID_API_SECRET`). It places calls (`CallAsync`, plus `CallWithStreamAsync`/`CallWithRelayAsync` to bridge the callee to a WebSocket), transfers a live call (`TransferToPhoneAsync(callId, number)` and its SIP, stream, relay and agent siblings), and patches a call that is already up (`PatchAsync`).

```csharp
await Context.Voice.CallAsync("+15559876543", new DialOptions
{
    From = "+15551234567",
    OnAnswer = new CommandBuilder().Say("Your appointment is confirmed.").Hangup()
});
```

Placing a call is billable. Confirm with the user before running code that does it.

**Escape hatch — `Context.Voice.RawAsync`.** For a call-create shape this client does not model, build a flow with `Context.Voice.Flows` and post it verbatim with `RawAsync(body)`; it covers only call creation (`POST /calls`), not other Voice API v2 endpoints, and it is already authenticated, so no auth boilerplate is needed.

```csharp
var flow = Context.Voice.Flows.Call("+15559876543", new DialOptions { From = "+15551234567" });
await Context.Voice.RawAsync(flow.ToCallRequest());
```

## Webhook signatures

v2 events are signed by the service. Each carries `Authorization: service <serviceId>:<signature>` and an `x-timestamp`, signed with the per-service secret over the raw body, the content type, the timestamp and the path. `VoiceV2WebhookValidator` verifies it once `VOICE_SERVICE_SECRET` holds the Base64 secret, under the `WebhookProtection` setting.

Deploys set `VOICE_SERVICE_SECRET` for each Voice v2 service. Locally it is unset, so a controller with protection on logs one warning per process and serves the webhook. Leave protection on; do not set it to `never`.

## AI voice agents

A realtime agent keeps the conversation inside your function: register it with `services.AddRealtimeAgent<T>(agent => agent.UseDeepgram())` (or `UseOpenAi`/`UseGrok`/`UseGemini`/`UseVoiceRelay`) in `Init.cs`, define it as a class extending `RealtimeAgent` with `[AgentTool]` methods, then call `agent.Connect(call, builder)` from `OnIncoming`. For an ElevenLabs agent reached over SIP instead, use `builder.Answer().DialAgent(AgentProvider.ElevenLabs, number)`. See the `realtime-*`/`voice-relay-agent` templates for a full worked example and the tool/transcript/API-key details.

## Links

- [Voice API 2.0 documentation](https://developers.sinch.com/docs/voice-2.0)
- `sinch-voice-api-v2` skill — REST contract and body shapes
