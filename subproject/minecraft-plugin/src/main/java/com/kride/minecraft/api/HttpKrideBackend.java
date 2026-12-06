package com.kride.minecraft.api;

import com.google.gson.JsonObject;
import com.kride.minecraft.model.Catalog;
import com.kride.minecraft.model.PlayerBlocks;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.function.LongSupplier;
import java.util.logging.Level;
import java.util.logging.Logger;

/**
 * KRIDE 서버(Spring)와 웹(Next)에 실제로 묻는다.
 * 게임 서버 전용 주소에는 서버끼리만 아는 열쇠(X-Kride-Game-Token)를 붙인다. 열쇠와 플레이어의 코드는 기록에 남기지 않는다.
 */
public final class HttpKrideBackend implements KrideBackend {
    static final long CATALOG_TTL_MS = 5 * 60_000L;
    private static final Duration TIMEOUT = Duration.ofSeconds(10);

    private final String apiUrl;
    private final String catalogUrl;
    private final String token;
    private final HttpClient http;
    private final LongSupplier clock;
    private final Logger log;

    private volatile Catalog cached;
    private volatile long cachedAt;

    public HttpKrideBackend(String apiUrl, String catalogUrl, String token, Logger log) {
        this(apiUrl, catalogUrl, token, log, HttpClient.newBuilder().connectTimeout(TIMEOUT).build(), System::currentTimeMillis);
    }

    HttpKrideBackend(String apiUrl, String catalogUrl, String token, Logger log, HttpClient http, LongSupplier clock) {
        this.apiUrl = trimSlash(apiUrl);
        this.catalogUrl = catalogUrl == null ? "" : catalogUrl.strip();
        this.token = token == null ? "" : token.strip();
        this.log = log;
        this.http = http;
        this.clock = clock;
    }

    private static String trimSlash(String url) {
        String u = url == null ? "" : url.strip();
        while (u.endsWith("/")) u = u.substring(0, u.length() - 1);
        return u;
    }

    @Override
    public CompletableFuture<LinkOutcome> link(String code, UUID playerUuid, String playerName) {
        JsonObject body = new JsonObject();
        body.addProperty("code", code);
        body.addProperty("playerUuid", playerUuid.toString());
        body.addProperty("playerName", playerName);
        HttpRequest request = game("/api/v1/game/minecraft/link")
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body.toString(), StandardCharsets.UTF_8)).build();
        return http.sendAsync(request, HttpResponse.BodyHandlers.discarding()).handle((response, error) -> {
            if (error != null) {
                log.log(Level.WARNING, "KRIDE link request failed: {0}", error.toString());
                return LinkOutcome.FAILED;
            }
            return switch (response.statusCode()) {
                case 200 -> LinkOutcome.LINKED;
                case 400, 404 -> LinkOutcome.WRONG_CODE;
                case 503 -> LinkOutcome.CLOSED;
                case 401, 403 -> {
                    log.warning("KRIDE refused the game server token. Check kride.token in config.yml.");
                    yield LinkOutcome.REJECTED;
                }
                default -> {
                    log.log(Level.WARNING, "KRIDE link answered {0}", response.statusCode());
                    yield LinkOutcome.FAILED;
                }
            };
        });
    }

    @Override
    public CompletableFuture<BlocksAnswer> blocks(UUID playerUuid, Catalog catalog) {
        HttpRequest request = game("/api/v1/game/minecraft/players/" + playerUuid + "/blocks").GET().build();
        return http.sendAsync(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8)).handle((response, error) -> {
            if (error != null) {
                log.log(Level.WARNING, "KRIDE blocks request failed: {0}", error.toString());
                return new BlocksAnswer(BlocksStatus.FAILED, null);
            }
            if (response.statusCode() == 404) return new BlocksAnswer(BlocksStatus.NOT_LINKED, null);
            if (response.statusCode() != 200) {
                log.log(Level.WARNING, "KRIDE blocks answered {0}", response.statusCode());
                return new BlocksAnswer(BlocksStatus.FAILED, null);
            }
            try {
                return new BlocksAnswer(BlocksStatus.OK, PlayerBlocks.parse(response.body(), catalog.palette()));
            } catch (IllegalArgumentException unreadable) {
                log.warning("KRIDE blocks answer could not be read.");
                return new BlocksAnswer(BlocksStatus.FAILED, null);
            }
        });
    }

    /** 5분 동안은 받아 둔 것을 쓴다. 새로 받지 못했는데 전에 받은 것이 있으면 그것으로 계속한다. */
    @Override
    public CompletableFuture<Catalog> catalog() {
        Catalog have = cached;
        if (have != null && clock.getAsLong() - cachedAt < CATALOG_TTL_MS) return CompletableFuture.completedFuture(have);
        HttpRequest request;
        try {
            request = HttpRequest.newBuilder(URI.create(catalogUrl)).timeout(TIMEOUT).header("Accept", "application/json").GET().build();
        } catch (IllegalArgumentException badUrl) {
            return CompletableFuture.failedFuture(new IllegalStateException("kride.catalog-url is not a valid address"));
        }
        return http.sendAsync(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8)).handle((response, error) -> {
            try {
                if (error != null) throw new IllegalStateException(error.toString());
                if (response.statusCode() != 200) throw new IllegalStateException("status " + response.statusCode());
                Catalog fresh = Catalog.parse(response.body());
                cached = fresh;
                cachedAt = clock.getAsLong();
                return fresh;
            } catch (RuntimeException failed) {
                if (have != null) {
                    log.log(Level.WARNING, "KRIDE catalog refresh failed, keeping the last one: {0}", failed.getMessage());
                    return have;
                }
                throw new IllegalStateException("KRIDE catalog could not be loaded: " + failed.getMessage());
            }
        });
    }

    private HttpRequest.Builder game(String path) {
        return HttpRequest.newBuilder(URI.create(apiUrl + path)).timeout(TIMEOUT)
                .header("X-Kride-Game-Token", token).header("Accept", "application/json");
    }
}
