import { detailPage } from '@/lib/seo/concertPages';

export const dynamic = 'force-dynamic';
const { generateMetadata, Page } = detailPage('ko');
export { generateMetadata };
export default Page;
