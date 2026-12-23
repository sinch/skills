> **Not a schema.** Tuning the Java SDK's HTTP layer (proxies, TLS, headers, test doubles). Confirm class and method names in the [SDK reference (Javadoc)](https://javadoc.io/doc/com.sinch.sdk/sinch-sdk-java/latest/index.html) before shipping.

# Java SDK — Custom transport

**The Java SDK has no pluggable transport in 2.6.0.** Every request goes through Apache HttpClient 5, built by the client from its `Configuration`. The `HttpTransport` interface and `ApacheHttpTransport` exist but are internal: you cannot pass your own implementation or your own `CloseableHttpClient`, unlike in the Python SDK. What you can do:

| Need | Use |
|------|-----|
| Outbound HTTP proxy, with or without credentials | [`HttpProxyConfiguration`](#proxies) |
| Custom CA, TLS settings | [JVM-wide TLS settings](#tls) |
| Timeout, no SDK authentication | `TransportSettings` ([init.md](init.md#transport-settings)) |
| Extra request headers, custom authentication | `sinch.http()` only ([http-client.md](http-client.md)); product methods take no headers |
| Point the SDK at a mock or a gateway | URL overrides ([init.md](init.md#regions)) |
| Unit tests without the network | [Testing](#testing-without-the-network) |

## Proxies

```java
import com.sinch.sdk.models.HttpProxyConfiguration;

Configuration.builder()
    // ... credentials
    .setHttpProxyConfiguration(HttpProxyConfiguration.builder()
        .setHostname(System.getenv("PROXY_HOST"))
        .setPort(Integer.parseInt(System.getenv("PROXY_PORT")))
        .setUsername(System.getenv("PROXY_USER"))          // optional
        .setPassword(System.getenv("PROXY_PASSWORD"))      // optional, also accepts char[]
        .build())
    .build();
```

- Since 2.1.0. Every request of the client goes through the proxy, including OAuth token requests and `sinch.http()`.
- **The standard proxy system properties are ignored.** `https.proxyHost`, `http.proxyHost`, `HTTPS_PROXY` and `java.net.useSystemProperties` have no effect: set `HttpProxyConfiguration` explicitly.
- The username is used for Basic proxy authentication. Wrong or missing proxy credentials surface as a `407` (logged as a warning) or an `ApiException` whose `getCode()` is `407`.
- `toString()` masks the password. Keep proxy credentials in the environment or a secret manager, not in code.

## TLS

The transport uses the JVM's default TLS setup, so a private CA (for example a TLS-inspecting proxy) is trusted through the JVM truststore: import the CA into the truststore your runtime uses, or start the JVM with `-Djavax.net.ssl.trustStore=...` and `-Djavax.net.ssl.trustStorePassword=...`. These settings are **JVM-wide**. Never turn certificate checks off. *(Confirm on your runtime: this is standard JSSE behavior, not an SDK option.)*

## Testing without the network

- **Mock server:** point the client at it with the URL overrides (`setOAuthUrl`, `setNumbersContext(NumbersContext.builder().setNumbersUrl(...).build())`, `setConversationUrl`, `setVoiceV2Url`, ...). With `useSinchAuth` set to `false` no token call is made, but `projectId` is still required for project-scoped APIs because it is part of the URL.
- **Mocking the SDK:** domain services are interfaces (`com.sinch.sdk.domains.numbers.api.v1.NumbersService`, ...) and `SinchClient` is a non-final class, so Mockito or a hand-written fake can stand in for them in your own code's tests.
- **HTTP-level stubs:** any stub server that listens on a local port (WireMock, MockServer, a JDK `HttpServer`) works with the URL overrides; interceptors that patch other HTTP clients do not see SDK requests.

These verify your code at the **mock-contract** level only; they prove nothing about the live API.
