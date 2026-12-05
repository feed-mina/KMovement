package com.domain.kride.domain.tour.travelops;

import com.domain.kride.domain.tour.travelops.dto.PhotoBlockDtos.PhotoBlock;
import com.domain.kride.domain.tour.travelops.dto.PhotoBlockDtos.PhotoBlockSync;
import com.domain.kride.domain.tour.travelops.repository.PhotoBlockRepository;
import com.domain.kride.domain.tour.travelops.service.PhotoBlockService;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 사진 블록 규칙(모양 검사 · 시각 보정 · 지우기 · 개수 한도). DB 없이 저장소를 흉내 내어 본다. */
class PhotoBlockServiceTest {
    private static final long NOW = 1_800_000_000_000L;
    private final PhotoBlockRepository repository = mock(PhotoBlockRepository.class);
    private final PhotoBlockService service = new PhotoBlockService(repository);

    private static PhotoBlock block(String id) {
        return new PhotoBlock(id, "작은 집", List.of(2, 2, 1), List.of("#AA0000", "#00bb00"),
                List.of(List.of(0, 0, 0, 0), List.of(1, 0, 0, 1), List.of(0, 1, 0, 0)), 1_700_000_000_000L);
    }

    private static PhotoBlock with(List<Integer> size, List<String> palette, List<List<Integer>> voxels) {
        return new PhotoBlock("photo-a", "집", size, palette, voxels, null);
    }

    @Test
    void 보낼_것이_없으면_아무것도_바꾸지_않고_지금_목록을_돌려준다() {
        List<PhotoBlock> stored = List.of(block("photo-a"));
        when(repository.list(7L)).thenReturn(stored);

        assertThat(service.sync(7L, null)).isEqualTo(stored);
        assertThat(service.sync(7L, new PhotoBlockSync(List.of(), List.of()))).isEqualTo(stored);
        verify(repository, never()).lock(anyLong());
        verify(repository, never()).insertIfAbsent(anyLong(), any());
    }

    @Test
    void 지운_것을_먼저_지우고_새_블록을_넣은_뒤_한도를_넘는_것을_지운다() {
        when(repository.list(7L)).thenReturn(List.of());

        service.sync(7L, new PhotoBlockSync(List.of(block("photo-a"), block("photo-b")), List.of("photo-old", "photo-old")));

        InOrder order = inOrder(repository);
        order.verify(repository).lock(7L);
        order.verify(repository).delete(7L, List.of("photo-old"));
        order.verify(repository, times(2)).insertIfAbsent(eq(7L), any());
        order.verify(repository).trim(7L, 30);
        order.verify(repository).list(7L);
    }

    @Test
    void 같은_요청에서_지운_블록은_다시_넣지_않는다() {
        service.sync(7L, new PhotoBlockSync(List.of(block("photo-a")), List.of("photo-a")));

        verify(repository).delete(7L, List.of("photo-a"));
        verify(repository, never()).insertIfAbsent(anyLong(), any());
    }

    @Test
    void 모양을_검사한_뒤_색은_소문자로_이름은_다듬어_보관한다() {
        PhotoBlock clean = PhotoBlockService.clean(new PhotoBlock("photo-a", "  작은 집 ", List.of(2, 2, 1), List.of("#AA0000"),
                List.of(List.of(0, 0, 0, 0)), 1_700_000_000_000L), NOW);

        assertThat(clean).isEqualTo(new PhotoBlock("photo-a", "작은 집", List.of(2, 2, 1), List.of("#aa0000"),
                List.of(List.of(0, 0, 0, 0)), 1_700_000_000_000L));
    }

    @Test
    void 만든_시각이_없거나_미래이거나_너무_이르면_서버_시각으로_바꾼다() {
        for (Long at : Arrays.asList(null, NOW + 3_600_000L, 1L)) {
            PhotoBlock b = new PhotoBlock("photo-a", "집", List.of(1, 1, 1), List.of("#000000"), List.of(List.of(0, 0, 0, 0)), at);
            assertThat(PhotoBlockService.clean(b, NOW).madeAtMs()).isEqualTo(NOW);
        }
    }

    @Test
    void 번호나_이름이_잘못된_블록은_받지_않는다() {
        List<List<Integer>> one = List.of(List.of(0, 0, 0, 0));
        for (String id : Arrays.asList(null, "", "Photo-A", "photo a", "x".repeat(61))) {
            assertThatThrownBy(() -> PhotoBlockService.clean(new PhotoBlock(id, "집", List.of(1, 1, 1), List.of("#000000"), one, null), NOW))
                    .isInstanceOf(IllegalArgumentException.class);
        }
        for (String name : Arrays.asList(null, " ", "가".repeat(41))) {
            assertThatThrownBy(() -> PhotoBlockService.clean(new PhotoBlock("photo-a", name, List.of(1, 1, 1), List.of("#000000"), one, null), NOW))
                    .isInstanceOf(IllegalArgumentException.class);
        }
    }

    @Test
    void 크기_색_칸이_어긋난_모양은_받지_않는다() {
        List<String> red = List.of("#ff0000");
        List<List<Integer>> one = List.of(List.of(0, 0, 0, 0));
        List<PhotoBlock> bad = List.of(
                with(null, red, one), with(List.of(1, 1), red, one), with(Arrays.asList(1, null, 1), red, one),
                with(List.of(17, 1, 1), red, one), with(List.of(1, 17, 1), red, one), with(List.of(1, 1, 9), red, one), with(List.of(0, 1, 1), red, one),
                with(List.of(1, 1, 1), null, one), with(List.of(1, 1, 1), List.of(), one), with(List.of(1, 1, 1), List.of("red"), one),
                with(List.of(1, 1, 1), List.of("#1", "#2", "#3", "#4", "#5", "#6", "#7", "#8", "#9"), one),
                with(List.of(1, 1, 1), red, null), with(List.of(1, 1, 1), red, List.of()),
                with(List.of(1, 1, 1), red, List.of(List.of(0, 0, 0))), with(List.of(1, 1, 1), red, List.of(Arrays.asList(0, 0, null, 0))),
                with(List.of(1, 1, 1), red, List.of(List.of(1, 0, 0, 0))), with(List.of(1, 1, 1), red, List.of(List.of(0, 0, 0, 1))),
                with(List.of(1, 1, 1), red, List.of(List.of(0, -1, 0, 0))),
                with(List.of(2, 1, 1), red, List.of(List.of(0, 0, 0, 0), List.of(0, 0, 0, 0))));
        for (PhotoBlock b : bad) {
            assertThatThrownBy(() -> PhotoBlockService.clean(b, NOW)).as(String.valueOf(b)).isInstanceOf(IllegalArgumentException.class);
        }
    }

    @Test
    void 한_번에_너무_많이_보내면_받지_않는다() {
        List<PhotoBlock> many = new ArrayList<>();
        for (int i = 0; i < 11; i++) many.add(block("photo-" + i));
        assertThatThrownBy(() -> service.sync(7L, new PhotoBlockSync(many, List.of()))).isInstanceOf(IllegalArgumentException.class);

        List<String> removed = new ArrayList<>();
        for (int i = 0; i < 101; i++) removed.add("photo-" + i);
        assertThatThrownBy(() -> service.sync(7L, new PhotoBlockSync(List.of(), removed))).isInstanceOf(IllegalArgumentException.class);
        verify(repository, never()).lock(anyLong());
    }

    @Test
    void 지울_번호가_잘못되면_아무것도_지우지_않는다() {
        assertThatThrownBy(() -> service.sync(7L, new PhotoBlockSync(List.of(), List.of("a'; DROP")))).isInstanceOf(IllegalArgumentException.class);
        verify(repository, never()).delete(anyLong(), any());
    }
}
