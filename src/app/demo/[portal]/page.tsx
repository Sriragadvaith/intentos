import { notFound } from "next/navigation";
import { portalId } from "@/lib/portals";
import { readData } from "@/lib/store";
import { DemoPortal } from "./portal";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ portal: string }> }) {
  const parsed = portalId.safeParse((await params).portal);
  if (!parsed.success) notFound();
  const data = await readData();
  return <DemoPortal portal={parsed.data} initialVariant={data.variants[parsed.data]} />;
}
