package com.kride.minecraft.plot;

import com.kride.minecraft.model.BlockShape;
import com.kride.minecraft.plot.BuildQueue.Op;
import com.kride.minecraft.plot.PlotLayout.Zone;
import com.kride.minecraft.plot.SyncPlanner.PadKind;
import com.kride.minecraft.plot.SyncPlanner.Placement;
import net.kyori.adventure.text.Component;
import org.bukkit.Material;
import org.bukkit.World;
import org.bukkit.block.Block;
import org.bukkit.block.BlockFace;
import org.bukkit.block.Sign;
import org.bukkit.block.data.BlockData;
import org.bukkit.block.data.Rotatable;
import org.bukkit.block.sign.Side;
import org.bukkit.block.sign.SignSide;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** 계획(치울 것 · 세울 것)을 실제 블록 놓기 목록으로 바꾼다. */
public final class PlotBuilder {
    private final PlotLayout layout;
    private final Material floor;
    private final Map<PadKind, Material> pads;

    public PlotBuilder(PlotLayout layout, Material floor, Map<PadKind, Material> pads) {
        this.layout = layout;
        this.floor = floor;
        this.pads = Map.copyOf(pads);
    }

    /** 블록 이름 가운데 이 서버가 모르는 것이 있으면 그 이름을 돌려준다. 다 알면 null. */
    public static String unknownBlock(BlockShape shape) {
        for (String id : shape.blocks()) {
            Material material = Material.matchMaterial(id);
            if (material == null || !material.isBlock() || material.isAir()) return id;
        }
        return null;
    }

    /** 칸 하나를 비운다: 받침 위 상자를 비우고(팻말 포함) 받침을 원래 바닥으로 되돌린다. */
    public List<Op> clear(int plot, Built built) {
        List<Op> ops = new ArrayList<>();
        int x0 = layout.padX(plot, built.slot());
        int z0 = layout.padZ(plot, built.zone(), built.slot());
        int height = built.sizeY() > 0 ? built.sizeY() : BlockShape.MAX_SIDE;
        for (int y = height - 1; y >= 0; y--) {
            for (int z = 0; z < PlotLayout.PAD; z++) {
                for (int x = 0; x < PlotLayout.PAD; x++) ops.add(set(x0 + x, layout.baseY() + y, z0 + z, Material.AIR));
            }
        }
        for (int z = 0; z < PlotLayout.PAD; z++) {
            for (int x = 0; x < PlotLayout.PAD; x++) ops.add(set(x0 + x, layout.baseY() - 1, z0 + z, floor));
        }
        return ops;
    }

    /** 칸 하나에 세운다: 받침을 깔고, 블록을 아래층부터 쌓고, 앞에 팻말을 세운다. */
    public List<Op> build(int plot, Placement placement) {
        List<Op> ops = new ArrayList<>();
        Zone zone = placement.wanted().zone();
        int slot = placement.slot();
        BlockShape shape = placement.wanted().shape();
        Material pad = pads.get(placement.wanted().pad());
        int padX = layout.padX(plot, slot);
        int padZ = layout.padZ(plot, zone, slot);
        for (int z = 0; z < PlotLayout.PAD; z++) {
            for (int x = 0; x < PlotLayout.PAD; x++) ops.add(set(padX + x, layout.baseY() - 1, padZ + z, pad));
        }
        Material[] materials = shape.blocks().stream().map(Material::matchMaterial).toArray(Material[]::new);
        int x0 = layout.modelX(plot, slot, shape.sizeX());
        int z0 = layout.modelZ(plot, zone, slot, shape.sizeZ());
        for (int i = 0; i < shape.cellCount(); i++) {
            int cell = shape.cell(i);
            ops.add(set(x0 + BlockShape.x(cell), layout.baseY() + BlockShape.y(cell), z0 + BlockShape.z(cell), materials[BlockShape.color(cell)]));
        }
        ops.add(sign(layout.signX(plot, slot), layout.baseY(), layout.signZ(plot, zone, slot), placement.wanted().sign()));
        return ops;
    }

    /** 자리 입구의 이름 팻말. */
    public List<Op> entrance(int plot, String playerName) {
        return List.of(sign(layout.entranceX(plot), layout.baseY(), layout.entranceZ(plot), List.of("KRIDE", playerName, "블록 자리")));
    }

    private static Op set(int x, int y, int z, Material material) {
        return world -> {
            Block block = world.getBlockAt(x, y, z);
            if (block.getType() == material) return false;
            // 둘레 블록을 건드리지 않게 물리 계산 없이 놓는다.
            block.setType(material, false);
            return true;
        };
    }

    /** 남쪽(입구 쪽)을 보는 팻말. 글자를 고칠 수 없게 밀랍 칠을 해 둔다. */
    private static Op sign(int x, int y, int z, List<String> lines) {
        return world -> {
            Block block = world.getBlockAt(x, y, z);
            block.setType(Material.OAK_SIGN, false);
            BlockData data = block.getBlockData();
            if (data instanceof Rotatable rotatable) {
                rotatable.setRotation(BlockFace.SOUTH);
                block.setBlockData(rotatable, false);
            }
            if (block.getState() instanceof Sign state) {
                SignSide front = state.getSide(Side.FRONT);
                for (int i = 0; i < 4; i++) front.line(i, Component.text(i < lines.size() ? lines.get(i) : ""));
                try {
                    state.setWaxed(true);
                } catch (RuntimeException unsupported) {
                    // 밀랍 칠을 못 하는 서버에서는 넘어간다. 팻말 고치기는 KrideListener 가 따로 막는다.
                }
                state.update(true, false);
            }
            return true;
        };
    }
}
