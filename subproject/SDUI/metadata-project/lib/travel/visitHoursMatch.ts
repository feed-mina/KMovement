/** 운영시간 목록에서 저장 장소와 같은 행 찾기. app/api/kride/visit-hours 가 쓴다. */
type Intervals = number[][];
export interface CatalogEntry {
    name: string;
    lat: number;
    lon: number;
    hours: { status: 'verified' | 'unverified'; weekly: Record<string, Intervals>; dateOverrides?: Record<string, Intervals>; note?: string | null; sourceUrl?: string | null };
}

export function normalizeName(name: string): string {
    return name.normalize('NFC').replace(/[\s()（）·.,'"\-_/]/g, '').toLowerCase();
}

function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
    const r = Math.PI / 180;
    const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2
        + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function toEntry(raw: unknown, status: 'verified' | 'unverified'): CatalogEntry | null {
    if (!raw || typeof raw !== 'object') return null;
    const p = raw as Record<string, unknown>;
    const h = p.openingHours as Record<string, unknown> | undefined;
    const lat = Number(p.lat);
    const lon = Number(p.lon);
    if (typeof p.name !== 'string' || !Number.isFinite(lat) || !Number.isFinite(lon) || !h || typeof h.weekly !== 'object' || !h.weekly) return null;
    return {
        name: p.name, lat, lon,
        hours: {
            status,
            weekly: h.weekly as Record<string, Intervals>,
            dateOverrides: (h.dateOverrides && typeof h.dateOverrides === 'object' ? h.dateOverrides : {}) as Record<string, Intervals>,
            note: typeof h.note === 'string' ? h.note : null,
            sourceUrl: typeof h.sourceUrl === 'string' ? h.sourceUrl : null,
        },
    };
}

/** 이름이 같고 300m 안이면 같은 장소, 이름이 달라도 30m 안이면 같은 장소로 본다. 검수 완료 행을 먼저 쓴다. */
export function matchEntry(entries: CatalogEntry[], place: { name: string; lat: number; lon: number }): CatalogEntry | undefined {
    const name = normalizeName(place.name);
    let best: { entry: CatalogEntry; score: number } | undefined;
    for (const entry of entries) {
        if (Math.abs(entry.lat - place.lat) > 0.01 || Math.abs(entry.lon - place.lon) > 0.01) continue;
        const distance = km(entry, place);
        const sameName = normalizeName(entry.name) === name;
        if (!(sameName && distance <= 0.3) && distance > 0.03) continue;
        const score = (sameName ? 0 : 1) + distance + (entry.hours.status === 'verified' ? 0 : 0.5);
        if (!best || score < best.score) best = { entry, score };
    }
    return best?.entry;
}

