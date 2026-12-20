# Graph Report - to do application  (2026-12-20)

## Corpus Check
- Corpus is ~20,333 words - fits in a single context window. You may not need a graph.

## Summary
- 235 nodes · 757 edges · 18 communities (7 shown, 11 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 3 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Calendar & Task Creation
- UI Components & Task State
- App Dependencies & Scripts
- Habits & Streaks
- Data & Persistence Layer
- App Shell & Routing
- Android Test Stubs
- Date Picker Popover
- Android Main Activity
- HTML Entry / Branding

## God Nodes (most connected - your core abstractions)
1. `CalendarPage()` - 33 edges
2. `react` - 27 edges
3. `useTasks()` - 27 edges
4. `todayISO()` - 24 edges
5. `StreakPage()` - 22 edges
6. `CreateTaskPanel()` - 19 edges
7. `HabitGridCard()` - 18 edges
8. `iso()` - 18 edges
9. `CalendarTaskModal()` - 16 edges
10. `Svg()` - 15 edges

## Surprising Connections (you probably didn't know these)
- `App()` --calls--> `useHabits()`  [EXTRACTED]
  src/App.jsx → src/context/HabitContext.jsx
- `App()` --calls--> `useTasks()`  [EXTRACTED]
  src/App.jsx → src/context/TaskContext.jsx
- `App()` --calls--> `CalendarPage()`  [EXTRACTED]
  src/App.jsx → src/pages/CalendarPage.jsx
- `App()` --calls--> `StreakPage()`  [EXTRACTED]
  src/App.jsx → src/pages/StreakPage.jsx
- `App()` --calls--> `TodoPage()`  [EXTRACTED]
  src/App.jsx → src/pages/TodoPage.jsx

## Import Cycles
- None detected.

## Communities (18 total, 11 thin omitted)

### Community 0 - "Calendar & Task Creation"
Cohesion: 0.17
Nodes (38): CalendarTaskModal(), DURATION_PRESETS, computeTimedEventLayout(), formatDurationLabel(), formatHourLabel(), formatMinutesToDateTimeISO(), formatMinutesToLabel(), formatScheduleDayHeading() (+30 more)

### Community 1 - "UI Components & Task State"
Cohesion: 0.19
Nodes (24): react, CalendarSidebar(), WEEKDAY_MINI, ConfirmDialog(), AlertIcon(), BellIcon(), CheckCircleIcon(), CheckIcon() (+16 more)

### Community 2 - "App Dependencies & Scripts"
Cohesion: 0.08
Nodes (32): dependencies, @capacitor/android@^9.2.0, @capacitor-community/sqlite@^9.0.0, @capacitor/core@^9.2.0, jeep-sqlite@^2.8.0, react@^18.3.1, react-dom@^18.3.1, sql.js@1.11.0 (+24 more)

### Community 3 - "Habits & Streaks"
Cohesion: 0.23
Nodes (24): TrashIcon(), HabitDetailModal(), HabitFormModal(), formatClock(), HabitGridCard(), useHabits(), useLocalStorage(), formatTimerClock() (+16 more)

### Community 4 - "Data & Persistence Layer"
Cohesion: 0.13
Nodes (21): calendarAPI, habitAPI, todoAPI, openDatabase(), readAll(), removeRecord(), replaceAll(), sqlite (+13 more)

### Community 5 - "App Shell & Routing"
Cohesion: 0.21
Nodes (12): App(), getISTParts(), TopBar(), useReminders(), ALL_ROUTES, APP_ROUTES, normalizePath(), RouteLink() (+4 more)

### Community 7 - "Date Picker Popover"
Cohesion: 0.29
Nodes (11): buildMonthGrid(), CalendarPopover(), getQuickPresets(), HOURS_12, MINUTES, parseISO(), parseTimeParts(), shortDayName() (+3 more)

## Knowledge Gaps
- **2 isolated node(s):** `HTML entry point`, `Taskly`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 47 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **11 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `UI Components & Task State` to `Calendar & Task Creation`, `App Dependencies & Scripts`, `Habits & Streaks`, `Data & Persistence Layer`, `App Shell & Routing`, `Date Picker Popover`?**
  _High betweenness centrality (0.239) - this node is a cross-community bridge._
- **What connects `HTML entry point`, `Taskly` to the rest of the system?**
  _2 weakly-connected nodes found - possible missing edges._
- **Should `App Dependencies & Scripts` be split into smaller, more focused modules?**
  _Cohesion score 0.0766488413547237 - nodes in this community are weakly interconnected._
- **Why does `todayISO()` connect `Habits & Streaks` to `Calendar & Task Creation`, `UI Components & Task State`, `Data & Persistence Layer`, `Date Picker Popover`?**
  _High betweenness centrality (0.032) - this node is a cross-community bridge._
- **Should `Data & Persistence Layer` be split into smaller, more focused modules?**
  _Cohesion score 0.12535612535612536 - nodes in this community are weakly interconnected._