import { requireUser } from '@/auth/session';
import { Page } from '@/components/page';
import { HomeNumbers } from './home-numbers';

export default async function HomePage() {
  const user = await requireUser();
  return (
    <Page title="Home">
      <HomeNumbers actor={user} />
    </Page>
  );
}
