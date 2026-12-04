> **Not a schema.** How list pagination works in the Node.js SDK. Confirm which methods paginate, and their filter parameters, in the [SDK reference](https://developers.sinch.com/sdk/sinch-sdk-node/latest/index.html).

# Node.js SDK — Pagination

Paginated methods return an `ApiListPromise<T>`: a promise of the **first page** that is also an **async iterator over every item**. It hides each API's paging scheme (page tokens for Numbers, Conversation and Provisioning, page numbers for SMS, Fax and Elastic SIP Trunking, `links.next` for Voice v2). Check a method's return type: `ApiListPromise<Item>` means it pages.

## API

| Use | Behavior |
|-----|----------|
| `await sinch.<...>.list(...)` | Resolves to a `PageResult<T>` for the first page. |
| `page.data` | Items of that page (an array, `[]` when empty). |
| `page.hasNextPage` | `true` while another page exists. |
| `page.nextPage()` | Fetches the next page and returns a **new** `ApiListPromise`; `page` itself is unchanged. Only call it when `hasNextPage` is `true`. |
| `for await (const item of sinch.<...>.list(...))` | Iterates every item across all pages, fetching each next page lazily. |

```javascript
// page by page
let page = await sinch.numbers.list({ regionCode: 'US', type: 'LOCAL', pageSize: 50 });
for (;;) {
  for (const number of page.data) { /* ... */ }
  if (!page.hasNextPage) break;
  page = await page.nextPage();
}

// or item by item
for await (const number of sinch.numbers.list({ regionCode: 'US', type: 'LOCAL' })) {
  /* ... */
}
```

## Rules

- Calling the method sends the first request right away, even before you `await` it; later pages are requested only as you advance. Always `await` or iterate the result, or its failure becomes an unhandled rejection.
- An `ApiListPromise` is single-use: once iterated, it stays at the end. Call the list method again to start over.
- The page-size parameter is named as in each API (`pageSize` for Numbers, `page_size` for SMS and Conversation, ...); it sets the size of each request. Confirm the name and its limits in the API docs.
- Each page is one HTTP call, with its own retries and rate limits ([init.md](init.md#retries-http-429)). Do not iterate unbounded collections on a request path; `break` out of `for await` once you have what you need.
- Errors from a later page are thrown from the `await page.nextPage()` or the `for await` loop, as for any call ([errors.md](errors.md)).
- `sinch.http` does not paginate: follow the API's own paging fields yourself ([http-client.md](http-client.md)).

## Not paginated

Only methods typed `ApiListPromise<...>` page. Some `list` methods return a plain promise of one response that you read directly: Conversation `app.list`, `webhooks.list`, `templatesV1.list`, `templatesV2.list` and `consents.listAuditRecords`, SMS `groups.listMembers` (an array of phone numbers), Numbers `availableRegions.list` and `searchForAvailableNumbers`. Paging is not limited to methods named `list` either: Conversation `conversation.listRecent` and `consents.listIdentities`, and Elastic SIP Trunking `calls.find`, return an `ApiListPromise`.
