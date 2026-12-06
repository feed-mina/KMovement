package com.kride.minecraft.model;

import com.google.gson.JsonParser;
import com.kride.minecraft.Fixtures;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.util.HashSet;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

class MinecraftPaletteTest {
    private final MinecraftPalette palette = MinecraftPalette.defaults();

    @Test
    void defaultTableHasNoRepeats() {
        assertEquals(83, palette.entries().size());
        Set<String> names = new HashSet<>();
        Set<String> colors = new HashSet<>();
        for (MinecraftPalette.Entry e : palette.entries()) { names.add(e.block()); colors.add(e.color()); }
        assertEquals(83, names.size());
        assertEquals(83, colors.size());
    }

    @Test
    void defaultTableIsTheSameAsTheOneTheWebServes() {
        MinecraftPalette served = MinecraftPalette.parse(JsonParser.parseString(Fixtures.catalogJson()).getAsJsonObject().get("palette"));
        assertNotNull(served);
        assertEquals(served.entries(), palette.entries());
    }

    @Test
    void aColorInTheTableBecomesThatBlock() {
        for (MinecraftPalette.Entry e : palette.entries()) assertEquals(e.block(), palette.nearest(e.color()));
    }

    /** 웹의 minecraftPalette.test.ts 와 같은 기대값. */
    @ParameterizedTest
    @CsvSource({
            "#ffffff, snow_block",
            "#000000, black_concrete",
            "#808080, stone",
            "#a02020, red_wool",
            "#d32f2f, redstone_block",
            "#ffd400, yellow_wool",
            "#FF7F00, orange_wool",
            "#1e90ff, light_blue_concrete",
            "#00ffff, diamond_block",
            // 예전 계산에서는 나뭇잎이 회색, 나무 기둥이 보라색 블록으로 바뀌었다.
            "#7fae5a, lime_concrete",
            "#6a9a4b, waxed_weathered_copper",
            "#7a5536, stripped_spruce_wood",
            "#b23a2e, red_wool",
    })
    void picksTheSameBlockAsTheWeb(String hex, String block) {
        assertEquals("minecraft:" + block, palette.nearest(hex));
    }

    /** color-picks.txt 는 웹이 729가지 색마다 고른 블록이다(웹의 minecraft-plugin-fixtures.test.ts 가 만든다). */
    @Test
    void picksTheSameBlockAsTheWebForEveryColorOnTheGrid() {
        String[] lines = Fixtures.text("/color-picks.txt").strip().split("\n");
        assertEquals(729, lines.length);
        for (String line : lines) {
            String[] parts = line.split(" ");
            assertEquals(parts[1], palette.nearest(parts[0]), parts[0]);
        }
    }

    @Test
    void rejectsABrokenTable() {
        assertNull(MinecraftPalette.parse(JsonParser.parseString("[]")));
        assertNull(MinecraftPalette.parse(JsonParser.parseString("[{\"block\":\"minecraft:stone\",\"color\":\"red\"}]")));
        assertNull(MinecraftPalette.parse(JsonParser.parseString("[{\"block\":\"stone; rm\",\"color\":\"#ffffff\"}]")));
        assertNull(MinecraftPalette.parse(JsonParser.parseString("{}")));
    }
}
