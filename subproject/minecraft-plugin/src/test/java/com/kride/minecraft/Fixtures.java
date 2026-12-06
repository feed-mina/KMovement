package com.kride.minecraft;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/**
 * 시험 자료. catalog.json 은 웹의 /api/kride/minecraft/catalog 가 내주는 것과 같은 내용이고, color-picks.txt 는 웹이 색마다 고른 블록이다.
 * 둘 다 웹의 tests/integration/minecraft-plugin-fixtures.test.ts 가 만들고, 웹과 달라지면 그 시험이 알려 준다.
 */
public final class Fixtures {
    private Fixtures() {}

    public static String catalogJson() { return text("/catalog.json"); }

    public static String text(String resource) {
        try (InputStream in = Fixtures.class.getResourceAsStream(resource)) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    /** KRIDE 서버의 답 모양({status, data})으로 감싼다. */
    public static String answer(String data) {
        return "{\"status\":\"success\",\"data\":" + data + ",\"timestamp\":\"2026-12-06T09:00:00\"}";
    }

    /** 가로 2 · 높이 2 · 깊이 1 짜리 작은 사진 블록. */
    public static String photo(String clientId, String color) {
        return "{\"clientId\":\"" + clientId + "\",\"name\":\"anything\",\"size\":[2,2,1],\"palette\":[\"" + color + "\",\"#000000\"],"
                + "\"voxels\":[[0,0,0,0],[1,0,0,0],[0,1,0,1]],\"madeAtMs\":1}";
    }

    public static String souvenir(String placeKey, String blockId, String verifiedBy) {
        return "{\"placeKey\":\"" + placeKey + "\",\"blockId\":\"" + blockId + "\",\"title\":\"t\",\"collectedAtMs\":1,\"verifiedBy\":\"" + verifiedBy + "\"}";
    }
}
