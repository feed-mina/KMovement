package com.kride.minecraft;

import org.bukkit.Bukkit;
import org.bukkit.World;
import org.bukkit.entity.Player;
import org.bukkit.event.Cancellable;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.block.BlockBreakEvent;
import org.bukkit.event.block.BlockBurnEvent;
import org.bukkit.event.block.BlockExplodeEvent;
import org.bukkit.event.block.BlockIgniteEvent;
import org.bukkit.event.block.BlockPlaceEvent;
import org.bukkit.event.block.SignChangeEvent;
import org.bukkit.event.entity.EntityDamageByEntityEvent;
import org.bukkit.event.entity.EntityExplodeEvent;
import org.bukkit.event.player.PlayerBucketEmptyEvent;
import org.bukkit.event.player.PlayerBucketFillEvent;
import org.bukkit.event.player.PlayerJoinEvent;

import java.util.UUID;

/**
 * 접속하면 새로 받은 블록을 가져오고, 블록 세상에서는 남의 블록을 부수거나 고치지 못하게 막는다.
 * 권한 kride.build 가 있는 사람(운영자)만 블록 세상을 손댈 수 있다.
 */
public final class KrideListener implements Listener {
    static final long JOIN_DELAY_TICKS = 40L;

    private final KridePlugin plugin;
    private final World world;

    KrideListener(KridePlugin plugin, World world) {
        this.plugin = plugin;
        this.world = world;
    }

    @EventHandler
    public void onJoin(PlayerJoinEvent event) {
        UUID id = event.getPlayer().getUniqueId();
        Bukkit.getScheduler().runTaskLater(plugin, () -> {
            Player player = Bukkit.getPlayer(id);
            SyncService sync = plugin.sync();
            if (player != null && sync != null) sync.sync(id, player.getName(), SyncService.Reason.JOIN);
        }, JOIN_DELAY_TICKS);
    }

    private void guard(Cancellable event, World where, Player player) {
        if (where.equals(world) && (player == null || !player.hasPermission("kride.build"))) event.setCancelled(true);
    }

    @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
    public void onBreak(BlockBreakEvent event) { guard(event, event.getBlock().getWorld(), event.getPlayer()); }

    @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
    public void onPlace(BlockPlaceEvent event) { guard(event, event.getBlock().getWorld(), event.getPlayer()); }

    @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
    public void onBucketEmpty(PlayerBucketEmptyEvent event) { guard(event, event.getBlock().getWorld(), event.getPlayer()); }

    @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
    public void onBucketFill(PlayerBucketFillEvent event) { guard(event, event.getBlock().getWorld(), event.getPlayer()); }

    @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
    public void onSignChange(SignChangeEvent event) { guard(event, event.getBlock().getWorld(), event.getPlayer()); }

    @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
    public void onIgnite(BlockIgniteEvent event) { guard(event, event.getBlock().getWorld(), event.getPlayer()); }

    @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
    public void onBurn(BlockBurnEvent event) { guard(event, event.getBlock().getWorld(), null); }

    /** 블록 세상에서는 플레이어끼리 때리지 못한다. */
    @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
    public void onHit(EntityDamageByEntityEvent event) {
        if (event.getEntity() instanceof Player && event.getDamager() instanceof Player && event.getEntity().getWorld().equals(world)) event.setCancelled(true);
    }

    @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
    public void onEntityExplode(EntityExplodeEvent event) {
        if (event.getLocation().getWorld() != null && event.getLocation().getWorld().equals(world)) event.blockList().clear();
    }

    @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
    public void onBlockExplode(BlockExplodeEvent event) {
        if (event.getBlock().getWorld().equals(world)) event.blockList().clear();
    }
}
