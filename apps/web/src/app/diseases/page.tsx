import { DiseaseSearch } from '@/components/DiseaseSearch';
import { SponsorSlot } from '@/components/SponsorSlot';

export default function DiseasesPage() {
  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <header className="mb-6">
        <h1 className="h-page">Find medicines by disease</h1>
        <p className="mt-1 text-sm text-slate-500">
          Choose a condition to see its ingredients, every brand, and further reading.
        </p>
      </header>
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <DiseaseSearch limit={30} />
        <div><SponsorSlot placement="home" /></div>
      </div>
    </div>
  );
}
