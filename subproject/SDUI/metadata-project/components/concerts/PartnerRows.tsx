'use client';
import type { Lang } from '@/lib/kpop/concerts';
import { PARTNER_TEXT, partnerRows } from '@/lib/kpop/partners';
import { TEXT } from '@/lib/kpop/showText';
import { recordBookingClick } from '@/lib/travel/booking';

/** 숙소와 체험의 제휴 링크. 줄마다 '광고'라고 적고, 보여 줄 링크가 없으면 아무것도 그리지 않는다. */
export default function PartnerRows({ areaCode, lang = 'ko' }: { areaCode?: string; lang?: Lang }) {
    const rows = partnerRows(lang, areaCode);
    const text = PARTNER_TEXT[lang];
    if (rows.length === 0) return null;
    return (
        <section aria-labelledby="partners">
            <div className="cx-head"><h2 id="partners">{text.title}</h2></div>
            <p className="cx-public__intro">{text.note}</p>
            <div className="cx-places">
                {rows.map((row) => (
                    <a key={row.id} className="cx-place" href={row.url} target="_blank" rel="noopener noreferrer sponsored" onClick={() => recordBookingClick(row.kind === 'stay' ? 'STAY' : 'TOUR', row.id, 'concert_detail')}>
                        <span className="cx-ad">{text.ad}</span>
                        <span className="cx-place__body"><b>{row.name}</b><span>{text[row.kind]} · {row.seller}</span></span>
                        <span aria-hidden="true">↗</span><span className="fan-sr-only">{TEXT[lang].newWindow}</span>
                    </a>
                ))}
            </div>
        </section>
    );
}
