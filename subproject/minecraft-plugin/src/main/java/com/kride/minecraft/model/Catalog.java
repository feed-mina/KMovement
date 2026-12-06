package com.kride.minecraft.model;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 웹이 내주는 공개 자료(/api/kride/minecraft/catalog): 도감 블록의 모양과 색 대응표.
 * 받은 블록은 서버에 번호(blockId)만 있어서 모양은 여기서 찾는다.
 */
public record Catalog(MinecraftPalette palette, Map<String, BlockShape> shapes) {

    /** 읽지 못하면 IllegalArgumentException. 모양 한 개가 어긋나면 그 모양만 뺀다. */
    public static Catalog parse(String json) {
        JsonObject root = object(json);
        MinecraftPalette palette = MinecraftPalette.parse(root.get("palette"));
        if (palette == null) palette = MinecraftPalette.defaults();
        JsonElement shapesRaw = root.get("shapes");
        if (shapesRaw == null || !shapesRaw.isJsonObject()) throw new IllegalArgumentException("catalog has no shapes");
        Map<String, BlockShape> shapes = new LinkedHashMap<>();
        for (Map.Entry<String, JsonElement> e : shapesRaw.getAsJsonObject().entrySet()) {
            BlockShape shape = BlockShape.parse(e.getValue(), palette);
            if (shape != null) shapes.put(e.getKey(), shape);
        }
        return new Catalog(palette, Map.copyOf(shapes));
    }

    static JsonObject object(String json) {
        try {
            JsonElement root = JsonParser.parseString(json == null ? "" : json);
            if (root != null && root.isJsonObject()) return root.getAsJsonObject();
        } catch (RuntimeException notJson) {
            // 아래에서 한 가지 오류로 알린다.
        }
        throw new IllegalArgumentException("not a JSON object");
    }
}
