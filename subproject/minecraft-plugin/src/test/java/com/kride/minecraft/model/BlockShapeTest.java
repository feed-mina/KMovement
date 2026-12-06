package com.kride.minecraft.model;

import com.google.gson.JsonParser;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class BlockShapeTest {
    private static final MinecraftPalette PALETTE = MinecraftPalette.defaults();

    private static BlockShape parse(String json) { return BlockShape.parse(JsonParser.parseString(json), PALETTE); }

    @Test
    void readsAShapeAndPicksBlocksByColor() {
        BlockShape shape = parse("{\"name\":\"작은 탑\",\"size\":[2,3,1],\"palette\":[\"#ffffff\",\"#000000\"],\"voxels\":[[0,2,0,1],[0,0,0,0],[1,0,0,0],[0,1,0,0]]}");
        assertNotNull(shape);
        assertEquals("작은 탑", shape.name());
        assertEquals(List.of("minecraft:white_concrete", "minecraft:black_concrete"), shape.blocks());
        assertEquals(4, shape.cellCount());
    }

    @Test
    void ordersCellsFromTheBottomLayerUp() {
        BlockShape shape = parse("{\"size\":[2,3,2],\"palette\":[\"#ffffff\"],\"voxels\":[[1,2,1,0],[0,0,1,0],[1,0,0,0],[0,1,0,0],[0,0,0,0]]}");
        int lastY = -1;
        for (int i = 0; i < shape.cellCount(); i++) {
            int y = BlockShape.y(shape.cell(i));
            assertTrue(y >= lastY, "cells must not go back down");
            lastY = y;
        }
        assertEquals(0, BlockShape.x(shape.cell(0)));
        assertEquals(0, BlockShape.z(shape.cell(0)));
        assertEquals(2, BlockShape.y(shape.cell(shape.cellCount() - 1)));
    }

    @Test
    void usesGivenMaterialsWhenTheyMatchThePalette() {
        BlockShape shape = parse("{\"size\":[1,1,1],\"palette\":[\"#ffffff\"],\"materials\":[\"minecraft:gold_block\"],\"voxels\":[[0,0,0,0]]}");
        assertEquals(List.of("minecraft:gold_block"), shape.blocks());
    }

    @Test
    void fallsBackToThePaletteWhenMaterialsAreOff() {
        assertEquals(List.of("minecraft:white_concrete"),
                parse("{\"size\":[1,1,1],\"palette\":[\"#ffffff\"],\"materials\":[\"Gold Block\"],\"voxels\":[[0,0,0,0]]}").blocks());
        assertEquals(List.of("minecraft:white_concrete"),
                parse("{\"size\":[1,1,1],\"palette\":[\"#ffffff\"],\"materials\":[\"minecraft:a\",\"minecraft:b\"],\"voxels\":[[0,0,0,0]]}").blocks());
    }

    @Test
    void theLaterOneWinsWhenACellRepeats() {
        BlockShape shape = parse("{\"size\":[1,1,1],\"palette\":[\"#ffffff\",\"#000000\"],\"voxels\":[[0,0,0,0],[0,0,0,1]]}");
        assertEquals(1, shape.cellCount());
        assertEquals(1, BlockShape.color(shape.cell(0)));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "[]",
            "{\"size\":[1,1],\"palette\":[\"#ffffff\"],\"voxels\":[[0,0,0,0]]}",
            "{\"size\":[0,1,1],\"palette\":[\"#ffffff\"],\"voxels\":[[0,0,0,0]]}",
            "{\"size\":[33,1,1],\"palette\":[\"#ffffff\"],\"voxels\":[[0,0,0,0]]}",
            "{\"size\":[1,1,1],\"palette\":[],\"voxels\":[[0,0,0,0]]}",
            "{\"size\":[1,1,1],\"palette\":[\"white\"],\"voxels\":[[0,0,0,0]]}",
            "{\"size\":[1,1,1],\"palette\":[\"#ffffff\"],\"voxels\":[]}",
            "{\"size\":[1,1,1],\"palette\":[\"#ffffff\"],\"voxels\":[[1,0,0,0]]}",
            "{\"size\":[1,1,1],\"palette\":[\"#ffffff\"],\"voxels\":[[0,-1,0,0]]}",
            "{\"size\":[1,1,1],\"palette\":[\"#ffffff\"],\"voxels\":[[0,0,0,1]]}",
            "{\"size\":[1,1,1],\"palette\":[\"#ffffff\"],\"voxels\":[[0,0,0]]}",
            "{\"size\":[1,1,1],\"palette\":[\"#ffffff\"],\"voxels\":[[0,0,0.5,0]]}",
            "{\"size\":[1,1,1],\"palette\":[\"#ffffff\"],\"voxels\":[[\"0\",0,0,0]]}",
            "{\"size\":[1,1,1],\"palette\":[\"#ffffff\"],\"voxels\":\"none\"}",
    })
    void rejectsAnythingOff(String json) {
        assertNull(parse(json));
    }

    @Test
    void rejectsTooManyCells() {
        StringBuilder voxels = new StringBuilder();
        for (int i = 0; i <= BlockShape.MAX_VOXELS; i++) voxels.append(i == 0 ? "" : ",").append("[0,0,0,0]");
        assertNull(parse("{\"size\":[1,1,1],\"palette\":[\"#ffffff\"],\"voxels\":[" + voxels + "]}"));
    }

    @Test
    void fingerprintFollowsTheShape() {
        String a = "{\"size\":[2,1,1],\"palette\":[\"#ffffff\"],\"voxels\":[[0,0,0,0],[1,0,0,0]]}";
        String sameCellsOtherOrder = "{\"size\":[2,1,1],\"palette\":[\"#ffffff\"],\"voxels\":[[1,0,0,0],[0,0,0,0]]}";
        String otherColor = "{\"size\":[2,1,1],\"palette\":[\"#000000\"],\"voxels\":[[0,0,0,0],[1,0,0,0]]}";
        assertEquals(parse(a).fingerprint("x"), parse(sameCellsOtherOrder).fingerprint("x"));
        assertNotEquals(parse(a).fingerprint("x"), parse(otherColor).fingerprint("x"));
        assertNotEquals(parse(a).fingerprint("x"), parse(a).fingerprint("y"));
    }
}
