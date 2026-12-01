export interface AnalyticsEventMap {
    page_view: { page_path: string; page_title: string; screen_name: string };
    itinerary_start: { entry_point: string };
    preferences_complete: { region: string; purpose: string; duration: string };
    itinerary_generated: { place_count: number; duration: string; source: string };
    itinerary_error: { error_type: string; source: string };
    /** 첫 요청이 끊겨 자동으로 한 번 다시 건 경우. 콜드 스타트 빈도를 보기 위한 것. */
    itinerary_retry: { source: string };
    view_item_list: { item_list_name: string; item_count: number; category: string; region: string };
    select_item: { item_id: string; category: string; item_list_name: string };
    save_place: { item_id: string; item_category: string };
    share: { method: string; content_type: string; item_id: string };
    map_open: { provider: string; item_id: string };
    login: { method: string };
    sign_up: { method: string };
    /** 여행 운영·광고 (2026-12-01) */
    saved_course_build: { place_count: number; conflict_count: number; unknown_count: number };
    trip_start: { place_count: number; source: string };
    trip_stop_update: { status: string; reason: string };
    booking_out: { category: string; item_id: string; source: string };
    ad_impression: { ad_id: string; placement: string; ad_kind: string };
    ad_click: { ad_id: string; placement: string; ad_kind: string };
    promotion_claim: { promotion_id: string; kind: string };
}

export type AnalyticsEventName = keyof AnalyticsEventMap;
