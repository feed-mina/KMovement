'use client';

interface Props {
  id: string;
  meta: any;
  data: any;
  index?: number;
  onSelect?: () => void;
}

function buildExternalUrls(data: any) {
  const lat = data?.lat ?? data?.latitude;
  const lng = data?.lng ?? data?.lon ?? data?.longitude;
  const name = data?.name || data?.placeName || data?.place_name || 'place';
  if (!lat || !lng) return null;
  const encoded = encodeURIComponent(name);
  return {
    kakao: `https://map.kakao.com/link/map/${encoded},${lat},${lng}`,
    google: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
  };
}

export default function RouteNode({ data, index = 0, onSelect }: Props) {
  const name = data?.name || data?.placeName || data?.place_name || "";
  const desc = data?.description || data?.address || "";
  const reason = data?.reason || data?.tip || "";
  // 규칙으로 정한 이유(자료 근거)와 AI가 쓴 설명을 구분해서 보여 준다.
  const selectionReason = typeof data?.selectionReason === 'string' ? data.selectionReason : '';
  const aiReason = typeof data?.aiReason === 'string' ? data.aiReason : '';
  const urls = buildExternalUrls(data);
  const evidenceUrl = data?.artistEvidence?.[0]?.sourceUrl ?? data?.sourceUrl;
  // 공공데이터 영업시간만 있는 장소: 방문 전에 직접 확인해야 하고, 요금은 아직 모른다.
  const unverified = data?.visitStatus === 'unverified';
  const cost = data?.visitCostKrw;
  const costText = typeof cost === 'number' && Number.isFinite(cost) ? `${cost.toLocaleString()}원` : '확인 필요';

  return (
    <div className="route-node flex w-full items-start gap-3 py-2">
      <button
        type="button"
        className="flex flex-1 items-start gap-3 text-left min-w-0"
        onClick={onSelect}
      >
        <div className="relative flex-shrink-0 w-6 h-8 flex items-center justify-center">
          <svg className="absolute w-full h-full text-red-600 drop-shadow-md" fill="currentColor" viewBox="0 0 24 24">
            <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/>
          </svg>
          <span className="relative text-white font-bold" style={{ fontSize: "10px", marginTop: "-6px" }}>
            {index + 1}
          </span>
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-white text-sm font-medium truncate">{name}</p>
          {/*
            좌표를 못 찾은 장소는 지도에 찍히지 않는다. 지도 위 배너로 개수만 알리면
            어느 장소가 문제인지 알 수 없어, 주소 옆에 바로 붙여 준다.
          */}
          <p className="flex items-center gap-1.5 min-w-0">
            {desc && <span className="text-gray-400 text-xs truncate">{desc}</span>}
            {!urls && (
              <span className="route-node__unresolved flex-shrink-0 text-[11px] text-amber-300/90">
                위치가 정확하지 않아요
              </span>
            )}
          </p>
          {unverified && (
            <span className="route-node__unverified inline-block mt-0.5 rounded px-1.5 py-0.5 text-[11px] text-amber-200 bg-amber-500/20">
              영업시간·방문비 확인 필요
            </span>
          )}
          {data?.visitTime && <p className="text-gray-300 text-xs">방문 {data.visitTime} · 1인 방문비 {costText}</p>}
          {selectionReason
            ? <p className="route-node__why text-yellow-400/80 text-[11px] mt-0.5">선정 이유 · {selectionReason}</p>
            : reason && <p className="text-yellow-400/80 text-[11px] mt-0.5 truncate">{reason}</p>}
          {aiReason && <p className="route-node__ai-why text-sky-300/90 text-[11px] mt-0.5">AI 설명 · {aiReason}</p>}
        </div>
      </button>
      {typeof evidenceUrl==='string'&&/^https?:\/\//.test(evidenceUrl)&&<a href={evidenceUrl} target="_blank" rel="noopener noreferrer" className="route-node__link" aria-label={`${name} 출처 확인`}>출처</a>}
      {urls && (
        <div className="flex-shrink-0 flex gap-1 items-center pt-0.5">
          <a
            href={urls.kakao}
            target="_blank"
            rel="noreferrer"
            className="route-node__link"
            title="카카오맵에서 보기"
            onClick={(e) => e.stopPropagation()}
          >
            K
          </a>
          <a
            href={urls.google}
            target="_blank"
            rel="noreferrer"
            className="route-node__link"
            title="구글 지도에서 보기"
            onClick={(e) => e.stopPropagation()}
          >
            G
          </a>
        </div>
      )}
    </div>
  );
}
