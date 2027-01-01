package com.domain.kride.domain.tour.service;

import com.domain.kride.domain.tour.client.TourApiClient;
import com.domain.kride.domain.tour.domain.HolyContentRepository;
import com.domain.kride.domain.tour.domain.TourPoi;
import com.domain.kride.domain.tour.domain.TourPoiRepository;
import com.domain.kride.domain.tour.dto.HolyContentOptionDto;
import com.domain.kride.domain.tour.dto.HolyPoiDto;
import com.domain.kride.domain.tour.dto.HolyReviewItemDto;
import com.domain.kride.domain.tour.dto.TourRegionDto;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;

import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.Pageable;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * 성지(HOLY) POI 조회 순수 단위 테스트 — Spring 컨텍스트·DB 불필요, 리포지토리 모킹.
 * Epic #74 · Dev-4(#96-A).
 */
class TourServiceHolyTest {

    private TourApiClient tourApiClient;
    private TourPoiRepository tourPoiRepository;
    private HolyContentRepository holyContentRepository;
    private TourService tourService;

    @BeforeEach
    void setUp() {
        tourApiClient = mock(TourApiClient.class);
        tourPoiRepository = mock(TourPoiRepository.class);
        holyContentRepository = mock(HolyContentRepository.class);
        tourService = new TourService(tourApiClient, tourPoiRepository, holyContentRepository, mock(com.domain.kride.domain.tour.domain.HolyReviewAuditRepository.class));
    }

    private TourPoi holy(String contentId, String title, String artist) {
        TourPoi p = new TourPoi();
        p.setContentId(contentId);
        p.setContentTypeId("HOLY");
        p.setSource("SEED");
        p.setTitle(title);
        p.setMapX(127.0);
        p.setMapY(37.5);
        p.setArtist(artist);
        p.setFandomInfo("팬덤 정보");
        p.setRecommendReason("추천 이유");
        p.setReviewStatus("APPROVED");
        return p;
    }

    @Test
    @DisplayName("아티스트 성지는 그 아티스트의 근거 상태만 붙이고, 지역이 없으면 전국으로 찾는다")
    void holyByArtistUsesThatArtistsEvidence() {
        TourPoi verified = holy("holy-v", "확정 성지", "소녀시대");
        verified.setPoiSqno(20L);
        TourPoi pending = holy("holy-w", "확인 필요 성지", "소녀시대");
        pending.setPoiSqno(21L);
        when(tourPoiRepository.findHolyPoisByArtist(TourService.SOURCE_TOURAPI, TourService.REVIEW_APPROVED, "", 18L, TourService.HOLY_MAX_RESULTS))
                .thenReturn(List.of(verified, pending));
        when(tourPoiRepository.findEvidenceBadgesForArtist(List.of(20L, 21L), 18L))
                .thenReturn(java.util.Collections.singletonList(new Object[]{21L, "PENDING"}));

        List<HolyPoiDto> result = tourService.getHolyPoisByArtist(null, 18L);

        assertThat(result).extracting(HolyPoiDto::title).containsExactly("확정 성지", "확인 필요 성지");
        assertThat(result).extracting(HolyPoiDto::verificationStatus).containsExactly(null, "PENDING");
        verify(tourPoiRepository, never()).findEvidenceBadges(any());
    }

    @Test
    @DisplayName("아티스트 목록은 이름·장소 수·지역 수를 명단 순서대로 돌려준다")
    void holyArtistsListsCounts() {
        when(tourPoiRepository.findHolyArtists(TourService.SOURCE_TOURAPI, TourService.REVIEW_APPROVED))
                .thenReturn(List.of(new Object[]{1L, "BTS", 51L, 11L}, new Object[]{18L, "태연(Taeyeon)", 31L, 8L}));

        assertThat(tourService.getHolyArtists())
                .extracting(a -> a.artistId() + ":" + a.name() + ":" + a.poiCount() + ":" + a.regionCount())
                .containsExactly("1:BTS:51:11", "18:태연(Taeyeon):31:8");
    }

    @Test
    @DisplayName("근거 상태대로 PENDING('확인 필요')·UNOFFICIAL('비공식')을 붙이고, 근거가 없으면 null")
    void holyMarksPendingAndUnofficialEvidence() {
        TourPoi pending = holy("holy-p", "성지P", "SEVENTEEN");
        pending.setPoiSqno(10L);
        TourPoi plain = holy("holy-q", "성지Q", "SEVENTEEN");
        plain.setPoiSqno(11L);
        TourPoi unofficial = holy("holy-u", "성지U", "BTS");
        unofficial.setPoiSqno(12L);
        TourPoi unsaved = holy("holy-n", "성지N", "BTS");
        when(tourPoiRepository.findHolyPoisByRegion(
                eq("TOURAPI"), eq("APPROVED"), isNull(), isNull(), isNull(), isNull(), isNull(), any(Pageable.class)))
                .thenReturn(List.of(pending, plain, unofficial, unsaved));
        when(tourPoiRepository.findEvidenceBadges(any())).thenReturn(List.of(
                new Object[]{10L, "PENDING"},
                new Object[]{12, "UNOFFICIAL"},
                new Object[]{11L, "SOMETHING_ELSE"}));

        List<HolyPoiDto> result = tourService.getHolyPois();

        assertThat(result).extracting(HolyPoiDto::verificationStatus)
                .containsExactly("PENDING", null, "UNOFFICIAL", null);
    }

    @Test
    @DisplayName("작품/아티스트 화면은 그 콘텐츠 아티스트의 근거로만 '확인 필요'를 판단한다")
    void holyPendingIsScopedToContentArtist() {
        TourPoi shared = holy("holy-s", "광안리해수욕장", "ATEEZ");
        shared.setPoiSqno(2212L);
        when(tourPoiRepository.findHolyPoisByRegion(
                eq("TOURAPI"), eq("APPROVED"), isNull(), isNull(), isNull(), eq(527L), isNull(), any(Pageable.class)))
                .thenReturn(List.of(shared));
        when(tourPoiRepository.findEvidenceBadgesForContent(any(), eq(527L))).thenReturn(List.of());

        List<HolyPoiDto> result = tourService.getHolyPois(null, null, null, 527L);

        assertThat(result).extracting(HolyPoiDto::verificationStatus).containsExactly((String) null);
        verify(tourPoiRepository, never()).findEvidenceBadges(any());
    }

    @Test
    @DisplayName("확정 근거가 있는 장소만 verified=true, 확정 근거 조회가 실패하면 모름(null)")
    void holyMarksVerifiedOnlyWithEvidence() {
        TourPoi sure = holy("holy-v", "성지V", "BTS");
        sure.setPoiSqno(20L);
        TourPoi unknown = holy("holy-w", "성지W", "BTS");
        unknown.setPoiSqno(21L);
        when(tourPoiRepository.findHolyPoisByRegion(
                eq("TOURAPI"), eq("APPROVED"), isNull(), isNull(), isNull(), isNull(), isNull(), any(Pageable.class)))
                .thenReturn(List.of(sure, unknown));
        when(tourPoiRepository.findVerifiedPoiSqnos(any())).thenReturn(List.of(20L))
                .thenThrow(new RuntimeException("no table"));

        assertThat(tourService.getHolyPois()).extracting(HolyPoiDto::verified).containsExactly(true, false);
        assertThat(tourService.getHolyPois()).extracting(HolyPoiDto::verified).containsExactly((Boolean) null, null);
    }

    @Test
    @DisplayName("근거 상태 조회가 실패해도 성지 목록은 표시 없이 돌려준다")
    void holyIgnoresEvidenceLookupFailure() {
        TourPoi poi = holy("holy-p", "성지P", "SEVENTEEN");
        poi.setPoiSqno(10L);
        when(tourPoiRepository.findHolyPoisByRegion(
                eq("TOURAPI"), eq("APPROVED"), isNull(), isNull(), isNull(), isNull(), isNull(), any(Pageable.class)))
                .thenReturn(List.of(poi));
        when(tourPoiRepository.findEvidenceBadges(any())).thenThrow(new RuntimeException("no table"));

        assertThat(tourService.getHolyPois()).extracting(HolyPoiDto::verificationStatus).containsExactly((String) null);
    }

    @Test
    @DisplayName("성지 조회는 공공(TOURAPI) 제외 + APPROVED만, 상한(Pageable)과 함께 요청한다")
    void holyQueryUsesApprovedNonTourapiFilter() {
        when(tourPoiRepository.findHolyPoisByRegion(
                eq("TOURAPI"), eq("APPROVED"), isNull(), isNull(), isNull(), isNull(), isNull(), any(Pageable.class)))
                .thenReturn(List.of(holy("holy-a", "성지A", "BTS")));

        List<HolyPoiDto> result = tourService.getHolyPois();

        assertThat(result).hasSize(1);
        ArgumentCaptor<Pageable> pageable = ArgumentCaptor.forClass(Pageable.class);
        verify(tourPoiRepository).findHolyPoisByRegion(
                eq("TOURAPI"), eq("APPROVED"), isNull(), isNull(), isNull(), isNull(), isNull(), pageable.capture());
        assertThat(pageable.getValue().getPageSize()).isEqualTo(TourService.HOLY_MAX_RESULTS);
        verifyNoInteractions(tourApiClient); // 성지는 TourAPI를 타지 않는다
    }

    @Test
    @DisplayName("엔티티 → DTO 매핑에 성지 확장 필드(artist/fandomInfo/recommendReason)가 보존된다")
    void dtoCarriesHolyFields() {
        TourPoi holy = holy("holy-b", "성지B", "aespa");
        holy.setFirstImage("https://images.example.com/holy-b.jpg");
        holy.setImageSourceUrl("https://commons.wikimedia.org/wiki/File:Holy-b.jpg");
        holy.setImageCredit("Photographer · CC BY 4.0");
        when(tourPoiRepository.findHolyPoisByRegion(
                eq("TOURAPI"), eq("APPROVED"), isNull(), isNull(), isNull(), isNull(), isNull(), any(Pageable.class)))
                .thenReturn(List.of(holy));

        HolyPoiDto dto = tourService.getHolyPois().get(0);

        assertThat(dto.contentId()).isEqualTo("holy-b");
        assertThat(dto.title()).isEqualTo("성지B");
        assertThat(dto.artist()).isEqualTo("aespa");
        assertThat(dto.fandomInfo()).isEqualTo("팬덤 정보");
        assertThat(dto.recommendReason()).isEqualTo("추천 이유");
        assertThat(dto.mapX()).isEqualTo(127.0);
        assertThat(dto.mapY()).isEqualTo(37.5);
        assertThat(dto.firstImage()).isEqualTo("https://images.example.com/holy-b.jpg");
        assertThat(dto.imageSourceUrl()).contains("commons.wikimedia.org");
        assertThat(dto.imageCredit()).isEqualTo("Photographer · CC BY 4.0");
    }

    @Test
    @DisplayName("결과가 없으면 빈 리스트를 반환한다(프론트는 시드 폴백 사용)")
    void emptyResultReturnsEmptyList() {
        when(tourPoiRepository.findHolyPoisByRegion(
                eq("TOURAPI"), eq("APPROVED"), isNull(), isNull(), isNull(), isNull(), isNull(), any(Pageable.class)))
                .thenReturn(List.of());

        assertThat(tourService.getHolyPois()).isEmpty();
    }

    @Test
    @DisplayName("성지 조회는 선택한 시·도와 시·군·구 코드를 함께 적용한다")
    void holyQueryUsesSelectedRegion() {
        TourPoi poi = holy("holy-jongno", "종로 성지", "BTS");
        poi.setAreaCode("1");
        poi.setSigunguCode("23");
        when(tourPoiRepository.findHolyPoisByRegion(
                eq("TOURAPI"), eq("APPROVED"), eq("1"), eq("23"), isNull(), isNull(), isNull(), any(Pageable.class)))
                .thenReturn(List.of(poi));

        HolyPoiDto result = tourService.getHolyPois("1", "23").get(0);

        assertThat(result.areaCode()).isEqualTo("1");
        assertThat(result.sigunguCode()).isEqualTo("23");
        verify(tourPoiRepository).findHolyPoisByRegion(
                eq("TOURAPI"), eq("APPROVED"), eq("1"), eq("23"), isNull(), isNull(), isNull(), any(Pageable.class));
    }

    @Test
    @DisplayName("전국 시드(V90)용 시·군·구 이름 필터가 리포지토리로 전달된다")
    void holyQueryPassesSigunguName() {
        when(tourPoiRepository.findHolyPoisByRegion(
                eq("TOURAPI"), eq("APPROVED"), eq("31"), eq(""), eq("고양시"), isNull(), isNull(), any(Pageable.class)))
                .thenReturn(List.of(holy("kride-media-1", "커피파머", "가족입니다")));

        assertThat(tourService.getHolyPois("31", "", "고양시")).hasSize(1);
        verify(tourPoiRepository).findHolyPoisByRegion(
                eq("TOURAPI"), eq("APPROVED"), eq("31"), eq(""), eq("고양시"), isNull(), isNull(), any(Pageable.class));
    }

    @Test
    @DisplayName("작품/아티스트 필터(contentSqno)가 리포지토리로 전달된다")
    void holyQueryPassesContentFilter() {
        when(tourPoiRepository.findHolyPoisByRegion(
                eq("TOURAPI"), eq("APPROVED"), isNull(), isNull(), isNull(), eq(77L), isNull(), any(Pageable.class)))
                .thenReturn(List.of(holy("kride-media-9", "촬영 카페", "김비서가 왜 그럴까")));

        assertThat(tourService.getHolyPois(null, null, null, 77L)).hasSize(1);
        verify(tourPoiRepository).findHolyPoisByRegion(
                eq("TOURAPI"), eq("APPROVED"), isNull(), isNull(), isNull(), eq(77L), isNull(), any(Pageable.class));
    }

    @Test
    @DisplayName("성지 맛집 칩은 kind=FOOD로 식당·카페 촬영지(HOLY_FOOD)만 요청한다")
    void holyQueryPassesFoodKind() {
        TourPoi cafe = holy("kride-media-3", "카페 그루비", "(아는 건 별로 없지만) 가족입니다");
        cafe.setContentTypeId("HOLY_FOOD");
        when(tourPoiRepository.findHolyPoisByRegion(
                eq("TOURAPI"), eq("APPROVED"), eq("31"), isNull(), isNull(), isNull(), eq("FOOD"), any(Pageable.class)))
                .thenReturn(List.of(cafe));

        assertThat(tourService.getHolyPois("31", null, null, null, "FOOD")).hasSize(1);
        verify(tourPoiRepository).findHolyPoisByRegion(
                eq("TOURAPI"), eq("APPROVED"), eq("31"), isNull(), isNull(), isNull(), eq("FOOD"), any(Pageable.class));
    }

    @Test
    @DisplayName("작품 선택지 검색은 입력을 정규화하고 상한을 1~50으로 강제한다")
    void contentSearchNormalizesInputsAndClampsLimit() {
        HolyContentRepository.HolyContentOption option = mock(HolyContentRepository.HolyContentOption.class);
        when(option.getContentSqno()).thenReturn(5L);
        when(option.getName()).thenReturn("김비서가 왜 그럴까");
        when(option.getCategory()).thenReturn("drama");
        when(option.getPoiCount()).thenReturn(12L);
        when(holyContentRepository.searchOptions(eq("김비서"), eq(""), any(Pageable.class)))
                .thenReturn(List.of(option));

        List<HolyContentOptionDto> result = tourService.searchHolyContents("  김비서 ", null, 500);

        assertThat(result).hasSize(1);
        assertThat(result.get(0).name()).isEqualTo("김비서가 왜 그럴까");
        assertThat(result.get(0).poiCount()).isEqualTo(12L);
        ArgumentCaptor<Pageable> pageable = ArgumentCaptor.forClass(Pageable.class);
        verify(holyContentRepository).searchOptions(eq("김비서"), eq(""), pageable.capture());
        assertThat(pageable.getValue().getPageSize()).isEqualTo(50); // 500 → 상한 50
    }

    @Test
    @DisplayName("TourAPI 장애 시 시/도 목록은 전국 상수로 폴백한다(서울 쪼그라듦 방지)")
    void areasFallBackToNationwideConstantOnFailure() {
        when(tourApiClient.areaCodes("")).thenThrow(new IllegalStateException("TOUR_API_KEY is not configured"));

        List<TourRegionDto> areas = tourService.getAreas("");

        assertThat(areas).hasSize(17);
        assertThat(areas).extracting(TourRegionDto::code).contains("1", "31", "39");
        assertThat(areas).extracting(TourRegionDto::name).contains("서울", "경기", "제주");

        // 시·군·구 목록은 폴백하지 않는다(프론트가 '지역 전체' 탐색으로 처리).
        when(tourApiClient.areaCodes("31")).thenThrow(new IllegalStateException("down"));
        assertThatThrownBy(() -> tourService.getAreas("31")).isInstanceOf(IllegalStateException.class);
    }

    @Test
    @DisplayName("지역 카탈로그는 TTL 안에서 같은 TourAPI 결과를 재사용한다")
    void regionCatalogUsesShortTtlCache() {
        when(tourApiClient.areaCodes(""))
                .thenReturn(List.of(new TourRegionDto("1", "서울"), new TourRegionDto("31", "경기도")));

        assertThat(tourService.getAreas("")).extracting(TourRegionDto::code)
                .containsExactly("1", "31");
        assertThat(tourService.getAreas(null)).hasSize(2);

        verify(tourApiClient, times(1)).areaCodes("");
    }

    // ── 검수(2차) ──

    @Test
    @DisplayName("검수 대기 큐는 PENDING 상태만 조회한다")
    void pendingQueueQueriesPendingOnly() {
        when(tourPoiRepository.findBySourceNotAndReviewStatusOrderByPoiSqnoAsc("TOURAPI", "PENDING"))
                .thenReturn(List.of(holy("holy-p", "대기성지", "IVE")));

        List<HolyReviewItemDto> queue = tourService.getPendingHolyPois();

        assertThat(queue).hasSize(1);
        assertThat(queue.get(0).title()).isEqualTo("대기성지");
        verify(tourPoiRepository).findBySourceNotAndReviewStatusOrderByPoiSqnoAsc("TOURAPI", "PENDING");
    }

    @Test
    @DisplayName("APPROVE 액션은 APPROVED로 저장하고 검수자·시각을 기록한다")
    void approveSetsApprovedWithReviewer() {
        TourPoi pending = holy("holy-p", "대기성지", "IVE");
        pending.setPoiSqno(10L);
        pending.setReviewStatus("PENDING");
        when(tourPoiRepository.findForReview(10L)).thenReturn(Optional.of(pending));
        when(tourPoiRepository.save(any(TourPoi.class))).thenAnswer(inv -> inv.getArgument(0));

        HolyReviewItemDto result = tourService.reviewHolyPoi(10L, "APPROVE", "adminUser", "확인 가능한 근거 부족");

        assertThat(result.reviewStatus()).isEqualTo("APPROVED");
        assertThat(result.reviewedBy()).isEqualTo("adminUser");
        assertThat(result.reviewedAt()).isNotNull();
    }

    @Test
    @DisplayName("REJECT 액션은 REJECTED로 저장한다")
    void rejectSetsRejected() {
        TourPoi pending = holy("holy-r", "반려성지", "다수");
        pending.setPoiSqno(11L);
        pending.setReviewStatus("PENDING");
        when(tourPoiRepository.findForReview(11L)).thenReturn(Optional.of(pending));
        when(tourPoiRepository.save(any(TourPoi.class))).thenAnswer(inv -> inv.getArgument(0));

        assertThat(tourService.reviewHolyPoi(11L, "reject", "adminUser", "확인 가능한 근거 부족").reviewStatus())
                .isEqualTo("REJECTED");
    }

    @Test
    @DisplayName("잘못된 action·없는 poiSqno·공공(TOURAPI) 행은 IllegalArgumentException")
    void invalidReviewRequestsThrow() {
        TourPoi pending = holy("holy-x", "성지X", "다수");
        pending.setPoiSqno(12L);
        pending.setReviewStatus("PENDING");
        when(tourPoiRepository.findForReview(12L)).thenReturn(Optional.of(pending));
        when(tourPoiRepository.findForReview(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> tourService.reviewHolyPoi(12L, "DELETE", "admin", "확인 가능한 근거 부족"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> tourService.reviewHolyPoi(99L, "APPROVE", "admin", "확인 가능한 근거 부족"))
                .isInstanceOf(IllegalArgumentException.class);

        TourPoi publicPoi = holy("tourapi-1", "공공POI", null);
        publicPoi.setPoiSqno(13L);
        publicPoi.setSource("TOURAPI");
        when(tourPoiRepository.findForReview(13L)).thenReturn(Optional.of(publicPoi));
        assertThatThrownBy(() -> tourService.reviewHolyPoi(13L, "APPROVE", "admin", "확인 가능한 근거 부족"))
                .isInstanceOf(IllegalArgumentException.class);

        TourPoi alreadyReviewed = holy("holy-reviewed", "검수완료", "BTS");
        alreadyReviewed.setPoiSqno(14L);
        alreadyReviewed.setSource("UGC");
        when(tourPoiRepository.findForReview(14L)).thenReturn(Optional.of(alreadyReviewed));
        assertThatThrownBy(() -> tourService.reviewHolyPoi(14L, "REJECT", "admin", "확인 가능한 근거 부족"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("PENDING");

        verify(tourPoiRepository, never()).save(any(TourPoi.class));
    }

    @Test
    @DisplayName("UGC 제보는 출처와 제출자를 보존한 PENDING 성지로 저장한다")
    void ugcSubmissionCreatesPendingPoi() {
        when(tourPoiRepository.findFirstBySourceUrlAndReviewStatus("https://example.com/fact", "PENDING"))
                .thenReturn(Optional.empty());
        when(tourPoiRepository.saveAndFlush(any(TourPoi.class))).thenAnswer(inv -> {
            TourPoi poi = inv.getArgument(0);
            assertThat(poi.getSource()).isEqualTo("UGC");
            assertThat(poi.getReviewStatus()).isEqualTo("PENDING");
            assertThat(poi.getSubmittedBy()).isEqualTo(7L);
            poi.setPoiSqno(101L);
            return poi;
        });

        HolyReviewItemDto result = tourService.submitHolyPoi("서울숲 촬영지", "서울 성동구", 127.04, 37.54,
                "BTS", "공개 출처로 촬영 사실을 확인했습니다.", "https://example.com/fact", 7L);

        assertThat(result.source()).isEqualTo("UGC");
        assertThat(result.reviewStatus()).isEqualTo("PENDING");
        verify(tourPoiRepository).saveAndFlush(any(TourPoi.class));
    }

    @Test
    @DisplayName("동일 출처의 PENDING 제보는 중복 등록하지 않는다")
    void duplicatePendingSourceIsRejected() {
        when(tourPoiRepository.existsBySourceAndSourceUrlAndReviewStatusIn("UGC", "https://example.com/fact", List.of("PENDING", "APPROVED")))
                .thenReturn(true);

        assertThatThrownBy(() -> tourService.submitHolyPoi("서울숲", "서울", 127.04, 37.54,
                "BTS", "확인된 사실", "https://example.com/fact", 7L))
                .isInstanceOf(org.springframework.web.server.ResponseStatusException.class)
                .hasMessageContaining("already pending");
        verify(tourPoiRepository, never()).save(any(TourPoi.class));
    }

    @Test
    @DisplayName("출처 URL과 한국 좌표가 유효하지 않으면 UGC 제보를 거부한다")
    void invalidUgcSubmissionIsRejected() {
        assertThatThrownBy(() -> tourService.submitHolyPoi("서울숲", "서울", 10.0, 10.0,
                "BTS", "확인된 사실", "not-a-url", 7L))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> tourService.submitHolyPoi("서울숲", "서울", 127.04, 37.54,
                "BTS", "확인된 사실", "https://", 7L))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("with a host");
        assertThatThrownBy(() -> tourService.submitHolyPoi("서울숲", "서울", Double.NaN, 37.54,
                "BTS", "확인된 사실", "https://example.com/fact", 7L))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("South Korea");
        verify(tourPoiRepository, never()).save(any(TourPoi.class));
    }
}
