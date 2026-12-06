package com.kride.minecraft.plot;

import com.kride.minecraft.plot.PlotLayout.Zone;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.configuration.file.YamlConfiguration;

import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * 누가 어느 자리를 쓰고 무엇이 세워져 있는지를 plots.yml 에 적어 둔다. 서버를 껐다 켜도 자리가 그대로다.
 * KRIDE 계정 정보는 여기에 없다. 게임 계정 번호와 블록 번호만 있다.
 */
public final class PlotStore {
    /** 한 사람의 기록. plot 이 -1 이면 아직 자리를 받지 않았다. */
    public static final class PlayerPlot {
        public String name = "";
        public int plot = -1;
        /** 운영자가 이 사람의 사진 블록을 가려 두었다. */
        public boolean photosHidden;
        public List<Built> built = new ArrayList<>();
    }

    private final File file;
    private final Map<UUID, PlayerPlot> players = new LinkedHashMap<>();
    private int nextPlot;
    private Integer baseY;
    private String floor;

    public PlotStore(File file) { this.file = file; }

    public void load() {
        players.clear();
        nextPlot = 0;
        baseY = null;
        floor = null;
        if (!file.isFile()) return;
        YamlConfiguration yaml = YamlConfiguration.loadConfiguration(file);
        nextPlot = Math.max(0, yaml.getInt("next-plot", 0));
        if (yaml.isInt("base-y")) baseY = yaml.getInt("base-y");
        floor = yaml.getString("floor");
        ConfigurationSection section = yaml.getConfigurationSection("players");
        if (section == null) return;
        for (String id : section.getKeys(false)) {
            UUID uuid;
            try {
                uuid = UUID.fromString(id);
            } catch (IllegalArgumentException notUuid) {
                continue;
            }
            ConfigurationSection row = section.getConfigurationSection(id);
            if (row == null) continue;
            PlayerPlot plot = new PlayerPlot();
            plot.name = row.getString("name", "");
            plot.plot = row.getInt("plot", -1);
            plot.photosHidden = row.getBoolean("photos-hidden", false);
            for (Map<?, ?> item : row.getMapList("built")) {
                Zone zone = Zone.ofCode(String.valueOf(item.get("zone")));
                Object key = item.get("key");
                if (zone == null || !(key instanceof String) || !(item.get("slot") instanceof Integer slot) || slot < 0) continue;
                Object fp = item.get("fp");
                plot.built.add(new Built(zone, (String) key, slot, fp instanceof String s ? s : "",
                        number(item.get("sx")), number(item.get("sy")), number(item.get("sz"))));
            }
            players.put(uuid, plot);
            nextPlot = Math.max(nextPlot, plot.plot + 1);
        }
    }

    private static int number(Object value) { return value instanceof Integer n ? Math.max(0, Math.min(64, n)) : 0; }

    public void save() throws IOException {
        YamlConfiguration yaml = new YamlConfiguration();
        yaml.set("next-plot", nextPlot);
        if (baseY != null) yaml.set("base-y", baseY);
        if (floor != null) yaml.set("floor", floor);
        for (Map.Entry<UUID, PlayerPlot> e : players.entrySet()) {
            String path = "players." + e.getKey();
            PlayerPlot plot = e.getValue();
            yaml.set(path + ".name", plot.name);
            yaml.set(path + ".plot", plot.plot);
            yaml.set(path + ".photos-hidden", plot.photosHidden);
            List<Map<String, Object>> built = new ArrayList<>();
            for (Built b : plot.built) {
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("zone", b.zone().code());
                item.put("key", b.key());
                item.put("slot", b.slot());
                item.put("fp", b.fingerprint());
                item.put("sx", b.sizeX());
                item.put("sy", b.sizeY());
                item.put("sz", b.sizeZ());
                built.add(item);
            }
            yaml.set(path + ".built", built);
        }
        File parent = file.getParentFile();
        if (parent != null) parent.mkdirs();
        yaml.save(file);
    }

    /** 기록이 없으면 null. */
    public PlayerPlot find(UUID player) { return players.get(player); }

    public PlayerPlot findOrCreate(UUID player) { return players.computeIfAbsent(player, id -> new PlayerPlot()); }

    /** 이름으로 찾는다(운영자 명령용). 대소문자는 가리지 않는다. */
    public UUID findByName(String name) {
        for (Map.Entry<UUID, PlayerPlot> e : players.entrySet()) if (e.getValue().name.equalsIgnoreCase(name)) return e.getKey();
        return null;
    }

    /** 새 자리 번호를 내준다. 한 번 내준 번호는 다시 쓰지 않는다. */
    public int takeNextPlot() { return nextPlot++; }

    public Integer baseY() { return baseY; }

    public String floor() { return floor; }

    public void ground(int baseY, String floor) {
        this.baseY = baseY;
        this.floor = floor;
    }
}
