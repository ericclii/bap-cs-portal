import { selectionInput } from "@/lib/contracts";
import { json, readJson, route } from "@/server/http";
import { requireCommittee } from "@/server/session";
import { publishSelection } from "@/server/services/signups";

type P = { eventId: string };

/** Saves who's going and the waitlist order, and emails anyone affected. */
export const POST = route<P>(async (req, { params }) => {
  await requireCommittee(req);
  const { selected, waitlist } = await readJson(req, selectionInput);
  return json(await publishSelection((await params).eventId, selected, waitlist));
});
