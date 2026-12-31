import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const script = readFileSync(new URL("../../backend/app/timer.html", import.meta.url), "utf8")
  .split('<script type="module">')[1].split("</script>")[0]
  .replace("/* TASKLY_BRIDGE */", () => readFileSync(new URL("../../backend/app/timer-bridge.js", import.meta.url), "utf8"));

for (const legacy of [true, false]) {
  test(`timer initializes MCP Apps with legacy bridge present = ${legacy}`, async () => {
    const events = {}, elements = {}, messages = [];
    const parent = { postMessage: m => messages.push(m) };
    const window = {
      parent, location:{origin:"https://test.invalid"},removeEventListener(){},
      openai: legacy ? { callTool: () => assert.fail("unexpected legacy call") } : undefined,
      addEventListener: (k, fn) => { events[k] = fn; },
    };
    const document = {
      documentElement: { scrollHeight: 250 },
      getElementById: key => elements[key] ??= {},
      addEventListener() {}, querySelectorAll: () => [],
    };
    vm.runInNewContext(script, { window, document, parent, console, URL, AbortController, TextEncoder, TextDecoder, crypto, setInterval() {}, setTimeout, clearTimeout, ResizeObserver:class {observe(){}},requestAnimationFrame(){} });
    const deliver = data => events.message({source:parent, origin:"https://chatgpt.com", data:{jsonrpc:"2.0", ...data}});
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(messages[0].method, "ui/initialize");
    deliver({id:messages[0].id, result:{protocolVersion:messages[0].params.protocolVersion,hostInfo:{name:"Test",version:"1"},hostCapabilities:{},hostContext:{}}});
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(messages[1].method, "ui/notifications/initialized");
    const timer = { habit_id:"demo", state:"running", elapsed_ms:5000, version:1, target_seconds:3600 };
    deliver({method:"ui/notifications/tool-result",params:{content:[],structuredContent:timer}});
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(elements.primary.textContent,"Pause");
    assert.equal(elements.finish.hidden,false);
    const click=elements.primary.onclick();
    await new Promise(resolve => setImmediate(resolve));
    const request=messages.at(-1);
    assert.equal(request.method,"tools/call");
    assert.equal(request.params.arguments.command.action,"pause");
    deliver({id:request.id,result:{content:[],structuredContent:{...timer,state:"paused",version:2}}});
    await click;
    assert.equal(elements.primary.textContent,"Resume");
  });
}
