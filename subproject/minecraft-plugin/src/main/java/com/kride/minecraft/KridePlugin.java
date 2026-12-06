package com.kride.minecraft;

import com.kride.minecraft.api.HttpKrideBackend;
import com.kride.minecraft.api.KrideBackend;
import com.kride.minecraft.plot.BuildQueue;
import com.kride.minecraft.plot.PlotBuilder;
import com.kride.minecraft.plot.PlotLayout;
import com.kride.minecraft.plot.PlotStore;
import com.kride.minecraft.plot.SyncPlanner.PadKind;
import org.bukkit.Bukkit;
import org.bukkit.Material;
import org.bukkit.World;
import org.bukkit.WorldCreator;
import org.bukkit.WorldType;
import org.bukkit.command.PluginCommand;
import org.bukkit.configuration.file.FileConfiguration;
import org.bukkit.plugin.java.JavaPlugin;

import java.io.File;
import java.io.IOException;
import java.net.URI;
import java.util.EnumMap;
import java.util.Map;
import java.util.logging.Level;

/**
 * KRIDE 블록 기념품을 마인크래프트(자바 에디션) 서버에 세우는 플러그인 (마인크래프트 연결 M3).
 * 플레이어가 /kride <코드> 를 입력하면 KRIDE 계정과 이어지고, 받은 블록과 사진 블록이 그 사람의 자리에 선다.
 * 마인크래프트 공식 제품이 아니다.
 */
public class KridePlugin extends JavaPlugin {
    private PlotStore store;
    private SyncService sync;
    private BuildQueue queue;
    private World world;
    private PlotLayout layout;
    private PlotBuilder builder;

    @Override
    public void onEnable() {
        saveDefaultConfig();
        FileConfiguration config = getConfig();

        store = new PlotStore(new File(getDataFolder(), "plots.yml"));
        store.load();
        world = blockWorld(config.getString("world.name", "kride_blocks"));
        if (world == null) {
            getLogger().severe("Could not open the block world. KRIDE is off.");
            return;
        }
        ground(config);
        layout = new PlotLayout(store.baseY(), Math.max(1, config.getInt("plots.per-row", 8)), 6, 4, 5);
        Material floor = material(store.floor(), Material.GRASS_BLOCK);
        Map<PadKind, Material> pads = new EnumMap<>(PadKind.class);
        pads.put(PadKind.LOCATED, material(config.getString("pads.located"), Material.QUARTZ_BLOCK));
        pads.put(PadKind.VISITED, material(config.getString("pads.visited"), Material.SMOOTH_STONE));
        pads.put(PadKind.PHOTO, material(config.getString("pads.photo"), Material.OAK_PLANKS));
        builder = new PlotBuilder(layout, floor, pads);
        queue = new BuildQueue(world, config.getInt("build.blocks-per-tick", 120),
                failed -> getLogger().log(Level.WARNING, "Could not place a block", failed));
        Bukkit.getScheduler().runTaskTimer(this, queue, 1L, 1L);

        KrideBackend backend = backendFromConfig(config);
        if (backend != null) useBackend(backend);

        command("kride", new KrideCommand(this));
        command("krideadmin", new KrideAdminCommand(this));
        Bukkit.getPluginManager().registerEvents(new KrideListener(this, world), this);
    }

    @Override
    public void onDisable() {
        // 세우던 블록은 끄기 전에 마저 놓는다. 그래야 다음에 켰을 때 다시 세우지 않는다.
        if (queue != null) queue.finishNow();
    }

    private void command(String name, org.bukkit.command.TabExecutor executor) {
        PluginCommand command = getCommand(name);
        if (command == null) return;
        command.setExecutor(executor);
        command.setTabCompleter(executor);
    }

    /** 블록을 세울 세상. 없으면 평평한 세상을 새로 만든다. */
    private World blockWorld(String name) {
        World found = Bukkit.getWorld(name);
        if (found != null) return found;
        World made = new WorldCreator(name).type(WorldType.FLAT).generateStructures(false).createWorld();
        if (made != null) {
            // 전시하는 곳이라 몬스터와 동물이 생기지 않게 한다. 서로 때리는 것은 KrideListener 가 막는다.
            made.setSpawnFlags(false, false);
        }
        return made;
    }

    /** 블록을 세울 높이와 바닥 블록을 처음 한 번 정해 적어 둔다. 나중에 바뀌면 이미 세운 블록과 어긋나기 때문이다. */
    private void ground(FileConfiguration config) {
        if (store.baseY() != null && store.floor() != null) return;
        int baseY = config.isInt("world.base-y") ? config.getInt("world.base-y") : world.getHighestBlockYAt(0, 0) + 1;
        baseY = Math.max(world.getMinHeight() + 1, Math.min(world.getMaxHeight() - 40, baseY));
        Material under = world.getBlockAt(0, baseY - 1, 0).getType();
        store.ground(baseY, (under.isAir() ? Material.GRASS_BLOCK : under).getKey().toString());
        try {
            store.save();
        } catch (IOException failed) {
            getLogger().log(Level.SEVERE, "Could not save plots.yml", failed);
        }
    }

    private Material material(String id, Material fallback) {
        Material material = id == null ? null : Material.matchMaterial(id);
        if (material == null || !material.isBlock() || material.isAir()) {
            if (id != null && !id.isBlank()) getLogger().log(Level.WARNING, "Unknown block in settings: {0}", id);
            return fallback;
        }
        return material;
    }

    /** 주소나 열쇠가 비어 있으면 null. 열쇠는 config.yml 에 없으면 환경 변수 KRIDE_MINECRAFT_SERVER_TOKEN 에서 읽는다. */
    private KrideBackend backendFromConfig(FileConfiguration config) {
        String api = config.getString("kride.api-url", "").strip();
        String catalog = config.getString("kride.catalog-url", "").strip();
        String token = config.getString("kride.token", "").strip();
        if (token.isEmpty()) {
            String fromEnv = System.getenv("KRIDE_MINECRAFT_SERVER_TOKEN");
            token = fromEnv == null ? "" : fromEnv.strip();
        }
        if (!webAddress(api) || !webAddress(catalog) || token.isEmpty()) {
            getLogger().warning("kride.api-url, kride.catalog-url and kride.token must be set in config.yml. /kride is off until then.");
            return null;
        }
        return new HttpKrideBackend(api, catalog, token, getLogger());
    }

    private static boolean webAddress(String url) {
        try {
            URI uri = URI.create(url);
            return ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme())) && uri.getHost() != null;
        } catch (IllegalArgumentException bad) {
            return false;
        }
    }

    /** KRIDE 에 묻는 창구를 끼운다. 시험에서는 흉내 창구를 끼운다. */
    void useBackend(KrideBackend backend) {
        sync = new SyncService(this, backend, store, layout, builder, queue, world, getConfig().getBoolean("photo-blocks.enabled", true));
    }

    /** 설정이 끝나지 않았으면 null. */
    SyncService sync() { return sync; }

    PlotStore store() { return store; }

    PlotLayout layout() { return layout; }

    World world() { return world; }
}
