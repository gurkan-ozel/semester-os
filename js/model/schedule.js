// Habit schedules, copied from X (js/model.js cleanSchedule).
// {type:'daily'} | {type:'weekdays', days:[0..6]} | {type:'weekly', times:1..7}

export function cleanSchedule(s) {
  if (!s || typeof s !== 'object') return null;
  if (s.type === 'daily') return { type: 'daily' };
  if (s.type === 'weekdays' && Array.isArray(s.days)) {
    const days = [...new Set(s.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
    return days.length ? { type: 'weekdays', days } : null;
  }
  if (s.type === 'weekly' && Number.isInteger(s.times) && s.times >= 1 && s.times <= 7) {
    return { type: 'weekly', times: s.times };
  }
  return null;
}

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function scheduleText(s) {
  if (s.type === 'daily') return 'Every day';
  if (s.type === 'weekly') return `${s.times}× a week`;
  return s.days.map((d) => DAY_SHORT[d]).join(' · ');
}
