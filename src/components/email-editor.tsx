"use client";

import { useRef } from "react";
import { findFillIns, PLACEHOLDERS, renderEmail, type Vars } from "@/lib/email-format";
import { Field, inputClass } from "./ui";

/** The email as recipients will see it. Its colors are the email's own, so the page is always white. */
export function EmailPreview({ subject, html }: { subject?: string; html: string }) {
  return (
    <div className="overflow-hidden rounded-2xl bg-fill">
      {subject !== undefined && (
        <div className="px-4 py-3 text-footnote">
          <span className="text-secondary">Subject </span>
          <span className="font-semibold">{subject || <span className="text-tertiary">No subject</span>}</span>
        </div>
      )}
      {/* Rendered by lib/email-format, which escapes everything it's given. */}
      <div className="max-h-[32rem] overflow-y-auto bg-white px-5 py-4 text-left" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}

const SYNTAX = "**bold**  *italic*  [link text](url)  [[fill in before sending]]";

/**
 * Subject and body editing with a live preview. Placeholder buttons insert at
 * the cursor; `vars` fills them in for the preview.
 */
export function EmailEditor({
  idPrefix,
  subject,
  body,
  onSubject,
  onBody,
  vars,
  signature,
  bodyOnly,
}: {
  idPrefix: string;
  subject: string;
  body: string;
  onSubject: (s: string) => void;
  onBody: (s: string) => void;
  vars: Vars;
  signature: string;
  /** The signature has no subject and isn't followed by itself. */
  bodyOnly?: boolean;
}) {
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const rendered = renderEmail({ subject, body }, bodyOnly ? "" : signature, vars);
  const fills = findFillIns(subject, body);

  function insert(token: string) {
    const el = bodyRef.current;
    if (!el) return onBody(body + token);
    const { selectionStart: a, selectionEnd: b } = el;
    onBody(body.slice(0, a) + token + body.slice(b));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + token.length, a + token.length);
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="min-w-0 space-y-4">
        {!bodyOnly && (
          <Field label="Subject" htmlFor={`${idPrefix}-subject`}>
            <input id={`${idPrefix}-subject`} className={inputClass} value={subject} maxLength={300} onChange={(e) => onSubject(e.target.value)} />
          </Field>
        )}
        <Field label={bodyOnly ? "Signature" : "Email"} htmlFor={`${idPrefix}-body`} hint={<span className="font-mono">{SYNTAX}</span>}>
          <textarea
            ref={bodyRef}
            id={`${idPrefix}-body`}
            className={`${inputClass} min-h-80 resize-y font-mono text-footnote leading-relaxed`}
            value={body}
            maxLength={20_000}
            spellCheck
            onChange={(e) => onBody(e.target.value)}
          />
        </Field>
        <div className="space-y-2">
          <p className="text-footnote font-medium">Insert</p>
          <div className="flex flex-wrap gap-1.5">
            {PLACEHOLDERS.map((p) => (
              <button
                key={p.key}
                type="button"
                title={p.about}
                onClick={() => insert(`{{${p.key}}}`)}
                className="rounded-full bg-fill px-2.5 py-1 font-mono text-caption text-secondary transition-colors hover:bg-fill-strong hover:text-text"
              >
                {p.key}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="min-w-0 space-y-2">
        <p className="text-footnote font-medium">Preview</p>
        <EmailPreview subject={bodyOnly ? undefined : rendered.subject} html={bodyOnly ? rendered.html.replace(/color:#202124/, "color:#80868b") : rendered.html} />
        {fills.length > 0 && (
          <p className="text-footnote text-amber">
            Replace {fills.map((f) => `[[${f}]]`).join(", ")} before sending.
          </p>
        )}
      </div>
    </div>
  );
}
