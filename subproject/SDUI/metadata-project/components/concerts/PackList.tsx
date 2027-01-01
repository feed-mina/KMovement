'use client';
import { useEffect, useState } from 'react';
import { PACK } from '@/lib/kpop/showCourse';
import type { Lang } from '@/lib/kpop/concerts';

const storageKey = (eventId: number) => `kride:show-pack:${eventId}`;
const read = (eventId: number): string[] => {
    try { const saved = JSON.parse(window.localStorage.getItem(storageKey(eventId)) ?? '[]'); return Array.isArray(saved) ? saved.filter((key) => typeof key === 'string') : []; } catch { return []; }
};

/** 공연 날 챙길 것. 누른 것은 이 브라우저에만 남는다. */
export default function PackList({ eventId, lang = 'ko' }: { eventId: number; lang?: Lang }) {
    const [done, setDone] = useState<string[]>([]);
    useEffect(() => { queueMicrotask(() => setDone(read(eventId))); }, [eventId]);
    const toggle = (key: string) => {
        const next = done.includes(key) ? done.filter((item) => item !== key) : [...done, key];
        setDone(next);
        try { window.localStorage.setItem(storageKey(eventId), JSON.stringify(next)); } catch { /* 저장이 막힌 브라우저에서는 화면에서만 표시한다 */ }
    };
    return (
        <ul className="cx-pack">
            {PACK.map((item) => <li key={item.key}><label><input type="checkbox" checked={done.includes(item.key)} onChange={() => toggle(item.key)} /><span><b>{item[lang]}</b>{lang === 'en' ? item.enNote : item.koNote}</span></label></li>)}
        </ul>
    );
}
