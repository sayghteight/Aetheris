import { LandingPage } from '@/components/landing-page'
import { cms } from '@/lib/cms'

export default async function Page() {
  const releases = await cms.getEntries('roadmap')
  const roadmap = releases
    .filter((release) => release.data.published)
    .sort((a, b) => a.data.order - b.data.order)
    .map((release) => ({ ...release.data, slug: release.slug }))

  return <LandingPage roadmap={roadmap} />
}
