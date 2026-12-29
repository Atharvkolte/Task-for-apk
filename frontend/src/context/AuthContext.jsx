import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { accountClient, authApi, cloudTest } from "../api/client.js";
import { guestServices } from "../api/api.js";
import { syncEngine } from "../sync/engine.js";
import { testWorkspace } from "../api/testWorkspace.js";
import AuthPage from "../pages/AuthPage.jsx";

const Account = createContext(null);
export const useAccount = () => useContext(Account);
const marker = "taskly.workspace";

function initialScreen() {
  try {
    const last = localStorage.getItem(marker);
    if (last?.startsWith("account:")) return "restore";
    if (last) return last === "guest" ? "guest" : "login";
    // Existing installs go straight back to their original offline workspace.
    return ["taskly-theme", "taskly.tasks", "taskly.lists", "taskly.habits", "taskly.entries", "taskly.pages"]
      .some(key => localStorage.getItem(key) !== null) ? "guest" : "login";
  } catch { return "login"; }
}

function remember(value) {
  try { localStorage.setItem(marker, value); } catch { /* Session-only mode */ }
}

export function AuthProvider({ children }) {
  const [screen, setScreen] = useState(initialScreen);
  const [user, setUser] = useState(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const leave = useCallback((message = "", next = "login") => {
    authApi.forget();
    setUser(null);
    setNotice(message);
    setScreen(next);
  }, []);

  const expire = useCallback(() => {
    leave("Your session expired. Sign in again to reopen your saved workspace.");
  }, [leave]);

  function enter(account) {
    remember("account:" + account.id);
    setUser(account);
    setScreen("account");
    setNotice("");
  }

  useEffect(() => {
    if (screen !== "restore") return;
    let active = true;
    const owner = localStorage.getItem(marker)?.slice(8);
    authApi.refresh(owner).then(account => {
      if (active) enter(account);
    }).catch(error => {
      if (!active) return;
      if (error.status === 401) expire();
      else {
        setNotice("Could not reconnect. Your records are still on this device.");
        setScreen("retry");
      }
    });
    return () => { active = false; };
  }, [screen, expire]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const check = async () => {
      if (document.hidden) return;
      try {
        const refreshed = await authApi.refresh(user.id);
        if (active) {
          setUser(current => current?.id === refreshed.id ? refreshed : current);
          setNotice("");
        }
      } catch (error) {
        if (!active) return;
        if (error.status === 401) expire();
        else setNotice("Offline. Reconnect to renew your session.");
      }
    };
    const timer = setInterval(check, 8 * 60 * 1000);
    const switched = event => {
      if (event.key === marker && event.newValue !== "account:" + user.id) {
        leave("Your account changed in another tab. Please sign in again.");
      }
    };
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("storage", switched);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("storage", switched);
    };
  }, [user?.id, expire, leave]);

  async function submit(action, credentials) {
    setBusy(true);
    setNotice("");
    try { enter(await authApi[action](credentials)); }
    catch (error) {
      const messages = {
        401: "Email or password is incorrect.",
        409: "An account already uses this email. Try signing in.",
        422: "Enter a valid email and a password of 15 to 128 characters.",
      };
      setNotice(messages[error.status] || (error.status !== undefined ? error.message :
        "Could not reach Taskly. Check your connection or continue as a guest."));
    } finally { setBusy(false); }
  }

  async function signOut() {
    remember("login");
    setScreen("logout");
    try { await authApi.logout(); leave(); }
    catch (error) {
      leave(error.status === 401 ? "" : "Signed out locally. The server could not confirm sign-out.");
    }
  }

  const services = useMemo(() => {
    if (!user) return guestServices;
    return cloudTest ? testWorkspace(user.id, expire) : syncEngine(user.id, expire);
  }, [user?.id, expire]);

  const timerRequest = useCallback((path, method, body) =>
    accountClient(user.id, expire)("/timers" + path, method, body), [user?.id, expire]);
  const connections = useCallback((path, method, body) =>
    accountClient(user.id, expire)("/connections" + path, method, body), [user?.id, expire]);

  async function manage(path, method, body) {
    const result = await accountClient(user.id, expire)("/users/me" + path, method, body);
    if (method === "PATCH") setUser(current => current?.id === result.id ? result : current);
    if (method === "DELETE" || path === "/revoke") {
      remember("login");
      try { await authApi.logout(); } catch { /* Server already revoked this session. */ }
      leave(method === "DELETE" ? "Account deleted." : "Signed out on all devices.");
    }
    return result;
  }

  useEffect(() => services.start?.(), [services]);

  if (screen === "restore" || screen === "logout") {
    return <main className="auth-shell" role="status">{screen === "restore" ? "Opening your workspace…" : "Signing out…"}</main>;
  }
  if (screen === "login" || screen === "retry") {
    return <AuthPage busy={busy} notice={notice} clear={() => setNotice("")}
      submit={submit} retry={screen === "retry" ? () => setScreen("restore") : null}
      guest={() => { remember("guest"); leave("", "guest"); }} />;
  }
  return <Account.Provider key={user?.id || "guest"} value={{
    user, services, signOut, manage, connections, timerRequest, notice, cloudTest: Boolean(user && cloudTest),
    openLogin: () => leave(),
  }}>{children}</Account.Provider>;
}
