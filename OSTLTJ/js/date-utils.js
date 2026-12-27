/* v2.0.0 - OSTLTJ 在地時區日期計算工具（避免 UTC toISOString 與字串解析偏移陷阱） */

const TOTAL_DAYS = 358;

export function formatLocalDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  const yyyy = String(date.getFullYear());
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function parseLocalDate(dateStr) {
  if (typeof dateStr !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(year, month - 1, day);
  d.setHours(0, 0, 0, 0);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    return null;
  }
  return d;
}

export function getTodayLocalDateStr() {
  return formatLocalDate(new Date());
}

export function formatChineseDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

export function calculateCurrentDay(startDateStr, restDays = []) {
  const startDate = parseLocalDate(startDateStr);
  if (!startDate) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (today < startDate) return 1;

  let readingDaysCount = 1;
  const curr = new Date(startDate);
  while (curr < today) {
    curr.setDate(curr.getDate() + 1);
    if (!restDays.includes(curr.getDay())) {
      readingDaysCount++;
    }
  }
  return Math.max(1, Math.min(TOTAL_DAYS, readingDaysCount));
}

export function reverseCalculateStartDate(targetReadingDay, restDays = []) {
  if (!Array.isArray(restDays) || restDays.length >= 7) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  let daysToSubtract = Math.max(0, targetReadingDay - 1);
  const curr = new Date(today);
  while (daysToSubtract > 0) {
    curr.setDate(curr.getDate() - 1);
    if (!restDays.includes(curr.getDay())) {
      daysToSubtract--;
    }
  }
  return curr;
}

export function getDateForReadingDay(startDateStr, targetReadingDay, restDays = []) {
  const curr = parseLocalDate(startDateStr);
  if (!curr || !Array.isArray(restDays) || restDays.length >= 7) return null;
  let count = 1;
  while (count < targetReadingDay) {
    curr.setDate(curr.getDate() + 1);
    if (!restDays.includes(curr.getDay())) {
      count++;
    }
  }
  return curr;
}
