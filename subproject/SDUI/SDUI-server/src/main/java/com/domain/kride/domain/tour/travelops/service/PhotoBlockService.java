package com.domain.kride.domain.tour.travelops.service;

import com.domain.kride.domain.tour.travelops.dto.PhotoBlockDtos.PhotoBlock;
import com.domain.kride.domain.tour.travelops.dto.PhotoBlockDtos.PhotoBlockSync;
import com.domain.kride.domain.tour.travelops.repository.PhotoBlockRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * 사진 블록(V135) 규칙. 계정당 MAX_BLOCKS 개까지 보관하고, 넘으면 오래된 것부터 지운다(웹의 MAX_KEPT 와 같은 수).
 * 서버는 블록을 만들지 않는다. 웹이 보낸 모양을 검사해서 보관만 한다.
 * 잘못된 입력은 IllegalArgumentException → 400 (GlobalExceptionHandler).
 */
@Service
public class PhotoBlockService {
    static final int MAX_BLOCKS = 30;
    /** 한 번에 올릴 수 있는 블록 수. 블록 하나가 수십 KB 라 요청이 커지지 않게 작게 둔다. */
    static final int MAX_SYNC = 10;
    static final int MAX_REMOVED = 100;
    /** 사진 → 블록 서버(src/api/public_block.py)가 만드는 크기와 같다: 가로 · 높이 16칸, 깊이 8칸, 색 8개. */
    static final int MAX_WIDTH = 16;
    static final int MAX_HEIGHT = 16;
    static final int MAX_DEPTH = 8;
    static final int MAX_COLORS = 8;
    static final int MAX_NAME = 40;
    /** 2020-01-01 UTC. 이보다 이른 시각은 잘못된 값으로 본다. */
    static final long EARLIEST_MS = 1_577_836_800_000L;
    /** 기기 시계가 조금 빠른 것은 봐준다. */
    static final long CLOCK_SKEW_MS = 60_000L;

    private final PhotoBlockRepository blocks;

    public PhotoBlockService(PhotoBlockRepository blocks) { this.blocks = blocks; }

    @Transactional(readOnly = true)
    public List<PhotoBlock> list(long user) { return blocks.list(user); }

    /** 기기에서 지운 것을 지우고, 새로 만든 것을 넣고, 한도를 넘는 오래된 것을 지운 뒤 남은 전체 목록을 돌려준다. */
    @Transactional
    public List<PhotoBlock> sync(long user, PhotoBlockSync body) {
        List<PhotoBlock> items = body == null || body.blocks() == null ? List.of() : body.blocks();
        List<String> removed = body == null || body.removedIds() == null ? List.of() : body.removedIds();
        if (items.size() > MAX_SYNC) throw new IllegalArgumentException("blocks must be 0~" + MAX_SYNC);
        if (removed.size() > MAX_REMOVED) throw new IllegalArgumentException("removedIds must be 0~" + MAX_REMOVED);
        if (items.isEmpty() && removed.isEmpty()) return blocks.list(user);
        long now = System.currentTimeMillis();
        List<PhotoBlock> clean = items.stream().map(b -> clean(b, now)).toList();
        List<String> gone = removed.stream().map(PhotoBlockService::clientId).distinct().toList();
        blocks.lock(user);
        blocks.delete(user, gone);
        for (PhotoBlock b : clean) {
            // 같은 요청에서 지운 블록을 다시 넣지 않는다.
            if (!gone.contains(b.clientId())) blocks.insertIfAbsent(user, b);
        }
        blocks.trim(user, MAX_BLOCKS);
        return blocks.list(user);
    }

    public static PhotoBlock clean(PhotoBlock b, long now) {
        if (b == null) throw new IllegalArgumentException("block is required");
        String id = clientId(b.clientId());
        if (b.name() == null || b.name().isBlank()) throw new IllegalArgumentException("name is required");
        String name = b.name().trim();
        if (name.length() > MAX_NAME) throw new IllegalArgumentException("name is too long");

        List<Integer> size = b.size();
        if (size == null || size.size() != 3 || hasNull(size)) throw new IllegalArgumentException("size must be 3 numbers");
        int sx = size.get(0), sy = size.get(1), sz = size.get(2);
        if (sx < 1 || sx > MAX_WIDTH || sy < 1 || sy > MAX_HEIGHT || sz < 1 || sz > MAX_DEPTH) throw new IllegalArgumentException("size is out of range");

        List<String> palette = b.palette();
        if (palette == null || palette.isEmpty() || palette.size() > MAX_COLORS) throw new IllegalArgumentException("palette must be 1~" + MAX_COLORS + " colors");
        List<String> colors = new ArrayList<>();
        for (String c : palette) {
            if (c == null || !c.matches("#[0-9a-fA-F]{6}")) throw new IllegalArgumentException("palette has an invalid color");
            colors.add(c.toLowerCase());
        }

        List<List<Integer>> voxels = b.voxels();
        if (voxels == null || voxels.isEmpty() || voxels.size() > sx * sy * sz) throw new IllegalArgumentException("voxels are out of range");
        Set<Integer> seen = new HashSet<>();
        List<List<Integer>> cells = new ArrayList<>();
        for (List<Integer> v : voxels) {
            if (v == null || v.size() != 4 || hasNull(v)) throw new IllegalArgumentException("voxel must be 4 numbers");
            int x = v.get(0), y = v.get(1), z = v.get(2), c = v.get(3);
            if (x < 0 || x >= sx || y < 0 || y >= sy || z < 0 || z >= sz || c < 0 || c >= colors.size()) throw new IllegalArgumentException("voxel is out of range");
            if (!seen.add((x * sy + y) * sz + z)) throw new IllegalArgumentException("voxel is repeated");
            cells.add(List.of(x, y, z, c));
        }

        Long at = b.madeAtMs();
        long made = at == null || at < EARLIEST_MS || at > now + CLOCK_SKEW_MS ? now : at;
        return new PhotoBlock(id, name, List.of(sx, sy, sz), List.copyOf(colors), List.copyOf(cells), made);
    }

    /** List.of 로 만든 목록은 contains(null) 이 오류를 내서 직접 센다. */
    private static boolean hasNull(List<Integer> values) {
        for (Integer v : values) if (v == null) return true;
        return false;
    }

    static String clientId(String v) {
        if (v == null || !v.matches("[a-z0-9-]{1,60}")) throw new IllegalArgumentException("clientId is invalid");
        return v;
    }
}
