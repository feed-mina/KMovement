import { frontProjection, type BlockModel } from '@/lib/blocks/blockModel';

interface Props {
    model: BlockModel;
    /** 꾸밈으로만 쓸 때 true. 화면 읽기 도구가 건너뛴다. */
    decorative?: boolean;
}

/** 블록을 앞에서 본 납작한 그림. 3D 없이도 어떤 블록인지 알아볼 수 있게 한다. */
export default function BlockFlatPreview({ model, decorative = false }: Props) {
    const rows = frontProjection(model);
    return (
        <div
            className="block-flat"
            style={{ gridTemplateColumns: `repeat(${model.size[0]}, 1fr)`, aspectRatio: `${model.size[0]} / ${model.size[1]}` }}
            {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': `${model.name} 블록 앞모습` })}
        >
            {rows.flatMap((row, y) => row.map((color, x) => (
                <span key={`${x}-${y}`} className="block-flat__cell" style={color ? { background: color } : undefined} />
            )))}
        </div>
    );
}
