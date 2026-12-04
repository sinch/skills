> **Summary — not the spec.** This file orients you and links to the authoritative
> `developers.sinch.com` doc; it may lag, omit fields, or simplify nesting. Do **not**
> copy field names, nesting, encodings, or enums from here into shipped code without
> confirming them in the linked doc. See "Source of Truth" in this skill's SKILL.md.

# FunctionContext and the bundled Sinch SDK (C#)

The shape of `FunctionContext` and how the bundled, pre-authenticated Sinch SDK clients are
exposed on it. Loaded on-demand from [SKILL.md](../SKILL.md). Canonical doc:
[Function context reference](https://developers.sinch.com/docs/functions/reference/function-context.md).
For the cache, storage, and database services, see [context-services.md](context-services.md).

## FunctionContext

Injected via DI into controllers and services:

```csharp
public class FunctionContext
{
    public IConfiguration Configuration { get; }
    public IFunctionCache Cache { get; }
    public IFunctionStorage Storage { get; }
    public IFunctionDatabase Database { get; }
    public ILogger Logger { get; }
    public Client Voice { get; }                          // SinchFunctions.Voice.V2.Client — always present
    public ISinchConversation? Conversation { get; }      // pre-authenticated when configured
    public ISinchSms? Sms { get; }                        // pre-authenticated when configured
    public ISinchNumbers? Numbers { get; }                // pre-authenticated when configured
    public ISinchVerificationClient? Verification { get; } // pre-authenticated when configured
}
```

*(Summary only — confirm exact property names and types against the authoritative [Function context reference](https://developers.sinch.com/docs/functions/reference/function-context.md) before implementing.)*

## The bundled SDK

**The official `Sinch` NuGet package is bundled and pre-authenticated for every product** — you never add it yourself or write auth code. These five clients are ready on `Context` from environment variables the platform injects; if a product's credentials aren't set the property is `null` (except `Context.Voice`, always present) — check before calling: `if (Context.Sms != null) await Context.Sms.Batches.Send(...)`. Note the asymmetry with the Node.js runtime: it does not pre-wire a Verification client on `context`. For any other product (Number Lookup, Fax, Elastic SIP Trunking, ...), construct that product's client yourself from the same project credentials — no extra NuGet package needed, since `Sinch.Functions.Runtime` already carries a `PackageReference` to `Sinch`:

```csharp
using Sinch;

var sinch = new SinchClient(
    Context.Configuration["PROJECT_ID"]!,
    Context.Configuration["PROJECT_ID_API_KEY"]!,
    Context.Configuration["PROJECT_ID_API_SECRET"]!);
```

See the `sinch-sdks` skill for the `SinchClient` constructor and the product skill (e.g. `sinch-number-lookup-api`) for its API.

## Links

- [Function context reference](https://developers.sinch.com/docs/functions/reference/function-context.md)
- [Context object](https://developers.sinch.com/docs/functions/functions/concepts/context-object.md)
- [SDK environment variables](https://developers.sinch.com/docs/functions/reference/sdk-env-vars.md)
