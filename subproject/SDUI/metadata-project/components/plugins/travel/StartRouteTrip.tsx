'use client';

import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { MotionButton } from '@/components/motion/KrideMotion';
import type { RouteMapMarker } from '@/components/fields/kride/maps/mapTypes';
import { trackEvent } from '@/lib/analytics/dataLayer';
import { createTrip } from '@/lib/travel/trips';
import { useTravelAccountSync, useTravelIdentity } from '@/lib/travel/useTravelAccountSync';

/** AI 코스 응답의 visitTime("09:00–09:30")에서 장소별 시작 시각만 꺼낸다. 앱의 CourseResult 와 같은 규칙. */
export function visitTimes(course: unknown): Map<string, string> {
    const times = new Map<string, string>();
    const days = (course as { itinerary?: unknown } | null)?.itinerary;
    for (const day of Array.isArray(days) ? days : []) {
        for (const slot of ['morning', 'afternoon', 'evening']) {
            const places = day?.[slot]?.places;
            for (const place of Array.isArray(places) ? places : []) {
                const time = typeof place?.visitTime === 'string' ? /\d{2}:\d{2}/.exec(place.visitTime)?.[0] : undefined;
                if (time && typeof place.poiId === 'string') times.set(place.poiId, time);
            }
        }
    }
    return times;
}

interface Props { markers: RouteMapMarker[]; course: unknown; title: string; travelDate: string }

/**
 * AI 코스로 여행을 시작한다. 여기서 만든 기록의 다녀옴·건너뜀·휴무가 다음 추천의 근거가 되므로,
 * 장소 번호(poiId)를 바꾸지 않고 그대로 남긴다.
 */
export default function StartRouteTrip(props: Props) {
    const identity = useTravelIdentity();
    if (identity === 'loading' || props.markers.length === 0) return null;
    return <StartRouteTripContent key={identity} {...props} />;
}

function StartRouteTripContent({ markers, course, title, travelDate }: Props) {
    const router = useRouter();
    // 계정 기록과 맞춘 뒤에 만들어야 새 여행이 그 계정 칸에 남는다.
    const syncing = useTravelAccountSync().state === 'syncing';
    const times = useMemo(() => visitTimes(course), [course]);
    const start = () => {
        const trip = createTrip({
            title,
            travelDate,
            source: 'route',
            places: markers.map((m) => ({ id: m.id, title: m.name, addr: m.address, lat: m.lat, lng: m.lng, savedAt: Date.now(), plannedTime: times.get(m.id) })),
        });
        trackEvent('trip_start', { place_count: trip.stops.length, source: 'ai_course' });
        router.push('/view/TRIP_LIVE');
    };
    return (
        <section className="route-start" aria-label="이 코스로 여행하기">
            <MotionButton type="button" className="saved-course__start" disabled={syncing} onClick={start}>이 코스로 여행 시작하기</MotionButton>
            <p>여행 중에 다녀온 곳을 눌러 두면 내 여행 기록에 남고, 다음 추천에도 도움이 돼요.</p>
        </section>
    );
}
