import { notFound } from "next/navigation";
import { portalId } from "@/lib/portals";
import { readData } from "@/lib/store";
import { publicShowcase } from "@/lib/public-showcase";
import { DemoPortal } from "./portal";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ portal: string }> }) {
  const parsed = portalId.safeParse((await params).portal);
  if (!parsed.success) notFound();
  const showcase = publicShowcase();
  const initialVariant = showcase ? "original" : (await readData()).variants[parsed.data];
  return <DemoPortal portal={parsed.data} initialVariant={initialVariant} showcase={showcase} />;
}
