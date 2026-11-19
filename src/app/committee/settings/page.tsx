import type { Metadata } from "next";
import { Group, PageTitle, Pill, Row } from "@/components/ui";
import { TEMPLATE_INFO, TEMPLATE_KEYS } from "@/lib/email-format";
import { COMMITTEE_ADDRESS, emailConfigured, loadTemplates } from "@/server/email";
import { requireCommitteePage } from "@/server/session";
import { listCommittee } from "@/server/services/committee";
import { listTerms } from "@/server/services/terms";
import { CommitteeManager } from "./committee-manager";
import { TermsManager } from "./terms-manager";

export const metadata: Metadata = { title: "Manage" };

export default async function SettingsPage() {
  const user = await requireCommitteePage("/committee/settings");
  const [terms, committee, templates] = await Promise.all([listTerms(), listCommittee(), loadTemplates()]);
  const isChair = user.role === "CHAIR";
  return (
    <div className="max-w-3xl space-y-10">
      <PageTitle title="Manage" />
      <TermsManager terms={JSON.parse(JSON.stringify(terms))} isChair={isChair} />
      <CommitteeManager members={committee.members} bootstrapChairs={committee.bootstrapChairs} isChair={isChair} myNetId={user.netId} />
      <section className="space-y-3">
        <h2 className="text-headline font-semibold">Email</h2>
        <p className="text-footnote text-secondary">
          {emailConfigured
            ? `Everything is sent from ${COMMITTEE_ADDRESS}.`
            : `Email isn't connected yet, so emails are saved but not sent. Once the Gmail app password is added, everything goes out from ${COMMITTEE_ADDRESS}.`}
        </p>
        <Group>
          {TEMPLATE_KEYS.map((key) => (
            <Row
              key={key}
              href={`/committee/settings/email/${key}`}
              title={TEMPLATE_INFO[key].name}
              subtitle={TEMPLATE_INFO[key].when}
              trailing={templates[key].edited ? <Pill tone="blue">Edited</Pill> : null}
              chevron
            />
          ))}
        </Group>
        <p className="text-footnote text-secondary">To email an event&apos;s volunteers yourself, open the event and use the Email tab.</p>
      </section>
    </div>
  );
}
