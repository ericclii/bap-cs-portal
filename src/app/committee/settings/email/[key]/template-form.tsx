"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { EmailEditor } from "@/components/email-editor";
import { Button, Notice } from "@/components/ui";
import { api, errorMessage } from "@/lib/api-client";
import type { Template, TemplateKey, Vars } from "@/lib/email-format";

export function TemplateForm({
  templateKey,
  initial,
  defaults,
  signature,
  vars,
}: {
  templateKey: TemplateKey;
  initial: Template & { edited: boolean };
  defaults: Template;
  signature: string;
  vars: Vars;
}) {
  const router = useRouter();
  const [subject, setSubject] = useState(initial.subject);
  const [body, setBody] = useState(initial.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const dirty = subject !== initial.subject || body !== initial.body;
  const isDefault = subject === defaults.subject && body === defaults.body;

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(done);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {error && <Notice tone="crimson">{error}</Notice>}
      {notice && <Notice tone="green">{notice}</Notice>}
      <p className="text-footnote text-secondary">The preview uses a sample event. Placeholders fill in with each real event&apos;s details.</p>
      <EmailEditor
        idPrefix={templateKey}
        subject={subject}
        body={body}
        onSubject={setSubject}
        onBody={setBody}
        vars={vars}
        signature={signature}
        bodyOnly={templateKey === "signature"}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={busy || !dirty} onClick={() => run(() => api(`/committee/email-templates/${templateKey}`, { method: "PUT", body: { subject, body } }), "Saved. New emails use this version.")}>
          {busy ? "Saving…" : "Save"}
        </Button>
        {dirty && (
          <Button variant="plain" disabled={busy} onClick={() => { setSubject(initial.subject); setBody(initial.body); }}>
            Discard changes
          </Button>
        )}
        {(initial.edited || !isDefault) && (
          <ConfirmButton
            disabled={busy}
            confirmLabel="Reset to default"
            onConfirm={() =>
              run(async () => {
                await api(`/committee/email-templates/${templateKey}`, { method: "DELETE" });
                setSubject(defaults.subject);
                setBody(defaults.body);
              }, "Back to the default.")
            }
          >
            Reset to default
          </ConfirmButton>
        )}
      </div>
    </div>
  );
}
