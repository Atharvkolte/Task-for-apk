from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo


def streaks(habit, entries, today: date):
    threshold = (
        1
        if habit.type == "check"
        else max(habit.target, 1 / 60 if habit.type == "timer" else 1)
    )
    dates = sorted(
        {
            entry.entry_date
            for entry in entries
            if entry.value >= threshold and entry.entry_date <= today
        }
    )
    longest = run = 0
    last = None
    for day in dates:
        run = run + 1 if last and day - last == timedelta(days=1) else 1
        longest = max(longest, run)
        last = day
    current = run if last and (today - last).days <= 1 else 0
    return {"today": today, "current": current, "longest": longest, "total": len(dates)}


def local_today(zone, now=None):
    return (now or datetime.now(UTC)).astimezone(ZoneInfo(zone)).date()
