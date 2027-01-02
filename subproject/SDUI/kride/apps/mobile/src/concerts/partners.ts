/**
 * 제휴 예약 링크 (2027-01-01 가이드 6단계). 웹과 앱이 같은 파일을 쓴다(tests/lib/concertsSync.test.ts).
 * 이 링크로 예약하면 KRIDE 가 수수료를 받는다. 그래서 줄마다 '광고'라고 적고, 주소가 없는 줄은 그리지 않는다.
 * 제휴에 직접 가입하고 받은 코드와 링크만 넣는다. 누르면 주소에 그대로 보이는 값이라 비밀이 아니다. 후기나 예약한 사람 수는 적지 않는다.
 */
import type { Lang } from './showLang';

/** 크리에이트립 제휴 코드("AFF-"로 시작). affiliate.creatrip.com 에서 승인되면 나온다. 비어 있는 동안 크리에이트립 줄은 보이지 않는다. */
const CREATRIP_CODE = '';
/** 크리에이트립은 어느 주소든 끝에 코드를 붙이면 제휴 링크가 된다(affiliate.creatrip.com/en/link, 2027-01-02 확인). */
export const creatripUrl = (address: string, code = CREATRIP_CODE): string | undefined =>
  /^AFF-\w+$/.test(code) ? `${address}${address.includes('?') ? '&' : '?'}utm_source=${code}` : undefined;

export type Partner = {
  /** 누른 기록에 남는 이름. */
  id: string;
  kind: 'stay' | 'play';
  /** 파는 곳. */
  seller: string;
  /** 공연장이나 장소가 있는 시·도 번호(TourAPI). 비우면 모든 지역에서 보인다. */
  areas?: string[];
  /** 언어마다 적을 말과 주소. 주소가 없는 언어에서는 이 줄이 보이지 않는다. */
  links: Partial<Record<Lang, { name: string; url?: string }>>;
};
export const PARTNERS: Partner[] = [
  {
    // 한국에 온 외국인을 위한 곳이라 한국어 줄은 없다. 숙소는 크리에이트립이 수수료를 주지 않는다.
    id: 'creatrip-kpop',
    kind: 'play',
    seller: 'Creatrip',
    links: {
      en: { name: 'K-pop dance classes, light stick and phone rental', url: creatripUrl('https://creatrip.com/en/spot/list?category=900') },
      ja: { name: 'K-POPダンス体験、ペンライトやスマホのレンタル', url: creatripUrl('https://creatrip.com/ja/spot/list?category=900') },
      'zh-Hant': { name: 'K-POP舞蹈課、手機租借等體驗', url: creatripUrl('https://creatrip.com/zh-TW/spot/list?category=900') },
    },
  },
];

export type PartnerRow = Pick<Partner, 'id' | 'kind' | 'seller'> & { name: string; url: string };
/** 이 언어와 이 지역에서 보여 줄 줄. 하나도 없으면 칸을 통째로 그리지 않는다. */
export const partnerRows = (lang: Lang, areaCode?: string, partners = PARTNERS): PartnerRow[] =>
  partners.flatMap(({ id, kind, seller, areas, links }) => {
    const link = links[lang];
    return link?.url && (!areas || (areaCode !== undefined && areas.includes(areaCode))) ? [{ id, kind, seller, name: link.name, url: link.url }] : [];
  });

export const PARTNER_TEXT: Record<Lang, { title: string; note: string; ad: string; stay: string; play: string }> = {
  ko: { title: '공연 앞뒤로 할 것', note: '‘광고’라고 적힌 링크로 예약하면 KRIDE가 수수료를 받아요.', ad: '광고', stay: '숙소', play: '체험' },
  en: { title: 'Before and after the show', note: 'KRIDE earns a commission when you book through a link marked “Ad”.', ad: 'Ad', stay: 'Stay', play: 'Experience' },
  ja: { title: '公演の前後に', note: '「広告」と書かれたリンクから予約すると、KRIDEが手数料を受け取ります。', ad: '広告', stay: '宿泊', play: '体験' },
  'zh-Hant': { title: '演出前後的安排', note: '透過標示「廣告」的連結預訂時，KRIDE會收取佣金。', ad: '廣告', stay: '住宿', play: '體驗' },
};
