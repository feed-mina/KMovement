package com.domain.kride.domain.tour.travelops;

import com.domain.kride.domain.tour.travelops.dto.BlockSouvenirDtos.BlockSouvenir;
import com.domain.kride.domain.tour.travelops.dto.MinecraftLinkDtos.GameBlocks;
import com.domain.kride.domain.tour.travelops.dto.MinecraftLinkDtos.GameLinkRequest;
import com.domain.kride.domain.tour.travelops.dto.MinecraftLinkDtos.LinkRow;
import com.domain.kride.domain.tour.travelops.dto.MinecraftLinkDtos.LinkStatus;
import com.domain.kride.domain.tour.travelops.dto.PhotoBlockDtos.PhotoBlock;
import com.domain.kride.domain.tour.travelops.repository.BlockSouvenirRepository;
import com.domain.kride.domain.tour.travelops.repository.MinecraftLinkRepository;
import com.domain.kride.domain.tour.travelops.repository.PhotoBlockRepository;
import com.domain.kride.domain.tour.travelops.service.MinecraftLinkService;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.lang.reflect.Constructor;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;
import java.util.Optional;
import java.util.function.LongSupplier;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 마인크래프트 연결 규칙(코드 발급 · 만료 · 게임 서버 열쇠 · 잇기 · 블록 내주기). DB 없이 저장소를 흉내 내어 본다. */
class MinecraftLinkServiceTest {
    private static final long NOW = 1_800_000_000_000L;
    private static final String PLAYER = "069a79f4-44e9-4726-a5be-fca90e38aaf5";
    private final MinecraftLinkRepository links = mock(MinecraftLinkRepository.class);
    private final BlockSouvenirRepository souvenirs = mock(BlockSouvenirRepository.class);
    private final PhotoBlockRepository photoBlocks = mock(PhotoBlockRepository.class);
    private final Deque<String> nextCodes = new ArrayDeque<>(List.of("ABCD2345"));

    private MinecraftLinkService service(String token) {
        try {
            Constructor<MinecraftLinkService> c = MinecraftLinkService.class.getDeclaredConstructor(MinecraftLinkRepository.class,
                    BlockSouvenirRepository.class, PhotoBlockRepository.class, String.class, String.class, LongSupplier.class, Supplier.class);
            c.setAccessible(true);
            return c.newInstance(links, souvenirs, photoBlocks, token, " mc.example.test ", (LongSupplier) () -> NOW, (Supplier<String>) nextCodes::poll);
        } catch (ReflectiveOperationException e) {
            throw new IllegalStateException(e);
        }
    }

    private static HttpStatus statusOf(Throwable e) {
        return HttpStatus.valueOf(((ResponseStatusException) e).getStatusCode().value());
    }

    @Test
    void 열쇠를_넣지_않으면_닫혀_있고_코드도_주지_않는다() {
        MinecraftLinkService closed = service(" ");

        assertThat(closed.status(7L)).isEqualTo(new LinkStatus(false, null, false, null, null, null, null));
        assertThatThrownBy(() -> closed.issueCode(7L)).satisfies(e -> assertThat(statusOf(e)).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE));
        assertThatThrownBy(() -> closed.requireGameServer("")).satisfies(e -> assertThat(statusOf(e)).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE));
        verify(links, never()).saveCode(anyLong(), anyString(), anyLong());
    }

    @Test
    void 코드를_받으면_10분_동안_쓸_수_있는_코드와_서버_주소가_온다() {
        when(links.findByUser(7L)).thenReturn(Optional.of(new LinkRow(7L, "ABCD2345", NOW + 600_000L, null, null, null)));

        LinkStatus status = service("secret").issueCode(7L);

        verify(links).saveCode(7L, "ABCD2345", NOW + 600_000L);
        assertThat(status).isEqualTo(new LinkStatus(true, "mc.example.test", false, null, null, "ABCD2345", NOW + 600_000L));
    }

    @Test
    void 다른_사람이_같은_코드를_쓰고_있으면_새로_뽑는다() {
        nextCodes.clear();
        nextCodes.addAll(List.of("AAAA2222", "BBBB3333"));
        doThrow(new DuplicateKeyException("taken")).when(links).saveCode(7L, "AAAA2222", NOW + 600_000L);
        when(links.findByUser(7L)).thenReturn(Optional.of(new LinkRow(7L, "BBBB3333", NOW + 600_000L, null, null, null)));

        assertThat(service("secret").issueCode(7L).code()).isEqualTo("BBBB3333");
    }

    @Test
    void 시간이_지난_코드는_상태에_보이지_않는다() {
        when(links.findByUser(7L)).thenReturn(Optional.of(new LinkRow(7L, "ABCD2345", NOW, PLAYER, "Steve", NOW - 5L)));

        assertThat(service("secret").status(7L)).isEqualTo(new LinkStatus(true, "mc.example.test", true, "Steve", NOW - 5L, null, null));
    }

    @Test
    void 무작위_코드는_헷갈리는_글자_없이_8글자다() throws Exception {
        var random = MinecraftLinkService.class.getDeclaredMethod("randomCode");
        random.setAccessible(true);
        for (int i = 0; i < 200; i++) assertThat((String) random.invoke(null)).matches("[A-HJKMNP-Z2-9]{8}");
    }

    @Test
    void 게임_서버_열쇠가_틀리면_401이다() {
        MinecraftLinkService service = service("secret");

        service.requireGameServer(" secret ");
        for (String wrong : new String[] { null, "", "secre", "secret2" }) {
            assertThatThrownBy(() -> service.requireGameServer(wrong)).satisfies(e -> assertThat(statusOf(e)).isEqualTo(HttpStatus.UNAUTHORIZED));
        }
    }

    @Test
    void 맞는_코드면_다른_계정에_이어져_있던_게임_계정을_풀고_잇는다() {
        when(links.findByCodeForUpdate("ABCD2345")).thenReturn(Optional.of(new LinkRow(7L, "ABCD2345", NOW + 1L, null, null, null)));

        var result = service("secret").link(new GameLinkRequest(" abcd2345 ", "069A79F444E94726A5BEFCA90E38AAF5", "Steve"));

        assertThat(result.linked()).isTrue();
        InOrder order = inOrder(links);
        order.verify(links).releasePlayer(PLAYER, 7L);
        order.verify(links).link(7L, PLAYER, "Steve", NOW);
    }

    @Test
    void 없는_코드나_시간이_지난_코드는_404이고_아무것도_잇지_않는다() {
        MinecraftLinkService service = service("secret");
        when(links.findByCodeForUpdate("ABCD2345")).thenReturn(Optional.empty());
        when(links.findByCodeForUpdate("WXYZ6789")).thenReturn(Optional.of(new LinkRow(7L, "WXYZ6789", NOW, null, null, null)));

        for (String code : new String[] { "ABCD2345", "WXYZ6789" }) {
            assertThatThrownBy(() -> service.link(new GameLinkRequest(code, PLAYER, "Steve")))
                    .satisfies(e -> assertThat(statusOf(e)).isEqualTo(HttpStatus.NOT_FOUND));
        }
        verify(links, never()).link(anyLong(), any(), any(), anyLong());
    }

    @Test
    void 코드나_게임_계정_모양이_잘못되면_받지_않는다() {
        MinecraftLinkService service = service("secret");
        List<GameLinkRequest> bad = List.of(
                new GameLinkRequest(null, PLAYER, "Steve"), new GameLinkRequest("ABC", PLAYER, "Steve"), new GameLinkRequest("ABCD-345", PLAYER, "Steve"),
                new GameLinkRequest("ABCD2345", null, "Steve"), new GameLinkRequest("ABCD2345", "not-a-uuid", "Steve"),
                new GameLinkRequest("ABCD2345", PLAYER, null), new GameLinkRequest("ABCD2345", PLAYER, "스티브"),
                new GameLinkRequest("ABCD2345", PLAYER, "a".repeat(17)));
        for (GameLinkRequest body : bad) {
            assertThatThrownBy(() -> service.link(body)).as(String.valueOf(body)).isInstanceOf(IllegalArgumentException.class);
        }
        assertThatThrownBy(() -> service.link(null)).isInstanceOf(IllegalArgumentException.class);
        verify(links, never()).findByCodeForUpdate(anyString());
    }

    @Test
    void 이어진_플레이어의_받은_블록과_사진_블록을_준다() {
        List<BlockSouvenir> got = List.of(new BlockSouvenir("kride-media-1", "pavilion", "북악팔각정", NOW, "LOCATION"));
        List<PhotoBlock> made = List.of(new PhotoBlock("photo-a", "집", List.of(1, 1, 1), List.of("#aa0000"), List.of(List.of(0, 0, 0, 0)), NOW));
        when(links.findByPlayer(PLAYER)).thenReturn(Optional.of(new LinkRow(7L, null, null, PLAYER, "Steve", NOW)));
        when(souvenirs.list(7L)).thenReturn(got);
        when(photoBlocks.list(7L)).thenReturn(made);

        assertThat(service("secret").blocks(PLAYER.toUpperCase())).isEqualTo(new GameBlocks(got, made));
    }

    @Test
    void 이어지지_않은_플레이어는_404이다() {
        when(links.findByPlayer(PLAYER)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service("secret").blocks(PLAYER)).satisfies(e -> assertThat(statusOf(e)).isEqualTo(HttpStatus.NOT_FOUND));
        assertThatThrownBy(() -> service("secret").blocks("x")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void 연결을_끊으면_줄을_지운다() {
        when(links.findByUser(7L)).thenReturn(Optional.empty());

        assertThat(service("secret").unlink(7L)).isEqualTo(new LinkStatus(true, "mc.example.test", false, null, null, null, null));
        verify(links).delete(7L);
    }
}
