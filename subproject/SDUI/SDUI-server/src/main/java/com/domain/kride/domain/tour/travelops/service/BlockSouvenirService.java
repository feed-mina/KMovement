package com.domain.kride.domain.tour.travelops.service;

import com.domain.kride.domain.tour.travelops.dto.BlockSouvenirDtos.BlockSouvenir;
import com.domain.kride.domain.tour.travelops.dto.BlockSouvenirDtos.BlockSouvenirImport;
import com.domain.kride.domain.tour.travelops.repository.BlockSouvenirRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * 블록 기념품(V133 · V134) 규칙. 받은 기록은 쌓이기만 한다.
 * 잘못된 입력은 IllegalArgumentException → 400 (GlobalExceptionHandler).
 */
@Service
public class BlockSouvenirService {
    static final int MAX_SOUVENIRS = 2000;
    static final int MAX_IMPORT = 200;
    /** 2020-01-01 UTC. 이보다 이른 시각은 잘못된 값으로 본다. */
    static final long EARLIEST_MS = 1_577_836_800_000L;
    /** 기기 시계가 조금 빠른 것은 봐준다. */
    static final long CLOCK_SKEW_MS = 60_000L;
    /** 성지 반경 안에서 기기 위치로 확인하고 받음. */
    public static final String VERIFIED_LOCATION = "LOCATION";
    /** 방문 체크로 받음(위치 확인 안 됨). 값이 없거나 모르는 값일 때의 기본. */
    public static final String VERIFIED_VISIT_CHECK = "VISIT_CHECK";

    private final BlockSouvenirRepository souvenirs;

    public BlockSouvenirService(BlockSouvenirRepository souvenirs) { this.souvenirs = souvenirs; }

    @Transactional(readOnly = true)
    public List<BlockSouvenir> list(long user) { return souvenirs.list(user); }

    /** 기기에 모아 둔 것을 올리고, 합쳐진 전체 목록을 돌려준다. 이미 받은 장소는 그대로 둔다. */
    @Transactional
    public List<BlockSouvenir> importAll(long user, BlockSouvenirImport body) {
        List<BlockSouvenir> items = body == null || body.souvenirs() == null ? List.of() : body.souvenirs();
        if (items.size() > MAX_IMPORT) throw new IllegalArgumentException("souvenirs must be 0~" + MAX_IMPORT);
        if (items.isEmpty()) return souvenirs.list(user);
        long now = System.currentTimeMillis();
        List<BlockSouvenir> clean = items.stream().map(s -> clean(s, now)).toList();
        souvenirs.lock(user);
        int count = souvenirs.count(user);
        for (BlockSouvenir s : clean) {
            count += souvenirs.insertIfAbsent(user, s);
            if (count > MAX_SOUVENIRS) throw new IllegalArgumentException("Too many block souvenirs");
        }
        return souvenirs.list(user);
    }

    public static BlockSouvenir clean(BlockSouvenir s, long now) {
        if (s == null) throw new IllegalArgumentException("souvenir is required");
        String placeKey = text(s.placeKey(), "placeKey", 120);
        if (!placeKey.matches("[A-Za-z0-9._:-]+")) throw new IllegalArgumentException("placeKey has invalid characters");
        String blockId = text(s.blockId(), "blockId", 60);
        if (!blockId.matches("[a-z0-9-]+")) throw new IllegalArgumentException("blockId has invalid characters");
        Long at = s.collectedAtMs();
        long collected = at == null || at < EARLIEST_MS || at > now + CLOCK_SKEW_MS ? now : at;
        String verifiedBy = VERIFIED_LOCATION.equals(s.verifiedBy()) ? VERIFIED_LOCATION : VERIFIED_VISIT_CHECK;
        return new BlockSouvenir(placeKey, blockId, text(s.title(), "title", 200), collected, verifiedBy);
    }

    private static String text(String v, String field, int max) {
        if (v == null || v.isBlank()) throw new IllegalArgumentException(field + " is required");
        String t = v.trim();
        if (t.length() > max) throw new IllegalArgumentException(field + " is too long");
        return t;
    }
}
