import { Capacitor, registerPlugin } from "@capacitor/core";

const native = Capacitor.getPlatform() === "android";
const vault = registerPlugin("SessionVault");
const androidBase = native && import.meta.env.VITE_ANDROID_API_BASE_URL;
const base = (androidBase || import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(/\/+$/, "");
export const cloudTest = import.meta.env.VITE_TEST_WORKSPACE === "true";

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

let session = null;
let refreshing = null;

async function request(path, { method = "GET", body, token, headers = {}, cookies = false } = {}) {
  if (native && !base.startsWith("https://")) {
    throw new ApiError(0, "This Android build needs an HTTPS Taskly server. Guest mode works offline.");
  }
  const response = await fetch(base + path, {
    method,
    credentials: cookies && !native ? "include" : "omit",
    signal: AbortSignal.timeout(20000),
    headers: {
      ...(body && { "Content-Type": "application/json" }),
      ...(token && { Authorization: "Bearer " + token }),
      ...headers,
    },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) {
    const messages = {
      400: "The request could not be completed.",
      503: "This service is not configured or is temporarily unavailable.",
      401: "Your session expired. Sign in again.",
      403: "This server does not allow this request.",
      409: "This record already exists.",
      422: "Check your details and try again.",
      429: "Too many attempts. Please wait a minute.",
    };
    throw new ApiError(response.status, messages[response.status] || "The server is unavailable. Try again.");
  }
  if (response.status !== 204) return response.json();
}

// A rotating cookie is shared by browser tabs, so serialize requests across tabs.
function locked(operation) {
  return navigator.locks ? navigator.locks.request("taskly.session", operation) : operation();
}

async function authenticate(action, credentials, expectedId) {
  const renew = action === "refresh" || action === "logout";
  let body = credentials;
  if (native && renew) {
    const { token } = await vault.read();
    if (!token) throw new ApiError(401, "Sign in again to continue.");
    body = { refresh_token: token };
  }
  const result = await request("/auth/" + action, {
    method: "POST", body, cookies: true,
    headers: { "X-Taskly-Client": native ? "android" : "web" },
  });
  if (action === "logout") return;
  if (native) await vault.save({ token: result.refresh_token });
  if (expectedId && expectedId !== result.user.id) {
    throw new ApiError(401, "The active account changed. Sign in again.");
  }
  session = { owner: result.user.id, token: result.access_token };
  return result.user;
}

export const authApi = {
  emailAction: (action, body) => request("/auth/" + action, {
    method: "POST", body, headers: { "X-Taskly-Client": native ? "android" : "web" },
  }),
  register: data => locked(() => authenticate("register", data)),
  login: data => locked(() => authenticate("login", data)),
  refresh(owner) {
    if (!refreshing) {
      refreshing = locked(() => authenticate("refresh", null, owner))
        .finally(() => { refreshing = null; });
    }
    return refreshing;
  },
  forget() { session = null; },
  logout() {
    return locked(async () => {
      try { await authenticate("logout"); }
      finally {
        session = null;
        if (native) await vault.clear();
      }
    });
  },
  me: () => request("/users/me", { token: session?.token }),
};

export function testClient(owner, expire) {
  if (!cloudTest) throw new Error("Test workspace is disabled");
  return accountClient(owner, expire, true);
}

export function accountClient(owner, expire, testing = false) {
  return async (path, method = "GET", body, key) => {
    const headers = testing ? { "X-Taskly-Test": "1" } : {};
    if (method === "POST") headers["Idempotency-Key"] = key || crypto.randomUUID();
    const send = () => {
      if (session?.owner !== owner) throw new Error("Account changed");
      return request(path, { method, body, headers, token: session.token });
    };
    try { return await send(); }
    catch (error) {
      if (error.status !== 401) throw error;
      try {
        await authApi.refresh(owner);
        return await send();
      } catch (retry) {
        if (retry.status === 401) expire();
        throw retry;
      }
    }
  };
}
