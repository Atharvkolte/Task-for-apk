import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

test("Android client rotates the vault token and never sends browser cookies", async t => {
  let stored;
  const calls = [];
  const vault = {
    save: async ({ token }) => { stored = token; },
    read: async () => ({ token: stored }),
    clear: async () => { stored = undefined; },
  };
  globalThis.testVault = vault;
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; delete globalThis.testVault; });
  const vite = await createServer({
    configFile: false,
    ssr: { noExternal: ["@capacitor/core"] },
    server: { middlewareMode: true, hmr: false },
    optimizeDeps: { noDiscovery: true },
    define: { "import.meta.env.VITE_API_BASE_URL": JSON.stringify("https://api.example.org/api/v1") },
    plugins: [{
      name: "test-native",
      enforce: "pre",
      resolveId(id) { if (id === "@capacitor/core") return "\0test-native"; },
      load(id) {
        if (id === "\0test-native") return `
          export const Capacitor = { getPlatform: () => "android" };
          export const registerPlugin = name => name === "SessionVault" && globalThis.testVault;
        `;
      },
    }],
  });
  t.after(() => vite.close());
  globalThis.fetch = async (url, opts) => {
    assert.equal(opts.credentials, "omit");
    assert.equal(opts.headers["X-Taskly-Client"], "android");
    const action = url.split("/").pop();
    calls.push(action);
    if (action !== "login") assert.equal(JSON.parse(opts.body).refresh_token, stored);
    if (action === "logout") return new Response(null, { status: 204 });
    return Response.json({ user: { id: "account" }, access_token: "short", refresh_token: action });
  };
  const { authApi } = await vite.ssrLoadModule("/src/api/client.js");
  await authApi.login({ email: "test@example.org", password: "sample password" });
  assert.equal(stored, "login");
  await Promise.all([authApi.refresh("account"), authApi.refresh("account")]);
  assert.equal(stored, "refresh");
  await authApi.logout();
  assert.equal(stored, undefined);
  assert.deepEqual(calls, ["login", "refresh", "logout"]);
});
