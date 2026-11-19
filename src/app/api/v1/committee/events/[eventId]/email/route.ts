import { eventEmailInput } from "@/lib/contracts";
import { json, readJson, route } from "@/server/http";
import { requireCommittee } from "@/server/session";
import { emailComposer, sendEventEmail } from "@/server/services/emails";

type P = { eventId: string };

export const GET = route<P>(async (req, { params }) => {
  await requireCommittee(req);
  return json(await emailComposer((await params).eventId));
});

export const POST = route<P>(async (req, { params }) => {
  await requireCommittee(req);
  return json(await sendEventEmail((await params).eventId, await readJson(req, eventEmailInput)));
});
