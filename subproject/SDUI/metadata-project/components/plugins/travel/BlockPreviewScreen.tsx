'use client';

import type { ScreenControllerProps } from '@/components/screens/types';
import BlockViewer from '@/components/blocks/BlockViewer';
import { SAMPLE_GATE } from '@/lib/blocks/sampleBlocks';

/** 블록 기념품 미리보기 (새 화면 /view/BLOCK_PREVIEW). 손으로 만든 첫 블록 한 개를 돌려 본다. */
export default function BlockPreviewScreen(_props: ScreenControllerProps) {
    const model = SAMPLE_GATE;
    const [width, height, depth] = model.size;
    return (
        <div className="page-wrap block-preview">
            <header className="trip-live__head">
                <div>
                    <span className="trip-live__eyebrow">블록 기념품 · 미리보기</span>
                    <h1>{model.name}</h1>
                    <p>성지에 가면 받게 될 블록 기념품의 첫 모습이에요.</p>
                </div>
            </header>
            <BlockViewer model={model} />
            <dl className="block-preview__facts">
                <div><dt>칸 수</dt><dd>{model.voxels.length.toLocaleString('ko-KR')}칸</dd></div>
                <div><dt>크기</dt><dd>가로 {width} · 높이 {height} · 깊이 {depth}칸</dd></div>
                <div><dt>색</dt><dd>{model.palette.length}가지</dd></div>
            </dl>
            <p className="trip-live__note">아직 받기 · 모으기 기능은 없어요. 도감은 다음 단계에서 붙습니다.</p>
        </div>
    );
}
