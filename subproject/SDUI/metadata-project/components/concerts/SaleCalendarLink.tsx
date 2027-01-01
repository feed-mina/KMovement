import type { Lang, Show } from '@/lib/kpop/concerts';
import { comingSales, saleCalendar } from '@/lib/kpop/saleAlert';
import { nameText, saleText } from '@/lib/kpop/showText';
import Icon from './Icon';

/** 예매가 열리는 날을 내 달력에 담는 파일. 하루 전과 10분 전에 울리게 적혀 있다. */
export default function SaleCalendarLink({ show, lang = 'ko', now = Date.now() }: { show: Show; lang?: Lang; now?: number }) {
    const opens = comingSales(show.opens, now);
    if (opens.length === 0) return null;
    const file = saleCalendar({ id: show.id, title: nameText(show, lang), url: (lang === 'en' && show.globalUrl) || show.ticketUrl, opens, labels: opens.map((open) => saleText(open, lang).label), now });
    return <a className="cx-btn cx-btn--line cx-sale" download={`kride-tickets-${show.id}.ics`} href={`data:text/calendar;charset=utf-8,${encodeURIComponent(file)}`}><Icon name="bell" />{lang === 'en' ? 'Add on-sale reminders to my calendar' : '예매 시작을 내 달력에 담기'}</a>;
}
