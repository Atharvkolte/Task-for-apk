import { useAccount } from "./context/AuthContext.jsx";
import ConnectedApps from "./pages/Connections.jsx";
import AccountControls from "./pages/AccountControls.jsx";
import SyncPanel from "./sync/SyncPanel.jsx";
import { useEffect, useState } from "react";
import { SidebarBody } from "./components/layout/SidebarMode.jsx";
import TopBar from "./components/layout/TopBar.jsx";
import ChibiPet from "./components/ChibiPet.jsx";
import { characters, defaultCharacter } from "./chibi.config.js";
import useLocalStorage from "./hooks/useLocalStorage.js";
import TodoPage from "./pages/TodoPage.jsx";
import NotesPage from "./pages/NotesPage.jsx";
import CalendarPage from "./pages/CalendarPage.jsx";
import StreakPage from "./pages/StreakPage.jsx";
import useReminders from "./hooks/useReminders.js";
import { APP_ROUTES, primaryTab, RouteLink, useRouter } from "./router/Router.jsx";
import { useTasks } from "./context/TaskContext.jsx";
import { useHabits } from "./context/HabitContext.jsx";
import { DEFAULT_CUSTOM_COLORS, validCustomColors, customThemeStyles } from "./customTheme.js";

const THEME_STORAGE_KEY = "taskly-theme";
const THEMES = ["midnight", "lavender", "ocean", "forest", "sunset", "custom"];

const MOBILE_MEDIA_QUERY = "(max-width: 720px)";

function AccountPage({ tab, theme, setTheme, alerts }) {
  const { user, signOut, openLogin } = useAccount();
  return <main className="account-page">
    <RouteLink to="/app/tasks">← All tasks</RouteLink>
    {tab === "profile" ? <>
      <h1>Profile</h1>
      <h2>{user?.email || "Guest workspace"}</h2>
      <p>{user ? "Check sync status before switching devices." : "Your guest records are saved on this device."}</p>
      {user && <ConnectedApps />}
      <AccountControls key="profile" />
      <button onClick={user ? signOut : openLogin}>{user ? "Sign out" : "Sign in or create account"}</button>
      <RouteLink to="/app/settings">Settings</RouteLink>
    </> : <>
      <h1>Settings</h1>
      <label>Theme <select value={theme} onChange={e => setTheme(e.target.value)}>
        {THEMES.map(name => <option key={name}>{name}</option>)}
      </select></label>
      <button onClick={() => document.querySelector(".theme-toggle").click()}>Customize colors and companion</button>
      <AccountControls key="settings" settings />
      <section className="account-controls">
        <h2>Notifications on this device</h2>
        {!user && <label><input type="checkbox" checked={alerts.guestEnabled} onChange={event => alerts.setGuestEnabled(event.target.checked)} /> Guest reminders</label>}
        <p role="status">Permission is {alerts.state}.</p>
        {alerts.state === "denied" && <p>Allow notifications in {alerts.native ? "Android app settings" : "your browser’s site settings"} to receive alerts. Tasks remain saved.</p>}
        {alerts.state !== "granted" && alerts.state !== "unsupported" &&
          <button onClick={alerts.ask}>Allow notifications</button>}
        {alerts.failure && <p role="alert">{alerts.failure}</p>}
        <p>{alerts.native ? "Android may delay reminders during battery saving. Open Taskly to sync changes made on other devices." : "Keep Taskly open to receive reminders. Closed tabs and sleeping devices cannot check for due tasks."}</p>
      </section>
      <RouteLink to="/app/profile">Profile</RouteLink>
    </>}
  </main>;
}

export default function App() {
  const [activeTimer, setActiveTimer] = useState(null);
  useEffect(() => {
    if (!activeTimer) return;
    const interval = setInterval(() => {
      setActiveTimer(timer => timer && ({ ...timer, seconds: timer.seconds + 1 }));
    }, 1000);
    return () => clearInterval(interval);
  }, [activeTimer?.habitId]);
  const [characterId, chooseCharacter] = useLocalStorage("taskly-character", defaultCharacter);
  const chibi = characterId === null ? null :
    characters.find(character => character.id === characterId) ?? characters[0];
  const { tab } = useRouter();
  const { loading: tasksLoading, error: tasksError } = useTasks();
  const { loading: habitsLoading, error: habitsError } = useHabits();
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return THEMES.includes(saved) ? saved : "midnight";
    } catch { return "midnight"; }
  });
  const [customColors, setCustomColors] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("taskly-custom-colors"));
      return validCustomColors(saved) ? saved : DEFAULT_CUSTOM_COLORS;
    } catch { return DEFAULT_CUSTOM_COLORS; }
  });

  useEffect(() => {
    try { localStorage.setItem("taskly-custom-colors", JSON.stringify(customColors)); } catch { /* Storage may be unavailable. */ }
    const root = document.documentElement;
    if (theme !== "custom") return;
    const styles = customThemeStyles(customColors);
    Object.entries(styles).forEach(([key, value]) => {
      if (key === "colorScheme") root.style.colorScheme = value;
      else root.style.setProperty(key, value);
    });
    return () => Object.keys(styles).forEach(key => {
      if (key === "colorScheme") root.style.removeProperty("color-scheme");
      else root.style.removeProperty(key);
    });
  }, [theme, customColors]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem(THEME_STORAGE_KEY, theme); } catch { /* Storage can be unavailable in private mode. */ }
  }, [theme]);
  const [floating, setFloating] = useLocalStorage("taskly.sidebar.floating", false);
  const hasSidebar = ["todo", "calendar", "notes"].includes(primaryTab(tab));
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    !floating && (typeof window === "undefined" || window.matchMedia("(min-width: 721px)").matches)
  );
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia(MOBILE_MEDIA_QUERY).matches : false
  );
  const alerts = useReminders();

  useEffect(() => {
    if (isMobile || floating) setSidebarOpen(false);
  }, [tab, isMobile]);

  useEffect(() => {
    if (isMobile && sidebarOpen) document.querySelector(".sidebar button, .notes aside button")?.focus();
    function escape(event) {
      if (event.key === "Escape" && (isMobile || floating) && sidebarOpen && !document.querySelector('[class*="modal-backdrop"], .overlay')) {
        setSidebarOpen(false);
        document.querySelector('[aria-label="Toggle sidebar"]')?.focus();
      }
    }
    document.addEventListener("keydown", escape);
    window.tasklyBack = () => {
      if (document.querySelector(".theme-picker")) {
        document.querySelector(".theme-toggle").click();
      } else if (document.querySelector('.overlay, [class*="modal-backdrop"], .sidebar-backdrop, .note-shade, .cal-popover, .mobile-task-menu')) {
        document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      } else return false;
      return true;
    };
    return () => {
      delete window.tasklyBack;
      document.removeEventListener("keydown", escape);
    };
  }, [isMobile, sidebarOpen, floating]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia(MOBILE_MEDIA_QUERY);
    const updateMatch = () => {
      setIsMobile(mq.matches);
      setSidebarOpen(!mq.matches && !floating);
    };
    mq.addEventListener("change", updateMatch);
    return () => mq.removeEventListener("change", updateMatch);
  }, [floating]);

  if (tasksLoading || habitsLoading) {
    return <div>Loading your workspace...</div>;
  }

  const closeSidebarOnMobile = () => {
    if (isMobile) {
      setSidebarOpen(false);
    }
  };

  return (
    <div className="app" data-theme={theme}>
      {(tasksError || habitsError) && (
        <div role="alert" className="data-error-banner">
          {tasksError || habitsError}
        </div>
      )}
      <TopBar
        chibi={chibi}
        onSelectChibi={chooseCharacter}
        tab={tab}
        onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
        theme={theme}
        onThemeChange={setTheme}
        customColors={customColors}
        onCustomColorsChange={(colors) => { setCustomColors(colors); setTheme("custom"); }}
      />
      <SyncPanel />
      <nav className="mobile-primary-nav" aria-label="Primary sections">
        {APP_ROUTES.map((t) => (
          <RouteLink
            key={t.id}
            to={t.path}
            className={`mobile-primary-tab ${primaryTab(tab) === t.id ? "active" : ""}`}
            aria-current={primaryTab(tab) === t.id ? "page" : undefined}
          >
            {t.label}
          </RouteLink>
        ))}
      </nav>
      {chibi && <ChibiPet chibi={chibi} timerActive={Boolean(activeTimer)} />}
      <SidebarBody enabled={hasSidebar} floating={floating} mobile={isMobile}
        open={sidebarOpen} setOpen={setSidebarOpen} toggle={() => setFloating(value => !value)}>
        {primaryTab(tab) === "todo" ? (
          <TodoPage
            sidebarOpen={sidebarOpen}
            isMobile={isMobile}
            onCloseSidebar={() => setSidebarOpen(false)}
            onMobileNavigate={closeSidebarOnMobile}
          />
        ) : tab === "notes" ? (
          <NotesPage sidebarOpen={sidebarOpen} isMobile={isMobile} setSidebarOpen={setSidebarOpen} />
        ) : tab === "calendar" ? (
          <CalendarPage
            sidebarOpen={sidebarOpen}
            isMobile={isMobile}
            onCloseSidebar={() => setSidebarOpen(false)}
          />
        ) : tab === "profile" || tab === "settings" ? (
          <AccountPage alerts={alerts} tab={tab} theme={theme} setTheme={setTheme} />
        ) : (
          <StreakPage activeTimer={activeTimer} setActiveTimer={setActiveTimer} />
        )}
      </SidebarBody>

    </div>
  );
}
