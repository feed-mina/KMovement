package com.domain.kride.domain.tour.travelops.dto;

import com.domain.kride.domain.tour.travelops.dto.BlockSouvenirDtos.BlockSouvenir;
import com.domain.kride.domain.tour.travelops.dto.PhotoBlockDtos.PhotoBlock;

import java.util.List;

/** 마인크래프트 연결(V136) 주고받는 모양. */
public final class MinecraftLinkDtos {
    private MinecraftLinkDtos() {}

    /**
     * 웹에 보여 줄 연결 상태. open 이 false 면 아직 게임 서버를 열지 않은 것이라 화면에 연결 칸을 보이지 않는다.
     * code 는 아직 쓸 수 있는 연결 코드가 있을 때만 들어 있다. 시각은 1970년부터의 밀리초.
     */
    public record LinkStatus(boolean open, String serverAddress, boolean linked, String playerName, Long linkedAtMs,
                             String code, Long codeExpiresAtMs) {}

    /** 게임 서버가 보낸다: 플레이어가 입력한 코드와 그 플레이어의 게임 계정. */
    public record GameLinkRequest(String code, String playerUuid, String playerName) {}

    public record GameLinkResult(boolean linked, String playerName) {}

    /** 게임 서버에 주는 한 사람의 블록. 받은 블록은 번호만 있고 모양은 웹의 /api/kride/minecraft/catalog 에 있다. */
    public record GameBlocks(List<BlockSouvenir> souvenirs, List<PhotoBlock> photoBlocks) {}

    /** 표의 한 줄. 서비스 안에서만 쓴다. */
    public record LinkRow(long user, String code, Long codeExpiresAtMs, String playerUuid, String playerName, Long linkedAtMs) {}
}
