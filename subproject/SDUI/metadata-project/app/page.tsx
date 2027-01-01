import {MotionCard, PastelBackdrop} from '@/components/motion/KrideMotion';
import type { Metadata } from 'next';
import Link from 'next/link';
import ConcertDay from '@/components/concerts/ConcertDay';
import HomeShows from '@/components/concerts/HomeShows';
import { AuthProvider } from '@/context/AuthContext';
import MarketingNav from '@/components/marketing/MarketingNav';
import HomeSearch from '@/components/marketing/HomeSearch';
import HomeAccountStrip from '@/components/marketing/HomeAccountStrip';
import HomeLiveCount from '@/components/marketing/HomeLiveCount';
import HomeRouteLine from '@/components/marketing/HomeRouteLine';
import AmbientVideo from '@/components/motion/AmbientVideo';
import { areaClip, COURSE_TRAILER_CLIP, FOOD_COURSE_CLIP, HOME_HERO_CLIP, KPOP_COURSE_CLIP } from '@/lib/motion/ambientClips';
import TrackedLink from '@/components/analytics/TrackedLink';
import JsonLd from '@/components/seo/JsonLd';
import { webApplicationJsonLd, websiteJsonLd } from '@/lib/seo/structuredData';
import { foodAreaPath, foodAreas } from '@/lib/seo/travelContent';
import styles from '@/components/marketing/marketing.module.css';
import AdSlot from '@/components/ads/AdSlot';
import MainPopupAd from '@/components/ads/MainPopupAd';

export const metadata: Metadata = {
    title: 'AI K-컬처 여행 플래너',
    description: 'K-POP 성지와 전국 맛집을 찾고 취향에 맞는 여행 동선을 무료로 만들어 보세요.',
    alternates: { canonical: '/' },
    openGraph: { url: '/', title: 'KRIDE | AI K-컬처 여행 플래너', description: 'K-POP 성지와 전국 맛집을 연결하는 나만의 여행 동선' },
};

// 랜딩 홈 (벤치마킹 H3, 2026-10-20): 히어로에 검색 1개 + Primary 1개, 카테고리 타일 4, 인기 지역(실제 수), 로그인 배너.
// 같은 목적지로 가는 빨간 버튼은 히어로 하나뿐이다. 가이드 카드는 텍스트 링크로 둔다.
const FEATURED_AREA_SLUGS = ['seoul', 'busan', 'jeju', 'gangwon'];

const TILES = [
    { href: '/view/TOUR_EXPLORE?category=HOLY', icon: '🎤', title: '성지', note: '촬영지 · 공연장 · 팝업' },
    { href: '/travel/food', icon: '🍜', title: '맛집', note: `${foodAreas.length}개 시·도 가이드` },
    { href: '/view/kpop', icon: '💜', title: '아티스트', live: { url: '/api/v1/kpop/artists?q=&page=1&pageSize=1', unit: '팀', fallback: '공식 채널 모음' } },
    { href: '/view/KPOP_EVENTS', icon: '📅', title: '팬 일정', live: { url: '/api/v1/kpop/event-feed?geography=all&page=1', unit: '건', prefix: '다가오는 ', fallback: '다가오는 일정' } },
];

// 여행 운영 (2026-12-01): 저장 장소 코스 → 여행 중 모드 → 내 여행 기록 → 혜택함.
const TRIP_TOOLS = [
    { href: '/view/ROUTE_PLANNER?from=saved', icon: '♥', title: '저장한 장소로 코스', note: '가까운 순서 · 영업시간 확인' },
    { href: '/view/TRIP_LIVE', icon: '🧭', title: '여행 중 모드', note: '비 · 웨이팅 · 임시 휴무 대체' },
    { href: '/view/TRIP_LOG', icon: '📒', title: '내 여행 기록', note: '갔다 · 건너뜀 · 메모' },
    { href: '/view/BENEFITS', icon: '🎁', title: '혜택함', note: '쿠폰 · 샘플' },
];

export default function HomePage() {
    const featured = FEATURED_AREA_SLUGS
        .map((slug) => foodAreas.find((area) => area.slug === slug))
        .filter((area): area is (typeof foodAreas)[number] => Boolean(area));

    return (
        <AuthProvider>
        <main className={styles.page}>
            <JsonLd data={[websiteJsonLd(), webApplicationJsonLd()]} />
            <MarketingNav />
            <ConcertDay />
            <HomeShows />
            <header className={styles.hero}>
                <PastelBackdrop />
                <AmbientVideo className="kride-ambient--hero" {...HOME_HERO_CLIP} />
                <span className={styles.eyebrow}>AI K-컬처 여행 플래너</span>
                <h1><span className={styles.heroLine}>좋아하는 K-컬처를 따라</span><br /><span className={styles.heroLine}>전국을 여행하세요.</span></h1>
                <p>17개 시·도의 성지와 맛집을 탐색하고, 취향·지역·체류 시간에 맞는 이동 동선을 한 번에 만듭니다.</p>
                <HomeSearch />
                <div className={styles.actions}>
                    <TrackedLink className={styles.primaryButton} href="/view/ROUTE_PLANNER" entryPoint="seo_home_hero">조건만 고르고 코스 받기</TrackedLink>
                </div>
            </header>
            <HomeAccountStrip />
            <div className={styles.section}><AdSlot placement="MAIN_TOP_BANNER" className="kride-ad--home" /></div>
            <section className={styles.section}>
                <h2>무엇부터 찾아볼까요?</h2>
                <div className={styles.tileGrid}>
                    {TILES.map((tile, index) => (
                        <MotionCard key={tile.href} entranceIndex={index}><Link className={styles.tile} href={tile.href}>
                            <span className={styles.tileIcon} aria-hidden="true">{tile.icon}</span>
                            <span>
                                <strong>{tile.title}</strong>
                                <span>{tile.live ? <HomeLiveCount {...tile.live} /> : tile.note}</span>
                            </span>
                        </Link></MotionCard>
                    ))}
                </div>
            </section>
            <section className={styles.section}>
                <div className={styles.sectionHead}>
                    <h2>인기 지역</h2>
                    <Link className={styles.sectionNote} href="/travel/food">{foodAreas.length}개 시·도 전체 →</Link>
                </div>
                <div className={styles.areaGrid}>
                    {featured.map((area) => (
                        <MotionCard key={area.slug}><Link className={styles.areaCard} href={foodAreaPath(area.slug)}>
                            {areaClip(area.slug) && <AmbientVideo className="kride-ambient--card" mode="hover" {...areaClip(area.slug)!} />}
                            <strong>{area.name}</strong>
                            <span>{area.tagline}</span>
                            <em>권역 {area.highlights.length} · 맛집 {area.signatureSpots.length} · 성지 {area.holySpots.length}</em>
                        </Link></MotionCard>
                    ))}
                </div>
            </section>
            <section className={styles.section}>
                <h2>어떤 여행을 찾고 있나요?</h2>
                <HomeRouteLine />
                <div className={styles.cardGrid}>
                    <MotionCard><article className={styles.card}><AmbientVideo className="kride-ambient--card" label="K-POP 성지 코스 예고편: 공연장과 촬영지를 잇는 밤 도시 영상" {...KPOP_COURSE_CLIP} /><h3>K-POP 성지 코스</h3><p>서울, 부산, 강원 등 공연장과 촬영지가 모인 지역의 탐색 동선을 준비합니다.</p><Link href="/travel/kpop">K-POP 여행 가이드 보기 →</Link></article></MotionCard>
                    <MotionCard><article className={styles.card}><AmbientVideo className="kride-ambient--card" label="전국 맛집 코스 예고편: 시장 골목과 카페를 따라가는 영상" {...FOOD_COURSE_CLIP} /><h3>전국 맛집 코스</h3><p>17개 시·도의 시장과 골목, 카페를 이동 부담이 적은 하루 코스로 연결합니다.</p><Link href="/travel/food">전국 맛집 가이드 보기 →</Link></article></MotionCard>
                    <MotionCard><article className={styles.card}><AmbientVideo className="kride-ambient--card" label="AI 코스 예고편: 지도 위에 동선이 그려지는 짧은 영상" {...COURSE_TRAILER_CLIP} /><h3>나만의 AI 동선</h3><p>지역, 여행 목적, 기간을 선택하고 맞춤형 방문 순서를 추천받습니다.</p><TrackedLink href="/view/ROUTE_PLANNER" entryPoint="seo_home_card">AI 코스 만들기 →</TrackedLink></article></MotionCard>
                </div>
            </section>
            <section className={styles.section}>
                <h2>여행 중에도 함께해요</h2>
                <div className={styles.tileGrid}>
                    {TRIP_TOOLS.map((tile, index) => (
                        <MotionCard key={tile.href} entranceIndex={index}><Link className={styles.tile} href={tile.href}>
                            <span className={styles.tileIcon} aria-hidden="true">{tile.icon}</span>
                            <span><strong>{tile.title}</strong><span>{tile.note}</span></span>
                        </Link></MotionCard>
                    ))}
                </div>
            </section>
            <MainPopupAd />
            <footer className={styles.footer}>© KRIDE · AI K-컬처 여행 플래너</footer>
        </main>
        </AuthProvider>
    );
}
