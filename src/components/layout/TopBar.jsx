import { useEffect, useState } from "react";
import { MenuIcon } from "../common/Icons.jsx";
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

export default function TopBar({ tab, onToggleSidebar }) {
  const currentLabel = APP_ROUTES.find((t) => t.id === tab)?.label || "";
  const hasSidebar = tab === "todo" || tab === "calendar";
  const [ist, setIst] = useState(getISTParts);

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

      </div>
    </header>
  );
}
