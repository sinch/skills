> **Not a schema.** Hooking into the Node.js SDK's HTTP layer (headers, proxies, TLS, test doubles). Confirm interface and field names in the [SDK reference](https://developers.sinch.com/sdk/sinch-sdk-node/latest/index.html) before shipping.

# Node.js SDK — Custom transport

**The Node.js SDK has no pluggable transport.** Every request goes through `node-fetch` 2, and the transport classes (`HttpTransport`, `FetchHttpTransport`) are internal: you cannot replace them, unlike in the Python and Java SDKs. What you can do:

| Need | Use |
|------|-----|
| Add, change or remove request headers; custom authentication | [Request plugins](#request-plugins) |
| Post-process successful responses | [Response plugins](#response-plugins) |
| Proxy, custom CA, TLS settings | [Process-level networking](#proxies-and-tls) |
| Point the SDK at a mock or a gateway | Hostname overrides ([init.md](init.md#regions)) |
| Unit tests without the network | [Testing](#testing-without-the-network) |

## Request plugins

A request plugin is an object with `getName()` and `load()`, where `load()` returns `{ transform(options) }`. Pass plugins in `requestPlugins` on the client:

```javascript
const traceHeader = {
  getName: () => 'TraceHeader',
  load: () => ({
    transform: (options) => {
      options.headers.set('x-correlation-id', currentCorrelationId());
      return options;
    },
  }),
};

const sinch = new SinchClient({ /* credentials */ requestPlugins: [traceHeader] });
```

- `options.headers` is a `node-fetch` `Headers`; `transform` may be `async`.
- Your plugins run on every product call and every `sinch.http` call, **after** the SDK's own `User-Agent` and authentication plugins, so a header you set replaces theirs. With `useSinchAuth: false`, this is where custom authentication goes ([init.md](init.md#disable-sdk-authentication)).
- They do **not** run on the OAuth token request.
- Of the `fetch` options, only `method`, `headers` and `body` are used. Since 1.6.0, any other option set by a plugin, such as `agent` or `redirect`, is **ignored** (up to 1.5.0 such options were passed to `fetch`, so older proxy recipes no longer work).

## Response plugins

A response plugin has `load(context)` returning `{ transform(result) }`, passed in `responsePlugins`. `context` holds the `node-fetch` `response`, `apiName`, `operationId`, `url` and `requestOptions`; `result` is the parsed body, and what `transform` returns is what the method resolves to.

They run only for **successful** product calls: the SDK's error check runs first and throws on a non-2xx status, and `sinch.http` does not run response plugins at all. Use them for metrics or response headers, not for error handling.

## Proxies and TLS

The SDK has no proxy option, and `node-fetch` 2 ignores `HTTPS_PROXY` and `HTTP_PROXY`. Because the SDK passes no agent, requests use Node's global agent, so replacing it is the remaining route. It is **process-wide**: every request that uses the default agent, Sinch or not, goes through it.

```javascript
import https from 'node:https';
import { HttpsProxyAgent } from 'https-proxy-agent';

https.globalAgent = new HttpsProxyAgent(process.env.HTTPS_PROXY);  // before the first SDK call
```

- Set it before the first call and keep proxy credentials in the environment or a secret manager, not in code.
- The OAuth token request goes through the same agent.
- For a private CA (TLS-inspecting proxy), prefer Node's `NODE_EXTRA_CA_CERTS` environment variable to turning off certificate checks.
- If the whole process cannot share one proxy, call the Sinch API through `sinch.http` from a separate process, or use direct HTTP for that integration.

## Testing without the network

- **Mock server:** point the client at it with hostname overrides (`numbersHostname`, `conversationHostname`, `authHostname`, ...). With `useSinchAuth: false` no token call is made, but `projectId` is still required for project-scoped APIs because it is part of the URL.
- **HTTP interception:** `node-fetch` 2 uses Node's `http`/`https` modules, so interceptors that patch them (for example `nock`) see SDK requests.
- **Plugins:** a request plugin can record each request's `hostname` and `body` for assertions.

These verify your code at the **mock-contract** level only; they prove nothing about the live API.
