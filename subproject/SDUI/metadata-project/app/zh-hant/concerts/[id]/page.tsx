import { detailPage } from '@/lib/seo/concertPages';

export const dynamic = 'force-dynamic';
const { generateMetadata, Page } = detailPage('zh-Hant');
export { generateMetadata };
export default Page;
