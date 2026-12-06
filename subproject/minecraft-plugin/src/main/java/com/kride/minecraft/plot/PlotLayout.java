package com.kride.minecraft.plot;

import com.kride.minecraft.model.BlockShape;

/**
 * 자리와 칸의 위치 계산. 게임 서버 없이도 시험할 수 있게 숫자만 다룬다.
 *
 * 사람마다 자리 하나를 받는다. 자리는 x 쪽으로 plotsPerRow 개씩 늘어서고 다 차면 z 쪽 다음 줄로 넘어간다.
 * 자리의 남쪽(z 가 큰 쪽) 끝이 입구다. 입구 쪽에 받은 블록 칸이, 그 뒤에 사진 블록 칸이 있다.
 * 블록은 앞(z 가 큰 쪽)이 입구를 보게 선다. 그래서 입구에서 북쪽을 보면 웹의 앞모습과 같게 보인다.
 */
public record PlotLayout(int baseY, int plotsPerRow, int columns, int souvenirRows, int photoRows) {
    /** 칸 하나가 차지하는 한 변. 받침은 그 안쪽 18칸이고 둘레 1칸씩은 길이다. */
    public static final int PITCH = 20;
    public static final int PAD = PITCH - 2;
    /** 자리 둘레와 두 구역 사이의 빈 띠. */
    public static final int MARGIN = 4;
    /** 받침 앞쪽 두 줄은 팻말 자리로 비워 둔다. */
    public static final int SIGN_ROWS = 2;

    public enum Zone {
        SOUVENIR("S"), PHOTO("P");

        private final String code;

        Zone(String code) { this.code = code; }

        public String code() { return code; }

        public static Zone ofCode(String code) {
            for (Zone zone : values()) if (zone.code.equals(code)) return zone;
            return null;
        }
    }

    public PlotLayout {
        if (plotsPerRow < 1 || columns < 1 || souvenirRows < 1 || photoRows < 1) throw new IllegalArgumentException("layout numbers must be positive");
    }

    public int plotWidth() { return columns * PITCH + 2 * MARGIN; }

    public int plotDepth() { return (souvenirRows + photoRows) * PITCH + 3 * MARGIN; }

    /** 자리의 가장 작은 x. */
    public int plotX(int plot) { return (plot % plotsPerRow) * plotWidth(); }

    /** 자리의 가장 작은 z. */
    public int plotZ(int plot) { return (plot / plotsPerRow) * plotDepth(); }

    public int capacity(Zone zone) { return columns * (zone == Zone.SOUVENIR ? souvenirRows : photoRows); }

    /** 받침(18 x 18)의 가장 작은 x. */
    public int padX(int plot, int slot) { return plotX(plot) + MARGIN + (slot % columns) * PITCH + 1; }

    /** 받침(18 x 18)의 가장 작은 z. 줄 번호가 클수록 입구에서 멀다. */
    public int padZ(int plot, Zone zone, int slot) {
        int row = slot / columns;
        int front = plotZ(plot) + plotDepth() - MARGIN;
        if (zone == Zone.PHOTO) front -= souvenirRows * PITCH + MARGIN;
        return front - (row + 1) * PITCH + 1;
    }

    /** 받침 위에 올릴 수 있는 크기인지. */
    public static boolean fits(BlockShape shape) {
        return shape.sizeX() <= PAD && shape.sizeZ() <= PAD - SIGN_ROWS;
    }

    /** 블록의 가장 작은 x: 받침 가운데에 맞춘다. */
    public int modelX(int plot, int slot, int sizeX) { return padX(plot, slot) + (PAD - sizeX) / 2; }

    /** 블록의 가장 작은 z: 앞면을 팻말 바로 뒤에 맞춘다. */
    public int modelZ(int plot, Zone zone, int slot, int sizeZ) { return padZ(plot, zone, slot) + PAD - SIGN_ROWS - sizeZ; }

    public int signX(int plot, int slot) { return padX(plot, slot) + PAD / 2; }

    public int signZ(int plot, Zone zone, int slot) { return padZ(plot, zone, slot) + PAD - 1; }

    /** 자리 입구 가운데. 이름 팻말이 서는 곳이다. */
    public int entranceX(int plot) { return plotX(plot) + plotWidth() / 2; }

    public int entranceZ(int plot) { return plotZ(plot) + plotDepth() - 2; }
}
