> **Not a schema.** This file describes common Conversation API messaging patterns, their
> endpoints, and pitfalls. For payload shape (field names, nesting, encodings, enums), refer to
> the canonical `developers.sinch.com` docs linked from the parent [SKILL.md](../SKILL.md) —
> starting with the [OpenAPI Spec](https://developers.sinch.com/_bundle/docs/conversation/api-reference/conversation.yaml?download) —
> before writing code or prose that states payload structure.

# Common Messaging Patterns

Detailed versions of the patterns summarized in [SKILL.md](../SKILL.md#common-patterns).

## Sending

- **Channel fallback** — When a message fails on one channel, Sinch retries on the next in priority order. Add a `channel_priority_order` array and list all channel identities in `recipient`. If `channel_priority_order` is omitted, the order of `channel_identities` is used; set it explicitly when addressing by `contact_id`. Every channel in `channel_priority_order` and every identity in `channel_identities` must be configured on the app. Otherwise `messages:send` returns `200` and the message then fails in the `MESSAGE_DELIVERY` callback with `CHANNEL_CONFIGURATION_MISSING`, even if the primary channel was available. `channel_properties` such as `SMS_SENDER` are safe to include on their own. See [Messages API Reference](https://developers.sinch.com/docs/conversation/api-reference/conversation/messages.md) and `sinch-rcs` Gotcha 2 for the RCS→SMS case.
- **Recipient by channel identity** — You may use `"recipient": {"identified_by": {"channel_identities": [{"channel": "{CHANNEL}","identity": "{IDENTITY}"}]}}` when identifying a contact in the default `DISPATCH` mode. `DISPATCH` mode does not create Conversation API contact IDs in some cases, so using the channel-specific identity (for example, a phone number in the case of the `SMS` channel) allows you to specify recipients without a contact ID.
- **Recipient by contact ID** — You may use `{ "recipient": { "contact_id": "CONTACT_ID" } }` instead of `identified_by` when the contact already exists.
- **Rich messages** — Use `card_message` for a single image+text+buttons, `carousel_message` for a swipeable series of cards, `choice_message` for clickable choices, and `list_message` for a structured list of choices/products. All are transcoded to text on channels that don't support them. See [Message Types](https://developers.sinch.com/docs/conversation/message-types.md).
- **WhatsApp templates** — Required outside the 24h service window. Use `template_message` with an approved WhatsApp template. Covered in `sinch-whatsapp` — load only when working with WhatsApp.
- **Transcode** — `POST /v1/projects/{project_id}/messages:transcode` to preview how a message renders on a specific channel without actually sending it. Useful for testing rich messages.
- **Send events** — `POST /v1/projects/{project_id}/events:send` for typing indicators and composing events.
- **Capability lookup** — `POST /v1/projects/{project_id}/capability:query` (async; result via `CAPABILITY` webhook).

## Webhooks

- **Register a webhook** — Register via `POST /v1/projects/{project_id}/webhooks` with `app_id`, `target`, `target_type: "HTTP"`, and `triggers` in the body. The create endpoint is project-scoped, not app-scoped: `GET /v1/projects/{project_id}/apps/{app_id}/webhooks` is list-only, and a `POST` to it returns `501 UNIMPLEMENTED`. Get, update, and delete use `/v1/projects/{project_id}/webhooks/{webhook_id}`. Each webhook target URL must be unique per app — attempting to register a duplicate target returns `400 INVALID_ARGUMENT`. Set a `secret` so callbacks are HMAC-signed (see the Security section of [SKILL.md](../SKILL.md#security)). See [Webhooks API Reference](https://developers.sinch.com/docs/conversation/api-reference/conversation/webhooks.md).
- For what each trigger delivers, see the per-trigger files in [webhooks/triggers/](webhooks/triggers/).

## Messages, Contacts, and Conversations

- **List messages** — `GET /v1/projects/{project_id}/messages` (filter by `messages_source`).
- **Manage contacts** — See [Contact API Reference](https://developers.sinch.com/docs/conversation/api-reference/conversation/contact.md). Includes merge, getChannelProfile, identityConflicts.
- **Manage conversations** — See [Conversation API Reference](https://developers.sinch.com/docs/conversation/api-reference/conversation/conversation.md). Includes recent, stop, inject-message/event.
