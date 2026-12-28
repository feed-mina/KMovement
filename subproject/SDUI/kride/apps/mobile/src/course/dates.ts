import { seoulToday } from './savedCourse';

const DAY = 86_400_000;
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** Today and the next 13 days in Korea, so a date can be picked without a calendar part. */
export const upcomingDates = (now = new Date()): Array<{ value: string; label: string }> => {
  const start = Date.parse(`${seoulToday(now)}T00:00:00Z`);
  return Array.from({ length: 14 }, (_, index) => {
    const date = new Date(start + index * DAY);
    const day = `${date.getUTCMonth() + 1}/${date.getUTCDate()} (${WEEKDAYS[date.getUTCDay()]})`;
    return { value: date.toISOString().slice(0, 10), label: index === 0 ? `오늘 ${day}` : index === 1 ? `내일 ${day}` : day };
  });
};
