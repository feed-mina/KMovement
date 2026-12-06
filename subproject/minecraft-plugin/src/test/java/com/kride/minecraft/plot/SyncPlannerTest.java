package com.kride.minecraft.plot;

import com.google.gson.JsonParser;
import com.kride.minecraft.model.BlockShape;
import com.kride.minecraft.model.MinecraftPalette;
import com.kride.minecraft.plot.PlotLayout.Zone;
import com.kride.minecraft.plot.SyncPlanner.PadKind;
import com.kride.minecraft.plot.SyncPlanner.Plan;
import com.kride.minecraft.plot.SyncPlanner.Wanted;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SyncPlannerTest {
    private static BlockShape shape(String color, int width) {
        StringBuilder voxels = new StringBuilder();
        for (int x = 0; x < width; x++) voxels.append(x == 0 ? "" : ",").append("[").append(x).append(",0,0,0]");
        return BlockShape.parse(JsonParser.parseString("{\"size\":[" + width + ",1,1],\"palette\":[\"" + color + "\"],\"voxels\":[" + voxels + "]}"),
                MinecraftPalette.defaults());
    }

    private static Wanted souvenir(String key) { return new Wanted(Zone.SOUVENIR, key, shape("#ffffff", 2), PadKind.LOCATED, List.of("a")); }

    private static Wanted photo(String key, String color) { return new Wanted(Zone.PHOTO, key, shape(color, 2), PadKind.PHOTO, List.of("사진 블록")); }

    private static Plan plan(List<Built> built, List<Wanted> wanted) { return SyncPlanner.plan(built, wanted, zone -> 3); }

    @Test
    void newBlocksTakeTheFirstFreeSlotsOfTheirZone() {
        Plan plan = plan(List.of(), List.of(souvenir("a"), souvenir("b"), photo("p", "#000000")));
        assertTrue(plan.clear().isEmpty());
        assertEquals(List.of(0, 1, 0), plan.build().stream().map(SyncPlanner.Placement::slot).toList());
        assertEquals(3, plan.result().size());
        assertTrue(plan.pending().stream().allMatch(b -> b.fingerprint().isEmpty()), "nothing counts as built until the job ends");
        assertTrue(plan.result().stream().noneMatch(b -> b.fingerprint().isEmpty()));
    }

    @Test
    void whatIsAlreadyBuiltIsLeftAlone() {
        List<Built> built = plan(List.of(), List.of(souvenir("a"), souvenir("b"))).result();
        Plan again = plan(built, List.of(souvenir("a"), souvenir("b")));
        assertTrue(again.nothingToDo());
        assertEquals(built, again.result());
    }

    @Test
    void aRemovedBlockIsClearedAndItsSlotIsReused() {
        List<Built> built = plan(List.of(), List.of(photo("p1", "#000000"), photo("p2", "#000000"), photo("p3", "#000000"))).result();
        Plan next = plan(built, List.of(photo("p1", "#000000"), photo("p3", "#000000"), photo("p4", "#000000")));
        assertEquals(List.of("P:p2"), next.clear().stream().map(Built::id).toList());
        assertEquals(1, next.build().size());
        assertEquals("p4", next.build().get(0).wanted().key());
        assertEquals(1, next.build().get(0).slot(), "p4 moves into the slot p2 left");
        assertEquals(2, next.result().stream().filter(b -> b.key().equals("p3")).findFirst().orElseThrow().slot(), "p3 stays where it was");
    }

    @Test
    void aChangedBlockIsRebuiltInPlace() {
        List<Built> built = plan(List.of(), List.of(photo("p1", "#000000"), photo("p2", "#000000"))).result();
        Plan next = plan(built, List.of(photo("p0", "#ffffff"), photo("p1", "#000000"), photo("p2", "#ff0000")));
        assertEquals(List.of("P:p2"), next.clear().stream().map(Built::id).toList());
        assertEquals(1, next.build().stream().filter(p -> p.wanted().key().equals("p2")).findFirst().orElseThrow().slot());
        assertEquals(2, next.build().stream().filter(p -> p.wanted().key().equals("p0")).findFirst().orElseThrow().slot());
    }

    @Test
    void blocksBeyondTheSlotsAreReportedNotBuilt() {
        Plan plan = plan(List.of(), List.of(souvenir("a"), souvenir("b"), souvenir("c"), souvenir("d")));
        assertEquals(3, plan.build().size());
        assertEquals(List.of("d"), plan.noRoom().stream().map(Wanted::key).toList());
    }

    @Test
    void nothingWantedClearsEverything() {
        List<Built> built = plan(List.of(), List.of(souvenir("a"), photo("p", "#000000"))).result();
        Plan next = plan(built, List.of());
        assertEquals(2, next.clear().size());
        assertTrue(next.build().isEmpty());
        assertTrue(next.result().isEmpty());
    }

    /** 세우던 중에 서버가 꺼졌다면 기록에 "하는 중"으로 남아 있다. 다음에는 그 칸을 치우고 다시 세운다. */
    @Test
    void anUnfinishedJobIsClearedAndRedone() {
        Plan first = plan(List.of(), List.of(souvenir("a")));
        Plan afterCrash = plan(first.pending(), List.of(souvenir("a")));
        assertEquals(List.of("S:a"), afterCrash.clear().stream().map(Built::id).toList());
        assertEquals(0, afterCrash.build().get(0).slot());
    }

    /** 치우던 블록과 그 칸에 새로 세우던 블록이 둘 다 "하는 중"으로 남아도, 다시 맞추면 한 칸에 하나만 선다. */
    @Test
    void aSlotBeingSwappedDuringACrashEndsUpWithOneBlock() {
        List<Built> built = plan(List.of(), List.of(photo("old", "#000000"))).result();
        Plan swap = plan(built, List.of(photo("new", "#ffffff")));
        assertEquals(2, swap.pending().size());
        Plan afterCrash = plan(swap.pending(), List.of(photo("new", "#ffffff")));
        assertEquals(2, afterCrash.clear().size());
        assertEquals(1, afterCrash.build().size());
        assertEquals(List.of("P:new"), afterCrash.result().stream().map(Built::id).toList());
    }

    /** 기록이 잘못돼 같은 칸을 두 번 가리켜도 멀쩡히 서 있는 블록을 지우지 않는다. */
    @Test
    void aStrayRecordOnAKeptSlotIsDroppedWithoutClearing() {
        List<Built> built = plan(List.of(), List.of(souvenir("a"))).result();
        Built stray = new Built(Zone.SOUVENIR, "ghost", 0, "", 2, 1, 1);
        Plan next = plan(List.of(stray, built.get(0)), List.of(souvenir("a")));
        assertTrue(next.nothingToDo());
        assertEquals(built, next.result());
    }

    @Test
    void theClearBoxCoversBothTheOldAndTheNewShape() {
        List<Built> built = plan(List.of(), List.of(new Wanted(Zone.PHOTO, "p", shape("#000000", 5), PadKind.PHOTO, List.of()))).result();
        Plan next = plan(built, List.of(new Wanted(Zone.PHOTO, "p", shape("#000000", 2), PadKind.PHOTO, List.of())));
        assertEquals(1, next.pending().size());
        assertEquals(5, next.pending().get(0).sizeX());
        assertEquals(2, next.result().get(0).sizeX());
    }
}
