package com.kride.minecraft;

import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.command.TabExecutor;
import org.bukkit.entity.Player;

import java.util.List;
import java.util.Locale;

/** /kride <연결 코드> · /kride sync · /kride home */
public final class KrideCommand implements TabExecutor {
    private final KridePlugin plugin;

    KrideCommand(KridePlugin plugin) { this.plugin = plugin; }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!(sender instanceof Player player)) {
            SyncService.tell(sender, "게임 안에서 플레이어가 쓰는 명령이에요.", NamedTextColor.YELLOW);
            return true;
        }
        SyncService sync = plugin.sync();
        if (sync == null) {
            SyncService.tell(sender, "서버 설정이 아직 끝나지 않았어요. 운영자에게 알려 주세요.", NamedTextColor.RED);
            return true;
        }
        if (args.length != 1) {
            SyncService.tell(sender, "/kride <연결 코드> : KRIDE 웹의 도감 화면에서 받은 코드로 내 블록을 불러와요.", NamedTextColor.WHITE);
            SyncService.tell(sender, "/kride sync : 새로 받은 블록을 지금 가져와요.  /kride home : 내 자리로 가요.", NamedTextColor.WHITE);
            return true;
        }
        switch (args[0].toLowerCase(Locale.ROOT)) {
            case "sync" -> sync.syncByCommand(player);
            case "home" -> sync.home(player);
            default -> sync.link(player, args[0]);
        }
        return true;
    }

    @Override
    public List<String> onTabComplete(CommandSender sender, Command command, String alias, String[] args) {
        return args.length == 1 ? List.of("sync", "home").stream().filter(s -> s.startsWith(args[0].toLowerCase(Locale.ROOT))).toList() : List.of();
    }
}
