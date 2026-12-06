package com.kride.minecraft.api;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.kride.minecraft.Fixtures;
import com.kride.minecraft.api.KrideBackend.BlocksAnswer;
import com.kride.minecraft.api.KrideBackend.BlocksStatus;
import com.kride.minecraft.api.KrideBackend.LinkOutcome;
import com.kride.minecraft.model.Catalog;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.CompletionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import java.util.logging.Logger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 이 컴퓨터 안에 작은 흉내 서버를 띄워 진짜 요청을 주고받는다. */
class HttpKrideBackendTest {
    private static final UUID PLAYER = UUID.fromString("069a79f4-44e9-4726-a5be-fca90e38aaf5");
    private static final String TOKEN = "test-game-token";

    private HttpServer server;
    private String base;
    private final AtomicInteger linkStatus = new AtomicInteger(200);
    private final AtomicInteger blocksStatus = new AtomicInteger(200);
    private final AtomicInteger catalogStatus = new AtomicInteger(200);
    private final AtomicInteger catalogCalls = new AtomicInteger();
    private final AtomicReference<String> seenToken = new AtomicReference<>();
    private final AtomicReference<String> seenBody = new AtomicReference<>();
    private final AtomicReference<String> seenPath = new AtomicReference<>();
    private final AtomicLong clock = new AtomicLong(1_000_000);
    private final Logger quiet = Logger.getAnonymousLogger();

    @BeforeEach
    void start() throws IOException {
        quiet.setUseParentHandlers(false);
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/api/v1/game/minecraft/link", exchange -> {
            seenToken.set(exchange.getRequestHeaders().getFirst("X-Kride-Game-Token"));
            seenBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            boolean allowed = TOKEN.equals(seenToken.get());
            reply(exchange, allowed ? linkStatus.get() : 401, Fixtures.answer("{\"linked\":true,\"playerName\":\"Steve\"}"));
        });
        server.createContext("/api/v1/game/minecraft/players/", exchange -> {
            seenToken.set(exchange.getRequestHeaders().getFirst("X-Kride-Game-Token"));
            seenPath.set(exchange.getRequestURI().getPath());
            reply(exchange, blocksStatus.get(), Fixtures.answer("{\"souvenirs\":[" + Fixtures.souvenir("kride-media-3747", "pavilion", "LOCATION")
                    + "],\"photoBlocks\":[" + Fixtures.photo("p1", "#ffffff") + "]}"));
        });
        server.createContext("/catalog", exchange -> {
            catalogCalls.incrementAndGet();
            reply(exchange, catalogStatus.get(), Fixtures.catalogJson());
        });
        server.start();
        base = "http://127.0.0.1:" + server.getAddress().getPort();
    }

    private static void reply(com.sun.net.httpserver.HttpExchange exchange, int status, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().add("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
        exchange.close();
    }

    @AfterEach
    void stop() { server.stop(0); }

    private HttpKrideBackend backend(String token) {
        return new HttpKrideBackend(base + "/", base + "/catalog", token, quiet, HttpClient.newHttpClient(), clock::get);
    }

    private static <T> T get(java.util.concurrent.CompletableFuture<T> future) throws Exception { return future.get(10, TimeUnit.SECONDS); }

    @Test
    void linkSendsTheCodeThePlayerAndTheServerToken() throws Exception {
        assertEquals(LinkOutcome.LINKED, get(backend(TOKEN).link("ABCD2345", PLAYER, "Steve")));
        assertEquals(TOKEN, seenToken.get());
        JsonObject body = JsonParser.parseString(seenBody.get()).getAsJsonObject();
        assertEquals("ABCD2345", body.get("code").getAsString());
        assertEquals(PLAYER.toString(), body.get("playerUuid").getAsString());
        assertEquals("Steve", body.get("playerName").getAsString());
    }

    @Test
    void linkTellsTheReasonsApart() throws Exception {
        linkStatus.set(404);
        assertEquals(LinkOutcome.WRONG_CODE, get(backend(TOKEN).link("ABCD2345", PLAYER, "Steve")));
        linkStatus.set(400);
        assertEquals(LinkOutcome.WRONG_CODE, get(backend(TOKEN).link("ABCD2345", PLAYER, "Steve")));
        linkStatus.set(503);
        assertEquals(LinkOutcome.CLOSED, get(backend(TOKEN).link("ABCD2345", PLAYER, "Steve")));
        linkStatus.set(500);
        assertEquals(LinkOutcome.FAILED, get(backend(TOKEN).link("ABCD2345", PLAYER, "Steve")));
        assertEquals(LinkOutcome.REJECTED, get(backend("wrong-token").link("ABCD2345", PLAYER, "Steve")));
    }

    @Test
    void linkFailsQuietlyWhenTheServerIsDown() throws Exception {
        server.stop(0);
        assertEquals(LinkOutcome.FAILED, get(backend(TOKEN).link("ABCD2345", PLAYER, "Steve")));
    }

    @Test
    void blocksAreReadForOnePlayer() throws Exception {
        HttpKrideBackend backend = backend(TOKEN);
        Catalog catalog = get(backend.catalog());
        BlocksAnswer answer = get(backend.blocks(PLAYER, catalog));
        assertEquals(BlocksStatus.OK, answer.status());
        assertEquals("/api/v1/game/minecraft/players/" + PLAYER + "/blocks", seenPath.get());
        assertEquals(TOKEN, seenToken.get());
        assertEquals("pavilion", answer.blocks().souvenirs().get(0).blockId());
        assertEquals("minecraft:white_concrete", answer.blocks().photos().get(0).shape().blocks().get(0));
    }

    @Test
    void anUnlinkedPlayerIsNotAnError() throws Exception {
        HttpKrideBackend backend = backend(TOKEN);
        Catalog catalog = get(backend.catalog());
        blocksStatus.set(404);
        assertEquals(BlocksStatus.NOT_LINKED, get(backend.blocks(PLAYER, catalog)).status());
        blocksStatus.set(500);
        assertEquals(BlocksStatus.FAILED, get(backend.blocks(PLAYER, catalog)).status());
    }

    @Test
    void theCatalogIsKeptForFiveMinutes() throws Exception {
        HttpKrideBackend backend = backend(TOKEN);
        Catalog first = get(backend.catalog());
        assertEquals(9, first.shapes().size());
        assertSame(first, get(backend.catalog()));
        assertEquals(1, catalogCalls.get());
        clock.addAndGet(HttpKrideBackend.CATALOG_TTL_MS + 1);
        get(backend.catalog());
        assertEquals(2, catalogCalls.get());
    }

    @Test
    void anOldCatalogIsUsedWhenANewOneCannotBeFetched() throws Exception {
        HttpKrideBackend backend = backend(TOKEN);
        Catalog first = get(backend.catalog());
        clock.addAndGet(HttpKrideBackend.CATALOG_TTL_MS + 1);
        catalogStatus.set(500);
        assertSame(first, get(backend.catalog()));
    }

    @Test
    void withoutAnyCatalogTheRequestFails() {
        catalogStatus.set(500);
        Exception failure = assertThrows(Exception.class, () -> get(backend(TOKEN).catalog()));
        assertTrue(failure.getCause() instanceof IllegalStateException || failure instanceof CompletionException);
    }
}
