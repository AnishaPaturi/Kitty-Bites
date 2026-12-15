// Wellness reminders and PWA Notification helpers.
// Respects notification permissions, quiet hours, timezone, and user toggles.

export function getNotificationSupport() {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { supported: false, permission: 'unsupported' };
  }
  return { supported: true, permission: Notification.permission };
}

export async function requestNotificationPermission() {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.requestPermission();
}

export function isWithinQuietHours(quietHours = { start: '22:30', end: '07:00' }, now = new Date()) {
  if (!quietHours?.start || !quietHours?.end) return false;
  const toMins = (hhmm) => {
    const [h, m] = String(hhmm).split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const cur = now.getHours() * 60 + now.getMinutes();
  const start = toMins(quietHours.start);
  const end = toMins(quietHours.end);
  if (start <= end) return cur >= start && cur <= end;
  return cur >= start || cur <= end;
}

export function buildInAppReminders({ profile, todayLogs = [], todayWater = [], todaySleep = [], habits = [], habitCompletions = [], todayStr }) {
  const remindersCfg = profile?.wellness_settings?.reminders || {};
  const quiet = isWithinQuietHours(profile?.wellness_settings?.quiet_hours);
  if (quiet) return [];

  const alerts = [];
  const hour = new Date().getHours();

  if (remindersCfg.meals && !todayLogs.length && hour >= 10) {
    alerts.push({ id: 'meal-reminder', text: 'Gentle check-in: ready to log your first meal of the day? ♡' });
  }
  if (remindersCfg.water) {
    const waterMl = todayWater.reduce((s, w) => s + Number(w.amount_ml || 0), 0);
    const goal = Number(profile?.goals?.water_ml || 2000);
    if (goal > 0 && waterMl < goal * 0.5 && hour >= 14) {
      alerts.push({ id: 'water-reminder', text: `Hydration reminder: ${waterMl} ml logged so far today.` });
    }
  }
  if (remindersCfg.sleep && !todaySleep.length && hour >= 9 && hour <= 12) {
    alerts.push({ id: 'sleep-reminder', text: 'Log last night’s sleep anytime in the Wellness Hub.' });
  }
  if (remindersCfg.habits) {
    const activeHabits = habits.filter((h) => h.status === 'active');
    const doneIds = new Set(habitCompletions.filter((c) => c.completed_date === todayStr).map((c) => c.habit_id));
    const remaining = activeHabits.filter((h) => !doneIds.has(h.id));
    if (remaining.length) {
      alerts.push({ id: 'habit-reminder', text: `${remaining.length} active habit(s) waiting for check-in whenever you're ready.` });
    }
  }
  return alerts;
}
