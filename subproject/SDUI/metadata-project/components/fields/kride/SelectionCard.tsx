'use client';
import { useContext } from "react";
import { useAnimate } from "framer-motion";
import { AuthContext } from "@/context/AuthContext";
import { saveSelectedArtist } from "@/lib/kride/saveSelectedArtist";
import { useKrideReducedMotion } from "@/components/motion/KrideMotion";
import CardImage from "./atoms/CardImage";
import CardLabel from "./atoms/CardLabel";
import CheckIndicator from "./atoms/CheckIndicator";

interface ContentItem { id: number; name: string; imageUrl: string; }

export default function SelectionCard({ id, meta, data, onChange, onAction, formData }: any) {
  const cssClass: string = meta?.cssClass || meta?.css_class || "";
  const mode = cssClass.includes("circle") ? "circle"
             : cssClass.includes("chip")   ? "chip"
             : "square";
  const isArtist = mode === "circle";

  const selectedArtists: ContentItem[] = formData?.selectedArtists ?? [];
  const selectedRegions: ContentItem[] = formData?.selectedRegions ?? [];
  const selected = isArtist
    ? selectedArtists.some((a) => a.id === data?.id)
    : selectedRegions.some((r) => r.id === data?.id);

  // 아티스트 최대 5개, 지역 최대 2개
  // 코스 서버는 지역 한 곳만 받는다 (src/api/public_itinerary.py unsupported_conditions).
  const maxReached = isArtist ? selectedArtists.length >= 5 : selectedRegions.length >= 1;
  const disabled = maxReached && !selected;

  const reduced = useKrideReducedMotion();
  const auth = useContext(AuthContext);
  const loggedIn = Boolean(auth?.isLoggedIn && !auth.isLoading);
  const [scope, animate] = useAnimate<HTMLDivElement>();

  const handleClick = () => {
    if (disabled) {
      // 한도(5명·2곳)를 넘기려 하면 카드가 좌우로 살짝 흔들린다.
      if (!reduced && scope.current) animate(scope.current, { x: [0, -6, 6, -4, 4, 0] }, { duration: 0.3 });
      const msg = isArtist ? "5개 이상은 클릭이 어렵습니다" : "지역은 두 곳까지 가능합니다";
      window.dispatchEvent(new CustomEvent('kride-warning', { detail: { msg } }));
      return;
    }
    const list = isArtist ? selectedArtists : selectedRegions;
    const key = isArtist ? "selectedArtists" : "selectedRegions";
    const exists = list.some((x) => x.id === data?.id);
    const updated = exists ? list.filter((x) => x.id !== data.id) : [...list, data];
    onChange?.(key, updated);
    onAction?.(meta, data);
    // 로그인한 사용자가 아티스트를 새로 고르면 '저장한 아티스트'에도 담는다.
    // 선택을 해제해도 저장 목록에서는 지우지 않는다(원래 저장해 둔 아티스트일 수 있어서).
    if (isArtist && !exists && loggedIn) {
      const name = data?.name ?? "아티스트";
      void saveSelectedArtist(data?.artistId ?? data?.id).then((saved) => {
        if (saved) window.dispatchEvent(new CustomEvent('kride-warning', { detail: { msg: `${name}을(를) 내 아티스트에 저장했어요` } }));
      });
    }
  };

  // chip 모드: TED 스타일 텍스트 태그 (INTRO3 지역 선택)
  if (mode === "chip") {
    return (
      <div
        ref={scope}
        className={`cursor-pointer w-full flex items-center justify-center px-3 py-2.5 rounded-full border-2 text-sm font-medium transition-[color,background-color,border-color,opacity]
          ${selected
            ? "bg-white text-black border-white"
            : "bg-gray-800 text-gray-200 border-gray-600 hover:border-gray-300 hover:bg-gray-700"}
          ${disabled && !selected ? "opacity-40" : ""}
        `}
        role="button" tabIndex={disabled ? -1 : 0} aria-pressed={selected} aria-disabled={disabled}
      onKeyDown={(event)=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();handleClick();}}}
      onClick={handleClick}
      >
        {data?.name ?? ""}
      </div>
    );
  }

  return (
    <div
      ref={scope}
      className={`selection-card relative flex flex-col items-center gap-1 cursor-pointer transition-opacity ${
        disabled ? "opacity-40 cursor-not-allowed" : ""
      }`}
      role="button" tabIndex={disabled ? -1 : 0} aria-pressed={selected} aria-disabled={disabled}
      onKeyDown={(event)=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();handleClick();}}}
      onClick={handleClick}
    >
      <div className={`relative w-24 h-24 ${mode === "circle" ? "rounded-full" : "rounded-lg"} overflow-hidden`}>
        <CardImage id={id} meta={{ ...meta, cssClass: mode }} data={data} />
        <CheckIndicator id={id} meta={meta} data={data} selected={selected} />
      </div>
      <CardLabel id={id} meta={meta} data={data} />
    </div>
  );
}
