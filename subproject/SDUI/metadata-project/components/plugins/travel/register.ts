import { registerScreen } from "@/components/screens/registry";
import { registerScreenAccess } from "@/components/screens/screenAccess";
import { registerFormPersistence } from "@/components/screens/persistence";
import { registerComponent } from "@/components/constants/componentMap";
import { registerScreenPaths } from "@/components/constants/screenMap";
import KrideFocusScreen from "./KrideFocusScreen";
import KrideChatScreen from './KrideChatScreen';
import DurationButton from "@/components/fields/kride/DurationButton";
import SelectionCard from "@/components/fields/kride/SelectionCard";
import PurposeCard from "@/components/fields/kride/PurposeCard";
import DualRangeSlider from "@/components/fields/kride/DualRangeSlider";
import KrideMapView from "@/components/fields/kride/MapView";
import ItineraryPanel from "@/components/fields/kride/ItineraryPanel";
import ArrivalCard from "@/components/fields/kride/ArrivalCard";
import KrideNextButton from "@/components/fields/kride/KrideNextButton";
import KrideWarningToast from "@/components/fields/kride/KrideWarningToast";
import KrideSelectionCounter from "@/components/fields/kride/KrideSelectionCounter";
import TypewriterText from "@/components/fields/kride/TypewriterText";
import KrideChatComponent from "@/components/fields/kride/chat/KrideChatComponent";
import RouteScreen from "./RouteScreen";
import TourExploreScreen from "./TourExploreScreen";
import TripLiveScreen from "./TripLiveScreen";
import TripLogScreen from "./TripLogScreen";
import BenefitsScreen from "./BenefitsScreen";
import BlockPreviewScreen from "./BlockPreviewScreen";
import BlockBookScreen from "./BlockBookScreen";
import BlockPhotoScreen from "./BlockPhotoScreen";

// 여행(K-RIDE) 도메인 플러그인.
// 엔진 오픈코어 추출 시: bootstrap.ts의 registerTravelPlugin() 호출 1줄 +
// components/plugins/travel 폴더만 제거하면 순수 엔진이 남는다.
let registered = false;

export function registerTravelPlugin(): void {
    if (registered) return;
    registered = true;

    // 여행 전용 컴포넌트 타입 (코어 componentMap에서 이관)
    registerComponent("DURATION_BUTTON", DurationButton);
    registerComponent("SELECTION_CARD", SelectionCard, { needsFormData: true });
    registerComponent("PURPOSE_CARD", PurposeCard, { needsFormData: true });
    registerComponent("DUAL_RANGE_SLIDER", DualRangeSlider, { needsFormData: true });
    registerComponent("MAP_VIEW", KrideMapView);
    registerComponent("ITINERARY_PANEL", ItineraryPanel);
    // 도착 카드: 장소 좌표가 있을 때만 「다음 장소 가는 차」를 그린다 (2026-12-13 도착 키링 가이드 1번)
    registerComponent("ARRIVAL_CARD", ArrivalCard);
    registerComponent("KRIDE_NEXT_BTN", KrideNextButton, { needsFormData: true });
    registerComponent("KRIDE_WARNING", KrideWarningToast);
    registerComponent("KRIDE_SELECT_COUNT", KrideSelectionCounter, { needsFormData: true });
    registerComponent("TYPEWRITER_TEXT", TypewriterText);
    registerComponent("KRIDE_CHAT", KrideChatComponent);

    // 여행 URL→screenId 매핑 (코어 screenMap에서 이관)
    registerScreenPaths({
        "/INTRO1": "KRIDE_INTRO1",
        "/INTRO2": "KRIDE_INTRO2",
        "/INTRO3": "KRIDE_INTRO3",
        "/INTRO4": "KRIDE_INTRO4",
        "/INTRO5": "KRIDE_INTRO5",
        "/MY_LIST": "KRIDE_MY_LIST",
        "/FOCUS": "KRIDE_FOCUS",
        "/CHAT": "KRIDE_CHAT",
        "/ROUTE_PLANNER": "ROUTE_PLANNER",
        "/TOUR_EXPLORE": "TOUR_EXPLORE",
        "/TRIP_LIVE": "TRIP_LIVE",
        "/TRIP_LOG": "TRIP_LOG",
        "/BENEFITS": "BENEFITS",
        "/BLOCK_PREVIEW": "BLOCK_PREVIEW",
        "/BLOCK_BOOK": "BLOCK_BOOK",
        "/BLOCK_PHOTO": "BLOCK_PHOTO",
    });

    // FOCUS 화면 컨트롤러
    registerScreen({ match: (id) => id === "KRIDE_FOCUS", controller: KrideFocusScreen });
    registerScreen({match:id=>id==='KRIDE_CHAT',controller:KrideChatScreen});
    // [동선] 화면 컨트롤러 (TourAPI POI → 지도)
    registerScreen({ match: (id) => id === "ROUTE_PLANNER", controller: RouteScreen });
    // [탐색] 화면 컨트롤러 (TourAPI POI 카드)
    registerScreen({ match: (id) => id === "TOUR_EXPLORE", controller: TourExploreScreen });
    // 여행 운영 (2026-12-01): 여행 중 모드 · 내 여행 기록 · 혜택함. 메타데이터 없이 컨트롤러만으로 그린다.
    registerScreen({ match: (id) => id === "TRIP_LIVE", controller: TripLiveScreen });
    registerScreen({ match: (id) => id === "TRIP_LOG", controller: TripLogScreen });
    registerScreen({ match: (id) => id === "BENEFITS", controller: BenefitsScreen });
    // 블록 기념품 1단계 (2026-12-05): 손으로 만든 블록 1개를 3D로 돌려 보는 미리보기.
    registerScreen({ match: (id) => id === "BLOCK_PREVIEW", controller: BlockPreviewScreen });
    // 블록 기념품 2단계: 내 성지 도감. 방문 표시한 성지의 블록을 받고 모아 본다.
    registerScreen({ match: (id) => id === "BLOCK_BOOK", controller: BlockBookScreen });
    // 블록 기념품 4단계: 사진 한 장을 AI로 16칸 블록으로 바꾼다.
    registerScreen({ match: (id) => id === "BLOCK_PHOTO", controller: BlockPhotoScreen });

    // 접근제어: 로그인 필요 + 리다이렉트 전 alert
    registerScreenAccess(
        (id) => id === "KRIDE_MY_LIST" || id === "KRIDE_CHAT",
        { requireAuth: true, loginAlert: true }
    );

    // 온보딩 멀티스텝 폼 영속화 (기존 kride_form 키 유지)
    registerFormPersistence({
        predicate: (id) => id.startsWith("KRIDE_"),
        storageKey: "kride_form",
    });
}
