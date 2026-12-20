import { useEffect, useState } from "react";
import { MenuIcon, PaletteIcon } from "../common/Icons.jsx";
import { APP_ROUTES, RouteLink } from "../../router/Router.jsx";
import "./TopBar.css";

function getISTParts() {
  const now = new Date();
  const timeParts = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).formatToParts(now);

  const dateStr = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "2-digit",
    month: "short",
  }).format(now);

  const get = (type) => timeParts.find((p) => p.type === type)?.value || "";

  return {
    hours: get("hour"),
    minutes: get("minute"),
    seconds: get("second"),
    dayPeriod: get("dayPeriod").toUpperCase(),
    dateStr,
  };
}

const THEMES = [
  { id: "midnight", name: "Midnight", colors: ["#171922", "#242735", "#a78bfa"] },
  { id: "lavender", name: "Lavender", colors: ["#201b2b", "#30283e", "#c4a7ff"] },
  { id: "ocean", name: "Ocean", colors: ["#101f2b", "#1d3040", "#55c4d8"] },
  { id: "forest", name: "Forest", colors: ["#17221d", "#26352c", "#83c99b"] },
  { id: "sunset", name: "Sunset", colors: ["#28201e", "#3a2c29", "#ff9b75"] },
  { id: "paper", name: "Paper", colors: ["#f3f0e9", "#fffdf8", "#7764cb"] },
];

export default function TopBar({ tab, onToggleSidebar, theme, onThemeChange }) {
  const currentLabel = APP_ROUTES.find((t) => t.id === tab)?.label || "";
  const hasSidebar = tab === "todo" || tab === "calendar";
  const [ist, setIst] = useState(getISTParts);
  const [themePickerOpen, setThemePickerOpen] = useState(false);

  useEffect(() => {
    const interval = setInterval(() => {
      setIst(getISTParts());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <header className="topbar">
      <div className="topbar-left">
        {hasSidebar && (
          <button
            className="icon-btn"
            onClick={onToggleSidebar}
            aria-label="Toggle sidebar"
          >
            <MenuIcon />
          </button>
        )}
        <span className="section-title">{currentLabel}</span>
      </div>

      <nav className="tabs" aria-label="Main navigation">
        {APP_ROUTES.map((t) => (
          <RouteLink
            key={t.id}
            to={t.path}
            className={`tab ${tab === t.id ? "active" : ""}`}
            aria-current={tab === t.id ? "page" : undefined}
          >
            {t.label}
          </RouteLink>
        ))}
      </nav>

      <div className="topbar-right">
        <div className="ist-clock" title="Indian Standard Time (Asia/Kolkata)">
          <span className="ist-dot" aria-hidden="true" />
          <span className="ist-date">{ist.dateStr}</span>
          <span className="ist-divider" aria-hidden="true" />
          <span className="ist-time">
            <span>{ist.hours}</span>
            <span className="ist-colon">:</span>
            <span>{ist.minutes}</span>
            <span className="ist-colon">:</span>
            <span key={ist.seconds} className="ist-sec">
              {ist.seconds}
            </span>
            <span className="ist-ampm">{ist.dayPeriod}</span>
          </span>
          <span className="ist-badge">IST</span>
        </div>
        <div className="theme-control">
          <button className={`icon-btn theme-toggle ${themePickerOpen ? "set" : ""}`} type="button"
            aria-label="Choose appearance" aria-expanded={themePickerOpen} aria-controls="theme-picker"
            onClick={() => setThemePickerOpen((open) => !open)}>
            <PaletteIcon />
          </button>
          {themePickerOpen && <section className="theme-picker" id="theme-picker" aria-label="Choose a theme">
            <div className="theme-picker-heading"><div><strong>Your vibe</strong><span>Pick a color mood</span></div><span aria-hidden="true">✦</span></div>
            <div className="theme-options">{THEMES.map((option) => <button key={option.id} type="button"
              className={`theme-option ${theme === option.id ? "selected" : ""}`} onClick={() => onThemeChange(option.id)}
              aria-pressed={theme === option.id}>
              <span className="theme-swatch" style={{ "--swatch-bg": option.colors[0], "--swatch-surface": option.colors[1], "--swatch-accent": option.colors[2] }} aria-hidden="true"><i/><i/><i/></span>
              <span>{option.name}</span>{theme === option.id && <span className="theme-check" aria-hidden="true">✓</span>}
            </button>)}</div>
            <p className="theme-picker-note">Your choice stays with you ✨</p>
          </section>}
        </div>
      </div>
    </header>
  );
}
