package com.domain.kride.domain.tour.travelops.dto;

import java.util.List;

/** 사진으로 만든 블록(V135) 주고받는 모양. */
public final class PhotoBlockDtos {
    private PhotoBlockDtos() {}

    /**
     * 사진 블록 한 개. clientId 는 웹이 만들 때 붙인 번호, madeAtMs 는 만든 순간(1970년부터의 밀리초).
     * size 는 가로 · 높이 · 깊이 칸 수, palette 는 '#rrggbb' 색 목록, voxels 는 [x, y, z, 색 번호] 목록이다.
     */
    public record PhotoBlock(String clientId, String name, List<Integer> size, List<String> palette,
                             List<List<Integer>> voxels, Long madeAtMs) {}

    /** 기기에서 새로 만든 블록(blocks)과 기기에서 지운 블록의 번호(removedIds)를 한꺼번에 보낸다. */
    public record PhotoBlockSync(List<PhotoBlock> blocks, List<String> removedIds) {}
}
