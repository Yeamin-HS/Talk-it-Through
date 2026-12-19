"use client";

import { useState } from "react";
import { AiMessage } from "@/components/ui/AiMessage";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { InsightBlock } from "@/components/ui/InsightBlock";
import { Note } from "@/components/ui/Note";
import { OptionCard } from "@/components/ui/OptionCard";
import { PartnerStatusRow } from "@/components/ui/PartnerStatusRow";
import { PillButton } from "@/components/ui/PillButton";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { SessionShell } from "@/components/ui/SessionShell";
import { Sheet } from "@/components/ui/Sheet";
import { SummaryCard } from "@/components/ui/SummaryCard";
import { TextArea } from "@/components/ui/TextArea";
import { TextField } from "@/components/ui/TextField";
import { Toggle } from "@/components/ui/Toggle";
import { WhoIsHere } from "@/components/ui/WhoIsHere";
import { Working } from "@/components/session/CoreBits";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-overline text-ink-3">{title}</h2>
      {children}
    </section>
  );
}

export default function Preview() {
  const [lang, setLang] = useState<"mixed" | "english" | "bangla">("mixed");
  const [memory, setMemory] = useState(false);
  const [save, setSave] = useState("none");
  const [sheet, setSheet] = useState(false);

  return (
    <>
      <SessionShell
        step={2}
        partner={{ label: "Nusrat", online: true }}
        onPause={() => setSheet(true)}
        rightRail={
          <>
            <WhoIsHere
              people={[
                { role: "A", label: "Rafi", you: true, chip: "Here", tone: "OK" },
                { role: "B", label: "Nusrat", chip: "Writing", tone: "Neutral" },
              ]}
            />
            <Note tone="Private" />
          </>
        }
      >
          <Section title="BUTTONS">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="quiet">Quiet</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
            <div className="flex flex-wrap gap-2">
              <PillButton icon="mic-24-ink">Tap to speak</PillButton>
              <PillButton variant="ai" icon="sparkle-24-ink">Help me put this into words</PillButton>
            </div>
          </Section>

          <Section title="CHIPS · AVATARS">
            <div className="flex flex-wrap gap-2">
              {(["A", "B", "AI", "Neutral", "Private", "OK", "Help"] as const).map((t) => (
                <Chip key={t} tone={t}>{t}</Chip>
              ))}
            </div>
            <div className="flex gap-2">
              <Avatar who="A" label="Rafi" /> <Avatar who="B" label="Nusrat" /> <Avatar who="AI" />
            </div>
          </Section>

          <Section title="NOTES">
            <Note tone="AI" />
            <Note tone="Private" />
            <Note tone="Help">If you feel unsafe, help is here.</Note>
            <Note tone="Info">Notifications are low by default.</Note>
          </Section>

          <Section title="AI MESSAGE · TEXT AREA · STATUS ROW (M08)">
            <Note tone="Private" />
            <AiMessage>Tell me what&apos;s on your mind, in your own words. Bangla, English or Banglish are all fine. Take your time.</AiMessage>
            <TextArea label="Your side" defaultValue="Ami bolchi na je tomar family important na, but every Eid amra shudhu oikhane jai." />
            <PartnerStatusRow partner={{ role: "B", label: "Nusrat" }} text="Nusrat is still writing their side" chip="Writing" />
          </Section>

          <Section title="AI WORKING (spinner)">
            <Working title="Putting the shared view together…" />
            <div className="flex flex-wrap gap-3">
              <PillButton variant="ai" loading disabled>Rewording…</PillButton>
              <PillButton loading disabled>Writing it down…</PillButton>
            </div>
          </Section>

          <Section title="SUMMARY CARDS · INSIGHTS (M10, M13)">
            <SummaryCard owner="A" overline="YOUR SIDE · DRAFT" feelings={["Left out", "Worried about Amma"]} needs={["Decide together", "Know plans early"]}>
              You want the Eid plans made together and early.
            </SummaryCard>
            <SummaryCard owner="A" overline="RAFI · CONFIRMED" editedBy="Rafi">
              Rafi wants Eid plans made together and early, with turns between both families.
            </SummaryCard>
            <SummaryCard owner="B" overline="NUSRAT · CONFIRMED">
              Nusrat&apos;s mother will be alone this Eid and she&apos;s worried about her.
            </SummaryCard>
            <InsightBlock tone="agree" title="Where you agree" items={["You both want a calm Eid with family.", "You both want to decide earlier, not at the last minute."]} />
            <InsightBlock tone="differ" title="Where you differ" items={["Which family to visit first this year."]} />
            <InsightBlock tone="misunderstanding" title="A possible misunderstanding" items={["“My mother is alone” may be heard as “your family matters less”."]} />
          </Section>

          <Section title="OPTION · SEGMENTED · TOGGLE · FIELD (M16, M21)">
            <OptionCard name="save" value="none" checked={save === "none"} onChange={() => setSave("none")} title="Don't save" description="Everything is deleted when you finish" />
            <OptionCard name="save" value="save" checked={save === "save"} onChange={() => setSave("save")} title="Save summary and plan" icon="bookmark-24-ink" />
            <SegmentedControl
              label="Language"
              value={lang}
              onChange={setLang}
              options={[
                { value: "mixed", label: "Mixed" },
                { value: "english", label: "English" },
                { value: "bangla", label: "বাংলা", lang: "bn" },
              ]}
            />
            <div className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-4">
              <span className="flex-1 text-body font-medium">Remember past sessions</span>
              <Toggle checked={memory} onChange={setMemory} label="Remember past sessions" />
            </div>
            <TextField label="Username" defaultValue="c01-a" helper="Helper text" />
            <Button variant="secondary" onClick={() => setSheet(true)}>Open sheet (M11)</Button>
          </Section>
      </SessionShell>

      <Sheet open={sheet} onClose={() => setSheet(false)} label="What did I get wrong?">
        <div className="flex flex-col gap-4">
          <h2 className="text-title text-ink">What did I get wrong?</h2>
          <p className="text-body text-ink-2">Tell me in your own words and I&apos;ll rewrite your summary.</p>
          <div className="flex flex-wrap gap-2">
            {["Too strong", "Missed something", "Wrong feeling"].map((c) => (
              <PillButton key={c} className="h-9 text-small font-medium text-ink-2">{c}</PillButton>
            ))}
          </div>
          <TextArea defaultValue="It's not that I don't like her family. I just want us to take turns, and to know early." />
          <Note tone="Private">Your correction stays private. Nusrat will only see that your summary was edited.</Note>
          <Button>Rewrite my summary</Button>
          <Button variant="ghost" onClick={() => setSheet(false)}>Cancel</Button>
        </div>
      </Sheet>
    </>
  );
}
