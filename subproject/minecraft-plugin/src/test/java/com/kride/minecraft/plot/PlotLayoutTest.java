package com.kride.minecraft.plot;

import com.kride.minecraft.plot.PlotLayout.Zone;
import org.junit.jupiter.api.Test;

import java.util.HashSet;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PlotLayoutTest {
    private final PlotLayout layout = new PlotLayout(-60, 8, 6, 4, 5);

    @Test
    void aPlotIsAWholeNumberOfChunks() {
        assertEquals(128, layout.plotWidth());
        assertEquals(192, layout.plotDepth());
        assertEquals(24, layout.capacity(Zone.SOUVENIR));
        assertEquals(30, layout.capacity(Zone.PHOTO));
    }

    @Test
    void plotsRunInRowsOfEight() {
        assertEquals(0, layout.plotX(0));
        assertEquals(128 * 7, layout.plotX(7));
        assertEquals(0, layout.plotX(8));
        assertEquals(192, layout.plotZ(8));
    }

    /** 모든 칸의 받침이 자기 자리 안에 있고 서로 겹치지 않으며, 받침 사이에 걸어 다닐 길이 있다. */
    @Test
    void padsStayInsideThePlotAndNeverOverlap() {
        for (int plot : new int[]{0, 3, 9}) {
            Set<Long> taken = new HashSet<>();
            for (Zone zone : Zone.values()) {
                for (int slot = 0; slot < layout.capacity(zone); slot++) {
                    int x0 = layout.padX(plot, slot), z0 = layout.padZ(plot, zone, slot);
                    assertTrue(x0 >= layout.plotX(plot) + PlotLayout.MARGIN && x0 + PlotLayout.PAD <= layout.plotX(plot) + layout.plotWidth() - PlotLayout.MARGIN);
                    assertTrue(z0 >= layout.plotZ(plot) + PlotLayout.MARGIN && z0 + PlotLayout.PAD <= layout.plotZ(plot) + layout.plotDepth() - PlotLayout.MARGIN);
                    // 받침 둘레 한 칸까지 차지한 것으로 쳐서, 이웃 받침과 두 칸 넘게 떨어져 있는지 본다.
                    for (int x = x0; x < x0 + PlotLayout.PAD + 1; x++) {
                        for (int z = z0; z < z0 + PlotLayout.PAD + 1; z++) assertTrue(taken.add(((long) x << 32) | (z & 0xffffffffL)), "pads overlap");
                    }
                }
            }
        }
    }

    @Test
    void souvenirsAreNearerTheEntranceThanPhotos() {
        int entrance = layout.entranceZ(0);
        int lastSouvenirRow = layout.padZ(0, Zone.SOUVENIR, layout.capacity(Zone.SOUVENIR) - 1);
        int firstPhotoRow = layout.padZ(0, Zone.PHOTO, 0);
        assertTrue(entrance > layout.padZ(0, Zone.SOUVENIR, 0) + PlotLayout.PAD - 1, "entrance sign is in front of every pad");
        assertTrue(firstPhotoRow + PlotLayout.PAD + PlotLayout.MARGIN <= lastSouvenirRow, "photo rows are behind the souvenir rows");
    }

    /** 가장 큰 블록(18 x 16)도 받침 안에 서고, 팻말은 블록 앞의 빈 줄에 선다. */
    @Test
    void theModelSitsOnThePadBehindTheSign() {
        for (int sizeX : new int[]{1, 12, 16, 18}) {
            for (int sizeZ : new int[]{1, 8, 16}) {
                int padX = layout.padX(2, 7), padZ = layout.padZ(2, Zone.PHOTO, 7);
                int x0 = layout.modelX(2, 7, sizeX), z0 = layout.modelZ(2, Zone.PHOTO, 7, sizeZ);
                assertTrue(x0 >= padX && x0 + sizeX <= padX + PlotLayout.PAD);
                assertTrue(z0 >= padZ && z0 + sizeZ <= padZ + PlotLayout.PAD - PlotLayout.SIGN_ROWS);
                assertEquals(padZ + PlotLayout.PAD - 1, layout.signZ(2, Zone.PHOTO, 7));
                assertTrue(layout.signZ(2, Zone.PHOTO, 7) > z0 + sizeZ - 1);
            }
        }
    }
}
