import { adjustmentUpdateInput } from "@/lib/contracts";
import { json, readJson, route } from "@/server/http";
import { requireCommittee } from "@/server/session";
import { deleteAdjustment, updateAdjustment } from "@/server/services/points";

type P = { adjustmentId: string };

export const PATCH = route<P>(async (req, { params }) => {
  await requireCommittee(req);
  const { points } = await readJson(req, adjustmentUpdateInput);
  await updateAdjustment((await params).adjustmentId, points);
  return json({ ok: true });
});

export const DELETE = route<P>(async (req, { params }) => {
  await requireCommittee(req);
  await deleteAdjustment((await params).adjustmentId);
  return json({ ok: true });
});
