import { useEffect, useState } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { useTasks } from "../context/TaskContext.jsx";
import { useAccount } from "../context/AuthContext.jsx";
import { deliverDue, reminderPlan } from "./reminderPlan.js";
import useLocalStorage from "./useLocalStorage.js";

const native = Capacitor.getPlatform() === "android";
const alarms = registerPlugin("TasklyReminders");
let pending = Promise.resolve();

function replace(items) {
  pending = pending.catch(() => {}).then(() => alarms.replace({ items }));
  return pending;
}

async function permission(ask) {
  if (native) return (await (ask ? alarms.allow() : alarms.permission())).state;
  if (!("Notification" in window)) return "unsupported";
  return ask ? Notification.requestPermission() : Notification.permission;
}

export default function useReminders() {
  const { tasks, loading, error, refresh } = useTasks();
  const { user } = useAccount();
  const [guestEnabled, setGuestEnabled] = useLocalStorage("taskly.guestAlerts", true);
  const [state, setState] = useState("checking");
  const [failure, setFailure] = useState("");
  const enabled = user ? user.reminders_enabled !== false : guestEnabled;
  const owner = user?.id || "guest";

  async function check(ask = false) {
    try { setState(await permission(ask)); }
    catch { setState("denied"); }
  }

  useEffect(() => {
    let zone = new Date().getTimezoneOffset();
    function resume() {
      if (document.hidden) return;
      check();
      const offset = new Date().getTimezoneOffset();
      if (zone !== offset) {
        zone = offset;
        refresh().catch(() => setFailure("Reopen the workspace to refresh local times."));
      }
    }
    resume();
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("focus", resume);
    const timer = setInterval(resume, 60000);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("focus", resume);
      if (native) replace([]).catch(() => {});
    };
  }, [refresh]);

  useEffect(() => {
    if (loading || error || state === "checking") return;
    const items = enabled ? reminderPlan(tasks, owner) : [];
    setFailure("");
    if (native) {
      replace(items).catch(() => setFailure("Could not update Android reminders. Reopen Taskly to retry."));
      return;
    }
    if (!enabled || state !== "granted") return;
    let active = true;
    async function deliver() {
      if (!active || Notification.permission !== "granted") return;
      await deliverDue(items, Date.now(), localStorage, async item => {
        if (!active) throw new Error("Workspace changed");
        const options = { body: item.title, tag: item.key, renotify: false };
        const registration = await navigator.serviceWorker?.getRegistration();
        if (!active) throw new Error("Workspace changed");
        if (registration?.active) await registration.showNotification("Task reminder", options);
        else new Notification("Task reminder", options);
      });
    }
    async function poll() {
      try {
        if (navigator.locks) await navigator.locks.request("taskly.notifications", deliver);
        else await deliver();
      } catch {
        if (active) setFailure("Notification failed. Check your browser permissions.");
      }
    }
    poll();
    const timer = setInterval(poll, 20000);
    return () => { active = false; clearInterval(timer); };
  }, [tasks, owner, loading, error, enabled, state]);

  return { native, state, failure, ask: () => check(true), guestEnabled, setGuestEnabled };
}
