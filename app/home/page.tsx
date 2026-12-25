import { requirePageUser, getCoupleCode, getPartner } from "@/lib/auth";
import { Avatar } from "@/components/ui/Avatar";
import { Button, ButtonLink, buttonClass } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { Icon, IconWell } from "@/components/ui/Icon";
import { IconLink } from "@/components/ui/IconButton";
import { Note } from "@/components/ui/Note";
import { WebHeader } from "@/components/ui/WebHeader";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { LimitTrigger } from "@/components/session/SessionLimit";
import { InviteCard } from "@/components/session/InviteCard";
import { isOnline } from "@/lib/presence";
import { findOpenSession, savedSessions, sessionLimitReached } from "@/lib/session/store";
import { assistantResting } from "@/lib/llm/provider";
import { restingText } from "@/components/session/resting";
import { topicTitle } from "@/components/session/topics";
import { buildView } from "@/lib/session/views";
import HomePoller from "./HomePoller";
import { homeKey } from "@/components/session/homeKey";
import Link from "next/link";

export const dynamic = "force-dynamic";

// Home (spec §5.3, §6.2, §7.1; Figma M03/W03, and M06/W06 when the partner
// is waiting), "Saved by both of you" (M9), and "The assistant is resting" (§9.3.5).

function greeting(): string {
  // Users are in Bangladesh; the server may run in UTC.
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Dhaka" }).format(new Date()),
  );
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  return "Good evening";
}

export default async function HomePage() {
  const user = await requirePageUser();
  const [coupleCode, partner, open, resting, saved, limitReached] = await Promise.all([
    getCoupleCode(user.coupleId),
    getPartner(user),
    findOpenSession(user.coupleId),
    assistantResting(),
    savedSessions(user.coupleId, user._id),
    sessionLimitReached(user.coupleId),
  ]);
  const view = open ? await buildView(open, user._id) : null;
  const partnerOnline = view ? view.partner.presence !== "offline" : partner ? await isOnline(partner.id) : false;
  const name = user.displayLabel ?? user.username;
  const hello = greeting();
  // The partner is waiting and this user hasn't joined: show the invite (M06).
  const invited = view?.state === "waiting" && !view.me.joined;

  const partnerCard = partner && (
    <Card className="p-4">
      <div className="flex items-center gap-3">
        <Avatar who={partner.role} label={partner.label} />
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="truncate text-body font-medium text-ink">{partner.label}</p>
          <p className="flex items-center gap-1.5 text-small">
            <Icon name={partnerOnline ? "dot-8-ok" : "dot-8-neutral"} />
            <span className={partnerOnline ? "text-ok" : "text-ink-3"}>
              {partnerOnline ? "Online now" : "Not online right now"}
            </span>
          </p>
        </div>
        <Chip tone="Neutral" dot={false}>Couple {coupleCode}</Chip>
      </div>
    </Card>
  );

  const header = (
    <>
      <HomePoller stateKey={homeKey(view, partnerOnline)} />
      <WebHeader nav={!invited}>
        <Chip tone={user.role}>{user.displayLabel ? `${name} · ${user.username}` : user.username}</Chip>
      </WebHeader>

      {/* Mobile top bar (M03) */}
      <div className="mx-auto flex w-full max-w-[480px] items-center gap-3 px-4 pt-4 pb-2 lg:hidden">
        <div className="min-w-0 flex-1">
          <p className="text-small text-ink-2">{hello}</p>
          <h1 className="truncate text-title text-ink">Hi, {name}</h1>
        </div>
        <ThemeToggle />
        {!invited && <IconLink href="/settings" icon="sliders-18-ink2" label="Settings" />}
      </div>
    </>
  );

  if (invited && view) {
    return (
      <>
        {header}
        <main className="mx-auto flex w-full max-w-[480px] flex-col p-4 lg:max-w-[560px] lg:px-0 lg:py-10">
          <InviteCard view={view} />
        </main>
      </>
    );
  }

  const startLabel = !view
    ? "Start a session"
    : view.state === "waiting" && view.startedByMe
      ? "Back to the waiting room"
      : view.state === "wrap_up"
        ? "Back to the wrap-up"
        : "Join the open session";
  // §9.3.5: no new session while both models' daily budgets are spent; an open one stays reachable.
  // §7.1: all sessions used: the start buttons open a pop-up instead.
  const limited = !view && limitReached;
  const blocked = !view && !limited && resting;
  const rest = resting && restingText(resting);
  const smallCard = "flex flex-1 flex-col gap-2.5 rounded-2xl border border-border bg-surface p-4";
  const dhakaDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Dhaka" });

  return (
    <>
      {header}
      <main className="mx-auto flex w-full max-w-[480px] flex-col gap-4 p-4 lg:max-w-[1280px] lg:flex-row lg:items-start lg:gap-8 lg:px-10 lg:py-10 xl:px-20">
        {/* Left column (web) / top of the page (mobile) */}
        <div className="flex w-full flex-col gap-4 lg:min-w-0 lg:flex-1 lg:gap-5">
          <h1 className="hidden text-display text-ink lg:block">
            {hello}, {name}
          </h1>
          <div className="lg:hidden">{partnerCard}</div>

          <Card className="flex flex-col gap-4 p-5 lg:p-7">
            <div className="flex items-center gap-3">
              <IconWell name="chat-22-ai-ink" size={44} bg="bg-ai-soft" />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <h2 className="text-heading text-ink">Talk something through</h2>
                <p className="text-small text-ink-2">A disagreement or a decision</p>
              </div>
            </div>
            <p className="text-body text-ink-2">
              You each share your side privately first. Nothing is shared until you both confirm
              it&apos;s fair.
            </p>
            {rest && blocked && (
              <Note tone="Info" role="status">
                {rest.en}
                <span lang="bn" className="block">{rest.bn}</span>
              </Note>
            )}
            {limited ? (
              <LimitTrigger className={buttonClass()}>{startLabel}</LimitTrigger>
            ) : blocked ? (
              <Button disabled>{startLabel}</Button>
            ) : (
              <ButtonLink href={view ? `/session/${view.id}` : "/session/new"}>{startLabel}</ButtonLink>
            )}
          </Card>

          <div className="flex gap-3">
            {[
              { topic: "plan", icon: "calendar-18-a-ink", bg: "bg-a-soft", title: "Plan together", text: "Trips, Eid, money, weekends" },
              { topic: "checkin", icon: "heart-18-b-ink", bg: "bg-b-soft", title: "Quick check-in", text: "How are we doing this week?" },
            ].map((c) => {
              const inner = (
                <>
                  <IconWell name={c.icon as "calendar-18-a-ink"} size={36} bg={c.bg as "bg-a-soft"} />
                  <p className="text-body font-medium text-ink">{c.title}</p>
                  <p className="text-small text-ink-2">{c.text}</p>
                </>
              );
              return limited ? (
                <LimitTrigger key={c.topic} className={`${smallCard} text-left`}>
                  {inner}
                </LimitTrigger>
              ) : blocked ? (
                <div key={c.topic} aria-disabled className={`${smallCard} opacity-50`}>
                  {inner}
                </div>
              ) : (
                <Link key={c.topic} href={`/session/new?topic=${c.topic}`} className={smallCard}>
                  {inner}
                </Link>
              );
            })}
          </div>
        </div>

        {/* Right column (web) / bottom of the page (mobile) */}
        <div className="flex w-full flex-col gap-4 lg:w-[368px] lg:shrink-0">
          <div className="hidden lg:block">{partnerCard}</div>
          <h2 className="text-heading text-ink">Saved by both of you</h2>
          <Card>
            {saved.length === 0 ? (
              <div className="flex items-center gap-3 px-4 py-3.5">
                <IconWell name="bookmark-18-ink2" size={36} bg="bg-surface-2" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <p className="text-body font-medium text-ink">Nothing saved yet</p>
                  <p className="text-caption text-ink-3">Sessions are saved only if you both choose to.</p>
                </div>
              </div>
            ) : (
              <ul className="flex flex-col divide-y divide-border">
                {saved.map((x) => {
                  const theirs = x.participants.find((q) => !q.userId.equals(user._id));
                  const note = theirs?.deleteBoth
                    ? `${partner?.label ?? "Your partner"} asked to delete this`
                    : theirs?.deletedAt
                      ? `${partner?.label ?? "Your partner"} removed it from their list`
                      : x.saved?.remember
                        ? "Remembered for next time"
                        : "Saved by both of you";
                  return (
                    <li key={x._id.toHexString()}>
                      <Link href={`/session/${x._id.toHexString()}`} className="flex items-center gap-3 px-4 py-3.5">
                        <IconWell name="bookmark-18-ink2" size={36} bg="bg-surface-2" />
                        <div className="flex min-w-0 flex-1 flex-col">
                          <p className="truncate text-body font-medium text-ink">{topicTitle(x.topicType)}</p>
                          <p className="text-caption text-ink-3">
                            {x.closedAt ? `${dhakaDate.format(x.closedAt)} · ` : ""}
                            {note}
                          </p>
                        </div>
                        <Icon name="arrow-18-ink3" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          <Note tone="Info">
            Notifications are low by default. We won&apos;t nudge you to come back.
          </Note>
        </div>
      </main>
    </>
  );
}
