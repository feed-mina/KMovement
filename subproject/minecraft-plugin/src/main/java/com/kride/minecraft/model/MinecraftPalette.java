package com.kride.minecraft.model;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/**
 * 색을 마인크래프트 블록으로 바꾸는 색 대응표.
 * 웹의 lib/blocks/minecraftPalette.ts 와 같은 표, 같은 계산이다. 웹이 내주는 표(catalog 의 palette)를 받으면 그것을 쓰고,
 * 받지 못했을 때만 여기 적힌 기본 표를 쓴다.
 */
public final class MinecraftPalette {
    public static final Pattern HEX = Pattern.compile("#[0-9a-fA-F]{6}");
    public static final Pattern BLOCK_ID = Pattern.compile("minecraft:[a-z0-9_]{1,64}");

    private static final String[] DYES = {"white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray",
            "light_gray", "cyan", "purple", "blue", "brown", "green", "red", "black"};
    private static final String[] CONCRETE = {"#cfd5d6", "#e06101", "#a9309f", "#2489c7", "#f1af15", "#5ea918", "#d6658f", "#373a3e",
            "#7d7d73", "#157788", "#64209c", "#2d2f8f", "#603c20", "#495b24", "#8e2121", "#080a0f"};
    private static final String[] TERRACOTTA = {"#d2b2a1", "#a25426", "#96586d", "#716d8a", "#ba8523", "#687635", "#a24e4f", "#3a2a24",
            "#876b62", "#575b5b", "#764656", "#4a3c5b", "#4d3324", "#4c532a", "#8f3d2f", "#251710"};

    /** 표의 한 줄: 블록 이름과 그 블록의 평균 색. */
    public record Entry(String block, String color) {}

    private final List<Entry> entries;
    private final double[][] rgb;

    private MinecraftPalette(List<Entry> entries) {
        this.entries = List.copyOf(entries);
        this.rgb = new double[entries.size()][];
        for (int i = 0; i < entries.size(); i++) rgb[i] = rgb(entries.get(i).color());
    }

    /** 웹과 같은 기본 표: 콘크리트 16색 + 테라코타 16색. */
    public static MinecraftPalette defaults() {
        List<Entry> list = new ArrayList<>();
        for (int i = 0; i < DYES.length; i++) list.add(new Entry("minecraft:" + DYES[i] + "_concrete", CONCRETE[i]));
        for (int i = 0; i < DYES.length; i++) list.add(new Entry("minecraft:" + DYES[i] + "_terracotta", TERRACOTTA[i]));
        return new MinecraftPalette(list);
    }

    /** 웹이 내준 표를 읽는다. 한 줄이라도 어긋나거나 비어 있으면 null. */
    public static MinecraftPalette parse(JsonElement raw) {
        if (raw == null || !raw.isJsonArray()) return null;
        JsonArray array = raw.getAsJsonArray();
        if (array.isEmpty() || array.size() > 256) return null;
        List<Entry> list = new ArrayList<>();
        for (JsonElement item : array) {
            if (!item.isJsonObject()) return null;
            JsonObject o = item.getAsJsonObject();
            String block = Json.text(o.get("block"));
            String color = Json.text(o.get("color"));
            if (block == null || color == null || !BLOCK_ID.matcher(block).matches() || !HEX.matcher(color).matches()) return null;
            list.add(new Entry(block, color));
        }
        return new MinecraftPalette(list);
    }

    public List<Entry> entries() { return entries; }

    /** '#rrggbb' 에 가장 가까운 블록 이름. 사람 눈이 초록에 민감한 것을 조금 반영한 거리로 고른다(웹과 같은 식). */
    public String nearest(String hex) {
        double[] c = rgb(hex);
        int best = 0;
        double bestDistance = Double.POSITIVE_INFINITY;
        for (int i = 0; i < rgb.length; i++) {
            double[] p = rgb[i];
            double mean = (c[0] + p[0]) / 2;
            double dr = c[0] - p[0], dg = c[1] - p[1], db = c[2] - p[2];
            double distance = (2 + mean) * dr * dr + 4 * dg * dg + (3 - mean) * db * db;
            if (distance < bestDistance) { bestDistance = distance; best = i; }
        }
        return entries.get(best).block();
    }

    private static double[] rgb(String hex) {
        int n = Integer.parseInt(hex.substring(1), 16);
        return new double[]{((n >> 16) & 255) / 255.0, ((n >> 8) & 255) / 255.0, (n & 255) / 255.0};
    }
}
