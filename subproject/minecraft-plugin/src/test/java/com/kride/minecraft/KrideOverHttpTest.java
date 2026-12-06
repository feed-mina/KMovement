package com.kride.minecraft;

import com.kride.minecraft.api.HttpKrideBackend;
import com.kride.minecraft.model.BlockShape;
import com.kride.minecraft.model.Catalog;
import com.kride.minecraft.plot.PlotLayout;
import com.kride.minecraft.plot.PlotLayout.Zone;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.bukkit.Material;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockbukkit.mockbukkit.MockBukkit;
import org.mockbukkit.mockbukkit.ServerMock;
import org.mockbukkit.mockbukkit.entity.PlayerMock;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BooleanSupplier;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 흉내 게임 서버 + 진짜 HTTP 요청. KRIDE 의 답이 다른 스레드에서 돌아와도 블록 놓기는 서버 흐름에서 이뤄지는지 본다.
 * 흉내 KRIDE 는 실제 서버(MinecraftLinkController)와 같은 주소 · 같은 답 모양을 쓴다.
 */
class KrideOverHttpTest {
    private static final String TOKEN = "test-game-token";
    private ServerMock server;
    private KridePlugin plugin;
    private HttpServer kride;
    private final AtomicReference<String> linkedPlayer = new AtomicReference<>();

    @BeforeEach
    void setUp() throws IOException {
        kride = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        kride.createContext("/api/v1/game/minecraft/link", exchange -> {
            if (!TOKEN.equals(exchange.getRequestHeaders().getFirst("X-Kride-Game-Token"))) {
                reply(exchange, 401, "{\"status\":\"error\"}");
                return;
            }
            String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            var json = com.google.gson.JsonParser.parseString(body).getAsJsonObject();
            if (!"ABCD2345".equals(json.get("code").getAsString())) {
                reply(exchange, 404, "{\"status\":\"error\"}");
                return;
            }
            linkedPlayer.set(json.get("playerUuid").getAsString());
            reply(exchange, 200, Fixtures.answer("{\"linked\":true,\"playerName\":\"" + json.get("playerName").getAsString() + "\"}"));
        });
        kride.createContext("/api/v1/game/minecraft/players/", exchange -> {
            String path = exchange.getRequestURI().getPath();
            boolean linked = linkedPlayer.get() != null && path.equals("/api/v1/game/minecraft/players/" + linkedPlayer.get() + "/blocks");
            if (!TOKEN.equals(exchange.getRequestHeaders().getFirst("X-Kride-Game-Token"))) reply(exchange, 401, "{\"status\":\"error\"}");
            else if (!linked) reply(exchange, 404, "{\"status\":\"error\"}");
            else reply(exchange, 200, Fixtures.answer("{\"souvenirs\":[" + Fixtures.souvenir("kride-media-3742", "tree", "LOCATION")
                        + "],\"photoBlocks\":[" + Fixtures.photo("p1", "#1e90ff") + "]}"));
        });
        kride.createContext("/api/kride/minecraft/catalog", exchange -> reply(exchange, 200, Fixtures.catalogJson()));
        kride.start();

        server = MockBukkit.mock();
        plugin = MockBukkit.load(KridePlugin.class);
        String base = "http://127.0.0.1:" + kride.getAddress().getPort();
        plugin.useBackend(new HttpKrideBackend(base, base + "/api/kride/minecraft/catalog", TOKEN, plugin.getLogger()));
    }

    private static void reply(HttpExchange exchange, int status, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
        exchange.close();
    }

    @AfterEach
    void tearDown() {
        MockBukkit.unmock();
        kride.stop(0);
    }

    /** 답이 올 때까지 서버 박자를 조금씩 돌리며 기다린다. */
    private void tickUntil(BooleanSupplier done) throws InterruptedException {
        for (int i = 0; i < 400 && !done.getAsBoolean(); i++) {
            server.getScheduler().performTicks(5);
            Thread.sleep(25);
        }
        assertTrue(done.getAsBoolean(), "timed out");
    }

    @Test
    void theWholePathFromCodeToStandingBlocks() throws Exception {
        PlayerMock steve = server.addPlayer("Steve");
        server.getScheduler().performTicks(KrideListener.JOIN_DELAY_TICKS + 5);
        // 접속 직후의 자동 맞추기(아직 이어지지 않아 404)가 끝나기를 기다린다.
        tickUntil(() -> !plugin.sync().isBusy(steve.getUniqueId()));

        server.dispatchCommand(steve, "kride ABCD2345");
        tickUntil(() -> {
            var state = plugin.store().find(steve.getUniqueId());
            return state != null && state.built.size() == 2 && state.built.stream().noneMatch(b -> b.fingerprint().isEmpty());
        });

        assertEquals(steve.getUniqueId().toString(), linkedPlayer.get());
        PlotLayout layout = plugin.layout();
        BlockShape tree = Catalog.parse(Fixtures.catalogJson()).shapes().get("tree");
        int x0 = layout.modelX(0, 0, tree.sizeX()), z0 = layout.modelZ(0, Zone.SOUVENIR, 0, tree.sizeZ());
        for (int i = 0; i < tree.cellCount(); i++) {
            int cell = tree.cell(i);
            assertEquals(Material.matchMaterial(tree.blocks().get(BlockShape.color(cell))),
                    plugin.world().getBlockAt(x0 + BlockShape.x(cell), layout.baseY() + BlockShape.y(cell), z0 + BlockShape.z(cell)).getType());
        }
        assertEquals(Material.LIGHT_BLUE_CONCRETE,
                plugin.world().getBlockAt(layout.modelX(0, 0, 2), layout.baseY(), layout.modelZ(0, Zone.PHOTO, 0, 1)).getType());
    }
}
