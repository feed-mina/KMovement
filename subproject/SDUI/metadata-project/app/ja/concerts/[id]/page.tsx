import { detailPage } from '@/lib/seo/concertPages';

export const dynamic = 'force-dynamic';
const { generateMetadata, Page } = detailPage('ja');
export { generateMetadata };
export default Page;
