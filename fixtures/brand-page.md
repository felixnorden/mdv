# Writing a reader

The page is a reader. Chrome steps back, the document keeps one measure, and
every control answers one question.

## The pipeline

Three parts, one socket. The editor writes the buffer, the server renders it
into blocks, and the page patches only the blocks that changed.

```ts
const changed = blocks.filter((block) => block.hash !== previous.get(block.id));
await page.patch(changed);
```

That is one comparison per block, so an edit costs time in the size of the edit
rather than in the size of the document.

| Part    | Owns                    | Runs in |
| ------- | ----------------------- | ------- |
| Adapter | The buffer, the cursor  | Editor  |
| Server  | Block render, the hash  | Bun     |
| Page    | Paint, scroll placement | Browser |

Inline math survives the round trip: the cost is $O(k)$ for $k$ changed blocks,
not $O(n)$ for $n$ lines.
