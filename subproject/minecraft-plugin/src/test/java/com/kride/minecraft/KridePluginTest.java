package com.kride.minecraft;

import com.kride.minecraft.api.KrideBackend;
import com.kride.minecraft.model.BlockShape;
import com.kride.minecraft.model.Catalog;
import com.kride.minecraft.model.PlayerBlocks;
import com.kride.minecraft.plot.PlotLayout;
import com.kride.minecraft.plot.PlotLayout.Zone;
import com.kride.minecraft.plot.PlotStore;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.World;
import org.bukkit.block.Block;
import org.bukkit.block.BlockFace;
import org.bukkit.block.Sign;
import org.bukkit.block.sign.Side;
import org.bukkit.event.Event;
import org.bukkit.event.block.Action;
import org.bukkit.event.block.BlockBreakEvent;
import org.bukkit.event.entity.EntityChangeBlockEvent;
import org.bukkit.event.player.PlayerInteractEvent;
import org.bukkit.inventory.ItemStack;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockbukkit.mockbukkit.MockBukkit;
import org.mockbukkit.mockbukkit.ServerMock;
import org.mockbukkit.mockbukkit.entity.PlayerMock;

import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 흉내 게임 서버(MockBukkit)에 플러그인을 올리고, KRIDE 쪽은 흉내 창구로 바꿔 처음부터 끝까지 돌려 본다. */
class KridePluginTest {
    private static final String CODE = "ABCD2345";

    /** 정해 둔 답을 바로 주는 흉내 KRIDE. */
    private static final class FakeKride implements KrideBackend {
        final Catalog catalog = Catalog.parse(Fixtures.catalogJson());
        final List<String> souvenirs = new ArrayList<>();
        final List<String> photos = new ArrayList<>();
        UUID linked;
        boolean down;
        int linkCalls;

        @Override
        public CompletableFuture<LinkOutcome> link(String code, UUID playerUuid, String playerName) {
            linkCalls++;
            if (down) return CompletableFuture.completedFuture(LinkOutcome.FAILED);
            if (!CODE.equals(code)) return CompletableFuture.completedFuture(LinkOutcome.WRONG_CODE);
            linked = playerUuid;
            return CompletableFuture.completedFuture(LinkOutcome.LINKED);
        }

        @Override
        public CompletableFuture<BlocksAnswer> blocks(UUID playerUuid, Catalog catalog) {
            if (down) return CompletableFuture.completedFuture(new BlocksAnswer(BlocksStatus.FAILED, null));
            if (!playerUuid.equals(linked)) return CompletableFuture.completedFuture(new BlocksAnswer(BlocksStatus.NOT_LINKED, null));
            String json = Fixtures.answer("{\"souvenirs\":[" + String.join(",", souvenirs) + "],\"photoBlocks\":[" + String.join(",", photos) + "]}");
            return CompletableFuture.completedFuture(new BlocksAnswer(BlocksStatus.OK, PlayerBlocks.parse(json, catalog.palette())));
        }

        @Override
        public CompletableFuture<Catalog> catalog() {
            return down ? CompletableFuture.failedFuture(new IllegalStateException("down")) : CompletableFuture.completedFuture(catalog);
        }
    }

    private ServerMock server;
    private KridePlugin plugin;
    private FakeKride kride;
    private World world;
    private PlotLayout layout;

    @BeforeEach
    void setUp() {
        server = MockBukkit.mock();
        plugin = MockBukkit.load(KridePlugin.class);
        kride = new FakeKride();
        plugin.useBackend(kride);
        world = plugin.world();
        layout = plugin.layout();
    }

    @AfterEach
    void tearDown() { MockBukkit.unmock(); }

    private void ticks(int n) { server.getScheduler().performTicks(n); }

    /** 접속 직후의 자동 맞추기와 명령 사이 쉬는 시간을 건너뛴 플레이어. */
    private PlayerMock join(String name) {
        PlayerMock player = server.addPlayer(name);
        ticks((int) KrideListener.JOIN_DELAY_TICKS + 5);
        drain(player);
        return player;
    }

    private static List<String> drain(PlayerMock player) {
        List<String> lines = new ArrayList<>();
        for (var message = player.nextComponentMessage(); message != null; message = player.nextComponentMessage()) {
            lines.add(PlainTextComponentSerializer.plainText().serialize(message));
        }
        return lines;
    }

    private Material at(int x, int y, int z) { return world.getBlockAt(x, y, z).getType(); }

    private List<String> signAt(int x, int z) {
        Block block = world.getBlockAt(x, layout.baseY(), z);
        assertEquals(Material.OAK_SIGN, block.getType());
        Sign sign = (Sign) block.getState();
        return sign.getSide(Side.FRONT).lines().stream().map(PlainTextComponentSerializer.plainText()::serialize).toList();
    }

    /** 모양의 모든 칸이 제자리에 그 블록으로 서 있는지 본다. */
    private void assertStands(BlockShape shape, Zone zone, int plot, int slot) {
        int x0 = layout.modelX(plot, slot, shape.sizeX()), z0 = layout.modelZ(plot, zone, slot, shape.sizeZ());
        for (int i = 0; i < shape.cellCount(); i++) {
            int cell = shape.cell(i);
            Material expected = Material.matchMaterial(shape.blocks().get(BlockShape.color(cell)));
            assertEquals(expected, at(x0 + BlockShape.x(cell), layout.baseY() + BlockShape.y(cell), z0 + BlockShape.z(cell)));
        }
    }

    private boolean slotIsEmpty(Zone zone, int plot, int slot) {
        int x0 = layout.padX(plot, slot), z0 = layout.padZ(plot, zone, slot);
        for (int y = 0; y < 16; y++) {
            for (int x = 0; x < PlotLayout.PAD; x++) {
                for (int z = 0; z < PlotLayout.PAD; z++) if (!at(x0 + x, layout.baseY() + y, z0 + z).isAir()) return false;
            }
        }
        return true;
    }

    @Test
    void theBlockWorldIsMadeAndItsGroundIsRemembered() {
        assertNotNull(world);
        assertEquals("kride_blocks", world.getName());
        assertEquals(world.getHighestBlockYAt(0, 0) + 1, layout.baseY());
        assertTrue(new File(plugin.getDataFolder(), "plots.yml").isFile());
    }

    @Test
    void theCodeLinksAndBuildsSouvenirsAndPhotoBlocks() {
        kride.souvenirs.add(Fixtures.souvenir("kride-media-3747", "pavilion", "LOCATION"));
        kride.souvenirs.add(Fixtures.souvenir("kride-media-3750", "gate", "VISIT_CHECK"));
        kride.photos.add(Fixtures.photo("p1", "#ffd400"));
        PlayerMock steve = join("Steve");

        assertTrue(server.dispatchCommand(steve, "kride abcd2345"));
        ticks(400);

        assertEquals(steve.getUniqueId(), kride.linked);
        PlotStore.PlayerPlot state = plugin.store().find(steve.getUniqueId());
        assertEquals(0, state.plot);
        assertEquals(3, state.built.size());
        assertTrue(state.built.stream().noneMatch(b -> b.fingerprint().isEmpty()));

        // 받은 블록 두 개: 위치로 확인한 것은 흰 받침, 방문 체크는 회색 받침.
        assertStands(kride.catalog.shapes().get("pavilion"), Zone.SOUVENIR, 0, 0);
        assertStands(kride.catalog.shapes().get("gate"), Zone.SOUVENIR, 0, 1);
        assertEquals(Material.QUARTZ_BLOCK, at(layout.padX(0, 0), layout.baseY() - 1, layout.padZ(0, Zone.SOUVENIR, 0)));
        assertEquals(Material.SMOOTH_STONE, at(layout.padX(0, 1) + 17, layout.baseY() - 1, layout.padZ(0, Zone.SOUVENIR, 1) + 17));
        assertEquals(List.of("팔각정", "위치 확인됨", "", ""), signAt(layout.signX(0, 0), layout.signZ(0, Zone.SOUVENIR, 0)));
        assertEquals(List.of("전통 대문", "위치 확인 안 됨", "", ""), signAt(layout.signX(0, 1), layout.signZ(0, Zone.SOUVENIR, 1)));

        // 사진 블록: 나무 받침, 노랑은 노란 콘크리트로. 사람이 붙인 이름은 팻말에 적지 않는다.
        int px = layout.modelX(0, 0, 2), pz = layout.modelZ(0, Zone.PHOTO, 0, 1);
        assertEquals(Material.YELLOW_WOOL, at(px, layout.baseY(), pz));
        assertEquals(Material.YELLOW_WOOL, at(px + 1, layout.baseY(), pz));
        assertEquals(Material.BLACK_CONCRETE, at(px, layout.baseY() + 1, pz));
        assertEquals(Material.AIR, at(px + 1, layout.baseY() + 1, pz));
        assertEquals(Material.OAK_PLANKS, at(layout.padX(0, 0), layout.baseY() - 1, layout.padZ(0, Zone.PHOTO, 0)));
        assertEquals(List.of("사진 블록", "", "", ""), signAt(layout.signX(0, 0), layout.signZ(0, Zone.PHOTO, 0)));

        // 자리 입구의 이름 팻말, 그리고 이은 사람은 자기 자리로 옮겨진다.
        assertEquals(List.of("KRIDE", "Steve", "블록 자리", ""), signAt(layout.entranceX(0), layout.entranceZ(0)));
        assertEquals(world, steve.getLocation().getWorld());
        assertEquals(layout.entranceX(0), steve.getLocation().getBlockX());
        assertTrue(drain(steve).stream().anyMatch(line -> line.contains("블록 3개를 다 세웠어요")));
    }

    @Test
    void blocksRiseOverSeveralTicksNotAllAtOnce() {
        kride.souvenirs.add(Fixtures.souvenir("kride-media-3749", "house", "LOCATION"));
        PlayerMock steve = join("Steve");
        server.dispatchCommand(steve, "kride " + CODE);
        ticks(3);
        BlockShape house = kride.catalog.shapes().get("house");
        int top = house.cell(house.cellCount() - 1);
        int x0 = layout.modelX(0, 0, house.sizeX()), z0 = layout.modelZ(0, Zone.SOUVENIR, 0, house.sizeZ());
        assertTrue(plugin.sync().isBusy(steve.getUniqueId()));
        assertTrue(at(x0 + BlockShape.x(top), layout.baseY() + BlockShape.y(top), z0 + BlockShape.z(top)).isAir(), "the top is not there yet");
        ticks(200);
        assertFalse(plugin.sync().isBusy(steve.getUniqueId()));
        assertStands(house, Zone.SOUVENIR, 0, 0);
    }

    @Test
    void aWrongCodeBuildsNothing() {
        PlayerMock steve = join("Steve");
        server.dispatchCommand(steve, "kride ZZZZ9999");
        ticks(20);
        assertNull(plugin.store().find(steve.getUniqueId()));
        assertTrue(drain(steve).stream().anyMatch(line -> line.contains("코드가 맞지 않거나 시간이 지났어요")));
    }

    @Test
    void somethingThatIsNotACodeNeverReachesKride() {
        PlayerMock steve = join("Steve");
        server.dispatchCommand(steve, "kride hello");
        ticks(5);
        assertEquals(0, kride.linkCalls);
        assertTrue(drain(steve).stream().anyMatch(line -> line.contains("연결 코드는 8글자예요")));
    }

    @Test
    void tryingAgainRightAwayIsHeldBack() {
        PlayerMock steve = join("Steve");
        server.dispatchCommand(steve, "kride ZZZZ9999");
        server.dispatchCommand(steve, "kride ZZZZ9998");
        ticks(5);
        assertEquals(1, kride.linkCalls);
    }

    @Test
    void joiningAgainAddsNewBlocksAndRemovesDeletedPhotoBlocks() {
        kride.souvenirs.add(Fixtures.souvenir("kride-media-3747", "pavilion", "LOCATION"));
        kride.photos.add(Fixtures.photo("p1", "#ffd400"));
        kride.photos.add(Fixtures.photo("p2", "#a02020"));
        PlayerMock steve = join("Steve");
        server.dispatchCommand(steve, "kride " + CODE);
        ticks(300);
        steve.disconnect();

        // 웹에서 블록을 하나 더 받고, 사진 블록 p1 을 지웠다.
        kride.souvenirs.add(Fixtures.souvenir("kride-media-3742", "tree", "LOCATION"));
        kride.photos.remove(0);
        steve.reconnect();
        ticks((int) KrideListener.JOIN_DELAY_TICKS + 300);

        assertStands(kride.catalog.shapes().get("pavilion"), Zone.SOUVENIR, 0, 0);
        assertStands(kride.catalog.shapes().get("tree"), Zone.SOUVENIR, 0, 1);
        assertTrue(slotIsEmpty(Zone.PHOTO, 0, 0), "the deleted photo block is gone, sign included");
        assertEquals(Material.GRASS_BLOCK, at(layout.padX(0, 0), layout.baseY() - 1, layout.padZ(0, Zone.PHOTO, 0)), "the pad is ground again");
        assertEquals(Material.RED_WOOL, at(layout.modelX(0, 1, 2), layout.baseY(), layout.modelZ(0, Zone.PHOTO, 1, 1)), "p2 stays in its slot");
        assertEquals(3, plugin.store().find(steve.getUniqueId()).built.size());
    }

    @Test
    void unlinkingOnTheWebClearsThePlotButKeepsTheSpot() {
        kride.souvenirs.add(Fixtures.souvenir("kride-media-3747", "pavilion", "LOCATION"));
        PlayerMock steve = join("Steve");
        server.dispatchCommand(steve, "kride " + CODE);
        ticks(300);

        kride.linked = null;
        steve.disconnect();
        steve.reconnect();
        ticks((int) KrideListener.JOIN_DELAY_TICKS + 300);

        assertTrue(slotIsEmpty(Zone.SOUVENIR, 0, 0));
        assertTrue(plugin.store().find(steve.getUniqueId()).built.isEmpty());
        assertEquals(0, plugin.store().find(steve.getUniqueId()).plot);
    }

    @Test
    void whenKrideIsDownWhatIsBuiltStays() {
        kride.souvenirs.add(Fixtures.souvenir("kride-media-3747", "pavilion", "LOCATION"));
        PlayerMock steve = join("Steve");
        server.dispatchCommand(steve, "kride " + CODE);
        ticks(300);

        kride.down = true;
        steve.disconnect();
        steve.reconnect();
        ticks((int) KrideListener.JOIN_DELAY_TICKS + 100);

        assertStands(kride.catalog.shapes().get("pavilion"), Zone.SOUVENIR, 0, 0);
        assertEquals(1, plugin.store().find(steve.getUniqueId()).built.size());
        assertFalse(plugin.sync().isBusy(steve.getUniqueId()));
    }

    @Test
    void eachPlayerGetsTheirOwnPlot() {
        kride.souvenirs.add(Fixtures.souvenir("kride-media-3747", "pavilion", "LOCATION"));
        PlayerMock steve = join("Steve");
        server.dispatchCommand(steve, "kride " + CODE);
        ticks(300);
        PlayerMock alex = join("Alex");
        server.dispatchCommand(alex, "kride " + CODE);
        ticks(300);

        // 같은 코드로 Alex 가 이으면 KRIDE 쪽 연결이 Alex 로 넘어간다(흉내). 자리는 서로 다르다.
        assertEquals(0, plugin.store().find(steve.getUniqueId()).plot);
        assertEquals(1, plugin.store().find(alex.getUniqueId()).plot);
        assertStands(kride.catalog.shapes().get("pavilion"), Zone.SOUVENIR, 1, 0);
        assertEquals(List.of("KRIDE", "Alex", "블록 자리", ""), signAt(layout.entranceX(1), layout.entranceZ(1)));
    }

    @Test
    void anOperatorCanHideOnePlayersPhotoBlocks() {
        kride.souvenirs.add(Fixtures.souvenir("kride-media-3747", "pavilion", "LOCATION"));
        kride.photos.add(Fixtures.photo("p1", "#ffd400"));
        PlayerMock steve = join("Steve");
        server.dispatchCommand(steve, "kride " + CODE);
        ticks(300);
        PlayerMock admin = join("Admin");
        admin.setOp(true);

        server.dispatchCommand(admin, "krideadmin photos Steve off");
        ticks(300);
        assertTrue(slotIsEmpty(Zone.PHOTO, 0, 0));
        assertStands(kride.catalog.shapes().get("pavilion"), Zone.SOUVENIR, 0, 0);
        assertTrue(plugin.store().find(steve.getUniqueId()).photosHidden);

        server.dispatchCommand(admin, "krideadmin photos Steve on");
        ticks(300);
        assertEquals(Material.YELLOW_WOOL, at(layout.modelX(0, 0, 2), layout.baseY(), layout.modelZ(0, Zone.PHOTO, 0, 1)));
    }

    @Test
    void playersCannotBreakBlocksInTheBlockWorldButOperatorsCan() {
        kride.souvenirs.add(Fixtures.souvenir("kride-media-3747", "pavilion", "LOCATION"));
        PlayerMock steve = join("Steve");
        server.dispatchCommand(steve, "kride " + CODE);
        ticks(300);
        Block pad = world.getBlockAt(layout.padX(0, 0), layout.baseY() - 1, layout.padZ(0, Zone.SOUVENIR, 0));

        BlockBreakEvent byPlayer = new BlockBreakEvent(pad, steve);
        server.getPluginManager().callEvent(byPlayer);
        assertTrue(byPlayer.isCancelled());

        steve.setOp(true);
        BlockBreakEvent byOperator = new BlockBreakEvent(pad, steve);
        server.getPluginManager().callEvent(byOperator);
        assertFalse(byOperator.isCancelled());
    }

    @Test
    void playersCannotUseToolsOnBlocksInTheBlockWorldButCanEat() {
        kride.souvenirs.add(Fixtures.souvenir("kride-media-3747", "pavilion", "LOCATION"));
        PlayerMock steve = join("Steve");
        server.dispatchCommand(steve, "kride " + CODE);
        ticks(300);
        steve.teleport(new Location(world, 0, layout.baseY(), 0));
        Block pad = world.getBlockAt(layout.padX(0, 0), layout.baseY() - 1, layout.padZ(0, Zone.SOUVENIR, 0));

        PlayerInteractEvent axe = new PlayerInteractEvent(steve, Action.RIGHT_CLICK_BLOCK, new ItemStack(Material.IRON_AXE), pad, BlockFace.UP);
        server.getPluginManager().callEvent(axe);
        assertEquals(Event.Result.DENY, axe.useItemInHand());
        assertEquals(Event.Result.DENY, axe.useInteractedBlock());

        PlayerInteractEvent bread = new PlayerInteractEvent(steve, Action.RIGHT_CLICK_BLOCK, new ItemStack(Material.BREAD), pad, BlockFace.UP);
        server.getPluginManager().callEvent(bread);
        assertNotEquals(Event.Result.DENY, bread.useItemInHand());

        PlayerInteractEvent look = new PlayerInteractEvent(steve, Action.RIGHT_CLICK_AIR, new ItemStack(Material.IRON_AXE), null, BlockFace.SELF);
        server.getPluginManager().callEvent(look);
        assertNotEquals(Event.Result.DENY, look.useItemInHand());

        EntityChangeBlockEvent scrape = new EntityChangeBlockEvent(steve, pad, Material.DIRT.createBlockData());
        server.getPluginManager().callEvent(scrape);
        assertTrue(scrape.isCancelled());

        steve.setOp(true);
        PlayerInteractEvent byOperator = new PlayerInteractEvent(steve, Action.RIGHT_CLICK_BLOCK, new ItemStack(Material.IRON_AXE), pad, BlockFace.UP);
        server.getPluginManager().callEvent(byOperator);
        assertNotEquals(Event.Result.DENY, byOperator.useItemInHand());
    }

    /**
     * 색 대응표의 블록 이름은 모두 이 게임 판에 있는, 꽉 차고 떨어지지 않는 블록이어야 한다.
     * 레드스톤 블록만은 신호를 내는 블록이라 isOccluding 이 거짓인데, 표에 신호에 반응하는 블록이 없어서 그대로 쓴다.
     */
    @Test
    void everyBlockInTheColorTableExistsAndStaysPut() {
        for (com.kride.minecraft.model.MinecraftPalette.Entry entry : com.kride.minecraft.model.MinecraftPalette.defaults().entries()) {
            Material material = Material.matchMaterial(entry.block());
            assertNotNull(material, entry.block());
            assertTrue(material.isBlock() && material.isSolid(), entry.block());
            assertTrue(material.isOccluding() || material == Material.REDSTONE_BLOCK, entry.block());
            assertFalse(material.hasGravity(), entry.block());
        }
    }

    @Test
    void thePlotSurvivesARestart() {
        kride.souvenirs.add(Fixtures.souvenir("kride-media-3747", "pavilion", "LOCATION"));
        PlayerMock steve = join("Steve");
        server.dispatchCommand(steve, "kride " + CODE);
        ticks(300);

        PlotStore reread = new PlotStore(new File(plugin.getDataFolder(), "plots.yml"));
        reread.load();
        assertEquals(0, reread.find(steve.getUniqueId()).plot);
        assertEquals("Steve", reread.find(steve.getUniqueId()).name);
        assertEquals(plugin.store().find(steve.getUniqueId()).built, reread.find(steve.getUniqueId()).built);
        assertEquals(layout.baseY(), reread.baseY());
        assertEquals(1, reread.takeNextPlot());
    }

    /** 세우는 도중에 들어온 운영자 요청은 버리지 않고, 지금 일이 끝난 뒤 이어서 한다. */
    @Test
    void aRequestThatArrivesWhileBuildingRunsAfterwards() {
        kride.souvenirs.add(Fixtures.souvenir("kride-media-3749", "house", "LOCATION"));
        kride.photos.add(Fixtures.photo("p1", "#ffd400"));
        PlayerMock steve = join("Steve");
        PlayerMock admin = join("Admin");
        admin.setOp(true);
        server.dispatchCommand(steve, "kride " + CODE);
        ticks(3);
        assertTrue(plugin.sync().isBusy(steve.getUniqueId()));

        server.dispatchCommand(admin, "krideadmin photos Steve off");
        ticks(400);

        assertFalse(plugin.sync().isBusy(steve.getUniqueId()));
        assertStands(kride.catalog.shapes().get("house"), Zone.SOUVENIR, 0, 0);
        assertTrue(slotIsEmpty(Zone.PHOTO, 0, 0), "the photo block was built first, then hidden");
        assertEquals(1, plugin.store().find(steve.getUniqueId()).built.size());
    }

    @Test
    void homeNeedsAPlotFirst() {
        PlayerMock steve = join("Steve");
        server.dispatchCommand(steve, "kride home");
        assertTrue(drain(steve).stream().anyMatch(line -> line.contains("아직 내 자리가 없어요")));
    }
}
