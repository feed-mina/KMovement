package com.kride.minecraft.plot;

import com.kride.minecraft.model.BlockShape;
import com.kride.minecraft.plot.PlotLayout.Zone;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.ToIntFunction;

/**
 * "지금 세워져 있는 것"과 "세워져 있어야 하는 것"을 비교해 할 일을 정한다. 숫자와 목록만 다룬다.
 * 그대로인 블록은 건드리지 않고, 없어진 블록은 치우고, 새 블록은 가장 앞의 빈 칸에 세운다. 모양이 바뀐 블록은 제자리에 다시 세운다.
 */
public final class SyncPlanner {
    private SyncPlanner() {}

    /** 받침 종류. 받침 색으로 구분해 보여 준다. */
    public enum PadKind { LOCATED, VISITED, PHOTO }

    /** 세워져 있어야 하는 블록 한 개. sign 은 팻말에 적을 줄들이다. */
    public record Wanted(Zone zone, String key, BlockShape shape, PadKind pad, List<String> sign) {
        public String id() { return zone.code() + ":" + key; }

        public String fingerprint() { return shape.fingerprint(pad + "|" + String.join("\n", sign)); }
    }

    public record Placement(Wanted wanted, int slot) {}

    /**
     * clear: 치울 것, build: 세울 것, noRoom: 칸이 모자라 못 세운 것.
     * pending 은 일을 시작할 때, result 는 일을 다 끝냈을 때 저장할 기록이다.
     */
    public record Plan(List<Built> clear, List<Placement> build, List<Wanted> noRoom, List<Built> pending, List<Built> result) {
        public boolean nothingToDo() { return clear.isEmpty() && build.isEmpty(); }
    }

    public static Plan plan(List<Built> built, List<Wanted> wanted, ToIntFunction<Zone> capacity) {
        Map<String, Wanted> want = new LinkedHashMap<>();
        for (Wanted w : wanted) want.putIfAbsent(w.id(), w);

        List<Built> kept = new ArrayList<>();
        List<Built> clear = new ArrayList<>();
        Map<String, Built> cleared = new LinkedHashMap<>();
        Map<Zone, Set<Integer>> used = new LinkedHashMap<>();
        for (Zone zone : Zone.values()) used.put(zone, new HashSet<>());
        Set<String> keptIds = new HashSet<>();
        Set<Built> keptRows = new HashSet<>();
        for (Built b : built) {
            Wanted w = want.get(b.id());
            boolean same = w != null && !b.fingerprint().isEmpty() && b.fingerprint().equals(w.fingerprint());
            if (same && !keptIds.contains(b.id()) && used.get(b.zone()).add(b.slot())) {
                kept.add(b);
                keptIds.add(b.id());
                keptRows.add(b);
            }
        }
        for (Built b : built) {
            if (keptRows.contains(b)) continue;
            // 그대로 둘 블록과 같은 칸을 가리키는 기록은 잘못 겹친 것이다. 치우면 멀쩡한 블록이 지워지므로 기록만 버린다.
            if (used.get(b.zone()).contains(b.slot())) continue;
            clear.add(b);
            cleared.putIfAbsent(b.id(), b);
        }

        List<Placement> build = new ArrayList<>();
        List<Wanted> waiting = new ArrayList<>();
        // 모양이 바뀐 블록부터 제자리를 잡는다.
        for (Wanted w : want.values()) {
            if (keptIds.contains(w.id())) continue;
            Built old = cleared.get(w.id());
            if (old != null && old.slot() < capacity.applyAsInt(w.zone()) && used.get(w.zone()).add(old.slot())) {
                build.add(new Placement(w, old.slot()));
            } else {
                waiting.add(w);
            }
        }
        List<Wanted> noRoom = new ArrayList<>();
        for (Wanted w : waiting) {
            int slot = firstFree(used.get(w.zone()), capacity.applyAsInt(w.zone()));
            if (slot < 0) {
                noRoom.add(w);
            } else {
                used.get(w.zone()).add(slot);
                build.add(new Placement(w, slot));
            }
        }

        List<Built> result = new ArrayList<>(kept);
        Map<String, Built> pending = new LinkedHashMap<>();
        for (Built b : kept) pending.put(b.id() + "@" + b.slot(), b);
        for (Built b : clear) pending.merge(b.id() + "@" + b.slot(), b.unfinished(0, 0, 0), (a, c) -> a.unfinished(c.sizeX(), c.sizeY(), c.sizeZ()));
        for (Placement p : build) {
            BlockShape s = p.wanted().shape();
            Built done = new Built(p.wanted().zone(), p.wanted().key(), p.slot(), p.wanted().fingerprint(), s.sizeX(), s.sizeY(), s.sizeZ());
            result.add(done);
            pending.merge(done.id() + "@" + done.slot(), done.unfinished(0, 0, 0), (a, c) -> a.unfinished(c.sizeX(), c.sizeY(), c.sizeZ()));
        }
        return new Plan(List.copyOf(clear), List.copyOf(build), List.copyOf(noRoom), List.copyOf(pending.values()), List.copyOf(result));
    }

    private static int firstFree(Set<Integer> used, int capacity) {
        for (int slot = 0; slot < capacity; slot++) if (!used.contains(slot)) return slot;
        return -1;
    }
}
