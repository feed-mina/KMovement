import Link from 'next/link';
import { LANG_NAME, LANGS, type Lang } from '@/lib/kpop/showLang';
import { TEXT } from '@/lib/kpop/showText';
import type { PathOf } from '@/lib/seo/concertPaths';
import Icon from './Icon';

/** 다른 언어로 보기. 언어마다 주소가 달라서 링크 목록이면 되고, 스크립트가 없어도 열린다. */
export default function LangMenu({ lang = 'ko', path, className = 'cx-public__lang' }: { lang?: Lang; path: PathOf; className?: string }) {
    return (
        <details className="cx-langs">
            <summary className={className} aria-label={`${TEXT[lang].language}: ${LANG_NAME[lang]}`}><Icon name="globe" size={17} />{LANG_NAME[lang]}</summary>
            <ul>{LANGS.filter((each) => each !== lang).map((each) => <li key={each}><Link href={path(each)} hrefLang={each} lang={each}>{LANG_NAME[each]}</Link></li>)}</ul>
        </details>
    );
}
