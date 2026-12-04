> **Not a schema.** How list pagination works in the Python SDK. Confirm which methods paginate, and their filter parameters, in the [SDK reference](https://developers.sinch.com/sdk/sinch-sdk-python/latest).

# Python SDK — Pagination

List operations return a `Paginator` (`sinch.core.pagination.Paginator`) that hides the API's paging scheme. Check a method's return annotation: `Paginator[ResponseModel, ItemModel]` means it pages.

## API

| Member | Behavior |
|--------|----------|
| `content()` | Items of the **current** page (a list). |
| `iterator()` | Generator over every item across all pages; fetches the next page lazily. |
| `next_page()` | Fetches the next page, **mutates and returns the same paginator**, or returns `None` when there is none. |
| `has_next_page` | `True` while another page exists. |
| `result` | The raw response model of the current page (counts, tokens, links). |

```python
paginator = sinch_client.numbers.list(region_code="US", number_type="LOCAL", page_size=50)

# page by page
while paginator:
    for number in paginator.content():
        ...
    paginator = paginator.next_page()      # None after the last page

# or item by item
for number in sinch_client.numbers.list(region_code="US", number_type="LOCAL").iterator():
    ...
```

## Rules

- The first call fetches page one immediately; later pages are requested only as you advance.
- The paginator is **stateful**. `iterator()` and `next_page()` move it forward; after a full iteration it sits on the last page. Call `list(...)` again to restart, and do not share one paginator across threads.
- Passing the page-size parameter (`page_size` where the method has one) sets the size of each request.
- Each page is one HTTP call, subject to retries and rate limits ([init.md](init.md#retries-http-429)). Do not iterate unbounded collections on a request path.


## Not paginated

Only methods annotated `Paginator[...]` page. Methods that return a plain model (`get`, `create`, ...) or `None` do not, so check the annotation before calling `.iterator()`. Paging is not limited to methods named `list`: SMS `groups.list_members` returns a `Paginator` of member numbers.
