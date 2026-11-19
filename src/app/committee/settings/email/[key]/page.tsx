import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink, PageTitle } from "@/components/ui";
import { DEFAULT_TEMPLATES, TEMPLATE_INFO } from "@/lib/email-format";
import { loadTemplates } from "@/server/email";
import { requireCommitteePage } from "@/server/session";
import { isTemplateKey, sampleVars } from "@/server/services/emails";
import { TemplateForm } from "./template-form";

export const metadata: Metadata = { title: "Email template" };

export default async function EmailTemplatePage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  await requireCommitteePage(`/committee/settings/email/${key}`);
  if (!isTemplateKey(key)) notFound();
  const templates = await loadTemplates();
  return (
    <div className="space-y-6">
      <BackLink href="/committee/settings">Manage</BackLink>
      <PageTitle title={`${TEMPLATE_INFO[key].name} email`} subtitle={TEMPLATE_INFO[key].when} />
      <TemplateForm
        templateKey={key}
        initial={templates[key]}
        defaults={DEFAULT_TEMPLATES[key]}
        signature={templates.signature.body}
        vars={sampleVars()}
      />
    </div>
  );
}
