package com.kride.minecraft.model;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.util.ArrayList;
import java.util.List;

/**
 * KRIDE 서버가 주는 한 사람의 블록(GET /api/v1/game/minecraft/players/{uuid}/blocks).
 * 받은 블록은 번호만, 사진 블록은 모양까지 들어 있다.
 */
public record PlayerBlocks(List<Souvenir> souvenirs, List<Photo> photos) {

    /** 성지에서 받은 블록. located 가 true 면 현장에서 위치로 확인한 것이다. */
    public record Souvenir(String placeKey, String blockId, boolean located) {}

    /** 사진으로 만든 블록. clientId 는 웹이 붙인 번호다. */
    public record Photo(String clientId, BlockShape shape) {}

    /** 서버 답({status, data: {souvenirs, photoBlocks}})을 읽는다. 읽지 못하면 IllegalArgumentException. 어긋난 블록은 그것만 뺀다. */
    public static PlayerBlocks parse(String json, MinecraftPalette palette) {
        JsonElement data = Catalog.object(json).get("data");
        if (data == null || !data.isJsonObject()) throw new IllegalArgumentException("blocks answer has no data");
        JsonObject body = data.getAsJsonObject();

        List<Souvenir> souvenirs = new ArrayList<>();
        JsonElement souvenirsRaw = body.get("souvenirs");
        if (souvenirsRaw != null && souvenirsRaw.isJsonArray()) {
            for (JsonElement item : souvenirsRaw.getAsJsonArray()) {
                if (!item.isJsonObject()) continue;
                JsonObject o = item.getAsJsonObject();
                String placeKey = Json.text(o.get("placeKey"));
                String blockId = Json.text(o.get("blockId"));
                if (placeKey == null || blockId == null || placeKey.length() > 100) continue;
                souvenirs.add(new Souvenir(placeKey, blockId, "LOCATION".equals(Json.text(o.get("verifiedBy")))));
            }
        }

        List<Photo> photos = new ArrayList<>();
        JsonElement photosRaw = body.get("photoBlocks");
        if (photosRaw != null && photosRaw.isJsonArray()) {
            for (JsonElement item : photosRaw.getAsJsonArray()) {
                if (!item.isJsonObject()) continue;
                String clientId = Json.text(item.getAsJsonObject().get("clientId"));
                BlockShape shape = BlockShape.parse(item, palette);
                if (clientId == null || clientId.length() > 100 || shape == null) continue;
                photos.add(new Photo(clientId, shape));
            }
        }
        return new PlayerBlocks(List.copyOf(souvenirs), List.copyOf(photos));
    }
}
