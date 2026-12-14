import type React from 'react';
import { StyleSheet } from 'react-native';
import type { ComponentRegistry, SduiLeafProps } from '@kride/core';
import KrideMap from './components/KrideMap';
import { ActionButtonLeaf, EmailSelectLeaf, InputLeaf, PasswordLeaf } from './formLeaves';
import {
  CardImageLeaf,
  CardLabelLeaf,
  CheckIndicatorLeaf,
  DurationLabelLeaf,
  ArtistCardLeaf,
  EventCardLeaf,
  PurposeIconLeaf,
  RangeLabelLeaf,
  RemoteImageLeaf,
  RouteNodeLeaf,
} from './leaves';
import {
  CollapseBodyLeaf,
  CollapseHeaderLeaf,
  DurationButtonLeaf,
  ItineraryPanelLeaf,
  KrideNextButtonLeaf,
  PurposeCardLeaf,
  DualRangeSliderLeaf,
  RangeInputLeaf,
  RangeTrackLeaf,
  SelectionCardLeaf,
  SelectCountLeaf,
  TypewriterTextLeaf,
} from './composites';
import { AiResultCardLeaf, UploadConsentLeaf } from './kpopAnalysisLeaves';
import { ProductSearchLeaf, SavedItemListLeaf } from './kpopProductLeaves';
import { ChartLeaf, StatCardLeaf } from './adminLeaves';
import { ArrivalCardLeaf } from './arrivalCard';

/** MAP_VIEW leaf — leaflet MapView on web becomes react-native-maps here. */
const MapViewLeaf: React.FC<SduiLeafProps> = ({ meta, data }) => {
  const source = data ?? meta ?? {};
  const center = source.center ?? source.mapCenter;
  const markers = source.markers ?? source.mapMarkers ?? [];
  return <KrideMap center={center} markers={markers} style={styles.mapLeaf} />;
};

const styles = StyleSheet.create({
  mapLeaf: {
    borderRadius: 16,
    height: 256,
  },
});

/**
 * Mobile-owned registry. Platform-neutral base leaves (GROUP/TEXT/BUTTON) are
 * merged by the engine from `createBaseComponentMap(rnPrimitives)`; this map adds
 * mobile-specific leaves on top. Unmapped component_types render null (safe).
 */
export const mobileComponentMap: ComponentRegistry = {
  MAP_VIEW: MapViewLeaf,
  // P4 P0 form controls used by login/register screens.
  INPUT: InputLeaf,
  PASSWORD: PasswordLeaf,
  EMAIL_SELECT: EmailSelectLeaf,
  LINK_BUTTON: ActionButtonLeaf,
  SNS_BUTTON: ActionButtonLeaf,
  // VERIFY_CODE_PAGE's resend button ships as component_type LINK.
  LINK: ActionButtonLeaf,
  // display atoms (P4, 1st pass)
  CARD_IMAGE: CardImageLeaf,
  CARD_LABEL: CardLabelLeaf,
  CHECK_INDICATOR: CheckIndicatorLeaf,
  ARTIST_CARD: ArtistCardLeaf,
  EVENT_CARD: EventCardLeaf,
  DURATION_LABEL: DurationLabelLeaf,
  PURPOSE_ICON: PurposeIconLeaf,
  RANGE_LABEL: RangeLabelLeaf,
  ROUTE_NODE: RouteNodeLeaf,
  // KRIDE INTRO1-5 onboarding flow (V53 metadata)
  IMAGE: RemoteImageLeaf,
  TYPEWRITER_TEXT: TypewriterTextLeaf,
  KRIDE_NEXT_BTN: KrideNextButtonLeaf,
  KRIDE_SELECT_COUNT: SelectCountLeaf,
  // ADMIN_DASHBOARD (V71) + MY_PAGE charts — DATA_SOURCE-driven stats.
  STAT_CARD: StatCardLeaf,
  CHART: ChartLeaf,
  // composite / interactive (P4, 2nd pass)
  SELECTION_CARD: SelectionCardLeaf,
  PURPOSE_CARD: PurposeCardLeaf,
  DURATION_BUTTON: DurationButtonLeaf,
  ITINERARY_PANEL: ItineraryPanelLeaf,
  // 도착 카드: 장소 좌표가 있을 때만 「다음 장소 가는 차」 (2026-12-13 도착 키링 가이드 1번)
  ARRIVAL_CARD: ArrivalCardLeaf,
  RANGE_TRACK: RangeTrackLeaf,
  RANGE_INPUT: RangeInputLeaf,
  DUAL_RANGE_SLIDER: DualRangeSliderLeaf,
  COLLAPSE_HEADER: CollapseHeaderLeaf,
  COLLAPSE_BODY: CollapseBodyLeaf,
  UPLOAD_CONSENT: UploadConsentLeaf,
  AI_RESULT_CARD: AiResultCardLeaf,
  PRODUCT_SEARCH: ProductSearchLeaf,
  SAVED_ITEM_LIST: SavedItemListLeaf,
};
