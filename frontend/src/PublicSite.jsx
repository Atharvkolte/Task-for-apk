import { useState } from "react";
import "./public.css";

export const pages = {
  "/": "Home", "/features": "Features", "/download": "Download",
  "/privacy": "Privacy", "/terms": "Terms"
};

const content = {
  "/features": [
    ["Plan the day", "Give tasks a due date, break them into subtasks and check Today for what’s next."],
    ["See the week", "Browse upcoming work or open the calendar to see tasks by date."],
    ["Build a routine", "Track habits, follow streaks and use a timer to stay focused."],
    ["Work offline", "Start as a guest on one device or sign in to sync changes when you reconnect."]
  ],
  "/download": [
    ["Web app", "Open Taskly in your browser. After the first online load, you can return to your workspace offline on the same browser."],
    ["Android", "The Android app is in development. A public download isn’t available yet."]
  ],
  "/privacy": [
    ["Guest data", "Tasks, lists, habits and preferences stay in this browser or app. Clearing storage or uninstalling can erase local records."],
    ["Account data", "Signing in sends your credentials to the authentication service. Synced records are stored on the server. Local copies and pending edits can remain on this device after sign-out."],
    ["Your choices", "Use guest mode for local work. Review the import prompt before copying guest records into an account. Device notifications may show reminders on the lock screen."]
  ],
  "/terms": [
    ["Using Taskly", "Use Taskly only for content you have permission to store. Keep your account credentials private."],
    ["Availability", "Features may change and sync can be delayed. Keep separate copies of important records and check pending edits before changing devices."]
  ]
};

function Preview() {
  const [done, setDone] = useState([true, false, false]);
  const count = done.filter(Boolean).length;
  return <section className="sample" aria-label="Interactive example">
    <svg viewBox="0 0 400 120" aria-hidden="true">
      <circle cx="275" cy="65" r="42" fill="#ffca76"/>
      <path d="M0 48 Q70 15 160 72 T400 32 V120 H0Z" fill="#b1a0ee"/>
      <path d="M0 100 Q110 40 220 85 T400 62 V120 H0Z" fill="#8064ce"/>
      <path d="M0 70 Q90 125 240 92 T400 99 V120 H0Z" fill="#463478"/>
      <path d="M80 35 q7 -3 12 5 q3 -8 12 -9 M120 23 q5 -2 9 4 q3 -6 9 -7" fill="none" stroke="#463478" strokeWidth="3"/>
    </svg>
    <div><strong>Today</strong><small aria-live="polite">{count} of 3 done</small></div>
    <progress value={count} max="3"/>
    {["Water the plants","Sketch a new idea","Take an evening walk"].map((task,i) =>
      <label key={task}><input type="checkbox" checked={done[i]} onChange={() => setDone(done.map((v,j) => i === j ? !v : v))}/><span>{task}</span></label>)}
  </section>;
}

export default function PublicSite({ path }) {
  const home = path === "/";
  return <div className="site">
    <header><a className="wordmark" href="/">Taskly</a>
      <nav>{["/features","/download"].map(url => <a key={url} href={url} aria-current={path === url ? "page" : undefined}>{pages[url]}</a>)}</nav>
      <a className="launch" href="/app/tasks">Open app ↗</a>
    </header>
    {home ? <main>
      <article><h1>Make room<br/>for <em>today.</em></h1>
        <p>Bring tasks, habits and reminders together in one simple daily plan.</p>
        <a className="launch" href="/app/tasks">Start planning →</a>
        <p><small>Try guest mode without an account.</small></p>
      </article>
      <Preview/>
    </main> : <article className="info"><h1>{pages[path]}</h1>
      {content[path].map(([heading,body]) => <section key={heading}><h2>{heading}</h2><p>{body}</p></section>)}
      <a className="launch" href="/app/tasks">Open Taskly →</a>
    </article>}
    <footer><span>Taskly</span><a href="/privacy">Privacy</a><a href="/terms">Terms</a></footer>
  </div>;
}
