package com.domain.kride.domain.tour.travelops.dto;

import java.util.List;

/** 블록 기념품(V133) 주고받는 모양. */
public final class BlockSouvenirDtos {
    private BlockSouvenirDtos() {}

    /** 받은 블록 한 개. collectedAtMs 는 받은 순간(1970년부터의 밀리초). 비워 보내면 서버 시각으로 채운다. */
    public record BlockSouvenir(String placeKey, String blockId, String title, Long collectedAtMs) {}

    /** 기기에 모아 둔 블록을 한꺼번에 올린다. */
    public record BlockSouvenirImport(List<BlockSouvenir> souvenirs) {}
}
