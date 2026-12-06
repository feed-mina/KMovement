package com.kride.minecraft;

import org.bukkit.Bukkit;
import org.bukkit.World;
import org.bukkit.entity.Player;
import org.bukkit.event.Cancellable;
import org.bukkit.event.Event;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.block.BlockBreakEvent;
import org.bukkit.event.block.BlockBurnEvent;
import org.bukkit.event.block.Action;
import org.bukkit.event.block.BlockExplodeEvent;
import org.bukkit.event.block.BlockFertilizeEvent;
import org.bukkit.event.block.BlockIgniteEvent;
import org.bukkit.event.block.BlockPlaceEvent;
import org.bukkit.event.block.SignChangeEvent;
import org.bukkit.event.entity.EntityChangeBlockEvent;
import org.bukkit.event.entity.EntityDamageByEntityEvent;
import org.bukkit.event.entity.EntityExplodeEvent;
import org.bukkit.event.player.PlayerBucketEmptyEvent;
import org.bukkit.event.player.PlayerBucketFillEvent;
import org.bukkit.event.player.PlayerInteractEvent;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.inventory.ItemStack;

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

    /**
     * 블록에 대고 도구나 물건을 쓰지 못한다. 도끼로 구리의 밀랍을 벗기거나 나무 껍질을 바꾸는 것, 뼛가루로 이끼를 퍼뜨리는 것,
     * 괭이 · 삽으로 바닥을 바꾸는 것, 물건을 올려놓는 것이 모두 여기서 막힌다. 음식을 먹는 것은 그대로 된다.
     */
    @EventHandler(priority = EventPriority.HIGH)
    public void onUse(PlayerInteractEvent event) {
        if (event.getAction() != Action.RIGHT_CLICK_BLOCK && event.getAction() != Action.PHYSICAL) return;
        Player player = event.getPlayer();
        if (!player.getWorld().equals(world) || player.hasPermission("kride.build")) return;
        event.setUseInteractedBlock(Event.Result.DENY);
        ItemStack item = event.getItem();
        if (item != null && !item.getType().isEdible()) event.setUseItemInHand(Event.Result.DENY);
    }

    @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
    public void onFertilize(BlockFertilizeEvent event) { guard(event, event.getBlock().getWorld(), event.getPlayer()); }

    /** 플레이어든 다른 것이든(엔더맨 등) 블록을 다른 블록으로 바꾸지 못한다. */
    @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
    public void onEntityChange(EntityChangeBlockEvent event) {
        guard(event, event.getBlock().getWorld(), event.getEntity() instanceof Player player ? player : null);
    }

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
