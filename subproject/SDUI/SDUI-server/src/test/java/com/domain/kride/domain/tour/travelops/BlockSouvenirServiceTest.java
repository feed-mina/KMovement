package com.domain.kride.domain.tour.travelops;

import com.domain.kride.domain.tour.travelops.dto.BlockSouvenirDtos.BlockSouvenir;
import com.domain.kride.domain.tour.travelops.dto.BlockSouvenirDtos.BlockSouvenirImport;
import com.domain.kride.domain.tour.travelops.repository.BlockSouvenirRepository;
import com.domain.kride.domain.tour.travelops.service.BlockSouvenirService;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 블록 기념품 규칙(입력 검사 · 시각 보정 · 개수 한도). DB 없이 저장소를 흉내 내어 본다. */
class BlockSouvenirServiceTest {
    private final BlockSouvenirRepository repository = mock(BlockSouvenirRepository.class);
    private final BlockSouvenirService service = new BlockSouvenirService(repository);

    private static BlockSouvenir souvenir(String placeKey, Long at) {
        return new BlockSouvenir(placeKey, "pavilion", "북악팔각정", at, "LOCATION");
    }

    @Test
    void 빈_목록을_올리면_아무것도_넣지_않고_지금_목록을_돌려준다() {
        List<BlockSouvenir> stored = List.of(souvenir("kride-media-1", 1_700_000_000_000L));
        when(repository.list(7L)).thenReturn(stored);

        assertThat(service.importAll(7L, new BlockSouvenirImport(List.of()))).isEqualTo(stored);
        assertThat(service.importAll(7L, null)).isEqualTo(stored);
        verify(repository, never()).insertIfAbsent(anyLong(), any());
    }

    @Test
    void 올린_블록을_하나씩_넣고_합쳐진_목록을_돌려준다() {
        when(repository.count(7L)).thenReturn(0);
        when(repository.insertIfAbsent(eq(7L), any())).thenReturn(1);
        when(repository.list(7L)).thenReturn(List.of());

        service.importAll(7L, new BlockSouvenirImport(List.of(
                souvenir("kride-media-1", 1_700_000_000_000L), souvenir("kride-media-2", 1_700_000_000_001L))));

        verify(repository).lock(7L);
        verify(repository, times(2)).insertIfAbsent(eq(7L), any());
    }

    @Test
    void 받은_시각이_없거나_미래이거나_너무_이르면_서버_시각으로_바꾼다() {
        long now = 1_800_000_000_000L;
        assertThat(BlockSouvenirService.clean(souvenir("kride-media-1", null), now).collectedAtMs()).isEqualTo(now);
        assertThat(BlockSouvenirService.clean(souvenir("kride-media-1", now + 3_600_000L), now).collectedAtMs()).isEqualTo(now);
        assertThat(BlockSouvenirService.clean(souvenir("kride-media-1", 1L), now).collectedAtMs()).isEqualTo(now);
        assertThat(BlockSouvenirService.clean(souvenir("kride-media-1", now - 5_000L), now).collectedAtMs()).isEqualTo(now - 5_000L);
    }

    @Test
    void 확인_방법은_위치와_방문_체크_둘뿐이고_모르는_값은_방문_체크로_본다() {
        long now = 1_800_000_000_000L;
        assertThat(BlockSouvenirService.clean(new BlockSouvenir("kride-media-1", "pavilion", "가", null, "LOCATION"), now).verifiedBy()).isEqualTo("LOCATION");
        assertThat(BlockSouvenirService.clean(new BlockSouvenir("kride-media-1", "pavilion", "가", null, "VISIT_CHECK"), now).verifiedBy()).isEqualTo("VISIT_CHECK");
        assertThat(BlockSouvenirService.clean(new BlockSouvenir("kride-media-1", "pavilion", "가", null, null), now).verifiedBy()).isEqualTo("VISIT_CHECK");
        assertThat(BlockSouvenirService.clean(new BlockSouvenir("kride-media-1", "pavilion", "가", null, "location"), now).verifiedBy()).isEqualTo("VISIT_CHECK");
    }

    @Test
    void 잘못된_입력은_거절한다() {
        long now = 1_800_000_000_000L;
        assertThatThrownBy(() -> BlockSouvenirService.clean(new BlockSouvenir(" ", "pavilion", "가", null, null), now))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> BlockSouvenirService.clean(new BlockSouvenir("kride media", "pavilion", "가", null, null), now))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> BlockSouvenirService.clean(new BlockSouvenir("kride-media-1", "Pavilion!", "가", null, null), now))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> BlockSouvenirService.clean(new BlockSouvenir("kride-media-1", "pavilion", "", null, null), now))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void 한_번에_너무_많이_올리면_거절한다() {
        List<BlockSouvenir> many = new ArrayList<>();
        for (int i = 0; i < 201; i++) many.add(souvenir("kride-media-" + i, null));

        assertThatThrownBy(() -> service.importAll(7L, new BlockSouvenirImport(many)))
                .isInstanceOf(IllegalArgumentException.class);
        verify(repository, never()).lock(anyLong());
    }

    @Test
    void 전체_한도를_넘으면_거절한다() {
        when(repository.count(7L)).thenReturn(2000);
        when(repository.insertIfAbsent(eq(7L), any())).thenReturn(1);

        assertThatThrownBy(() -> service.importAll(7L, new BlockSouvenirImport(List.of(souvenir("kride-media-1", null)))))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
