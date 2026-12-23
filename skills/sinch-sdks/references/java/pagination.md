> **Not a schema.** How list pagination works in the Java SDK. Confirm which methods paginate, and their filter parameters, in the [SDK reference (Javadoc)](https://javadoc.io/doc/com.sinch.sdk/sinch-sdk-java/latest/index.html).

# Java SDK — Pagination

List operations return a `...ListResponse` (for example `ActiveNumbersListResponse`, `ListBatchesResponse`) that extends `ListResponse<T>` (`com.sinch.sdk.core.models.pagination`). It holds the **first page** and hides each API's paging scheme (page tokens for Numbers and Conversation, page numbers for SMS, `links.next` for Voice v2). Check a method's return type: a subclass of `ListResponse<Item>` means it pages.

## API

| Member | Behavior |
|--------|----------|
| `getContent()` | Items of **this** page (a `Collection`, empty when there are none). |
| `hasNextPage()` | `true` while another page exists. |
| `nextPage()` | Fetches the next page and returns a **new** response; this one is unchanged. Throws `NoSuchElementException` after the last page, so check `hasNextPage()` first. |
| `iterator()` | Iterator over every item, from this page on, fetching later pages lazily. |
| `stream()` | Sequential `Stream` over the same items. |

```java
import com.sinch.sdk.domains.numbers.models.v1.NumberType;
import com.sinch.sdk.domains.numbers.models.v1.request.ActiveNumbersListQueryParameters;
import com.sinch.sdk.domains.numbers.models.v1.response.ActiveNumbersListResponse;

ActiveNumbersListQueryParameters query = ActiveNumbersListQueryParameters.builder()
    .setRegionCode("US")
    .setType(NumberType.LOCAL)
    .setPageSize(50)
    .build();

// page by page
ActiveNumbersListResponse page = sinch.numbers().v1().list(query);
while (true) {
  page.getContent().forEach(number -> { /* ... */ });
  if (!page.hasNextPage()) break;
  page = page.nextPage();
}

// or item by item
sinch.numbers().v1().list(query).iterator().forEachRemaining(number -> { /* ... */ });
```

## Rules

- The list method sends the first request immediately; later pages are requested only as you advance.
- Each `nextPage()` call, and each `iterator()` or `stream()` that moves past the first page, sends **new** requests. Calling them twice on the same response fetches the same pages twice. Keep the iterator or the latest page instead of starting over.
- The iterator stops at the first empty page, even if the API reports more.
- The page-size setter is named as in each API (`setPageSize` for Numbers, SMS and Conversation, ...); it sets the size of each request. Confirm the name and its limits in the API docs.
- Each page is one HTTP call, with its own retries and rate limits ([init.md](init.md#retries-http-429)). Do not iterate unbounded collections on a request thread; `limit(...)` the stream or stop the loop once you have what you need.
- Errors from a later page are thrown from `nextPage()`, `hasNext()`/`next()` of the iterator, or the stream operation, as for any call ([errors.md](errors.md)).
- A `ListResponse` and its iterator are not thread-safe: use one per thread.
- `sinch.http()` does not paginate: follow the API's own paging fields yourself ([http-client.md](http-client.md)).

## Single-page lists

Some methods return a `ListResponse` whose `hasNextPage()` is always `false`, because the API returns everything at once: Numbers `searchForAvailableNumbers` and `regions().list`, Conversation `apps().list`, `eventDestinations().list` and the `templates().v2()` lists, Voice v1 `applications().listNumbers`. Read `getContent()` directly. SMS `groups().listMembers(groupId)` returns a plain `List<String>`, and Voice v2 `calls().logs().list(callId)` (2.6.0+) a `ListCallLogsResponse` that is not a `ListResponse`: read `getLogs()`. Paging is not limited to methods named `list` either: Conversation `conversations().listRecent`, `consents().listIdentities`, `contacts().listIdentityConflicts` and `messages().listLastMessagesByChannelIdentity` page too.
