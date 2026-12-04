> **Summary — not the spec.** This file orients you and links to the authoritative
> `developers.sinch.com` doc; it may lag, omit fields, or simplify nesting. Do **not**
> copy field names, nesting, encodings, or enums from here into shipped code without
> confirming them in the linked doc. See "Source of Truth" in this skill's SKILL.md.

# HTTP endpoints, auth, and dependency injection (C#)

How to add custom controllers, protect them with `[Authorize]`, and register services and extra
routes with `ISinchFunctionInit`. Loaded on-demand from [SKILL.md](../SKILL.md). Canonical docs:
[Handlers (controller routing)](https://developers.sinch.com/docs/functions/functions/concepts/handlers.md),
[Add a custom HTTP endpoint](https://developers.sinch.com/docs/functions/functions/guides/add-a-custom-endpoint.md),
[Protect your function](https://developers.sinch.com/docs/functions/functions/guides/protect-your-function.md).

## Custom controllers

```csharp
[Route("api")]
public class MyController(FunctionContext context, IConfiguration configuration, ILogger<MyController> logger)
    : SinchController(context, configuration, logger)
{
    [HttpGet("status")]
    public IActionResult GetStatus() => Ok(new { status = "healthy" });
}
```

## Protecting controllers with [Authorize]

Use the standard ASP.NET `[Authorize]` attribute on any controller action to require Basic Auth. Voice and Conversation webhooks and `/health` **always bypass auth**. Webhooks are checked by signature validation, and `/health` serves platform liveness probes.

```csharp
using Microsoft.AspNetCore.Authorization;

public class SecureController(FunctionContext context, IConfiguration configuration, ILogger<SecureController> logger)
    : SinchController(context, configuration, logger)
{
    [Authorize]
    [HttpPost("webhook")]
    public IActionResult Webhook() => Ok(new { received = "data" }); // no [Authorize] on an action leaves it public
}
```

Two credential pairs are accepted:

- your project's API key and secret, injected automatically as `PROJECT_ID_API_KEY` and `PROJECT_ID_API_SECRET`
- an `ADMIN_USER` variable with an `ADMIN_PASSWORD` secret, which you set yourself

A browser gets a built-in sign-in page at `/login` instead of a Basic Auth prompt. `[Authorize]` fails closed: with no credentials configured, locally or deployed, nothing authenticates. To test a protected route locally, set `ADMIN_USER`/`ADMIN_PASSWORD` with `dotnet user-secrets`. Files under `public/` are always anonymous. *(Summary only — confirm exact variable names against the authoritative [Protect your function](https://developers.sinch.com/docs/functions/functions/guides/protect-your-function.md) guide before implementing.)* Test with curl:

```bash
curl -u $API_KEY:$API_SECRET https://your-function-url/webhook
```

## Dependency injection (ISinchFunctionInit)

Register custom services and middleware. No `Program.cs` needed.

```csharp
public class FunctionInit : ISinchFunctionInit
{
    public void ConfigureServices(IServiceCollection services, IConfiguration configuration)
    {
        services.AddScoped<ICustomerService, CustomerService>();
        services.AddHttpClient<IMyApiClient, MyApiClient>();
    }

    public void ConfigureApp(SinchWebApplication app)
    {
        app.LandingPageEnabled = true;
        app.MapGet("/custom", () => Results.Ok(new { status = "ok" }));
    }
}
```

## Links

- [Handlers (controller routing)](https://developers.sinch.com/docs/functions/functions/concepts/handlers.md)
- [Add a custom HTTP endpoint](https://developers.sinch.com/docs/functions/functions/guides/add-a-custom-endpoint.md)
- [Protect your function (Basic Auth)](https://developers.sinch.com/docs/functions/functions/guides/protect-your-function.md)
- [C# runtime guide](https://developers.sinch.com/docs/functions/functions/runtimes/csharp.md)
