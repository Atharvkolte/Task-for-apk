import WorkspaceSearch from "../notes/WorkspaceSearch.jsx";
import { useAccount } from "../../context/AuthContext.jsx";
import { useEffect, useRef, useState } from "react";
import { MenuIcon, PaletteIcon, UserIcon } from "../common/Icons.jsx";
import { APP_ROUTES, ALL_ROUTES, primaryTab, RouteLink } from "../../router/Router.jsx";
import "./TopBar.css";
import { characters } from "../../chibi.config.js";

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
];

export default function TopBar({ tab, onToggleSidebar, theme, onThemeChange, customColors, onCustomColorsChange, chibi, onSelectChibi }) {
  const currentLabel = ALL_ROUTES.find((t) => t.id === tab)?.label || "";
  const hasSidebar = primaryTab(tab) === "todo" || tab === "calendar" || tab === "notes";
  const [ist, setIst] = useState(getISTParts);
  const [themePickerOpen, setThemePickerOpen] = useState(false);
  const profile = useRef(null);
  const { user, signOut, openLogin, cloudTest, notice } = useAccount();

  useEffect(() => {
    if (!themePickerOpen) return;
    function closeOutside(event) {
      if (!profile.current.contains(event.target)) setThemePickerOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [themePickerOpen]);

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
            className={`tab ${primaryTab(tab) === t.id ? "active" : ""}`}
            aria-current={primaryTab(tab) === t.id ? "page" : undefined}
          >
            {t.label}
          </RouteLink>
        ))}
      </nav>

      <div className="topbar-right">
        <WorkspaceSearch />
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
        <div className="theme-control" ref={profile}
          onKeyDown={event => {
            if (event.key === "Escape") {
              setThemePickerOpen(false);
              profile.current.querySelector("button").focus();
            }
          }}>
          <button className={`icon-btn theme-toggle ${themePickerOpen ? "set" : ""}`} type="button"
            aria-label="User settings" aria-expanded={themePickerOpen} aria-controls="theme-picker"
            onClick={() => setThemePickerOpen((open) => !open)}>
            <UserIcon />
          </button>
          {themePickerOpen && <section className="theme-picker" id="theme-picker" aria-label="User settings">
            <div className="account-section">
              <nav className="account-links">
                {ALL_ROUTES.filter(r => ["profile","settings"].includes(r.id)).map(r =>
                  <RouteLink key={r.id} to={r.path} onClick={() => setThemePickerOpen(false)}>{r.label}</RouteLink>)}
              </nav>
              <strong>{user ? user.email : "Guest workspace"}</strong>
              <small>{cloudTest ? "Test server" : user ? "Offline-first workspace" : "Saved on this device"}</small>
              {notice && <small role="status">{notice}</small>}
              <button type="button" onClick={user ? signOut : openLogin}>{user ? "Sign out" : "Sign in or create account"}</button>
            </div>
            <div className="theme-picker-heading"><strong>Color palette</strong><PaletteIcon /></div>
            <div className="theme-options">{THEMES.map((option) => <button key={option.id} type="button"
              className={`theme-option ${theme === option.id ? "selected" : ""}`} onClick={() => onThemeChange(option.id)}
              aria-pressed={theme === option.id}>
              <span className="theme-swatch" style={{ "--swatch-bg": option.colors[0], "--swatch-surface": option.colors[1], "--swatch-accent": option.colors[2] }} aria-hidden="true"><i/><i/><i/></span>
              <span>{option.name}</span>{theme === option.id && <span className="theme-check" aria-hidden="true">✓</span>}
            </button>)}
              <button type="button" className={`theme-option ${theme === "custom" ? "selected" : ""}`}
                aria-pressed={theme === "custom"} onClick={() => onThemeChange("custom")}>
                <span className="theme-swatch" style={{ "--swatch-bg": customColors.background, "--swatch-surface": customColors.background, "--swatch-accent": customColors.accent }} aria-hidden="true"><i/><i/><i/></span>
                <span>Custom</span>
              </button>
            </div>
            {theme === "custom" && <div className="custom-palette" role="group" aria-label="Customize palette">
              {[["background", "Background"], ["accent", "Accent"]].map(([key, label]) => (
                <label key={key}>
                  <span>{label}</span>
                  <input type="color" value={customColors[key]}
                    onChange={event => onCustomColorsChange({ ...customColors, [key]: event.target.value })} />
                  <small>{customColors[key]}</small>
                </label>
              ))}
            </div>}
            <div className="chibi-options" role="group" aria-label="Chibi">
              <strong>Chibi</strong>
              <div className="theme-options">
                {characters.map(character => (
                  <button type="button" key={character.id}
                    className={`theme-option ${chibi === character ? "selected" : ""}`}
                    aria-pressed={chibi === character}
                    onClick={() => onSelectChibi(character.id)}>
                    <img src={character.happy} alt="" />
                    {character.name}
                  </button>
                ))}
              </div>
              <button type="button" className="chibi-switch-row" role="switch"
                aria-checked={Boolean(chibi)}
                onClick={() => onSelectChibi(chibi ? null : characters[0]?.id ?? null)}>
                <span><strong>Show chibi</strong><small>Display your companion</small></span>
                <span className="chibi-switch" aria-hidden="true"><i /></span>
              </button>
            </div>
          </section>}
        </div>
      </div>
    </header>
  );
}
