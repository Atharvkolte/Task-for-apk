import { useCallback, useEffect, useRef, useState } from "react";
import { useAccount } from "../../context/AuthContext.jsx";

export function useSharedTimers(enabled) {
  const { user, timerRequest, services } = useAccount();
  const [rows, setRows] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const previous = useRef({});
  const pending = useRef(false);

  const refresh = useCallback(async () => {
    if (!user || !enabled || pending.current || document.hidden) return;
    const id = ++generation.current;
    try {
      const result = await timerRequest("");
      if (id !== generation.current) return;
      const received = Date.now();
      const next = Object.fromEntries(result.map(t => [t.habit_id, { ...t, received }]));
      const finished = result.some(t => t.state === "finished" &&
        previous.current[t.habit_id]?.version !== t.version);
      previous.current = next;
      setRows(next);
      setError("");
      if (finished) services.sync?.();
    } catch {
      if (id === generation.current) setError("Shared timers unavailable. Reconnect to refresh.");
    }
  }, [enabled, user?.id, timerRequest, services]);

  useEffect(() => {
    if (!enabled || !user) return;
    refresh();
    const poll = setInterval(refresh, 10000);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      generation.current++;
      clearInterval(poll);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [refresh]);

  async function change(timer, action) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    const id = ++generation.current;
    try {
      const updated = await timerRequest("/" + timer.habit_id, "POST", {
        action, version: timer.version,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      });
      if (id !== generation.current) return;
      previous.current = { ...previous.current, [updated.habit_id]: { ...updated, received: Date.now() } };
      setRows(previous.current);
      setError("");
      if (action === "finish") services.sync?.();
      return true;
    } catch (err) {
      if (id === generation.current) {
        setError(err.status === 409 ? "Timer changed on another device. Refresh before retrying." :
          "Could not confirm that change. Reconnect and refresh.");
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return { rows, change, busy, error, refresh, signedIn: Boolean(user) };
}

export function SharedTimer({ timer, controls, compact = false }) {
  const [, tick] = useState(0);
  const running = timer.state === "running";
  const active = running || timer.state === "paused";
  useEffect(() => {
    if (!running) return;
    const interval = setInterval(() => tick(n => n + 1), 500);
    return () => clearInterval(interval);
  }, [running]);
  const seconds = Math.floor((timer.elapsed_ms + (running ? Math.max(0, Date.now() - timer.received) : 0)) / 1000);
  const clock = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, "0")).join(":");
  const action = running ? "pause" : active ? "resume" : "start";
  if (compact) {
    const label = running ? "Pause" : active ? "Resume" : "Start";
    return <button type="button" className={`habit-timer-btn${running ? " running" : ""}`}
      disabled={controls.busy || !!controls.error}
      aria-label={label + " timer for " + timer.name}
      title={active ? label + " timer · Checkmark finishes and saves" : "Start stopwatch"}
      onClick={() => controls.change(timer, action)}>
      {running ? "⏸ " + clock : active ? "▶ " + clock : "▶ Start"}
    </button>;
  }
  return <div className="shared-timer" role="group" aria-label={timer.name + " shared timer"}>
    <span>{active ? clock : timer.state === "finished" ? "Saved " + clock : "Shared timer"}</span>
    {active && <progress aria-label="Session progress" max={Math.max(1, timer.target_seconds)} value={seconds} />}
    <button type="button" disabled={controls.busy || !!controls.error}
      onClick={() => controls.change(timer, action)}>{running ? "Pause" : active ? "Resume" : "Start"}</button>
    {active && <button type="button" disabled={controls.busy || !!controls.error}
      onClick={() => controls.change(timer, "finish")}>Finish</button>}
  </div>;
}
