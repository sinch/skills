> **Summary — not the spec.** This file orients you to a CLI command family. The
> authoritative source for exact flags and argument order is `sinch <cmd> --help` on
> the installed binary; the linked `developers.sinch.com` docs are authoritative for
> concepts but may lag the shipped CLI. Do **not** copy a flag name, argument order, or
> enum value from here into a shipped script without confirming it against `--help`.
> See "Source of Truth" in this skill's SKILL.md.

# Functions CLI — lifecycle, deploy, logs, utilities, templates

Reference for `sinch functions` and `sinch templates`. Loaded on-demand from [SKILL.md](../SKILL.md). Runtime code is covered by the `sinch-functions-node` and `sinch-functions-dotnet` skills.

## Sinch Functions lifecycle

```bash
sinch templates list                                  # browse templates
sinch functions init simple-voice-ivr --name my-fn    # scaffold from template
cd my-fn
sinch functions dev                                   # local dev + tunnel
sinch functions deploy -m "first cut"                 # deploy to production, note on the version
sinch functions logs --follow                         # stream live logs
sinch functions status                                # current deployment state
sinch functions versions                              # version history, live one marked
sinch functions rollback 3                            # restore version 3's code as a new version
sinch functions list                                  # all functions in project
sinch functions download <id>                         # download source as ZIP
sinch functions delete <id>                           # delete a function
```

**Deploy behavior to know (0.9.x):**

- **Stale-copy check.** Deploy updates the function recorded in `sinch.json` by id and sends the recorded `versionId` as the base. If the function changed since your copy (another deploy, a dashboard edit, a rollback), it asks before overwriting, or exits `103` under `--non-interactive`, `CI` or `--json`. `--overwrite` skips the check; `--force` does not (it only covers validation warnings). Fix by `sinch functions download` first, or pass `--overwrite` deliberately.
- **CLI management is one-way.** The first CLI deploy of a function created elsewhere moves it to CLI management: the web editor, dashboard rollback and the Assistant are turned off for it. Deploy warns first; tell the user before running it on such a function.
- **Namespace.** Pass `--public` or `--private` explicitly in scripts; otherwise deploy reuses the saved `accessLevel`, and a non-interactive deploy with none saved picks public. A private function cannot receive Voice or Conversation callbacks.
- **Node pre-flight.** Deploy refuses a Node function with no `.env` (run `sinch env init`), runs `npm audit --omit=dev` (blocking only with `--strict-audit`; `--audit-level` sets severity), and fails on `file:`/`link:`/git dependencies the platform build cannot resolve.
- **Webhooks.** The Functions API points the Voice v2 service (`VOICE_SERVICE_ID`) and the Conversation webhook (`CONVERSATION_APP_ID`) at the function during deploy. The CLI only checks the Conversation webhook afterwards and warns if it is missing.
- **Credential-named values deploy as secrets** (since 0.8.2): a filled `.env`/`appsettings.json` value whose last word is `KEY`, `SECRET`, `TOKEN`, `PASSWORD` (and similar) ships as a secret, not plain config. Once a secret, always a secret unless the key is renamed.

**Rollback** restores code only — not environment variables, settings or database data. It confirms when it can prompt, waits for the build (`--no-wait` skips), and refuses a version whose build failed (exit `103`). It does not change `sinch.json`, so run `sinch functions download` afterwards or the next deploy from the old copy is refused as stale.

**Routing inbound calls.** A voice template routes through a Voice API v2 service. `sinch functions init` prompts for one, or accepts it as a flag:

```bash
sinch functions init simple-voice-ivr --name my-fn --voice-service-id <id>
```

The id is written to `.env` (or `appsettings.json` for C#) as `VOICE_SERVICE_ID`, and `sinch functions deploy` points that service's webhook at the deployed function. `sinch voice services create` prints the id of a new service. A template that declares `VOICE_APPLICATION_KEY` instead is a Voice v1 template; there is no `init` flag for the v1 pair.

Interactively, the picker defaults to **Create a new one**. `--non-interactive` never lists services, so pass `--voice-service-id` or `--create-voice-service`, or the function gets no `VOICE_SERVICE_ID`:

```bash
sinch functions init simple-voice-ivr --non-interactive --create-voice-service          # free
sinch functions init simple-voice-ivr --non-interactive --create-voice-service \
  --rent-number US --area-code 415 --force                                               # billable: rents a number
```

`--rent-number` supports `US` only and needs `--force` when non-interactive. `--json` implies non-interactive and prints `{ name, path, template, runtime, voiceServiceId?, phoneNumber?, warnings? }`. A service or number that init **creates** is recorded in `sinch.json` as `createdResources`; the next deploy registers it with the function, so deleting the function releases it. Since 0.9.1, the same happens for resources created later in the project directory: `sinch numbers available rent`, `rent-any`, the interactive number search and `sinch voice services create` record what they create, and `sinch numbers active release` and `sinch voice services delete` remove the entry. A number bought through a KYC order is not recorded (it activates later). A service you picked or passed is never recorded, and a deploy under another `--name` does not send them. Deploy clears only the entries it sent, so one recorded during a deploy is kept for the next.

**Dev server flags:**
```bash
sinch functions dev --tunnel         # force tunnel on
sinch functions dev --no-tunnel      # disable tunnel
sinch functions dev --port 8080      # custom port
sinch functions dev --debug          # enable debugger (port 9229)
sinch functions dev --non-interactive   # no prompts; no tunnel unless the preference is "always"
```

**Logs:**
```bash
sinch functions logs                       # recent requests (default 100, -n up to 500), then exit
sinch functions logs --since 1h --level error --search timeout
sinch functions logs -f                    # stream new requests only (filters are ignored)
sinch functions logs -i                    # interactive table; Enter opens detail
sinch functions logs --json                # one document; with -f, NDJSON one request per line
```

Interactive (`-i`) controls: Up/Down navigate rows, Enter opens detail, Esc closes it, `Q` closes detail or quits, Ctrl+C quits. `--json` cannot be combined with `-i`.

See `sinch-functions` for runtime-specific guidance.

## Function utilities — inspect deployed functions

Commands for inspecting and managing a deployed function's state:

```bash
# Deployment status (state, URL, runtime, last deploy time)
sinch functions status                         # function in current dir (reads sinch.json)
sinch functions status <function-id>           # target a specific function
sinch functions status --follow                # watch status changes live

# Generate a README.md from handlers and sinch.json
sinch functions docs

# Database — pull prod data down to inspect, or seed production
sinch functions db download                    # → ./function.db
sinch functions db download --output backup.db
sinch functions db upload ./seed.db            # push local SQLite up
sinch functions db upload ./seed.db --force    # overwrite existing

# Blob storage — inspect/manage files your function wrote via context.storage
sinch functions storage list
sinch functions storage list recordings/
sinch functions storage download reports/daily.json ./local.json
sinch functions storage upload ./data.json reports/new.json
sinch functions storage delete reports/old.json --force

# Install developer skills for AI coding assistants
sinch skills install                           # interactive: pick skills and agents
sinch skills install --all                     # every skill, every agent, no prompts
sinch skills install --project                 # into the current project instead of global
sinch skills list                              # show installed skills
sinch skills update
```

All utility commands target the function in the current directory by default (reads function ID from `sinch.json`). Pass `[function-id]` as a positional to target a different function.

## Templates

```bash
sinch templates list                            # all templates
sinch templates list --runtime node --category voice   # filter by runtime + category
sinch templates show node/simple-voice-ivr      # inspect a template
sinch templates list csharp                     # positional runtime filter
```

## Links

- [Functions commands](https://developers.sinch.com/docs/functions/cli/commands/functions.md)
- [Templates commands](https://developers.sinch.com/docs/functions/cli/commands/templates.md)
- [Function utilities (status, docs, db, storage, skills)](https://developers.sinch.com/docs/functions/cli/commands/function-utilities.md)
- [Env commands](https://developers.sinch.com/docs/functions/cli/commands/env.md)
- [CLI skill](../SKILL.md) — full CLI overview
