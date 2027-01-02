import { artistPage } from '@/lib/seo/concertPages';

export const dynamic = 'force-dynamic';
const { generateMetadata, Page } = artistPage('zh-Hant');
export { generateMetadata };
export default Page;
