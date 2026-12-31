import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ArrivalCardLeaf } from '../arrivalCard';
import KrideMap from '../components/KrideMap';
import { hasPoint, kakaoDirections } from './courseStops';
import { openMap } from './ui';

/** One place of the travel bot's course, in visiting order. */
export type CoursePlace = {
  name: string;
  label: string;
  reason?: string;
  /** One or two lines about the place, for the course list. */
  description?: string;
  /** The description was written by the AI, not taken from the place's record. */
  byAi?: boolean;
  /** Its opening hours are public data nobody has confirmed. */
  unverified?: boolean;
  lat?: number;
  lng?: number;
};

/** Opens the place in Kakao Map (the web's "지도 열기" link). */
export const placeMapUrl = (place: CoursePlace) => (
  place.lat !== undefined && place.lng !== undefined
    ? `https://map.kakao.com/link/map/${encodeURIComponent(place.name)},${place.lat},${place.lng}`
    : `https://map.kakao.com/link/search/${encodeURIComponent(place.name)}`
);

/**
 * The rule-made reason is a list joined by dots, and ends on "오전에 문을 여는 곳(공공데이터 영업시간 기준)".
 * The time is already above the name and the caution above the list, so only the parts about the place stay.
 */
export const shortReason = (reason: string) => {
  const parts = reason.split(' · ').filter((part) => !part.includes('문을 여는 곳'));
  return parts.length > 0 ? parts.slice(0, 2).join(' · ') : reason;
};

const Link = ({ label, place, url }: { label: string; place: string; url: string }) => (
  <Pressable accessibilityRole="link" accessibilityLabel={`${place} ${label}`} hitSlop={4} onPress={() => openMap(url)} style={styles.link}>
    <Text style={styles.linkText}>{label}</Text>
  </Pressable>
);

type Props = {
  places: CoursePlace[];
  /** What the course is about, in one or two sentences. */
  summary?: string;
  /** The server's own note on what it checked. */
  notice?: string;
  apiBase: string;
  tripState: 'idle' | 'starting' | 'failed';
  /** Without it there is no trip screen to open, so no start button. */
  onStart?: () => void;
  onAsk: () => void;
};

/**
 * A finished course: the map, the places in order with a line about each, and the two things to do next.
 * The chat used to share this screen with the course, which cut the cards and kept old answers in view.
 */
export default function BotCourse({ places, summary, notice, apiBase, tripState, onStart, onAsk }: Props) {
  // The list uses the map's numbers, so a place without a position has none.
  const pinned = places.filter(hasPoint);
  return (
    <View testID="kride-focus-course" style={styles.screen}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View testID="kride-focus-map-region" style={styles.mapRegion}>
          <KrideMap markers={pinned} style={styles.map} />
          <View pointerEvents="none" style={styles.mapBadge}>
            <Text style={styles.mapBadgeText}>{`${places.length}개 장소`}</Text>
          </View>
        </View>
        <View style={styles.list}>
          <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.heading}>
            {places.length > 1 ? `${places.length}곳을 순서대로 가요` : '이곳에 가요'}
          </Text>
          {summary ? <Text style={styles.summary}>{summary}</Text> : null}
          {places.some((place) => place.unverified) ? (
            <Text style={styles.caution}>영업시간은 가기 전에 한 번 더 확인해 주세요.</Text>
          ) : null}
          {places.map((place, index) => {
            const here = hasPoint(place) ? place : null;
            return (
              <View key={`${place.name}-${index}`} style={styles.card}>
                <View style={styles.number}>
                  <Text style={styles.numberText}>{here ? pinned.indexOf(here) + 1 : '·'}</Text>
                </View>
                <View style={styles.copy}>
                  {place.label ? <Text style={styles.label}>{place.label}</Text> : null}
                  <Text style={styles.name}>{place.name}</Text>
                  {place.description ? <Text style={styles.description}>{place.description}</Text> : null}
                  <View style={styles.links}>
                    <Link label="지도 보기" place={place.name} url={placeMapUrl(place)} />
                    {here ? <Link label="길찾기" place={place.name} url={kakaoDirections(here)} /> : null}
                  </View>
                  {here ? <ArrivalCardLeaf realOnly testID={`arrival-card-${index}`} data={here} apiBase={apiBase} /> : null}
                </View>
              </View>
            );
          })}
          {places.some((place) => place.byAi) ? <Text style={styles.small}>장소 설명은 AI가 쓴 글이에요.</Text> : null}
          {notice ? <Text style={styles.small}>{notice}</Text> : null}
        </View>
      </ScrollView>
      <View style={styles.footer}>
        {onStart ? (
          <Pressable accessibilityRole="button" disabled={tripState === 'starting'} onPress={onStart} style={styles.start}>
            <Text style={styles.startText}>{tripState === 'starting' ? '여행을 저장하는 중…' : '이 코스로 여행 시작하기'}</Text>
          </Pressable>
        ) : null}
        {tripState === 'failed' ? <Text accessibilityLiveRegion="polite" style={styles.failed}>여행을 시작하지 못했어요. 잠시 후 다시 눌러 주세요.</Text> : null}
        <Pressable accessibilityRole="button" onPress={onAsk} style={styles.ask}>
          <Text style={styles.askText}>여행봇에게 코스 바꿔 달라고 하기</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { flex: 1 },
  content: { paddingBottom: 16 },
  mapRegion: { height: 200, overflow: 'hidden' },
  map: { flex: 1 },
  mapBadge: { backgroundColor: 'rgba(9, 9, 11, 0.82)', borderRadius: 999, left: 12, paddingHorizontal: 12, paddingVertical: 7, position: 'absolute', top: 12 },
  mapBadgeText: { color: '#ffffff', fontSize: 11, fontWeight: '700' },
  list: { gap: 10, paddingHorizontal: 14, paddingTop: 14 },
  heading: { color: '#ffffff', fontSize: 18, fontWeight: '800' },
  summary: { color: '#d4d4d8', fontSize: 14, lineHeight: 21 },
  caution: { backgroundColor: '#3b2f0b', borderRadius: 10, color: '#fcd34d', fontSize: 13, lineHeight: 19, overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 8 },
  card: { backgroundColor: '#1f1f23', borderRadius: 16, flexDirection: 'row', gap: 11, padding: 12 },
  number: { alignItems: 'center', backgroundColor: '#e50914', borderRadius: 14, height: 28, justifyContent: 'center', width: 28 },
  numberText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
  copy: { flex: 1, minWidth: 0 },
  label: { color: '#a1a1aa', fontSize: 12 },
  name: { color: '#ffffff', fontSize: 16, fontWeight: '800', lineHeight: 22 },
  description: { color: '#d4d4d8', fontSize: 14, lineHeight: 20, marginTop: 2 },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 18 },
  link: { justifyContent: 'center', minHeight: 40 },
  linkText: { color: '#fca5a5', fontSize: 13, fontWeight: '700' },
  small: { color: '#a1a1aa', fontSize: 12, lineHeight: 18 },
  footer: { borderTopColor: '#27272a', borderTopWidth: StyleSheet.hairlineWidth, gap: 8, paddingHorizontal: 14, paddingVertical: 10 },
  start: { alignItems: 'center', backgroundColor: '#e50914', borderRadius: 14, justifyContent: 'center', minHeight: 48, paddingHorizontal: 12, paddingVertical: 8 },
  startText: { color: '#ffffff', fontSize: 15, fontWeight: '800', textAlign: 'center' },
  failed: { color: '#fecaca', fontSize: 12, textAlign: 'center' },
  ask: { backgroundColor: '#27272a', borderRadius: 13, justifyContent: 'center', minHeight: 44, paddingHorizontal: 14, paddingVertical: 8 },
  askText: { color: '#d4d4d8', fontSize: 14 },
});
