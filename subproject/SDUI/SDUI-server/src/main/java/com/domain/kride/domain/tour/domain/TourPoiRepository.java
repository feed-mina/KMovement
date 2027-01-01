package com.domain.kride.domain.tour.domain;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

/**
 * tour_poi 리포지토리 — 성지(비공공) POI 조회.
 * Epic #74 · Dev-4(#96-A).
 */
@Repository
public interface TourPoiRepository extends JpaRepository<TourPoi, Long> {

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM TourPoi p WHERE p.poiSqno=:id")
    Optional<TourPoi> findForReview(@Param("id") Long id);

    boolean existsBySourceAndSourceUrlAndReviewStatusIn(String source,String sourceUrl,List<String> statuses);

    /** 성지 목록: 공공(TOURAPI) 제외 + 승인분만. idx_tour_poi_holy 부분 인덱스 사용. */
    List<TourPoi> findBySourceNotAndReviewStatusOrderByPoiSqnoAsc(String excludedSource, String reviewStatus);

    /**
     * 시·군·구는 두 갈래로 매칭한다: 초기 서울 시드는 TourAPI sigungu_code 를,
     * 전국 시드(V90, kcisa_media_2023)는 코드가 없어 주소 문자열(:sigunguName)을 쓴다.
     * :contentSqno 가 오면 작품/아티스트 링크(V91)가 있는 성지만 남긴다.
     * :kind='FOOD' 는 식당·카페 촬영지(HOLY_FOOD, V92)만 — '성지 맛집' 칩.
     * 결과 상한은 Pageable 로 건다(전국 시드 이후 지역당 수천 행 가능).
     */
    @Query("""
            SELECT p FROM TourPoi p
            WHERE p.source <> :excludedSource
              AND p.reviewStatus = :reviewStatus
              AND (:areaCode IS NULL OR :areaCode = '' OR p.areaCode = :areaCode)
              AND (
                    ((:sigunguCode IS NULL OR :sigunguCode = '') AND (:sigunguName IS NULL OR :sigunguName = ''))
                 OR (:sigunguCode IS NOT NULL AND :sigunguCode <> '' AND p.sigunguCode = :sigunguCode)
                 OR (:sigunguName IS NOT NULL AND :sigunguName <> '' AND p.addr LIKE CONCAT('%', :sigunguName, '%'))
              )
              AND (:contentSqno IS NULL OR EXISTS (
                    SELECT 1 FROM HolyContentPoi l
                    WHERE l.poiSqno = p.poiSqno AND l.contentSqno = :contentSqno))
              AND (:kind IS NULL OR :kind = ''
                   OR (:kind = 'FOOD' AND p.contentTypeId = 'HOLY_FOOD'))
            ORDER BY CASE WHEN p.source = 'UGC' THEN 0 ELSE 1 END,
                     CASE WHEN p.source = 'UGC' THEN p.reviewedAt END DESC,
                     p.poiSqno ASC
            """)
    List<TourPoi> findHolyPoisByRegion(
            @Param("excludedSource") String excludedSource,
            @Param("reviewStatus") String reviewStatus,
            @Param("areaCode") String areaCode,
            @Param("sigunguCode") String sigunguCode,
            @Param("sigunguName") String sigunguName,
            @Param("contentSqno") Long contentSqno,
            @Param("kind") String kind,
            Pageable pageable);

    Optional<TourPoi> findFirstBySourceUrlAndReviewStatus(String sourceUrl, String reviewStatus);

    /**
     * 아티스트(:artistId)에 이어진 성지 — 취소(REVOKED)가 아닌 근거가 있는 승인 장소.
     * 확정 → 비공식 → 확인 필요 순, 그 안에서는 뮤직비디오 → 방송·방문 → 앨범 사진 순으로 돌려준다.
     * :areaCode 가 빈 문자열이면 전국.
     */
    @Query(value = """
            SELECT p.* FROM tour_poi p
            JOIN (
                SELECT e.poi_sqno,
                       min(CASE e.status WHEN 'VERIFIED' THEN 0 WHEN 'UNOFFICIAL' THEN 1 ELSE 2 END) AS status_rank,
                       min(CASE e.action WHEN 'MV' THEN 0 WHEN 'CONTENT_VISIT' THEN 1 WHEN 'ALBUM_PHOTO' THEN 2 ELSE 3 END) AS action_rank
                FROM artist_place_evidence e
                JOIN artist a ON a.artist_id = e.artist_id AND a.approved_yn = 'Y'
                WHERE e.artist_id = :artistId AND e.status <> 'REVOKED'
                GROUP BY e.poi_sqno
            ) r ON r.poi_sqno = p.poi_sqno
            WHERE p.source <> :excludedSource
              AND p.review_status = :reviewStatus
              AND (:areaCode = '' OR p.area_code = :areaCode)
            ORDER BY r.status_rank, r.action_rank, p.poi_sqno
            LIMIT :maxRows
            """, nativeQuery = true)
    List<TourPoi> findHolyPoisByArtist(
            @Param("excludedSource") String excludedSource,
            @Param("reviewStatus") String reviewStatus,
            @Param("areaCode") String areaCode,
            @Param("artistId") Long artistId,
            @Param("maxRows") int maxRows);

    /** 아티스트 화면용 표시 상태 — 그 아티스트의 근거만 본다. [poi_sqno, 'UNOFFICIAL' | 'PENDING']. */
    @Query(value = """
            SELECT e.poi_sqno,
                   CASE WHEN bool_or(e.status = 'UNOFFICIAL') THEN 'UNOFFICIAL' ELSE 'PENDING' END
            FROM artist_place_evidence e
            WHERE e.poi_sqno IN (:poiSqnos) AND e.artist_id = :artistId AND e.status IN ('PENDING', 'UNOFFICIAL')
              AND NOT EXISTS (
                    SELECT 1 FROM artist_place_evidence v
                    WHERE v.poi_sqno = e.poi_sqno AND v.artist_id = :artistId AND v.status = 'VERIFIED'
                      AND v.verified_at <= now() AND v.review_by > now())
            GROUP BY e.poi_sqno
            """, nativeQuery = true)
    List<Object[]> findEvidenceBadgesForArtist(@Param("poiSqnos") java.util.Collection<Long> poiSqnos,
                                               @Param("artistId") Long artistId);

    /**
     * 성지가 있는 공개 아티스트 목록 — [artist_id, name_ko, 장소 수, 지역 수], 명단 순서.
     * 코스 만들기의 아티스트 선택지에 쓴다.
     */
    @Query(value = """
            SELECT a.artist_id, a.name_ko, count(DISTINCT p.poi_sqno), count(DISTINCT p.area_code)
            FROM artist a
            JOIN artist_place_evidence e ON e.artist_id = a.artist_id AND e.status <> 'REVOKED'
            JOIN tour_poi p ON p.poi_sqno = e.poi_sqno AND p.source <> :excludedSource AND p.review_status = :reviewStatus
            WHERE a.approved_yn = 'Y'
            GROUP BY a.artist_id, a.name_ko, a.sort_order
            ORDER BY a.sort_order, a.artist_id
            """, nativeQuery = true)
    List<Object[]> findHolyArtists(@Param("excludedSource") String excludedSource,
                                   @Param("reviewStatus") String reviewStatus);

    /**
     * 확정(VERIFIED) 근거가 없는 장소의 표시 상태 — [poi_sqno, 'UNOFFICIAL' | 'PENDING'].
     * 비공식(UNOFFICIAL) 근거가 하나라도 있으면 '비공식', 검수 대기(PENDING)뿐이면 '확인 필요'.
     * 유효한 VERIFIED 근거가 하나라도 있으면 제외한다. 근거 행이 없는 장소도 포함하지 않는다.
     */
    @Query(value = """
            SELECT e.poi_sqno,
                   CASE WHEN bool_or(e.status = 'UNOFFICIAL') THEN 'UNOFFICIAL' ELSE 'PENDING' END
            FROM artist_place_evidence e
            WHERE e.poi_sqno IN (:poiSqnos) AND e.status IN ('PENDING', 'UNOFFICIAL')
              AND NOT EXISTS (
                    SELECT 1 FROM artist_place_evidence v
                    WHERE v.poi_sqno = e.poi_sqno AND v.status = 'VERIFIED'
                      AND v.verified_at <= now() AND v.review_by > now())
            GROUP BY e.poi_sqno
            """, nativeQuery = true)
    List<Object[]> findEvidenceBadges(@Param("poiSqnos") java.util.Collection<Long> poiSqnos);

    /** 유효한 확정(VERIFIED) 근거가 있는 장소 번호. 아티스트는 가리지 않는다. */
    @Query(value = """
            SELECT DISTINCT e.poi_sqno FROM artist_place_evidence e
            WHERE e.poi_sqno IN (:poiSqnos) AND e.status = 'VERIFIED'
              AND e.verified_at <= now() AND e.review_by > now()
            """, nativeQuery = true)
    List<Number> findVerifiedPoiSqnos(@Param("poiSqnos") java.util.Collection<Long> poiSqnos);

    /**
     * 작품/아티스트(:contentSqno) 화면용 — 그 콘텐츠에 연결된 아티스트의 근거만 본다.
     * 같은 장소가 다른 아티스트로 PENDING이어도(예: 광안리해수욕장=ATEEZ) 이 화면에는 표시하지 않는다.
     */
    @Query(value = """
            SELECT e.poi_sqno,
                   CASE WHEN bool_or(e.status = 'UNOFFICIAL') THEN 'UNOFFICIAL' ELSE 'PENDING' END
            FROM artist_place_evidence e
            JOIN holy_content_artist hca ON hca.artist_id = e.artist_id AND hca.content_sqno = :contentSqno
            WHERE e.poi_sqno IN (:poiSqnos) AND e.status IN ('PENDING', 'UNOFFICIAL')
              AND NOT EXISTS (
                    SELECT 1 FROM artist_place_evidence v
                    JOIN holy_content_artist vh ON vh.artist_id = v.artist_id AND vh.content_sqno = :contentSqno
                    WHERE v.poi_sqno = e.poi_sqno AND v.status = 'VERIFIED'
                      AND v.verified_at <= now() AND v.review_by > now())
            GROUP BY e.poi_sqno
            """, nativeQuery = true)
    List<Object[]> findEvidenceBadgesForContent(@Param("poiSqnos") java.util.Collection<Long> poiSqnos,
                                                @Param("contentSqno") Long contentSqno);

    /**
     * 사진 보강 대상: 승인된 성지 중 대표 이미지가 없고 좌표가 있는 행.
     * 좌표가 없으면 TourAPI 반경 검색을 걸 수 없으므로 애초에 제외한다.
     * 한 번에 다 돌리면 TourAPI 쿼터를 넘기므로 Pageable 로 나눠 처리한다.
     *
     * <p>{@code afterPoiSqno} 는 이어달리기 지점이다. 맞는 사진을 못 찾은 행은 계속 비어 있으므로
     * 커서 없이 다시 돌리면 같은 앞쪽 행만 반복해서 검사하고 뒤쪽으로 나아가지 못한다.</p>
     */
    @Query("""
            SELECT p FROM TourPoi p
            WHERE p.source <> :excludedSource
              AND p.reviewStatus = :reviewStatus
              AND (p.firstImage IS NULL OR TRIM(p.firstImage) = '')
              AND p.mapX IS NOT NULL
              AND p.mapY IS NOT NULL
              AND p.poiSqno > :afterPoiSqno
            ORDER BY p.poiSqno ASC
            """)
    List<TourPoi> findHolyPoisMissingImage(
            @Param("excludedSource") String excludedSource,
            @Param("reviewStatus") String reviewStatus,
            @Param("afterPoiSqno") long afterPoiSqno,
            Pageable pageable);
}
