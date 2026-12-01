"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Avatar, Empty, Group, Pill } from "@/components/ui";
import { formatDate } from "@/lib/time";
import { REVIEW_KIND, ReviewBody, type ReviewData } from "./review-card";

type Review = ReviewData & {
  signupId: string;
  event: { id: string; title: string; startsAt: string; endsAt: string; minMinutes: number; radiusMeters: number; points: number };
  signup: {
    netId: string;
    user: { name: string; image: string | null };
    attendance: { checkedInAt: string; checkedOutAt: string | null } | null;
  };
};

/** The event screen, opened at this person: on Award points once the event is over. */
function eventHref(r: Review) {
  const tab = new Date(r.event.endsAt) < new Date() ? "finalize" : "people";
  return `/committee/events/${r.event.id}?tab=${tab}&person=${r.signupId}`;
}

export function ReviewList({ reviews }: { reviews: Review[] }) {
  const router = useRouter();

  if (reviews.length === 0) return <Empty title="Nothing to review" />;

  return (
    <Group>
      {reviews.map((r) => (
        <div key={r.id} className="space-y-2 px-4 py-4">
          <Link href={eventHref(r)} className="hover-tile -mx-2 flex items-center gap-3 rounded-xl px-2 py-1.5">
            <Avatar name={r.signup.user.name} image={r.signup.user.image} />
            <span className="min-w-0 flex-1 space-y-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{r.signup.user.name}</span>
                <span className="text-footnote text-secondary">{r.signup.netId}</span>
                <Pill tone="amber">{REVIEW_KIND[r.kind].label}</Pill>
              </span>
              <span className="block text-footnote text-secondary">
                {r.event.title} · {formatDate(new Date(r.event.startsAt))}
              </span>
            </span>
            <span className="shrink-0 text-footnote font-semibold text-crimson">Open event ›</span>
          </Link>
          <div className="pl-11">
            <ReviewBody review={r} event={r.event} attendance={r.signup.attendance} onResolved={() => router.refresh()} />
          </div>
        </div>
      ))}
    </Group>
  );
}
