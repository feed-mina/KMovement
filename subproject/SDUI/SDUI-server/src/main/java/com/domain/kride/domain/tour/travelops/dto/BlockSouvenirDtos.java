package com.domain.kride.domain.tour.travelops.dto;

import java.util.List;

/** 블록 기념품(V133 · V134) 주고받는 모양. */
public final class BlockSouvenirDtos {
    private BlockSouvenirDtos() {}

    /**
     * 받은 블록 한 개. collectedAtMs 는 받은 순간(1970년부터의 밀리초). 비워 보내면 서버 시각으로 채운다.
     * verifiedBy 는 LOCATION(성지 반경 안에서 위치로 확인) 또는 VISIT_CHECK(방문 체크로 받음, 위치 확인 안 됨).
     * 비워 보내거나 모르는 값이면 VISIT_CHECK 로 본다.
     */
    public record BlockSouvenir(String placeKey, String blockId, String title, Long collectedAtMs, String verifiedBy) {}

    /** 기기에 모아 둔 블록을 한꺼번에 올린다. */
    public record BlockSouvenirImport(List<BlockSouvenir> souvenirs) {}
}
