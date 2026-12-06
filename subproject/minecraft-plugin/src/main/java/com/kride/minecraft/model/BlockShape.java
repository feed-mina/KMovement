package com.kride.minecraft.model;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 블록 한 개의 모양을 게임에 세울 수 있게 읽어 둔 것.
 * 웹의 모양({size, palette, voxels: [x, y, z, 색 번호]})과 같고, 색 번호마다 마인크래프트 블록 이름이 붙어 있다.
 * y 가 위쪽이고, z 가 큰 쪽이 앞이다(웹의 앞모습 그림과 같다).
 */
public final class BlockShape {
    /** 웹의 parseBlockModel 과 같은 한도. */
    public static final int MAX_SIDE = 32;
    public static final int MAX_VOXELS = 8000;

    private final String name;
    private final int sizeX, sizeY, sizeZ;
    private final List<String> blocks;
    /** 칸마다 x | y<<8 | z<<16 | 색 번호<<24. 아래층부터 세우도록 y, z, x 순서로 줄 세워 둔다. */
    private final int[] cells;

    private BlockShape(String name, int sizeX, int sizeY, int sizeZ, List<String> blocks, int[] cells) {
        this.name = name;
        this.sizeX = sizeX;
        this.sizeY = sizeY;
        this.sizeZ = sizeZ;
        this.blocks = List.copyOf(blocks);
        this.cells = cells;
    }

    /**
     * 바깥에서 온 값을 읽는다. 조금이라도 어긋나면 null. 같은 칸이 두 번 나오면 나중 것이 이긴다(웹과 같다).
     * materials 가 색 목록과 같은 길이의 블록 이름 목록이면 그것을 쓰고, 아니면 색 대응표로 고른다.
     */
    public static BlockShape parse(JsonElement input, MinecraftPalette palette) {
        if (input == null || !input.isJsonObject()) return null;
        JsonObject raw = input.getAsJsonObject();
        int[] size = ints(raw.get("size"), 3);
        if (size == null) return null;
        for (int n : size) if (n < 1 || n > MAX_SIDE) return null;

        JsonElement colorsRaw = raw.get("palette");
        if (colorsRaw == null || !colorsRaw.isJsonArray() || colorsRaw.getAsJsonArray().isEmpty()
                || colorsRaw.getAsJsonArray().size() > 64) return null;
        List<String> colors = new ArrayList<>();
        for (JsonElement c : colorsRaw.getAsJsonArray()) {
            String hex = Json.text(c);
            if (hex == null || !MinecraftPalette.HEX.matcher(hex).matches()) return null;
            colors.add(hex);
        }
        List<String> given = materials(raw.get("materials"), colors.size());
        List<String> blocks = new ArrayList<>();
        for (int i = 0; i < colors.size(); i++) blocks.add(given != null ? given.get(i) : palette.nearest(colors.get(i)));

        JsonElement voxelsRaw = raw.get("voxels");
        if (voxelsRaw == null || !voxelsRaw.isJsonArray()) return null;
        JsonArray voxels = voxelsRaw.getAsJsonArray();
        if (voxels.isEmpty() || voxels.size() > MAX_VOXELS) return null;
        Map<Integer, Integer> seen = new HashMap<>();
        for (JsonElement v : voxels) {
            int[] cell = ints(v, 4);
            if (cell == null) return null;
            int x = cell[0], y = cell[1], z = cell[2], c = cell[3];
            if (x < 0 || x >= size[0] || y < 0 || y >= size[1] || z < 0 || z >= size[2]) return null;
            if (c < 0 || c >= colors.size()) return null;
            seen.put(x | y << 8 | z << 16, c);
        }
        int[] cells = new int[seen.size()];
        int i = 0;
        for (Map.Entry<Integer, Integer> e : seen.entrySet()) cells[i++] = e.getKey() | e.getValue() << 24;
        long[] sorted = new long[cells.length];
        for (int k = 0; k < cells.length; k++) {
            int cell = cells[k];
            long order = ((long) y(cell) << 16) | ((long) z(cell) << 8) | x(cell);
            sorted[k] = order << 32 | (cell & 0xffffffffL);
        }
        Arrays.sort(sorted);
        for (int k = 0; k < cells.length; k++) cells[k] = (int) sorted[k];

        String name = Json.text(raw.get("name"));
        return new BlockShape(name == null ? "" : name, size[0], size[1], size[2], blocks, cells);
    }

    private static int[] ints(JsonElement e, int length) {
        if (e == null || !e.isJsonArray() || e.getAsJsonArray().size() != length) return null;
        int[] out = new int[length];
        for (int i = 0; i < length; i++) {
            Integer n = Json.integer(e.getAsJsonArray().get(i));
            if (n == null) return null;
            out[i] = n;
        }
        return out;
    }

    private static List<String> materials(JsonElement e, int length) {
        if (e == null || !e.isJsonArray() || e.getAsJsonArray().size() != length) return null;
        List<String> out = new ArrayList<>();
        for (JsonElement item : e.getAsJsonArray()) {
            String id = Json.text(item);
            if (id == null || !MinecraftPalette.BLOCK_ID.matcher(id).matches()) return null;
            out.add(id);
        }
        return out;
    }

    public static int x(int cell) { return cell & 0xff; }
    public static int y(int cell) { return (cell >> 8) & 0xff; }
    public static int z(int cell) { return (cell >> 16) & 0xff; }
    public static int color(int cell) { return (cell >> 24) & 0xff; }

    public String name() { return name; }
    public int sizeX() { return sizeX; }
    public int sizeY() { return sizeY; }
    public int sizeZ() { return sizeZ; }
    /** 색 번호와 같은 순서의 마인크래프트 블록 이름. */
    public List<String> blocks() { return blocks; }
    public int cellCount() { return cells.length; }
    public int cell(int index) { return cells[index]; }

    /** 모양이 같으면 같은 값이 나오는 짧은 지문. 이미 세운 블록과 달라졌는지 볼 때 쓴다. */
    public String fingerprint(String extra) {
        try {
            MessageDigest sha = MessageDigest.getInstance("SHA-256");
            sha.update((sizeX + "x" + sizeY + "x" + sizeZ + "|" + String.join(",", blocks) + "|" + extra + "|").getBytes(StandardCharsets.UTF_8));
            for (int cell : cells) sha.update(new byte[]{(byte) cell, (byte) (cell >> 8), (byte) (cell >> 16), (byte) (cell >> 24)});
            StringBuilder hex = new StringBuilder();
            byte[] digest = sha.digest();
            for (int i = 0; i < 8; i++) hex.append(String.format("%02x", digest[i]));
            return hex.toString();
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
