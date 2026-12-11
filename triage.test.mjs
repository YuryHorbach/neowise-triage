import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { server } from "./server.mjs";

let url;
before(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = `http://127.0.0.1:${server.address().port}/api/triage`;
});
after(() => new Promise(resolve => server.close(resolve)));

async function post(body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
  return { status: response.status, data: await response.json() };
}

test("invalid input returns 400", async () => {
  for (const body of ["", "{", "null", "{}", '{"text":42}', '{"text":""}', '{"text":"  "}']) {
    assert.deepEqual(await post(body), { status: 400, data: { status: "invalid_input" } }, body);
  }
});

test("valid model output returns the topic and draft", async () => {
  for (const [text, topic] of [["Доставка", "delivery"], ["Цена", "pricing"], ["Вопрос", "other"]]) {
    const { status, data } = await post(JSON.stringify({ text }));
    assert.equal(status, 200);
    assert.equal(data.status, "ready");
    assert.equal(data.topic, topic);
    assert.ok(data.draft.trim());
  }
});

for (const marker of ["timeout", "error", "bad-json", "bad-topic", "empty-draft"]) {
  test(`[${marker}] sends the request to manual review`, async () => {
    const start = performance.now();
    const result = await post(JSON.stringify({ text: `[${marker}]` }));
    assert.deepEqual(result, { status: 200, data: { status: "manual_review", topic: null, draft: null } });
    // Allow for HTTP and scheduling overhead, while catching the full 1200 ms mock delay.
    if (marker === "timeout") assert.ok(performance.now() - start < 900);
  });
}
