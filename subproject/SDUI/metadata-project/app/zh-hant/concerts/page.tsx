import { listPage } from '@/lib/seo/concertPages';

// 오늘이 언제인지에 따라 목록이 바뀌므로 요청마다 그린다. 공연 자료는 10분 동안 다시 읽지 않는다.
export const dynamic = 'force-dynamic';
const { metadata, Page } = listPage('zh-Hant');
export { metadata };
export default Page;
