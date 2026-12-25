import { useEffect, useState } from "react";
import TopBar from "./components/layout/TopBar.jsx";
import ChibiPet from "./components/ChibiPet.jsx";
import { characters, defaultCharacter } from "./chibi.config.js";
import useLocalStorage from "./hooks/useLocalStorage.js";
import TodoPage from "./pages/TodoPage.jsx";
import CalendarPage from "./pages/CalendarPage.jsx";
import StreakPage from "./pages/StreakPage.jsx";
import useReminders from "./hooks/useReminders.js";
import { APP_ROUTES, RouteLink, useRouter } from "./router/Router.jsx";
import { useTasks } from "./context/TaskContext.jsx";
import { useHabits } from "./context/HabitContext.jsx";
import { DEFAULT_CUSTOM_COLORS, validCustomColors, customThemeStyles } from "./customTheme.js";

const THEME_STORAGE_KEY = "taskly-theme";
const THEMES = ["midnight", "lavender", "ocean", "forest", "sunset", "custom"];

const MOBILE_MEDIA_QUERY = "(max-width: 720px)";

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
  const { tab, navigate } = useRouter();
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
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(min-width: 721px)").matches : true
  );
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia(MOBILE_MEDIA_QUERY).matches : false
  );
  useReminders();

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
      {chibi && <ChibiPet chibi={chibi} timerActive={Boolean(activeTimer)} />}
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
          <StreakPage activeTimer={activeTimer} setActiveTimer={setActiveTimer} />
        )}
      </div>

    </div>
  );
}
