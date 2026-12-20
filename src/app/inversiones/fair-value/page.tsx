import { FairValueView } from "@/components/investments/fair-value-view";

interface FairValuePageProps {
  searchParams?: Promise<{ ticker?: string }>;
}

export default async function InversionesFairValuePage({
  searchParams,
}: FairValuePageProps) {
  const resolved = (await searchParams) ?? {};
  const initialTicker = resolved.ticker?.trim().toUpperCase() || undefined;
  return <FairValueView initialTicker={initialTicker} />;
}
