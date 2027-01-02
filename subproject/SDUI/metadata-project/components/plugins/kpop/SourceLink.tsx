'use client';
import { isHttps, sourceKind, SOURCE_LABEL, type Lang } from '@/lib/kpop/concerts';
import { TEXT } from '@/lib/kpop/showText';

/** 일정 출처 링크. 모두 "공식 안내"로 적던 것을 공식 공지 · 예매처 · 공공 자료 · 참고 글로 나눈다. */
export default function SourceLink({ url, description, lang = 'ko' }: { url?: unknown; description?: unknown; lang?: Lang }) {
    const href = typeof url === 'string' ? url : undefined;
    const kind = sourceKind(href, typeof description === 'string' ? description : undefined);
    if (!kind || !isHttps(href)) return null;
    return (
        <a className={`source-link source-link--${kind}`} href={href} target="_blank" rel="noopener noreferrer" title={kind === 'reference' ? TEXT[lang].reference : undefined}>
            {SOURCE_LABEL[lang][kind]} <span aria-hidden="true">↗</span><span className="fan-sr-only">{TEXT[lang].newWindow}</span>
        </a>
    );
}
