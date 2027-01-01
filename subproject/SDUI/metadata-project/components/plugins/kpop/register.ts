import { registerComponent } from '@/components/constants/componentMap';
import { registerScreenPaths } from '@/components/constants/screenMap';
import { registerScreenAccess } from '@/components/screens/screenAccess';
import { KpopArtistCard, KpopEventCard } from './KpopCards';
import { KpopAiResultCard, KpopUploadConsent } from './KpopAnalysis';
import { KpopProductSearch, KpopSavedItemList } from './KpopProducts';
import { registerScreen } from '@/components/screens/registry';
import ArtistCatalogScreen from './ArtistCatalogScreen';
import EventCatalogScreen from './EventCatalogScreen';
import PublicProductCatalogScreen from './PublicProductCatalogScreen';
import ShowCourseScreen from '@/components/concerts/ShowCourseScreen';
import PersonalSavedScreen from './PersonalSaved';

let registered = false;

export function registerKpopPlugin(): void {
    if (registered) return;
    registered = true;
    registerScreen({match: id => id === 'KPOP_SAVED_ITEMS', controller: PersonalSavedScreen});
    registerScreen({match: id => id === 'KPOP_EXPLORE' || id === 'KPOP_ARTIST_DETAIL', controller: ArtistCatalogScreen});
    registerScreen({match: id => id === 'KPOP_EVENTS' || id === 'KPOP_EVENT_DETAIL', controller: EventCatalogScreen});
    // 공연에서 거꾸로 짠 하루 (2027-01-01 가이드 3단계). 주소: /view/SHOW_COURSE/{공연 회차 번호}
    registerScreen({match: id => id === 'SHOW_COURSE', controller: ShowCourseScreen});
    registerScreen({match: id => id === 'KPOP_PRODUCTS', controller: PublicProductCatalogScreen});

    registerComponent('ARTIST_CARD', KpopArtistCard);
    registerComponent('EVENT_CARD', KpopEventCard);
    registerComponent('UPLOAD_CONSENT', KpopUploadConsent);
    registerComponent('AI_RESULT_CARD', KpopAiResultCard);
    registerComponent('PRODUCT_SEARCH', KpopProductSearch);
    registerComponent('SAVED_ITEM_LIST', KpopSavedItemList);
    registerScreenPaths({
        '/KPOP_EXPLORE': 'KPOP_EXPLORE',
        '/KPOP_EVENTS': 'KPOP_EVENTS',
        '/KPOP_ARTIST_DETAIL': 'KPOP_ARTIST_DETAIL',
        '/KPOP_EVENT_DETAIL': 'KPOP_EVENT_DETAIL',
        '/SHOW_COURSE': 'SHOW_COURSE',
        '/KPOP_AI_FIND': 'KPOP_AI_FIND',
        '/KPOP_AI_RESULT': 'KPOP_AI_RESULT',
        '/KPOP_PRODUCTS': 'KPOP_PRODUCTS',
        '/KPOP_SAVED_ITEMS': 'KPOP_SAVED_ITEMS',
    });

    registerScreenAccess(
        (id) => ['KPOP_AI_FIND', 'KPOP_AI_RESULT', 'KPOP_SAVED_ITEMS'].includes(id),
        { requireAuth: true, loginAlert: true }
    );
}
