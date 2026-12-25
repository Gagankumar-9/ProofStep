import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StudioShell } from "@/components/studio/StudioShell";
import { getProblemBySlug } from "@/lib/data/problems";

interface StudioPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: StudioPageProps): Promise<Metadata> {
  const { slug } = await params;
  const curated = getProblemBySlug(slug);
  if (curated) {
    return {
      title: curated.title,
      description: curated.pedagogicalGoal,
    };
  }
  if (slug.startsWith("custom-")) {
    return {
      title: "Custom Reasoning Studio",
      description:
        "First-principles algorithmic reasoning studio for custom problem specifications.",
    };
  }
  notFound();
}

export default async function StudioPage({ params }: StudioPageProps) {
  const { slug } = await params;
  const curated = getProblemBySlug(slug);

  if (curated) {
    return <StudioShell slug={slug} curatedProblem={curated} />;
  }

  if (slug.startsWith("custom-")) {
    return <StudioShell slug={slug} />;
  }

  notFound();
}
