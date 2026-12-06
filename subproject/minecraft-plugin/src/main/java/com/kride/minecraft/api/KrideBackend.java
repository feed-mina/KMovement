package com.kride.minecraft.api;

import com.kride.minecraft.model.Catalog;
import com.kride.minecraft.model.PlayerBlocks;

import java.util.UUID;
import java.util.concurrent.CompletableFuture;

/** 플러그인이 KRIDE 쪽에 묻는 세 가지. 진짜는 HttpKrideBackend, 시험에서는 흉내를 끼운다. */
public interface KrideBackend {

    enum LinkOutcome {
        /** 이어졌다. */
        LINKED,
        /** 코드가 틀렸거나 10분이 지났다. */
        WRONG_CODE,
        /** KRIDE 쪽에서 기능을 아직 열지 않았다. */
        CLOSED,
        /** 서버끼리 쓰는 열쇠가 맞지 않는다(운영자가 고쳐야 한다). */
        REJECTED,
        /** 그 밖의 실패(연결 안 됨 등). */
        FAILED
    }

    enum BlocksStatus { OK, NOT_LINKED, FAILED }

    /** blocks 는 OK 일 때만 있다. */
    record BlocksAnswer(BlocksStatus status, PlayerBlocks blocks) {}

    /** 플레이어가 입력한 연결 코드로 KRIDE 계정과 게임 계정을 잇는다. */
    CompletableFuture<LinkOutcome> link(String code, UUID playerUuid, String playerName);

    /** 이어진 플레이어의 받은 블록과 사진 블록. */
    CompletableFuture<BlocksAnswer> blocks(UUID playerUuid, Catalog catalog);

    /** 도감 블록의 모양과 색 대응표. 받지 못하면 실패한 채로 끝난다. */
    CompletableFuture<Catalog> catalog();
}
