package com.kride.minecraft;

import com.kride.minecraft.plot.PlotStore;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.Bukkit;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.command.TabExecutor;
import org.bukkit.entity.Player;

import java.io.IOException;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.logging.Level;

/**
 * 운영자 명령 (권한 kride.admin).
 * /krideadmin photos <이름> off|on : 한 사람의 사진 블록을 가리거나 다시 보인다. 부적절한 사진 블록을 치울 때 쓴다.
 * /krideadmin sync <이름> : 한 사람의 자리를 지금 다시 맞춘다.
 */
public final class KrideAdminCommand implements TabExecutor {
    private final KridePlugin plugin;

    KrideAdminCommand(KridePlugin plugin) { this.plugin = plugin; }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        SyncService sync = plugin.sync();
        PlotStore store = plugin.store();
        if (sync == null || store == null) {
            SyncService.tell(sender, "config.yml 의 kride 설정이 비어 있어요.", NamedTextColor.RED);
            return true;
        }
        String action = args.length >= 2 ? args[0].toLowerCase(Locale.ROOT) : "";
        boolean photos = action.equals("photos") && args.length == 3 && (args[2].equalsIgnoreCase("off") || args[2].equalsIgnoreCase("on"));
        if (!photos && !(action.equals("sync") && args.length == 2)) {
            SyncService.tell(sender, "/krideadmin photos <이름> off|on  ·  /krideadmin sync <이름>", NamedTextColor.WHITE);
            return true;
        }
        Player online = Bukkit.getPlayerExact(args[1]);
        UUID id = online != null ? online.getUniqueId() : store.findByName(args[1]);
        if (id == null) {
            SyncService.tell(sender, "그 이름의 플레이어를 찾지 못했어요. 접속해 있거나 자리가 있는 사람만 고를 수 있어요.", NamedTextColor.YELLOW);
            return true;
        }
        String name = online != null ? online.getName() : store.find(id).name;
        if (photos) {
            boolean hide = args[2].equalsIgnoreCase("off");
            store.findOrCreate(id).photosHidden = hide;
            store.findOrCreate(id).name = name;
            try {
                store.save();
            } catch (IOException failed) {
                plugin.getLogger().log(Level.SEVERE, "Could not save plots.yml", failed);
            }
            SyncService.tell(sender, name + " 의 사진 블록을 " + (hide ? "가렸어요." : "다시 보이게 했어요."), NamedTextColor.GREEN);
        } else {
            SyncService.tell(sender, name + " 의 자리를 다시 맞추는 중이에요.", NamedTextColor.GREEN);
        }
        sync.sync(id, name, SyncService.Reason.ADMIN);
        return true;
    }

    @Override
    public List<String> onTabComplete(CommandSender sender, Command command, String alias, String[] args) {
        if (args.length == 1) return List.of("photos", "sync");
        if (args.length == 2) return Bukkit.getOnlinePlayers().stream().map(Player::getName).toList();
        if (args.length == 3 && args[0].equalsIgnoreCase("photos")) return List.of("off", "on");
        return List.of();
    }
}
