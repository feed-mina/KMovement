package com.domain.kride.domain.tour.travelops.service;

import com.domain.kride.domain.tour.travelops.dto.MinecraftLinkDtos.GameBlocks;
import com.domain.kride.domain.tour.travelops.dto.MinecraftLinkDtos.GameLinkRequest;
import com.domain.kride.domain.tour.travelops.dto.MinecraftLinkDtos.GameLinkResult;
import com.domain.kride.domain.tour.travelops.dto.MinecraftLinkDtos.LinkRow;
import com.domain.kride.domain.tour.travelops.dto.MinecraftLinkDtos.LinkStatus;
import com.domain.kride.domain.tour.travelops.repository.BlockSouvenirRepository;
import com.domain.kride.domain.tour.travelops.repository.MinecraftLinkRepository;
import com.domain.kride.domain.tour.travelops.repository.PhotoBlockRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Locale;
import java.util.function.LongSupplier;
import java.util.function.Supplier;

/**
 * 마인크래프트 연결(V136) 규칙.
 * 웹 쪽: 로그인한 사람이 일회용 연결 코드를 받는다. 게임 쪽: 게임 서버가 그 코드와 게임 계정을 보내 잇고, 이어진 사람의 블록을 받아 간다.
 * 게임 쪽 주소는 로그인이 아니라 서버끼리만 아는 열쇠(KRIDE_MINECRAFT_SERVER_TOKEN)로 확인한다. 열쇠를 넣지 않으면 기능 전체가 닫혀 있다.
 */
@Service
public class MinecraftLinkService {
    /** 헷갈리는 글자(0 · O · 1 · I · L)를 뺀 글자들. */
    static final String CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    static final int CODE_LENGTH = 8;
    static final long CODE_TTL_MS = 10 * 60_000L;
    private static final int CODE_TRIES = 5;

    private final MinecraftLinkRepository links;
    private final BlockSouvenirRepository souvenirs;
    private final PhotoBlockRepository photoBlocks;
    private final String serverToken;
    private final String serverAddress;
    private final LongSupplier clock;
    private final Supplier<String> codes;

    @Autowired
    public MinecraftLinkService(MinecraftLinkRepository links, BlockSouvenirRepository souvenirs, PhotoBlockRepository photoBlocks,
            @Value("${kride.minecraft.server-token:}") String serverToken,
            @Value("${kride.minecraft.server-address:}") String serverAddress) {
        this(links, souvenirs, photoBlocks, serverToken, serverAddress, System::currentTimeMillis, MinecraftLinkService::randomCode);
    }

    MinecraftLinkService(MinecraftLinkRepository links, BlockSouvenirRepository souvenirs, PhotoBlockRepository photoBlocks,
            String serverToken, String serverAddress, LongSupplier clock, Supplier<String> codes) {
        this.links = links;
        this.souvenirs = souvenirs;
        this.photoBlocks = photoBlocks;
        this.serverToken = serverToken == null ? "" : serverToken.strip();
        this.serverAddress = serverAddress == null ? "" : serverAddress.strip();
        this.clock = clock;
        this.codes = codes;
    }

    private static final SecureRandom RANDOM = new SecureRandom();

    static String randomCode() {
        StringBuilder code = new StringBuilder(CODE_LENGTH);
        for (int i = 0; i < CODE_LENGTH; i++) code.append(CODE_ALPHABET.charAt(RANDOM.nextInt(CODE_ALPHABET.length())));
        return code.toString();
    }

    /** 게임 서버 열쇠가 설정돼 있어야 열린다. */
    public boolean open() { return !serverToken.isEmpty(); }

    private void requireOpen() {
        if (!open()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Minecraft link is not open.");
    }

    @Transactional(readOnly = true)
    public LinkStatus status(long user) {
        if (!open()) return new LinkStatus(false, null, false, null, null, null, null);
        return status(links.findByUser(user).orElse(null));
    }

    private LinkStatus status(LinkRow row) {
        String address = serverAddress.isEmpty() ? null : serverAddress;
        if (row == null) return new LinkStatus(true, address, false, null, null, null, null);
        boolean codeAlive = row.code() != null && row.codeExpiresAtMs() != null && row.codeExpiresAtMs() > clock.getAsLong();
        return new LinkStatus(true, address, row.playerUuid() != null, row.playerName(), row.linkedAtMs(),
                codeAlive ? row.code() : null, codeAlive ? row.codeExpiresAtMs() : null);
    }

    /** 새 연결 코드를 만든다. 앞서 받은 코드는 못 쓰게 된다. 이미 이어져 있어도 받을 수 있다(다른 게임 계정으로 바꿀 때). */
    @Transactional
    public LinkStatus issueCode(long user) {
        requireOpen();
        long expires = clock.getAsLong() + CODE_TTL_MS;
        for (int i = 0; i < CODE_TRIES; i++) {
            try {
                links.saveCode(user, codes.get(), expires);
                return status(links.findByUser(user).orElse(null));
            } catch (DuplicateKeyException sameCodeInUse) {
                // 다른 사람이 같은 코드를 쓰고 있다. 새로 뽑는다.
            }
        }
        throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Could not issue a link code.");
    }

    @Transactional
    public LinkStatus unlink(long user) {
        links.delete(user);
        return status(user);
    }

    /** 게임 서버가 보낸 열쇠가 맞는지 본다. 틀리면 401, 기능이 닫혀 있으면 503. */
    public void requireGameServer(String token) {
        requireOpen();
        byte[] given = (token == null ? "" : token.strip()).getBytes(StandardCharsets.UTF_8);
        if (!MessageDigest.isEqual(given, serverToken.getBytes(StandardCharsets.UTF_8))) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Game server token is invalid.");
        }
    }

    /** 플레이어가 게임에서 입력한 코드로 게임 계정을 잇는다. 코드가 없거나 시간이 지났으면 404. */
    @Transactional
    public GameLinkResult link(GameLinkRequest body) {
        if (body == null) throw new IllegalArgumentException("body is required");
        String code = body.code() == null ? "" : body.code().strip().toUpperCase(Locale.ROOT);
        if (!code.matches("[A-Z0-9]{" + CODE_LENGTH + "}")) throw new IllegalArgumentException("code is invalid");
        String player = playerUuid(body.playerUuid());
        String name = body.playerName() == null ? "" : body.playerName().strip();
        if (!name.matches("[A-Za-z0-9_]{1,16}")) throw new IllegalArgumentException("playerName is invalid");

        long now = clock.getAsLong();
        LinkRow row = links.findByCodeForUpdate(code).orElse(null);
        if (row == null || row.codeExpiresAtMs() == null || row.codeExpiresAtMs() <= now) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Link code is wrong or expired.");
        }
        links.releasePlayer(player, row.user());
        links.link(row.user(), player, name, now);
        return new GameLinkResult(true, name);
    }

    /** 이어진 플레이어의 받은 블록과 사진 블록. 이어지지 않은 플레이어면 404. */
    @Transactional(readOnly = true)
    public GameBlocks blocks(String playerUuid) {
        LinkRow row = links.findByPlayer(playerUuid(playerUuid))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Player is not linked."));
        return new GameBlocks(souvenirs.list(row.user()), photoBlocks.list(row.user()));
    }

    /** 마인크래프트 UUID. 줄표 있는 모양으로 맞추고 소문자로 보관한다. */
    static String playerUuid(String v) {
        String t = v == null ? "" : v.strip().toLowerCase(Locale.ROOT);
        if (t.matches("[0-9a-f]{32}")) {
            t = t.substring(0, 8) + "-" + t.substring(8, 12) + "-" + t.substring(12, 16) + "-" + t.substring(16, 20) + "-" + t.substring(20);
        }
        if (!t.matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")) throw new IllegalArgumentException("playerUuid is invalid");
        return t;
    }
}
