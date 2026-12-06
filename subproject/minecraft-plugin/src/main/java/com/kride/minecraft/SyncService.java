package com.kride.minecraft;

import com.kride.minecraft.api.KrideBackend;
import com.kride.minecraft.api.KrideBackend.BlocksAnswer;
import com.kride.minecraft.api.KrideBackend.BlocksStatus;
import com.kride.minecraft.model.BlockShape;
import com.kride.minecraft.model.Catalog;
import com.kride.minecraft.model.PlayerBlocks;
import com.kride.minecraft.plot.Built;
import com.kride.minecraft.plot.BuildQueue;
import com.kride.minecraft.plot.BuildQueue.Op;
import com.kride.minecraft.plot.PlotBuilder;
import com.kride.minecraft.plot.PlotLayout;
import com.kride.minecraft.plot.PlotLayout.Zone;
import com.kride.minecraft.plot.PlotStore;
import com.kride.minecraft.plot.PlotStore.PlayerPlot;
import com.kride.minecraft.plot.SyncPlanner;
import com.kride.minecraft.plot.SyncPlanner.PadKind;
import com.kride.minecraft.plot.SyncPlanner.Placement;
import com.kride.minecraft.plot.SyncPlanner.Plan;
import com.kride.minecraft.plot.SyncPlanner.Wanted;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.World;
import org.bukkit.entity.Player;
import org.bukkit.plugin.Plugin;

import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.logging.Level;

/**
 * 한 사람의 자리를 KRIDE 의 블록 목록과 맞춘다.
 * KRIDE 에 묻는 일은 서버를 멈추지 않게 뒤에서 하고, 블록을 놓는 일은 서버의 본래 흐름(주 스레드)에서 한다.
 */
public final class SyncService {
    /** 맞추기를 시작한 까닭. 안내 글을 얼마나 보여 줄지가 달라진다. */
    public enum Reason { LINK, COMMAND, JOIN, ADMIN }

    static final long COOLDOWN_MS = 5_000L;

    private final Plugin plugin;
    private final KrideBackend backend;
    private final PlotStore store;
    private final PlotLayout layout;
    private final PlotBuilder builder;
    private final BuildQueue queue;
    private final World world;
    private final boolean photosEnabled;
    private final Set<UUID> busy = new HashSet<>();
    /** 맞추는 도중에 또 들어온 요청. 지금 일이 끝나면 한 번 더 맞춘다. */
    private final Map<UUID, Runnable> again = new HashMap<>();
    private final Map<UUID, Long> lastAsk = new HashMap<>();

    public SyncService(Plugin plugin, KrideBackend backend, PlotStore store, PlotLayout layout, PlotBuilder builder,
            BuildQueue queue, World world, boolean photosEnabled) {
        this.plugin = plugin;
        this.backend = backend;
        this.store = store;
        this.layout = layout;
        this.builder = builder;
        this.queue = queue;
        this.world = world;
        this.photosEnabled = photosEnabled;
    }

    /** 너무 자주 묻지 못하게 한다. 물어도 되면 true. */
    private boolean mayAsk(Player player) {
        long now = System.currentTimeMillis();
        Long last = lastAsk.get(player.getUniqueId());
        if (last != null && now - last < COOLDOWN_MS) {
            tell(player, "잠시 후 다시 해 주세요.", NamedTextColor.YELLOW);
            return false;
        }
        lastAsk.put(player.getUniqueId(), now);
        return true;
    }

    /** /kride <코드> */
    public void link(Player player, String typed) {
        String code = typed.strip().toUpperCase(java.util.Locale.ROOT);
        if (!code.matches("[A-Z0-9]{8}")) {
            tell(player, "연결 코드는 8글자예요. KRIDE 웹의 도감 화면에서 받은 코드를 그대로 입력해 주세요.", NamedTextColor.YELLOW);
            return;
        }
        if (!mayAsk(player)) return;
        UUID id = player.getUniqueId();
        String name = player.getName();
        tell(player, "코드를 확인하는 중이에요.", NamedTextColor.GRAY);
        backend.link(code, id, name).whenComplete((outcome, error) -> onMain(() -> {
            KrideBackend.LinkOutcome result = error != null || outcome == null ? KrideBackend.LinkOutcome.FAILED : outcome;
            switch (result) {
                case LINKED -> {
                    tell(id, "KRIDE 계정과 이어졌어요. 블록을 가져오는 중이에요.", NamedTextColor.GREEN);
                    sync(id, name, Reason.LINK);
                }
                case WRONG_CODE -> tell(id, "코드가 맞지 않거나 시간이 지났어요. 웹에서 코드를 새로 받아 주세요.", NamedTextColor.RED);
                case CLOSED -> tell(id, "KRIDE 쪽에서 아직 마인크래프트 연결을 열지 않았어요.", NamedTextColor.RED);
                case REJECTED -> tell(id, "서버 설정에 문제가 있어요. 운영자에게 알려 주세요.", NamedTextColor.RED);
                default -> tell(id, "지금은 KRIDE 에 닿지 않아요. 잠시 후 다시 해 주세요.", NamedTextColor.RED);
            }
        }));
    }

    /** /kride sync */
    public void syncByCommand(Player player) {
        if (!mayAsk(player)) return;
        sync(player.getUniqueId(), player.getName(), Reason.COMMAND);
    }

    /** KRIDE 의 목록을 받아 자리에 맞춘다. 같은 사람의 일이 이미 돌고 있으면 넘어간다. */
    public void sync(UUID id, String name, Reason reason) {
        if (!busy.add(id)) {
            if (reason == Reason.COMMAND) tell(id, "이미 블록을 세우는 중이에요.", NamedTextColor.YELLOW);
            // 방금 이었거나 운영자가 시킨 일은 놓치면 안 된다. 지금 일이 끝난 뒤 한 번 더 맞춘다.
            else if (reason != Reason.JOIN) again.put(id, () -> sync(id, name, reason));
            return;
        }
        backend.catalog()
                .thenCompose(catalog -> backend.blocks(id, catalog).thenApply(answer -> Map.entry(catalog, answer)))
                .whenComplete((got, error) -> onMain(() -> {
                    try {
                        if (error != null || got == null) {
                            plugin.getLogger().log(Level.WARNING, "KRIDE sync failed: {0}", String.valueOf(error));
                            failed(id, reason);
                        } else {
                            apply(id, name, reason, got.getKey(), got.getValue());
                        }
                    } catch (RuntimeException unexpected) {
                        release(id);
                        plugin.getLogger().log(Level.SEVERE, "KRIDE sync broke", unexpected);
                    }
                }));
    }

    /** 한 사람의 일이 끝났다. 그 사이에 들어온 요청이 있으면 이어서 한다. */
    private void release(UUID id) {
        busy.remove(id);
        Runnable next = again.remove(id);
        if (next != null) next.run();
    }

    private void failed(UUID id, Reason reason) {
        release(id);
        if (reason != Reason.JOIN) tell(id, "지금은 KRIDE 에서 블록을 가져오지 못했어요. 잠시 후 /kride sync 로 다시 해 주세요.", NamedTextColor.RED);
    }

    private void apply(UUID id, String name, Reason reason, Catalog catalog, BlocksAnswer answer) {
        if (answer.status() == BlocksStatus.FAILED) {
            failed(id, reason);
            return;
        }
        boolean linked = answer.status() == BlocksStatus.OK;
        PlayerPlot state = store.find(id);
        if (!linked && (state == null || state.built.isEmpty())) {
            release(id);
            if (reason == Reason.COMMAND) tell(id, "아직 KRIDE 계정과 이어지지 않았어요. 웹의 도감 화면에서 코드를 받아 /kride <코드> 를 입력해 주세요.", NamedTextColor.YELLOW);
            return;
        }
        boolean changed = state == null || !name.equals(state.name);
        if (state == null) state = store.findOrCreate(id);
        state.name = name;

        List<Wanted> wanted = linked ? wanted(answer.blocks(), catalog, state.photosHidden) : List.of();
        Plan plan = SyncPlanner.plan(state.built, wanted, layout::capacity);
        if (!plan.noRoom().isEmpty()) plugin.getLogger().log(Level.WARNING, "No free slot for {0} block(s) of {1}", new Object[]{plan.noRoom().size(), name});

        if (plan.nothingToDo()) {
            if (changed) save();
            if (reason == Reason.LINK || reason == Reason.COMMAND) {
                tell(id, wanted.isEmpty() ? "아직 세울 블록이 없어요. 성지에서 블록을 받거나 사진으로 블록을 만들면 여기에 세워져요."
                        : "블록 " + wanted.size() + "개가 이미 다 세워져 있어요. /kride home 으로 내 자리에 갈 수 있어요.", NamedTextColor.GREEN);
            }
            if (reason == Reason.LINK && state.plot >= 0) teleportHome(id);
            release(id);
            return;
        }

        List<Op> ops = new ArrayList<>();
        if (state.plot < 0) {
            state.plot = store.takeNextPlot();
            ops.addAll(builder.entrance(state.plot, name));
        }
        int plot = state.plot;
        for (Built gone : plan.clear()) ops.addAll(builder.clear(plot, gone));
        for (Placement placement : plan.build()) ops.addAll(builder.build(plot, placement));

        // 일을 시작하기 전에 "하는 중"으로 적어 둔다. 도중에 서버가 꺼져도 다음에 치우고 다시 세운다.
        state.built = new ArrayList<>(plan.pending());
        save();
        PlayerPlot target = state;
        int built = plan.build().size();
        // 모양이 바뀌어 다시 세우는 블록은 "없어진 블록"으로 세지 않는다.
        Set<String> rebuilt = new HashSet<>();
        for (Placement placement : plan.build()) rebuilt.add(placement.wanted().id());
        int removed = (int) plan.clear().stream().filter(gone -> !rebuilt.contains(gone.id())).count();
        queue.add(ops, () -> {
            target.built = new ArrayList<>(plan.result());
            save();
            if (built > 0) tell(id, "블록 " + built + "개를 다 세웠어요.", NamedTextColor.GREEN);
            else if (reason != Reason.JOIN) tell(id, "자리를 정리했어요.", NamedTextColor.GREEN);
            release(id);
        });

        if (!linked) tell(id, "KRIDE 계정과의 연결이 끊겨 자리의 블록을 치웠어요.", NamedTextColor.YELLOW);
        else if (built > 0) tell(id, "블록 " + built + "개를 세우는 중이에요. /kride home 으로 내 자리에 갈 수 있어요.", NamedTextColor.GREEN);
        else if (removed > 0 && reason != Reason.JOIN) tell(id, "없어진 블록 " + removed + "개를 치우는 중이에요.", NamedTextColor.GREEN);
        if (reason == Reason.LINK) teleportHome(id);
    }

    /** KRIDE 의 목록을 "세워져 있어야 하는 것"으로 바꾼다. 모양을 모르거나 칸에 안 맞는 블록은 뺀다. */
    private List<Wanted> wanted(PlayerBlocks blocks, Catalog catalog, boolean photosHidden) {
        List<Wanted> wanted = new ArrayList<>();
        for (PlayerBlocks.Souvenir s : blocks.souvenirs()) {
            BlockShape shape = catalog.shapes().get(s.blockId());
            if (shape == null) {
                plugin.getLogger().log(Level.WARNING, "Catalog has no shape for block id {0}", s.blockId());
                continue;
            }
            if (!usable(shape, s.blockId())) continue;
            wanted.add(new Wanted(Zone.SOUVENIR, s.placeKey(), shape, s.located() ? PadKind.LOCATED : PadKind.VISITED,
                    List.of(shape.name(), s.located() ? "위치 확인됨" : "위치 확인 안 됨")));
        }
        if (photosEnabled && !photosHidden) {
            for (PlayerBlocks.Photo p : blocks.photos()) {
                // 사진 블록의 이름은 사람이 마음대로 넣을 수 있는 글이라 함께 쓰는 서버의 팻말에는 적지 않는다.
                if (usable(p.shape(), "photo")) wanted.add(new Wanted(Zone.PHOTO, p.clientId(), p.shape(), PadKind.PHOTO, List.of("사진 블록")));
            }
        }
        return wanted;
    }

    private boolean usable(BlockShape shape, String label) {
        if (!PlotLayout.fits(shape)) {
            plugin.getLogger().log(Level.WARNING, "Block {0} is too big for a slot ({1} x {2})", new Object[]{label, shape.sizeX(), shape.sizeZ()});
            return false;
        }
        String unknown = PlotBuilder.unknownBlock(shape);
        if (unknown != null) {
            plugin.getLogger().log(Level.WARNING, "Block {0} uses a material this server does not know: {1}", new Object[]{label, unknown});
            return false;
        }
        return true;
    }

    /** /kride home */
    public void home(Player player) {
        PlayerPlot state = store.find(player.getUniqueId());
        if (state == null || state.plot < 0) {
            tell(player, "아직 내 자리가 없어요. 웹의 도감 화면에서 코드를 받아 /kride <코드> 를 입력하면 자리가 생겨요.", NamedTextColor.YELLOW);
            return;
        }
        player.teleport(homeOf(state.plot));
    }

    private void teleportHome(UUID id) {
        Player player = Bukkit.getPlayer(id);
        PlayerPlot state = store.find(id);
        if (player != null && state != null && state.plot >= 0) player.teleport(homeOf(state.plot));
    }

    /** 자리 입구 바로 앞. 북쪽(블록의 앞모습이 보이는 쪽)을 보고 선다. */
    public Location homeOf(int plot) {
        return new Location(world, layout.entranceX(plot) + 0.5, layout.baseY(), layout.entranceZ(plot) + 1.5, 180f, 0f);
    }

    public boolean isBusy(UUID id) { return busy.contains(id); }

    private void save() {
        try {
            store.save();
        } catch (IOException failed) {
            plugin.getLogger().log(Level.SEVERE, "Could not save plots.yml", failed);
        }
    }

    private void onMain(Runnable task) {
        if (plugin.isEnabled()) Bukkit.getScheduler().runTask(plugin, task);
    }

    private static void tell(UUID id, String text, NamedTextColor color) {
        Player player = Bukkit.getPlayer(id);
        if (player != null) tell(player, text, color);
    }

    static void tell(org.bukkit.command.CommandSender to, String text, NamedTextColor color) {
        to.sendMessage(Component.text("[KRIDE] ", NamedTextColor.AQUA).append(Component.text(text, color)));
    }
}
