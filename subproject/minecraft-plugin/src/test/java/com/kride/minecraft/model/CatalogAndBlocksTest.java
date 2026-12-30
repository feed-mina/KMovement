package com.kride.minecraft.model;

import com.kride.minecraft.Fixtures;
import com.kride.minecraft.plot.PlotLayout;
import org.junit.jupiter.api.Test;

import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class CatalogAndBlocksTest {

    @Test
    void readsTheCatalogTheWebServes() {
        Catalog catalog = Catalog.parse(Fixtures.catalogJson());
        Set<String> known = new java.util.HashSet<>();
        for (MinecraftPalette.Entry e : MinecraftPalette.defaults().entries()) known.add(e.block());
        assertEquals(Set.of("gate", "pavilion", "tree", "bridge", "mountain", "train", "museum", "park", "house",
                "shop", "cup", "bowl", "beach", "ranch", "village", "icefishing", "street"), catalog.shapes().keySet());
        assertEquals("팔각정", catalog.shapes().get("pavilion").name());
        for (BlockShape shape : catalog.shapes().values()) {
            assertTrue(PlotLayout.fits(shape), shape.name() + " must fit a slot");
            for (String block : shape.blocks()) assertTrue(known.contains(block), block);
        }
    }

    /** 웹이 준 블록 이름(materials)과 이 플러그인이 같은 색으로 직접 고른 이름이 같아야 한다. 다르면 두 쪽의 계산이 어긋난 것이다. */
    @Test
    void picksTheSameMaterialsAsTheWeb() {
        String json = Fixtures.catalogJson();
        Catalog asServed = Catalog.parse(json);
        Catalog pickedHere = Catalog.parse(json.replace("\"materials\"", "\"ignored\""));
        for (String id : asServed.shapes().keySet()) {
            assertEquals(asServed.shapes().get(id).blocks(), pickedHere.shapes().get(id).blocks(), id);
        }
    }

    @Test
    void dropsOnlyTheBrokenShape() {
        Catalog catalog = Catalog.parse("{\"palette\":\"?\",\"shapes\":{\"ok\":{\"size\":[1,1,1],\"palette\":[\"#ffffff\"],\"voxels\":[[0,0,0,0]]},\"bad\":{\"size\":[1]}}}");
        assertEquals(Set.of("ok"), catalog.shapes().keySet());
        assertEquals(83, catalog.palette().entries().size());
    }

    @Test
    void refusesSomethingThatIsNotACatalog() {
        assertThrows(IllegalArgumentException.class, () -> Catalog.parse("<html>"));
        assertThrows(IllegalArgumentException.class, () -> Catalog.parse("{\"version\":1}"));
        assertThrows(IllegalArgumentException.class, () -> Catalog.parse(null));
    }

    @Test
    void readsAPlayersBlocks() {
        String json = Fixtures.answer("{\"souvenirs\":[" + Fixtures.souvenir("kride-media-3747", "pavilion", "LOCATION") + ","
                + Fixtures.souvenir("kride-media-3750", "gate", "VISIT_CHECK") + ",{\"placeKey\":\"x\"},7],"
                + "\"photoBlocks\":[" + Fixtures.photo("p1", "#ffd400") + ",{\"clientId\":\"p2\",\"size\":[99,1,1]}]}");
        PlayerBlocks blocks = PlayerBlocks.parse(json, MinecraftPalette.defaults());
        assertEquals(2, blocks.souvenirs().size());
        assertTrue(blocks.souvenirs().get(0).located());
        assertFalse(blocks.souvenirs().get(1).located());
        assertEquals("gate", blocks.souvenirs().get(1).blockId());
        assertEquals(1, blocks.photos().size());
        assertEquals("p1", blocks.photos().get(0).clientId());
        assertEquals("minecraft:yellow_wool", blocks.photos().get(0).shape().blocks().get(0));
    }

    @Test
    void anEmptyAnswerMeansNoBlocks() {
        PlayerBlocks blocks = PlayerBlocks.parse(Fixtures.answer("{\"souvenirs\":[],\"photoBlocks\":[]}"), MinecraftPalette.defaults());
        assertTrue(blocks.souvenirs().isEmpty());
        assertTrue(blocks.photos().isEmpty());
        assertThrows(IllegalArgumentException.class, () -> PlayerBlocks.parse("{\"status\":\"error\"}", MinecraftPalette.defaults()));
    }
}
