# Onboarding: AI phone line with Voice API v2 (Voice Relay)

> Navigational guide, not schema authority. It orders the onboarding phases and names the skill that owns each step. Endpoints, payloads, enum values, fees, and limits come from the canonical documents those skills link, fetched in the current session: start from [Voice API v2 getting started](https://developers.sinch.com/docs/voice-2.0/getting-started.md), the [Voice Relay tutorial](https://developers.sinch.com/docs/voice-2.0/tutorials/voice-relay.md), and the [Voice API v2 API reference](https://developers.sinch.com/docs/voice-2.0/api-reference/voice.md). `{{VARIABLES}}` are defined in [inputs.md](inputs.md).

**Scope:** inbound phone calls to a Sinch test number, answered by a Voice Relay WebSocket endpoint (text in, text out; Sinch does the speech-to-text and text-to-speech). Not covered: outbound campaigns, Voice Stream (raw audio), SIP trunking, or Voice API v1 (`sinch-voice-api`).

The agent adapter says how to ask at each checkpoint, where secrets and webhooks live, and how to report state. Run the phases in order. Finish a phase, report it, and ask the phase-transition checkpoint; never start the next phase until the user picks it.

## Phases at a glance

Show this to the user in the first reply, in plain words:

1. **Connect your account** — save your access keys and check they work. No calls yet.
2. **Get your free test number** and point it at your voice service.
3. **Bring up your Voice Relay endpoint** — a small WebSocket server behind a public `wss://` address.
4. **Set the service's call behaviour** — a static script that dials your endpoint.
5. **Call your number** — hear the greeting, talk, and watch the transcript.
6. **Plug in your AI** (optional) — give the endpoint a real model to answer with.

When `ACCOUNT_STATUS` is `trial`, also say how many days are left (`DAYS_LEFT`), and say clearly if the trial has ended: calls stop working until the user upgrades.

## Trial rules (phases 1–5)

- Your trial account has one free test number (in the US, +1). You cannot buy other numbers on a trial.
- Trial calls are limited: one call at a time, a short maximum call length, and outbound calls only to numbers verified in the dashboard. Calling **in** to the test number from the user's own phone is the flow this guide tests.
- Never let the user think a test number is a production line.

## Phase 1 — Connect your account (read-only)

This phase needs a Sinch account. If the user has none, run step 0 (account and sign-up) in [SKILL.md](../SKILL.md) first, then start here.

1. Summarize what is already known, in three lines: the project, the voice service, and the test number. Mark a value that is not known yet as "found after we connect" rather than asking for it now.
2. If the account was just created in the browser, tell the user about the first-run screen before anything else: the Sinch Build Dashboard may show a full-page **"Which product would you like to start with?"** picker. Choosing **Voice** → **Get started** clears it. Until it is answered, Numbers and Settings → Access Keys look like they load forever (only the sidebar paints), which is not an error.
3. Run the adapter's **access key** checkpoint.
4. Prove the credentials with one read-only authenticated call: list the project's Voice API v2 **services** (`GET` under `https://voice.api.sinch.com/v2/projects/{projectId}/services`, per the Voice API v2 reference) and the project's active numbers (`GET` under `https://numbers.api.sinch.com/v1/projects/{projectId}/activeNumbers`, per the Numbers API reference). Resolve `SERVICE_ID` and `VOICE_NUMBER` from the responses (see inputs.md). Owners: `sinch-authentication`, `sinch-voice-api-v2`, `sinch-numbers-api`.
5. On 401 or 403, ask **Connection failed**: "I re-saved the keys, try again" | "Help me make a new key" | "I'm stuck".
6. End the phase. Ask **Phase 1 → 2**: "Get my free test number" | "Explain what happens next" | "Not now".

## Phase 2 — Get your free test number and point it at your service

Owner: `sinch-voice-api-v2` for the service, `sinch-numbers-api` for the number. This phase is dashboard work in the current product; it is not an API call.

1. **Accept the terms.** Open **Voice & Video → Programmable Voice (BETA)** in the dashboard. The first visit shows a **Beta Terms and Conditions** panel: tick the box and click **Accept & Continue**. A default service, **My first service**, is created with the account — that is the `SERVICE_ID` this guide uses.
2. **Activate the test number.** Go to **Numbers → Get virtual numbers**, or open [the test-number link](https://dashboard.sinch.com/numbers/buy-numbers?show=get-test-number&redirect=numbers/overview). In the **Activate your free test number** box click **Activate**; the next screen shows the offered number, its $0 price and the features; click **Get free test number**. The number opens its own page. Activation does **not** ask for a voice configuration: a fresh number starts bound to the legacy **Test Application (Voice & Video)** app (`voiceConfiguration.type: RTC`, an `appId`), not to the v2 service.
3. **Point the number at the v2 service.** On the number's page open the **Voice** tab → the **App ID** row → **Edit**. The dropdown lists the legacy test application and **My first service (Programmable Voice)**. Pick the v2 service and click **Save**. The page then shows `Next App ID: My first service (Programmable Voice)` and `Provisioning: Pending`; it finishes in the background.
   - The Numbers API cannot make this binding: its `voiceConfiguration` accepts `type: RTC` with an `appId` only, and a PATCH with a v2 `serviceId` is rejected. Use the dashboard Voice tab.
   - The service's **Voice channels → Phone → Add numbers** button opens a duplicate tab of the same page instead of a number picker; ignore it and use the number's Voice tab.
4. **Verify read-only.** Call the Numbers API and confirm `voiceConfiguration.appId` equals `SERVICE_ID` (the service id rides in the `appId` field; `serviceId` stays empty). The service page now shows the number on its Phone channel.
5. Ask **Number bound**: "The number's Voice tab shows My first service" | "I don't see the Edit control" | "I'm stuck". End the phase. Ask **Phase 2 → 3**: "Set up my Voice Relay endpoint" | "Show me where my number and service are" | "Not now".

## Phase 3 — Bring up your Voice Relay endpoint

The endpoint is the user's own WebSocket server. Sinch opens it on each call, sends a `connect` message, and exchanges JSON text messages: the caller's speech arrives as text, and the user's replies are sent back as text for Sinch to speak ([Voice Relay reference](https://developers.sinch.com/docs/voice-2.0/api-reference/x-voice-relay.md)). Confirm message shapes against the [Voice Relay tutorial](https://developers.sinch.com/docs/voice-2.0/tutorials/voice-relay.md) fetched this session.

1. Say what is needed: a WebSocket server that listens locally, replies to `connect` with an `answer` and a greeting, and returns text replies — plus a public tunnel so Sinch can reach it at a `wss://` address (no trailing slash).
2. Load `sinch-voice-api-v2`. Use the Voice Relay tutorial's sample server, or the user's own server, in the workspace. Start it and expose it with the adapter's tunnel (for example `ngrok http 8765` → `wss://<id>.ngrok-free.app`). Resolve `WSS_ENDPOINT` from the tunnel as inputs.md says.
3. Before pointing Sinch at it, prove the endpoint without a phone: run a WebSocket test client from the same machine (or through the tunnel URL) that connects, and confirm the greeting comes back. A 2xx health check or an open port is not proof.
4. If Sinch later connects and the socket closes right after the greeting (caller hears ringing, no audio), suspect the tunnel before the script: free tunnels that throttle WebSocket traffic drop the socket. Switch to a stable tunnel and repeat the test.
5. Ask **Endpoint ready**: "The server is running and my `wss://` URL answers the smoke test" | "Help me pick a tunnel" | "I'm stuck". End the phase. Ask **Phase 3 → 4**: "Set the service's call behaviour" | "Test the endpoint again" | "Not now".

## Phase 4 — Set the service's call behaviour

Owner: `sinch-voice-api-v2`. Fetch the canonical Voice Relay tutorial and the Voice API v2 reference before writing the payload.

1. In the dashboard open **Voice & Video → Programmable Voice (BETA) → Services → My first service → Configure call behaviour**. Choose **Predefined call behaviour** and edit **SVAML script (JSON)**: the script `answer`s the call, bridges it, and `dial`s a `VOICE_RELAY` destination whose `endpoint` is `WSS_ENDPOINT` (the tutorial's `callBehavior` static example is the canonical shape). Save with **Save configuration**. The API equivalent is a `PATCH` on the service with `callBehavior.type = STATIC`; either is fine.
2. State two facts from the skill: a static service never calls the incoming-call webhook, and changes may take **up to about 10 minutes** to propagate across regions — the dashboard shows this notice. Calling sooner can ring, beep, and hang up.
3. End the phase. Ask **Phase 4 → 5**: "I've saved it — call my number" | "Explain the script" | "Not now".

## Phase 5 — Call your number

1. Tell the user to call `VOICE_NUMBER` from their phone, and to watch the server's log (not the dashboard). Ask **Call outcome**, one answer at a time: "I called and heard the greeting" | "It rang, beeped, then hung up" | "It answered but was silent" | "Nothing happened at the number" | "I'm stuck".
2. What success looks like in the log: a `connect` carrying the service id → the server sends an `answer` and the greeting → a playback-started event; then the caller's speech arrives as a text message and the reply is spoken.
3. Diagnose by evidence:
   - **No connection in the log**: the number is not bound to the service yet, or the change has not propagated. Re-check `voiceConfiguration.appId` equals `SERVICE_ID`; wait and retry.
   - **Connection appears, then closes immediately with no audio**: the tunnel is dropping the WebSocket (go back to Phase 3, step 4) or the call behaviour was saved under 10 minutes ago.
   - **Greeting plays but replies are silent or empty**: the model/endpoint returned no text; check the server log and the provider's reply.
4. When the greeting works, go through the **Done when** list. Ask **Phase 5 → 6**: "Plug in my AI" | "I'm done for now".

## Phase 6 — Plug in your AI (optional)

1. The Voice Relay endpoint is just text in / text out: swap the sample reply for a call to an LLM provider (any OpenAI-compatible API, or a local Ollama model). Store the provider key in the adapter's secret store, never in chat or source.
2. For phone conversations, pick a **non-reasoning model**, or turn thinking off where the provider allows it; reasoning models can spend the reply budget on hidden thinking and return nothing to speak. Test with the smoke test before calling again.
3. Keep `system_prompt.md` short and in the second person; the model re-reads it on server start.

## Shared checkpoints

- **Before any paid call** — state the item, its confirmed cost, and what it sends to Sinch inside the question: "Yes, spend it" | "Skip this step" | "Explain the cost first". Proceed only on "Yes, spend it". Trial calls to the test number cost nothing.
- Every checkpoint also offers "I'm stuck / need help with this step".

## Done when

- [ ] Credentials stored in the adapter's secret store and proven with read-only calls.
- [ ] Test number activated and bound to the v2 service (Numbers API shows `voiceConfiguration.appId` equals `SERVICE_ID`).
- [ ] Voice Relay endpoint reachable at a public `wss://` URL and proven with a WebSocket smoke test.
- [ ] Service call behaviour saved as STATIC Voice Relay SVAML.
- [ ] A real call to the test number heard the greeting and the server logged the caller's text and the reply.
- [ ] Verification levels reached and not reached are stated.

## Rules

- Never invent IDs or endpoint addresses; resolve them per inputs.md.
- The call behaviour lives on the **service**, not the number; the number only points at the service.
- Wait the propagation window before judging a change; change one thing at a time.
- After each step, report the ID you got back and the next concrete action; if the action is the user's, ask it as a checkpoint.
