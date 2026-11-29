package com.domain.kride.domain.tour.service;

import com.domain.kride.domain.tour.client.TourApiClient;
import com.domain.kride.domain.tour.domain.HolyContentRepository;
import com.domain.kride.domain.tour.domain.HolyReviewAuditRepository;
import com.domain.kride.domain.tour.domain.TourPoi;
import com.domain.kride.domain.tour.domain.TourPoiRepository;
import com.domain.kride.domain.tour.dto.TourPoiDto;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyDouble;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 반경 후보 중 어떤 사진을 가져올지 고르는 규칙. */
class TourServiceImageBackfillTest {

    private TourPoiDto candidate(String title, String image) {
        return new TourPoiDto("c-" + title, "39", title, "주소", 127.0, 37.0, image, null, null, null, null, null, "1");
    }

    @Test
    @DisplayName("이름이 맞고 사진이 있는 후보를 고른다")
    void picksMatchingCandidateWithImage() {
        List<TourPoiDto> candidates = List.of(
                candidate("옆집분식", "https://img/other.jpg"),
                candidate("카페그루비", "https://img/groovy.jpg"));

        TourPoiDto match = TourService.bestImageMatch("카페 그루비", candidates);

        assertThat(match).isNotNull();
        assertThat(match.firstImage()).isEqualTo("https://img/groovy.jpg");
    }

    @Test
    @DisplayName("이름이 맞아도 사진이 없으면 고르지 않는다")
    void ignoresMatchingCandidateWithoutImage() {
        List<TourPoiDto> candidates = List.of(
                candidate("카페그루비", null),
                candidate("카페그루비", "  "));

        assertThat(TourService.bestImageMatch("카페 그루비", candidates)).isNull();
    }

    @Test
    @DisplayName("반경 안에 같은 장소가 없으면 아무것도 붙이지 않는다")
    void returnsNullWhenNothingMatches() {
        List<TourPoiDto> candidates = List.of(
                candidate("스타벅스 일산대화점", "https://img/a.jpg"),
                candidate("이마트 대화점", "https://img/b.jpg"));

        assertThat(TourService.bestImageMatch("커피파머", candidates)).isNull();
    }

    @Test
    @DisplayName("후보가 비었거나 제목이 없으면 null")
    void handlesEmptyInput() {
        assertThat(TourService.bestImageMatch("커피파머", List.of())).isNull();
        assertThat(TourService.bestImageMatch(null, List.of(candidate("커피파머", "https://img/a.jpg")))).isNull();
        assertThat(TourService.bestImageMatch("커피파머", null)).isNull();
    }

    @Test
    @DisplayName("여러 후보가 맞으면 더 비슷한 쪽을 고른다")
    void prefersTheCloserTitle() {
        List<TourPoiDto> candidates = List.of(
                candidate("광장시장 먹거리", "https://img/loose.jpg"),
                candidate("광장시장", "https://img/exact.jpg"));

        TourPoiDto match = TourService.bestImageMatch("광장시장", candidates);

        assertThat(match.firstImage()).isEqualTo("https://img/exact.jpg");
    }

    private TourPoi holy(long sqno, String title) {
        TourPoi poi = new TourPoi();
        poi.setPoiSqno(sqno);
        poi.setTitle(title);
        poi.setMapX(127.0);
        poi.setMapY(37.5);
        return poi;
    }

    @Test
    @DisplayName("이어달리기: after 다음 행부터 찾고, 마지막 검사 행 번호를 돌려준다")
    void backfillResumesFromCursor() {
        TourApiClient client = mock(TourApiClient.class);
        TourPoiRepository repo = mock(TourPoiRepository.class);
        TourService service = new TourService(client, repo, mock(HolyContentRepository.class), mock(HolyReviewAuditRepository.class));
        TourPoi miss = holy(101L, "아무도모르는골목");
        TourPoi hit = holy(205L, "반포한강공원 무지개분수");
        when(repo.findHolyPoisMissingImage(eq(TourService.SOURCE_TOURAPI), eq(TourService.REVIEW_APPROVED), eq(100L), any()))
                .thenReturn(List.of(miss, hit));
        when(client.locationBasedList(anyDouble(), anyDouble(), anyInt(), anyInt()))
                .thenReturn(List.of(candidate("반포한강공원", "https://img/banpo.jpg")));

        TourService.HolyImageBackfillResult result = service.backfillHolyImages(50, 300, 100L);

        verify(repo).findHolyPoisMissingImage(eq(TourService.SOURCE_TOURAPI), eq(TourService.REVIEW_APPROVED), eq(100L), any());
        assertThat(result.scanned()).isEqualTo(2);
        assertThat(result.filled()).isEqualTo(1);
        assertThat(result.skippedNoCandidate()).isEqualTo(1);
        assertThat(result.lastPoiSqno()).isEqualTo(205L);
        assertThat(miss.getFirstImage()).isNull();
        assertThat(hit.getFirstImage()).isEqualTo("https://img/banpo.jpg");
        assertThat(hit.getImageCredit()).isEqualTo(TourService.TOURAPI_IMAGE_CREDIT);
        assertThat(hit.getImageSourceUrl()).isEqualTo(TourService.TOURAPI_IMAGE_SOURCE_URL);
    }

    @Test
    @DisplayName("더 검사할 행이 없으면 after 를 그대로 돌려준다")
    void backfillReturnsCursorWhenDone() {
        TourPoiRepository repo = mock(TourPoiRepository.class);
        TourService service = new TourService(mock(TourApiClient.class), repo, mock(HolyContentRepository.class), mock(HolyReviewAuditRepository.class));
        when(repo.findHolyPoisMissingImage(any(), any(), eq(9000L), any())).thenReturn(List.of());

        TourService.HolyImageBackfillResult result = service.backfillHolyImages(100, 300, 9000L);

        assertThat(result.scanned()).isZero();
        assertThat(result.lastPoiSqno()).isEqualTo(9000L);
    }
}
