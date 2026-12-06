package com.kride.minecraft.model;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/**
 * 색을 마인크래프트 블록으로 바꾸는 색 대응표.
 * 색이 고르고, 여섯 면이 같고, 떨어지거나 변하거나 빛나지 않는 꽉 찬 블록만 쓴다. 색 값은 게임(자바 에디션 1.21.8)의 블록 그림을 평균 낸 값이다.
 * 웹의 lib/blocks/minecraftPalette.ts 와 같은 표, 같은 계산이다. 한쪽을 고치면 다른 쪽도 고친다
 * (시험 자료 color-picks.txt 와 catalog.json 이 두 쪽이 같은지 지킨다). 웹이 내주는 표(catalog 의 palette)를 받으면 그것을 쓰고,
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

    private static final String[] WOOL = {"#eaeced", "#f17614", "#be45b4", "#3aafd9", "#f9c628", "#70b91a", "#ee8dac", "#3f4448",
            "#8e8e87", "#158a91", "#7a2aad", "#35399d", "#724829", "#556e1c", "#a12723", "#15151a"};
    private static final String[][] OTHERS = {
            // 흰색 · 회색 · 검정
            {"snow_block", "#f9fefe"}, {"smooth_quartz", "#ede6e0"}, {"mushroom_stem", "#cbc5ba"}, {"smooth_sandstone", "#e0d6aa"},
            {"clay", "#a1a6b3"}, {"stone", "#7e7e7e"}, {"coal_block", "#101010"},
            // 나무색 · 갈색 · 붉은색
            {"stripped_birch_wood", "#c5b076"}, {"stripped_oak_wood", "#b19056"}, {"stripped_jungle_wood", "#ab8555"}, {"brown_mushroom_block", "#957051"},
            {"stripped_spruce_wood", "#745a34"}, {"stripped_dark_oak_wood", "#493924"}, {"terracotta", "#985e44"}, {"stripped_acacia_wood", "#af5d3c"},
            {"smooth_red_sandstone", "#b5621f"}, {"stripped_mangrove_wood", "#783630"}, {"nether_wart_block", "#730302"},
            {"stripped_cherry_wood", "#d79195"}, {"stripped_crimson_hyphae", "#89395a"}, {"redstone_block", "#b01905"},
            {"purpur_block", "#aa7eaa"}, {"amethyst_block", "#8662bf"},
            // 초록 · 청록 · 파랑
            {"moss_block", "#596e2d"}, {"waxed_weathered_copper", "#6c996e"}, {"waxed_oxidized_copper", "#52a385"}, {"dark_prismarine", "#345c4c"},
            {"prismarine_bricks", "#63ac9e"}, {"stripped_warped_hyphae", "#3a9794"}, {"warped_wart_block", "#177879"},
            {"packed_ice", "#8eb4fa"}, {"blue_ice", "#74a8fd"}, {"lapis_block", "#1f438c"},
            {"emerald_block", "#2acb58"}, {"diamond_block", "#62ede4"},
    };

    /** 밝기 차이는 절반만 센다. 밝기가 조금 달라도 색감(빨강인지 분홍인지)이 맞는 블록을 고르기 위해서다. */
    private static final double LIGHTNESS_WEIGHT = 0.5;

    /** 표의 한 줄: 블록 이름과 그 블록의 평균 색. */
    public record Entry(String block, String color) {}

    private final List<Entry> entries;
    private final double[][] lab;

    private MinecraftPalette(List<Entry> entries) {
        this.entries = List.copyOf(entries);
        this.lab = new double[entries.size()][];
        for (int i = 0; i < entries.size(); i++) lab[i] = oklab(entries.get(i).color());
    }

    /** 웹과 같은 기본 표: 콘크리트 · 테라코타 · 양털 16색씩 + 그 사이의 빈 색을 메우는 35개. */
    public static MinecraftPalette defaults() {
        List<Entry> list = new ArrayList<>();
        for (int i = 0; i < DYES.length; i++) list.add(new Entry("minecraft:" + DYES[i] + "_concrete", CONCRETE[i]));
        for (int i = 0; i < DYES.length; i++) list.add(new Entry("minecraft:" + DYES[i] + "_terracotta", TERRACOTTA[i]));
        for (int i = 0; i < DYES.length; i++) list.add(new Entry("minecraft:" + DYES[i] + "_wool", WOOL[i]));
        for (String[] other : OTHERS) list.add(new Entry("minecraft:" + other[0], other[1]));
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

    /**
     * '#rrggbb' 에 가장 가까운 블록 이름. 사람 눈이 느끼는 차이에 맞춘 색 공간(Oklab)에서 비교한다(웹과 같은 식).
     * 빨강 · 초록 · 파랑 숫자의 차이로 고르면 채도가 낮은 초록이나 갈색이 회색 · 보라로 넘어간다.
     */
    public String nearest(String hex) {
        double[] c = oklab(hex);
        int best = 0;
        double bestDistance = Double.POSITIVE_INFINITY;
        for (int i = 0; i < lab.length; i++) {
            double[] p = lab[i];
            double dl = c[0] - p[0], da = c[1] - p[1], db = c[2] - p[2];
            double distance = LIGHTNESS_WEIGHT * dl * dl + da * da + db * db;
            if (distance < bestDistance) { bestDistance = distance; best = i; }
        }
        return entries.get(best).block();
    }

    /** '#rrggbb' 를 Oklab 값 [밝기, 초록–빨강, 파랑–노랑] 으로 바꾼다. */
    private static double[] oklab(String hex) {
        int n = Integer.parseInt(hex.substring(1), 16);
        double r = linear(((n >> 16) & 255) / 255.0), g = linear(((n >> 8) & 255) / 255.0), b = linear((n & 255) / 255.0);
        double l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
        double m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
        double s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
        return new double[]{
                0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
                1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
                0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
        };
    }

    private static double linear(double c) {
        return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }
}
