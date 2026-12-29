import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const script = readFileSync(new URL("../../backend/app/timer.html", import.meta.url), "utf8")
  .split("<script>")[1].split("</script>")[0];

for (const legacy of [true, false]) {
  test(`timer initializes MCP Apps with legacy bridge present = ${legacy}`, async () => {
    const events = {}, elements = {}, messages = [];
    const parent = { postMessage: m => messages.push(m) };
    const window = {
      openai: legacy ? { callTool: () => assert.fail("unexpected legacy call") } : undefined,
      addEventListener: (k, fn) => { events[k] = fn; },
    };
    const document = {
      documentElement: { scrollHeight: 250 },
      getElementById: key => elements[key] ??= {},
      addEventListener() {}, querySelectorAll: () => [],
    };
    vm.runInNewContext(script, { window, document, parent, setInterval() {}, setTimeout, clearTimeout });
    const deliver = data => events.message({source:parent, data:{jsonrpc:"2.0", ...data}});
    assert.equal(messages[0].method, "ui/initialize");
    deliver({id:messages[0].id, result:{}});
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(messages[1].method, "ui/notifications/initialized");
    const timer = { habit_id:"demo", state:"running", elapsed_ms:5000, version:1, target_seconds:3600 };
    deliver({method:"ui/notifications/tool-result",params:{structuredContent:timer}});
    assert.equal(elements.primary.textContent,"Pause");
    assert.equal(elements.finish.hidden,false);
    const click=elements.primary.onclick();
    const request=messages.at(-1);
    assert.equal(request.method,"tools/call");
    assert.equal(request.params.arguments.command.action,"pause");
    deliver({id:request.id,result:{structuredContent:{...timer,state:"paused",version:2}}});
    await click;
    assert.equal(elements.primary.textContent,"Resume");
  });
}
