> **Summary — not the spec.** This file orients you to a CLI command family. The
> authoritative source for exact flags and argument order is `sinch <cmd> --help` on
> the installed binary; the linked `developers.sinch.com` docs are authoritative for
> concepts but may lag the shipped CLI. Do **not** copy a flag name, argument order, or
> enum value from here into a shipped script without confirming it against `--help`.
> See "Source of Truth" in this skill's SKILL.md.

# CLI setup, configuration and CI/CD

Reference for installing and updating the CLI, `sinch auth`, `sinch config` profiles, exit codes, debug logging, CI/CD pipelines, shell completions and `sinch health`. Loaded on-demand from [SKILL.md](../SKILL.md). Credential types and OAuth2/application signing are covered by the `sinch-authentication` skill.

## Install

```bash
npm install -g @sinch/cli
sinch --version
```

Requires [Node.js 24+](https://nodejs.org/), which is also the minimum for Node.js Functions. C# Functions need the .NET 10 SDK. The CLI itself is a compiled native binary shipped as an optional dependency, but `sinch` launches through a small Node script that picks the right binary, so Node must stay installed. Do not install with `--omit=optional`; `--ignore-scripts` is fine.

**Updating.** `npm install -g @sinch/cli` updates. Auto-update is **off** by default; `sinch config set autoUpdate true` opts in, `sinch upgrade` checks now, `sinch upgrade --status` shows what the updater knows. Auto-update never crosses a minor version, and never runs in CI, Docker, piped output, `--json` or `--non-interactive`. `SINCH_NO_AUTO_UPDATE=1` turns it off.

## Authentication

```bash
sinch auth login                               # or the shortcut: sinch login
```

Choose **Sinch account (browser, preview)** to approve the login in the [Sinch Dashboard](https://dashboard.sinch.com), or **API key** to enter a Key ID, Key Secret and Project ID from the project's Access Keys section. `--browser` picks the browser route without asking; `-f, --credentials-file <path>` reads `{ projectId, keyId, keySecret }` from a JSON file. That file holds the key secret in plain text: keep it out of version control and delete it after login.

Key secrets are stored in the OS keychain (Windows Credential Manager, macOS Keychain, or Linux Secret Service). Short-lived session tokens are stored in the local config (`~/.sinch/`). Without a terminal, or under `--json`, login never prompts: pass `--browser` or `--credentials-file`, or set the three environment variables below (not honored under `--json`). After login the CLI offers to install the Sinch developer skills (`--skills` / `--no-skills` decide without asking).

Voice templates run on Voice API v2, which authenticates with the project key pair. A Voice Application Key and Secret are needed only by the legacy `sinch voice v1` commands, and are supplied with `-a, --app-key` or the `SINCH_APPLICATION_KEY` / `SINCH_APPLICATION_SECRET` environment variables. Login never asks for them.

For the underlying credential types and OAuth2/application-signing details, see `sinch-authentication`.

```bash
sinch auth status --json    # exits 101 when no credentials; read tokenValid, not only the exit code
sinch logout                # same as `sinch auth logout`; clears only the active profile
```

For CI/CD, skip `sinch auth login` and set the project key pair as environment variables. When all three are set, every command uses them instead of the stored profile, and `sinch auth login` uses them without prompting. Set them together: with only the key pair, the project still comes from the active profile.

```bash
export SINCH_PROJECT_ID="your-project-id"
export SINCH_KEY_ID="your-key-id"
export SINCH_KEY_SECRET="your-key-secret"
```

## Config profiles

Switch between multiple Sinch projects without re-authenticating. Each profile lives in `~/.sinch/profiles/<name>.json`; `~/.sinch/config.json` records the active one.

```bash
sinch config profile create staging            # does not make it active
sinch config profile use staging               # switch the default
sinch config profile list
sinch --profile staging functions list         # one command only; active profile unchanged
```

Since 0.9.0, `--profile <name>` works with every command, before or after the subcommand, and never switches the active profile. An unknown, blank or path-like name exits `64` before the command runs. A project's `sinch.json` cannot set `projectId`, `apiUrl` or credentials (since 0.8.0); connection settings come only from the profile or the three environment variables.

## Exit codes (for scripts)

The CLI follows BSD `sysexits` plus a Sinch range. The ones worth branching on (full table in the [CI/CD doc](https://developers.sinch.com/docs/functions/cli/ci-cd.md)):

| Code | Meaning |
|---|---|
| `64` | Usage error (bad flag value, unknown `--profile`, a SAY over 600 characters in `--flow`) |
| `66` | Confirmation needed but no terminal and no `--force` |
| `69` | API unavailable, HTTP 429 or 5xx (retry with backoff) |
| `78` | Config error, for example `functions validate` invalid or a missing `.env` |
| `100` / `101` | Credentials missing / rejected — no retry will help |
| `102` | Not found |
| `103` | Conflict — including a deploy whose function changed since your copy (stale) |
| `104` | Timeout — outcome unknown; check `sinch functions status` |

API errors map from HTTP status: 401 → 100, 403 → 77, 404 → 102, 409 → 103.

## Debug env vars

| Variable | Effect |
|---|---|
| `SINCH_DEBUG=1` | CLI debug logs (operations, timing) |
| `SINCH_DEBUG=2` | + HTTP method, URL and status |
| `SINCH_DEBUG=3` | + request headers (redacted) and a redacted request-body preview for SDK-based commands |

Also settable with `sinch config set debug <0-3>`. Response bodies are not logged, except a failed OAuth exchange, which is logged in full — do not paste level-2/3 output into public places without reading it.

## Shell completions

```bash
sinch completion --install           # reinstall into shell profile
sinch completion --shell bash        # print bash completion
sinch completion --shell powershell  # print PowerShell completion
sinch completion --shell zsh         # print zsh completion
```

Completions install automatically with `npm install -g @sinch/cli`.

## Health check

```bash
sinch health    # check connectivity to the SinchFunctions API; prints the URL it checked
```

## CI/CD

```bash
npm install -g @sinch/cli@0.9.1          # pin an exact version; read the changelog before bumping
cd my-function && cp .env.example .env
set -o pipefail
sinch functions validate --json | jq -e '.valid and (.warnings | length == 0)'
sinch functions deploy --non-interactive --public --json
```

A truthy `CI` makes deploy non-interactive even without the flag. Non-interactive deploys pick the `profile` access key, not managed — set `"accessKey": "managed"` in `sinch.json` or pass `--managed-keys`. Deploy `--json` waits for `Running` or `Failed` (up to ~8 minutes) and can still exit `0` with another status, so check `.status == "Running"`. Capture exit codes with `|| code=$?`, since CI shells run with `-e`.

## Links

- [CLI Installation](https://developers.sinch.com/docs/functions/cli/installation.md)
- [CI/CD (env auth, `--json`, exit codes)](https://developers.sinch.com/docs/functions/cli/ci-cd.md)
- [Configuration (profiles, proxies, debug, auto-update)](https://developers.sinch.com/docs/functions/cli/configuration.md)
- [Auth commands](https://developers.sinch.com/docs/functions/cli/commands/auth.md)
- [Config commands](https://developers.sinch.com/docs/functions/cli/commands/config.md)
- [Upgrade command](https://developers.sinch.com/docs/functions/cli/commands/upgrade.md)
- [Changelog](https://developers.sinch.com/docs/functions/cli/changelog.md)
- [CLI skill](../SKILL.md) — full CLI overview
