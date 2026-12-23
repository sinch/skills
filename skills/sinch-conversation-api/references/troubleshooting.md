> **Not a schema.** This file lists Conversation API error codes, limits, and troubleshooting
> steps as navigational summaries. For payload shape (field names, nesting, encodings, enums)
> and current limits, refer to the canonical `developers.sinch.com` docs linked from the parent
> [SKILL.md](../SKILL.md) — such as [Callbacks & Webhooks](https://developers.sinch.com/docs/conversation/callbacks.md)
> and the [OpenAPI Spec](https://developers.sinch.com/_bundle/docs/conversation/api-reference/conversation.yaml?download) —
> before writing code or prose that states payload structure.

# Troubleshooting and Limits

Detailed versions of the gotchas summarized in [SKILL.md](../SKILL.md#gotchas-and-best-practices).

## Error Codes

- Error codes: `400` malformed or duplicate resource (e.g., webhook with same target already exists), `401` bad credentials, `403` no access/billing limit, `404` not found/region mismatch, `429` rate limit, `500/503` retry with backoff. `501 UNIMPLEMENTED` means no such method exists on that path (typically a `POST` to the app-scoped webhooks list path) — fix the route, do not retry.

## Rate Limits

- **Rate limits (429):** 800 requests/second per project across most endpoints. 500,000-message ingress queue per app, drained at 20 msg/sec by default. Channel-specific limits also apply — see the channel skills.

## Delivery

- **Messages not delivered:** Verify app region matches base URL region (mismatches cause `404`). Check delivery status via webhook or `GET /messages/{message_id}`. Channel fallback: `SWITCHING_CHANNEL` status means fallback occurred — each attempted channel may incur charges. For channel-specific delivery rules (WhatsApp 24h window, RCS device support, MMS size limits), see the channel skills.

## Webhooks

- **Webhook create returns `501`:** You posted to `/apps/{app_id}/webhooks`, which only supports `GET`. Create is `POST /v1/projects/{project_id}/webhooks` with `app_id` in the body.
- **Webhook not receiving callbacks:** Verify `target_type` is `HTTP`, target URL must be publicly reachable and return `2xx`, check triggers are correct — max 5 webhooks per app.

## Channel Properties

- **`channel_properties` keys are not in the OpenAPI spec.** In `conversation.yaml`, `channel_properties` is a free-form `object` (`additionalProperties: {type: string}`) whose description references an enum `ChannelPropertyKeys` that is **never defined**; no literal key (e.g. `SMS_SENDER`, `RCS_WEBVIEW_MODE`) appears in the spec. Get valid keys from the first-party channel-properties docs — the umbrella [Channel Properties](https://developers.sinch.com/docs/conversation/channel-support/properties.md) doc and per-channel pages ([SMS](https://developers.sinch.com/docs/conversation/channel-support/sms/properties.md), [RCS Card properties](https://developers.sinch.com/docs/conversation/channel-support/rcs/messages.md), [RCS Webview properties](https://developers.sinch.com/docs/conversation/channel-support/rcs/interactive.md), etc.) — not the spec. `SMS_SENDER` (used in the First API Call in [SKILL.md](../SKILL.md#first-api-call) and for RCS→SMS fallback) is verified against the SMS Channel Properties doc. See `sinch-rcs` for the RCS-specific keys.
