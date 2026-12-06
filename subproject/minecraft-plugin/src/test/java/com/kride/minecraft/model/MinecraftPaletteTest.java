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
    void defaultTableHasConcreteAndTerracottaWithoutRepeats() {
        assertEquals(32, palette.entries().size());
        Set<String> names = new HashSet<>();
        for (MinecraftPalette.Entry e : palette.entries()) names.add(e.block());
        assertEquals(32, names.size());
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
            "#ffffff, minecraft:white_concrete",
            "#000000, minecraft:black_concrete",
            "#a02020, minecraft:red_concrete",
            "#ffd400, minecraft:yellow_concrete",
            "#1e90ff, minecraft:light_blue_concrete",
            "#FF7F00, minecraft:orange_concrete",
    })
    void picksTheSameBlockAsTheWeb(String hex, String block) {
        assertEquals(block, palette.nearest(hex));
    }

    @Test
    void rejectsABrokenTable() {
        assertNull(MinecraftPalette.parse(JsonParser.parseString("[]")));
        assertNull(MinecraftPalette.parse(JsonParser.parseString("[{\"block\":\"minecraft:stone\",\"color\":\"red\"}]")));
        assertNull(MinecraftPalette.parse(JsonParser.parseString("[{\"block\":\"stone; rm\",\"color\":\"#ffffff\"}]")));
        assertNull(MinecraftPalette.parse(JsonParser.parseString("{}")));
    }
}
