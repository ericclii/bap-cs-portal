import { emailTemplateInput } from "@/lib/contracts";
import { json, notFound, readJson, route } from "@/server/http";
import { requireCommittee } from "@/server/session";
import { isTemplateKey, resetTemplate, saveTemplate } from "@/server/services/emails";

type P = { key: string };

export const PUT = route<P>(async (req, { params }) => {
  const user = await requireCommittee(req);
  const { key } = await params;
  if (!isTemplateKey(key)) throw notFound("No such template");
  const { subject, body } = await readJson(req, emailTemplateInput);
  await saveTemplate(key, subject, body, user.netId);
  return json({ ok: true });
});

export const DELETE = route<P>(async (req, { params }) => {
  await requireCommittee(req);
  const { key } = await params;
  if (!isTemplateKey(key)) throw notFound("No such template");
  await resetTemplate(key);
  return json({ ok: true });
});
