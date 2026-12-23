> **Not a schema.** Orientation for installing, initializing and configuring the Java SDK (`com.sinch.sdk:sinch-sdk-java`). Before stating a parameter name, accepted value, default or signature in shipped code or prose, confirm it in the [Java SDK docs](https://developers.sinch.com/docs/sdks/java) or the [SDK reference (Javadoc)](https://javadoc.io/doc/com.sinch.sdk/sinch-sdk-java/latest/index.html).

# Java SDK — Installation, Initialization and Configuration

Related: [architecture.md](architecture.md) (client → domain → method map). Read the [CHANGELOG](https://github.com/sinch/sinch-sdk-java/blob/main/CHANGELOG.md) before upgrading, and the [MIGRATION-GUIDE](https://github.com/sinch/sinch-sdk-java/blob/main/MIGRATION-GUIDE.md) when moving from 1.x.

## Install

```xml
<dependency>
  <groupId>com.sinch.sdk</groupId>
  <artifactId>sinch-sdk-java</artifactId>
  <version>${sinch.sdk.java.version}</version>
</dependency>
```

- Java 8, 11, 17, 21 or 25. Dependencies: Apache HttpClient 5 (transport) and Jackson (JSON).
- **Synchronous only.** Every call blocks the calling thread until the response arrives, the timeout expires or the retries run out. In a reactive or async app, run SDK calls on a dedicated executor.
- **Server-side only.** Never ship the SDK, or its credentials, in Android, desktop or browser code.
- Check [Maven Central](https://central.sonatype.com/artifact/com.sinch.sdk/sinch-sdk-java) for the current release before pinning; the version to recommend lives in the `sinch-sdks` SKILL.md.

## Create the client

`SinchClient` takes a `Configuration` holding up to three kinds of credentials, depending on the API you call. Never hardcode them: read them from environment variables or a secret manager. The `sinch-authentication` skill covers every auth method.

**Project access keys** (`projectId`, `keyId`, `keySecret`) work for Conversation, Numbers, Number Lookup, Voice API v2 and SMS in the `us` and `eu` regions. Create them in the Sinch dashboard; `keySecret` is shown only once.

```java
import com.sinch.sdk.SinchClient;
import com.sinch.sdk.models.Configuration;

SinchClient sinch = new SinchClient(Configuration.builder()
    .setProjectId(System.getenv("SINCH_PROJECT_ID"))
    .setKeyId(System.getenv("SINCH_KEY_ID"))
    .setKeySecret(System.getenv("SINCH_KEY_SECRET"))
    .build());
```

The Conversation API also needs a region; see [Regions](#regions).

**Application credentials** (`applicationKey`, `applicationSecret`) are for Voice API **v1** and Verification, which sign each request with them. Voice API v2 does not use them.

```java
SinchClient sinch = new SinchClient(Configuration.builder()
    .setApplicationKey(System.getenv("SINCH_APPLICATION_KEY"))
    .setApplicationSecret(System.getenv("SINCH_APPLICATION_SECRET"))
    .build());
```

**An SMS service plan** (`setSmsServicePlanId`, `setSmsApiToken`, plus `setSmsRegion`) is for the SMS API. SMS also accepts project access keys, but only in the `us` and `eu` regions, and projects created after 2026-04-15 get `401` with them. A service plan works in every SMS region.

```java
import com.sinch.sdk.models.SMSRegion;

SinchClient sinch = new SinchClient(Configuration.builder()
    .setSmsServicePlanId(System.getenv("SINCH_SERVICE_PLAN_ID"))
    .setSmsApiToken(System.getenv("SINCH_API_TOKEN"))
    .setSmsRegion(SMSRegion.AU)
    .build());
```

To use several APIs from one client, set every set of credentials they need. Each product uses only its own: when a service plan is set, SMS uses it and ignores the project keys; every other project-scoped API keeps using the access keys.

**Validation is lazy.** The constructor checks almost nothing. A missing credential, `projectId` or region throws on the **first call** to that product, before any request is sent: `NullPointerException` or `IllegalArgumentException` with a message such as `Numbers service requires 'keyId' to be defined` ([errors.md](errors.md)). Make one cheap read-only call at startup if you want to fail fast.

## Regions

| Builder method | Used by | Values *(confirm in the docs)* | When omitted |
|----------------|---------|--------------------------------|--------------|
| `setConversationRegion(ConversationRegion)` | Conversation API, templates | `US`, `EU`, `BR` | first Conversation call throws |
| `setSmsRegion(SMSRegion)` | SMS API | `US`, `EU`, `AU`, `BR`, `CA` | first SMS call throws |
| `setVoiceV2Region(...)` (`com.sinch.sdk.domains.voice.models.v2.VoiceRegion`) | Voice API v2 | `GLOBAL`, `NORTH_AMERICA`, `SOUTH_AMERICA`, `EUROPE`, `ASIA_PACIFIC`, `AUSTRALIA` | `GLOBAL` |
| `setVoiceRegion(VoiceRegion)` (`com.sinch.sdk.models.VoiceRegion`) | Voice API v1 | `GLOBAL`, `EUROPE`, `NORTH_AMERICA`, `SOUTH_AMERICA`, `SOUTH_EAST_ASIA1`, `SOUTH_EAST_ASIA2` | `GLOBAL` |

- The region types are "dynamic enums": constants plus `from(String)`, which accepts values the SDK does not know yet. An unknown value builds a host that may not exist.
- Two classes are named `VoiceRegion`: import the one of the Voice version you call.
- When one client uses both SMS and Conversation, set them to the same region; mismatches cause delivery failures.
- Numbers, Number Lookup and Verification have no region setting.
- Every product also takes a URL override (`setConversationUrl`, `setVoiceV2Url`, `setNumberLookupUrl`, `setOAuthUrl`, or a `NumbersContext` / `SmsContext` / `VerificationContext` built with its URL). An override replaces the region's host, so use it for mock servers and proxies, not to pick a region.
- `Configuration` is immutable and read once by the client. To change a setting, build a new `Configuration` (`Configuration.builder(existing)` copies one) and a new client.

## Optional settings

Everything below is optional and set on `Configuration.builder()` next to the credentials.

| Builder method | Default | What it does |
|----------------|---------|--------------|
| `setRetryConfiguration(RetryConfiguration)` | `RetryConfiguration.DEFAULTS` | HTTP 429 retry policy ([Retries](#retries-http-429)). |
| `setTransportSettings(TransportSettings)` | `TransportSettings.DEFAULTS` | `timeoutSeconds` and `useSinchAuth` ([Transport settings](#transport-settings)). |
| `setHttpProxyConfiguration(HttpProxyConfiguration)` | none | Outbound HTTP proxy ([custom-transport.md](custom-transport.md)). |

## Retries (HTTP 429)

```java
import com.sinch.sdk.models.RetryConfiguration;
import com.sinch.sdk.models.RetryPolicy;

Configuration.builder()
    // ... credentials
    .setRetryConfiguration(RetryConfiguration.builder()
        .setRetryPolicy(RetryPolicy.BACKOFF)
        .setMaxRetryCount(5)
        .setExponentialBackoff(2)
        .build())
    .build();
```

| Field | Default | Rule |
|-------|---------|------|
| `retryPolicy` | `RetryPolicy.DEFAULT` | `DEFAULT`: honor `Retry-After`, else exponential backoff. `RETRY_AFTER`: retry only when `Retry-After` is usable, otherwise give up. `BACKOFF`: ignore `Retry-After`, full-jitter exponential backoff. `NONE`: never retry. |
| `maxRetryCount` | `3` | Retries after the first attempt. Must be ≥ 0. |
| `exponentialBackoff` | `4` | Backoff ceiling is `1 s × exponentialBackoff^attempt` (capped at one hour); the wait is random in `[0, ceiling]`. Must be ≥ 1. |

- Applies only to `429`, on every API call and on OAuth token requests (since 2.2.0). `Retry-After` may be seconds or an HTTP date; 0–250 ms of jitter is added.
- **`Retry-After` is not capped.** A server asking for 600 seconds blocks the calling thread for 600 seconds. Use `BACKOFF` or `NONE` if a thread must never wait that long.
- When retries run out, the last `429` is thrown like any other failure: `ApiException` with `getCode() == 429` ([errors.md](errors.md)).
- The policy is per client. Product methods cannot override it per call; `sinch.http()` can ([http-client.md](http-client.md#per-call-options)).
- Set `RetryPolicy.NONE` when an outer layer (gateway, queue, resilience library) already retries, so retries do not multiply.
- Invalid values throw `IllegalArgumentException` from `build()`.

## Transport settings

```java
import com.sinch.sdk.models.TransportSettings;

Configuration.builder()
    // ... credentials
    .setTransportSettings(TransportSettings.builder().setTimeoutSeconds(30).build())
    .build();
```

| Field | Default | Rule |
|-------|---------|------|
| `timeoutSeconds` | `60` | Connect, connection-pool and socket timeout, per attempt (a retried call can take longer in total). `0` disables it. Negative throws `IllegalArgumentException`. Since 2.3.0. |
| `useSinchAuth` | `true` | `false`: the SDK adds no authentication ([below](#disable-sdk-authentication)). Since 2.3.0. |

A timeout surfaces as `ApiException` wrapping the I/O exception, with `getCode() == 0`. The request may still have reached Sinch, so check state before retrying a billable call.

## Disable SDK authentication

With `useSinchAuth` set to `false` the SDK adds no `Authorization` header, whatever the product (OAuth2; since 2.5.0 also the SMS API token and application signing), and fetches no token. The values used to build URLs are still required: `projectId` for project-scoped APIs, `servicePlanId` for the SMS service-plan URL. Product methods cannot add your own header; use `sinch.http()` for that ([http-client.md](http-client.md#authentication)).

## Close the client

The client holds an Apache HttpClient connection pool. Create **one** client and reuse it, and call `sinch.close()` (since 2.1.0) on shutdown. A call made after `close()` transparently builds a new pool. A new client per request fetches a new OAuth token every time.

## Logging

The SDK logs through `java.util.logging` (JUL), with loggers named after its classes under `com.sinch.sdk`. Route them to SLF4J or Log4j with a JUL bridge (for example `jul-to-slf4j`).

- **Do not enable `FINE` or finer in production:** request bodies, query strings and URLs are logged, and they can contain phone numbers and message content. Credential headers are masked.
- Network failures and timeouts are also logged at `SEVERE` with the exception text, before the `ApiException` reaches you. Lower the `com.sinch.sdk` level if your own error handling already logs them.

## Not available in 2.6.0

- No SDK domain for Fax, Elastic SIP Trunking, Provisioning, Porting, Number Order, Imported Numbers or 10DLC: use `sinch.http()` ([http-client.md](http-client.md)).
