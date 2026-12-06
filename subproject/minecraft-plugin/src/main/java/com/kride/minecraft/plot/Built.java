package com.kride.minecraft.plot;

import com.kride.minecraft.plot.PlotLayout.Zone;

/**
 * 자리에 세워 둔 블록 한 개의 기록.
 * fingerprint 가 비어 있으면 "세우거나 치우는 중이었다"는 뜻이다. 서버가 도중에 꺼졌다면 다음에 맞출 때 치우고 다시 세운다.
 * size 는 치울 때 지울 상자의 크기다.
 */
public record Built(Zone zone, String key, int slot, String fingerprint, int sizeX, int sizeY, int sizeZ) {

    public String id() { return zone.code() + ":" + key; }

    public Built unfinished(int otherX, int otherY, int otherZ) {
        return new Built(zone, key, slot, "", Math.max(sizeX, otherX), Math.max(sizeY, otherY), Math.max(sizeZ, otherZ));
    }
}
