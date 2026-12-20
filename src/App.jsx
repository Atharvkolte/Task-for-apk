import { useEffect, useState } from "react";
import TopBar from "./components/layout/TopBar.jsx";
import TodoPage from "./pages/TodoPage.jsx";
import CalendarPage from "./pages/CalendarPage.jsx";
import StreakPage from "./pages/StreakPage.jsx";
import useReminders from "./hooks/useReminders.js";
import { APP_ROUTES, RouteLink, useRouter } from "./router/Router.jsx";
import { useTasks } from "./context/TaskContext.jsx";
import { useHabits } from "./context/HabitContext.jsx";
import "./styles/launch-splash.css";

const THEME_STORAGE_KEY = "taskly-theme";
const THEMES = ["midnight", "lavender", "ocean", "forest", "sunset", "paper"];

const MOBILE_MEDIA_QUERY = "(max-width: 720px)";

export default function App() {
  const { tab, navigate } = useRouter();
  const { loading: tasksLoading, error: tasksError } = useTasks();
  const { loading: habitsLoading, error: habitsError } = useHabits();
  const [showLaunchSplash, setShowLaunchSplash] = useState(true);
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return THEMES.includes(saved) ? saved : "midnight";
    } catch { return "midnight"; }
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem(THEME_STORAGE_KEY, theme); } catch { /* Storage can be unavailable in private mode. */ }
  }, [theme]);
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(min-width: 721px)").matches : true
  );
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia(MOBILE_MEDIA_QUERY).matches : false
  );
  useReminders();

  useEffect(() => {
    // Avoid leaving the app behind a splash screen if autoplay is blocked or
    // the media file cannot be decoded on a device.
    const timeout = window.setTimeout(() => setShowLaunchSplash(false), 12000);
    return () => window.clearTimeout(timeout);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia(MOBILE_MEDIA_QUERY);
    const updateMatch = () => {
      setIsMobile(mq.matches);
      setSidebarOpen(!mq.matches);
    };
    updateMatch();
    mq.addEventListener("change", updateMatch);
    return () => mq.removeEventListener("change", updateMatch);
  }, []);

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
      {showLaunchSplash && (
        <div className="launch-splash" role="dialog" aria-label="Welcome to Taskly">
          <video
            className="launch-splash__video"
            src="/media/welcome-animation.mp4"
            autoPlay
            muted
            playsInline
            onEnded={() => setShowLaunchSplash(false)}
            onError={() => setShowLaunchSplash(false)}
            aria-hidden="true"
          />
          <div className="launch-splash__caption" aria-hidden="true">Taskly</div>
          <button className="launch-splash__skip" onClick={() => setShowLaunchSplash(false)}>
            Skip
          </button>
        </div>
      )}
      {(tasksError || habitsError) && (
        <div role="alert" className="data-error-banner">
          {tasksError || habitsError}
        </div>
      )}
      <TopBar
        tab={tab}
        onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
        theme={theme}
        onThemeChange={setTheme}
      />
      <nav className="mobile-primary-nav" aria-label="Primary sections">
        {APP_ROUTES.map((t) => (
          <RouteLink
            key={t.id}
            to={t.path}
            className={`mobile-primary-tab ${tab === t.id ? "active" : ""}`}
            aria-current={tab === t.id ? "page" : undefined}
          >
            {t.label}
          </RouteLink>
        ))}
      </nav>
      <div className="app-body">
        {tab === "todo" ? (
          <TodoPage
            sidebarOpen={sidebarOpen}
            isMobile={isMobile}
            onCloseSidebar={() => setSidebarOpen(false)}
            onMobileNavigate={closeSidebarOnMobile}
          />
        ) : tab === "calendar" ? (
          <CalendarPage
            sidebarOpen={sidebarOpen}
            isMobile={isMobile}
            onCloseSidebar={() => setSidebarOpen(false)}
          />
        ) : (
          <StreakPage />
        )}
      </div>

    </div>
  );
}
