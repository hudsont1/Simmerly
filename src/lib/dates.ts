import { DayKey, DAYS_OF_WEEK } from '../types';

/**
 * Returns the local YYYY-MM-DD key for the Monday of the week containing `date`.
 */
export function getWeekKey(date: Date = new Date()): string {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay(); // 0 = Sun, 1 = Mon, ...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return formatDateKey(d);
}

export function formatDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateKey(weekKey: string): Date {
  const [y, m, d] = weekKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function shiftWeekKey(weekKey: string, deltaWeeks: number): string {
  const start = parseDateKey(weekKey);
  start.setDate(start.getDate() + deltaWeeks * 7);
  return formatDateKey(start);
}

export function getWeekDates(weekKey: string): { key: DayKey; label: string; short: string; dateNum: number; monthShort: string; isToday: boolean }[] {
  const start = parseDateKey(weekKey);
  const todayKey = formatDateKey(new Date());

  return DAYS_OF_WEEK.map((dayMeta, index) => {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
    const keyStr = formatDateKey(d);
    return {
      ...dayMeta,
      dateNum: d.getDate(),
      monthShort: d.toLocaleDateString('en-US', { month: 'short' }),
      isToday: keyStr === todayKey,
    };
  });
}

export function formatWeekRangeLabel(weekKey: string): string {
  const start = parseDateKey(weekKey);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  const sameMonth = start.getMonth() === end.getMonth();

  const startStr = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const endStr = sameMonth
    ? String(end.getDate())
    : end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  return `${startStr} – ${endStr}, ${end.getFullYear()}`;
}

export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hrs = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem === 0 ? `${hrs} hr` : `${hrs} hr ${rem} min`;
}
