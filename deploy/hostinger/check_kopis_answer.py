"""KOPIS 공연목록 답이 쓸 수 있는 답인지 본다. 'KOPIS 열쇠 넣기' 워크플로가 부른다.

열쇠나 주소는 받지도 찍지도 않는다. KOPIS 는 열쇠가 틀려도 200 으로 답하고 안에 오류 번호를 적는다.
"""
import sys
import xml.etree.ElementTree as ET

REASONS = {
    "01": "물어본 값이 잘못됐어요.",
    "02": "등록되지 않은 열쇠예요. KOPIS 누리집의 오픈 API 화면에 보이는 서비스 키를 그대로 넣었는지 봐 주세요.",
    "03": "KOPIS 쪽 자료 오류예요. 잠시 뒤에 다시 눌러 주세요.",
}


def verdict(raw):
    """(통과했는지, 사람이 읽을 말)"""
    try:
        root = ET.fromstring(raw)
    except ET.ParseError:
        return False, f"KOPIS 답을 읽지 못했어요 ({len(raw)}바이트). 막혔거나 점검 중일 수 있어요."
    code = (root.findtext(".//returncode") or "").strip()
    if code and code not in ("00", "04"):
        number = "".join(ch for ch in code if ch.isalnum())[:4]
        return False, f"KOPIS 오류 {number}: {REASONS.get(number, '알 수 없는 오류예요.')}"
    if root.tag != "dbs":
        return False, "KOPIS 답의 모양이 달라요."
    shows = [row for row in root.findall("db") if row.findtext("mt20id")]
    if not shows:
        return False, "앞으로 31일 동안의 공연이 하나도 오지 않았어요. 잠시 뒤에 다시 눌러 주세요."
    return True, f"KOPIS 열쇠 확인 통과 (맛보기 공연 {len(shows)}건)"


def main():
    with open(sys.argv[1], "rb") as answer:
        passed, message = verdict(answer.read())
    print(message if passed else f"::error::{message}")
    raise SystemExit(0 if passed else 1)


if __name__ == "__main__":
    main()
