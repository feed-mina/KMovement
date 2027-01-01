/**
 * 예매가 열리기 하루 전과 10분 전 (2027-01-01 가이드 6단계). 웹과 앱이 같은 파일을 쓴다(tests/lib/concertsSync.test.ts).
 * 앱은 휴대폰 알림으로, 웹은 달력 파일(.ics)로 알려 준다.
 */
import type { SaleOpen } from './concerts';

const MINUTE = 60_000;
/** 서울 시각으로 적힌 예매 시작을 한 순간으로. */
export const saleAt = (open: SaleOpen): number => Date.parse(`${open.date}T${open.time}:00+09:00`);
export const comingSales = (opens: SaleOpen[], now: number): SaleOpen[] => opens.filter((open) => saleAt(open) > now);

export type SaleReminder = { at: number; kind: 'day' | 'soon'; open: SaleOpen };
/** 아직 안 지난 알림만, 이른 것부터. */
export const saleReminders = (opens: SaleOpen[], now: number): SaleReminder[] =>
  opens.flatMap((open): SaleReminder[] => [
    { at: saleAt(open) - 24 * 60 * MINUTE, kind: 'day', open },
    { at: saleAt(open) - 10 * MINUTE, kind: 'soon', open },
  ]).filter((item) => item.at > now).sort((a, b) => a.at - b.at);

const stamp = (time: number) => new Date(time).toISOString().replace(/[-:]|\.\d{3}/g, '');
const escape = (text: string) => text.replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
/** 한 줄은 75바이트까지라서, 한 글자가 3바이트인 한글도 넘지 않게 24글자마다 잇는다. */
const fold = (line: string) => (line.match(/.{1,24}/gu) ?? ['']).join('\r\n ');

/** 달력에 담는 파일. 예매 시작마다 하루 전과 10분 전에 울린다. */
export const saleCalendar = ({ id, title, url, opens, labels, now }: { id: number; title: string; url?: string; opens: SaleOpen[]; labels: string[]; now: number }): string => {
  const events = opens.flatMap((open, index) => [
    'BEGIN:VEVENT',
    `UID:kride-show-${id}-${stamp(saleAt(open))}-${index}@kride`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(saleAt(open))}`,
    `DTEND:${stamp(saleAt(open) + 30 * MINUTE)}`,
    `SUMMARY:${escape(`${title} ${labels[index] ?? open.label}`)}`,
    ...(url ? [`URL:${url}`] : []),
    ...['-P1D', '-PT10M'].flatMap((before) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escape(title)}`, `TRIGGER:${before}`, 'END:VALARM']),
    'END:VEVENT',
  ]);
  return `${['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//KRIDE//Concerts//KO', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR'].map(fold).join('\r\n')}\r\n`;
};
