import type { Metadata } from "next";
import { utcToNyLocal } from "@/lib/time";
import { orNotFound } from "@/server/page-guard";
import { committeePhase, getEventForCommittee } from "@/server/services/events";
import { eventPeople } from "@/server/services/signups";
import { EventConsole } from "./event-console";

export const metadata: Metadata = { title: "Event" };

export default async function CommitteeEventPage({
  params,
  searchParams,
}: {
  params: Promise<{ eventId: string }>;
  searchParams: Promise<{ tab?: string; person?: string }>;
}) {
  const { eventId } = await params;
  const { tab, person } = await searchParams;
  const event = await orNotFound(getEventForCommittee(eventId));
  const people = await eventPeople(eventId);
  const phase = committeePhase(event, people.filter((p) => p.status === "APPLIED").length);
  const defaultTab = phase === "needs_finalize" ? "finalize" : "people";

  return (
    <EventConsole
      focusId={person ?? null}
      event={JSON.parse(JSON.stringify({ ...event, phase, startsAtLocal: utcToNyLocal(event.startsAt) }))}
      initialPeople={JSON.parse(JSON.stringify(people))}
      initialTab={(["people", "finalize", "email"].includes(tab ?? "") ? tab : defaultTab) as "people" | "finalize" | "email"}
    />
  );
}
