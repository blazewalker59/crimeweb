/**
 * The narration editor (ADR-0007): one Story's AI draft beside the heuristic,
 * with every field overridable. An edit wins over the draft and survives
 * regeneration; clearing a field hands it back to the heuristic.
 */
import { Link, createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { RefreshCw, RotateCcw, Save } from "lucide-react";
import type { Phase } from "@/lib/chapters";
import type { ChapterCopy, SpanClaim } from "@/lib/narration";
import type { EditorTelling, NarrationEditor } from "@/server/narration-data";
import { Loading } from "@/components/common";
import { CuttingRoomHeader, NARRATION_STATUS as STATUS } from "@/components/noir/CuttingRoom";
import { useAction } from "@/components/noir/useAction";
import { PHASES, PHASE_TITLES, chapterSpan, phaseIndex } from "@/lib/chapters";
import { fmtDay } from "@/lib/story";
import { currentUser } from "@/server/auth";
import { getNarrationEditor, regenerateNarration, saveNarration } from "@/server/narration";

export const Route = createFileRoute("/narration/$caseId")({
  beforeLoad: async () => {
    const user = await currentUser();
    if (!user) throw redirect({ to: "/signin" });
  },
  loader: async ({ params }) => {
    const result = await getNarrationEditor({ data: params.caseId });
    if (result.kind === "moved")
      throw redirect({
        to: "/narration/$caseId",
        params: { caseId: result.caseId },
        replace: true,
      });
    if (result.kind === "missing") throw notFound();
    return result.editor;
  },
  head: ({ loaderData }) => ({
    meta: loaderData ? [{ title: `Narration: ${loaderData.title} — CrimeWeb` }] : [],
  }),
  pendingComponent: () => <Loading message="Pulling the draft…" />,
  component: NarrationEditorRoute,
});

const spanLabel = (s: SpanClaim) =>
  `${chapterSpan(s.opens, s.reaches)}${s.skips.includes("trial") ? " · no trial" : ""}`;

function NarrationEditorRoute() {
  const editor = Route.useLoaderData();
  const { busy, error, run } = useAction();
  const [notice, setNotice] = useState<string | null>(null);
  const st = STATUS[editor.status];

  const regenerate = () =>
    void run("regen", async () => {
      const r = await regenerateNarration({ data: editor.caseId });
      setNotice(
        r.outcome === "generated"
          ? "A fresh draft is in. Your edits still stand over it."
          : r.outcome === "queued"
            ? "Today's AI budget is spent; it's first in line for the next run."
            : "The model's answer failed its checks; it will try again on the next run.",
      );
    });

  return (
    <div className="mx-auto max-w-4xl px-[18px] pb-24 sm:px-10">
      <CuttingRoomHeader
        current="narration"
        title={editor.title}
        lede="The AI's draft, beside what the synopses alone would say. Change anything: your words win, and stay when the AI redrafts."
      />

      <section className="mt-6 flex flex-wrap items-center gap-3 border border-line-2 bg-ink-2 px-5 py-4 text-sm">
        <span className={`tag ${st.tone}`}>{st.label}</span>
        <span className="text-bone-2">
          {editor.generatedAt
            ? `Drafted ${fmtDay(editor.generatedAt.slice(0, 10))}${editor.neurons ? ` · ${editor.neurons} neurons` : ""}`
            : "No AI draft yet"}
          {editor.editedAt &&
            ` · edited ${fmtDay(editor.editedAt.slice(0, 10))}${editor.editedBy ? ` by ${editor.editedBy}` : ""}`}
          {editor.lastError && ` · last attempt failed: ${editor.lastError}`}
        </span>
        <span className="ml-auto flex gap-2">
          <Link to="/stories/$caseId" params={{ caseId: editor.caseId }} className="btn btn-sm">
            View story
          </Link>
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy === "regen"}
            onClick={regenerate}
            title="Ask the AI for a fresh draft. Your edits are kept."
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
            {busy === "regen" ? "Drafting…" : "Regenerate"}
          </button>
        </span>
      </section>
      {(notice || error) && (
        <p role="status" className={`mt-3 text-sm ${error ? "text-crimson-2" : "text-sodium-2"}`}>
          {error ?? notice}
        </p>
      )}

      {/* Remount on every save or redraft so the form starts from the stored state. */}
      <EditorForm key={`${editor.editedAt}|${editor.generatedAt}`} editor={editor} />
    </div>
  );
}

function EditorForm({ editor }: { editor: NarrationEditor }) {
  const { busy, error, run } = useAction();
  const [spans, setSpans] = useState<Record<string, SpanClaim>>(() =>
    Object.fromEntries(editor.tellings.flatMap((t) => (t.edit ? [[t.mediaId, t.edit]] : []))),
  );
  const [chapters, setChapters] = useState<Partial<Record<Phase, Partial<ChapterCopy>>>>(() =>
    Object.fromEntries(editor.chapters.flatMap((c) => (c.edit ? [[c.phase, c.edit]] : []))),
  );
  const [recap, setRecap] = useState<Partial<Record<Phase, string>>>(() =>
    Object.fromEntries(editor.recap.flatMap((r) => (r.edit !== null ? [[r.phase, r.edit]] : []))),
  );
  const [warnings, setWarnings] = useState(editor.warnings);
  const [saved, setSaved] = useState(false);

  const effective = (t: EditorTelling) => spans[t.mediaId] ?? t.ai ?? t.heuristic;
  const maxReach = Math.max(0, ...editor.tellings.map((t) => phaseIndex(effective(t).reaches)));
  const dirty = (fn: () => void) => {
    setSaved(false);
    fn();
  };

  const save = () =>
    void run("save", async () => {
      const r = await saveNarration({
        data: { caseId: editor.caseId, edits: { spans, chapters, recap } },
      });
      setWarnings(r.warnings);
      setSaved(true);
    });

  return (
    <>
      {editor.rejected.length > 0 && (
        <details className="mt-6 border border-line px-5 py-3 text-sm">
          <summary className="cursor-pointer text-bone-2">
            {editor.rejected.length} AI line{editor.rejected.length === 1 ? "" : "s"} rejected by
            the checks (the heuristic shows in their place)
          </summary>
          <ul className="mt-2 mb-1 list-disc pl-5 text-bone-3">
            {editor.rejected.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </details>
      )}

      <section aria-labelledby="spans-title" className="mt-12">
        <h2 id="spans-title" className="display text-[30px]">
          Where each telling begins and ends
        </h2>
        <p className="narrator mt-1 text-[16px]">
          Reach decides what the spoiler shield seals, so the AI may never claim less than the
          synopsis says. You can.
        </p>
        <ol className="mt-5 list-none divide-y divide-line border-y border-line p-0">
          {editor.tellings.map((t) => {
            const s = effective(t);
            const edited = spans[t.mediaId] !== undefined;
            const set = (next: Partial<SpanClaim>) =>
              dirty(() => {
                const merged = { ...s, ...next };
                if (phaseIndex(merged.opens) > phaseIndex(merged.reaches))
                  merged.reaches = merged.opens;
                setSpans({ ...spans, [t.mediaId]: merged });
              });
            return (
              <li key={t.mediaId} className="grid gap-3 py-4 md:grid-cols-[1fr_260px]">
                <div className="min-w-0">
                  <div className="src">
                    {t.sourceName}
                    {t.episodeLabel && ` · ${t.episodeLabel}`} ·{" "}
                    {t.releasedAt ? fmtDay(t.releasedAt) : "undated"}
                    {!t.inPrompt && " · not shown to the AI"}
                  </div>
                  <p className="m-0 mt-0.5 font-serif text-lg">{t.title}</p>
                  {t.overview && (
                    <p className="m-0 mt-1 line-clamp-3 text-[13px] text-bone-2">{t.overview}</p>
                  )}
                  <p className="m-0 mt-1.5 text-xs text-bone-3">
                    Synopsis alone: {spanLabel(t.heuristic)}
                    {t.ai ? ` · AI: ${spanLabel(t.ai)}` : " · no AI span"}
                  </p>
                </div>
                <fieldset className="m-0 flex flex-wrap content-start items-center gap-2 border-0 p-0">
                  <legend className="sr-only">Span of {t.title}</legend>
                  <PhaseSelect
                    label="Opens on"
                    value={s.opens}
                    edited={edited}
                    onChange={(opens) => set({ opens })}
                  />
                  <PhaseSelect
                    label="Reaches"
                    value={s.reaches}
                    edited={edited}
                    min={s.opens}
                    onChange={(reaches) => set({ reaches })}
                  />
                  <label className="flex items-center gap-2 text-xs text-bone-2">
                    <input
                      type="checkbox"
                      className="switch"
                      checked={s.skips.includes("trial")}
                      disabled={
                        phaseIndex(s.opens) >= phaseIndex("trial") ||
                        phaseIndex(s.reaches) <= phaseIndex("trial")
                      }
                      onChange={(e) => set({ skips: e.target.checked ? ["trial"] : [] })}
                    />
                    No trial (a plea)
                  </label>
                  {edited && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        dirty(() => {
                          const { [t.mediaId]: _gone, ...rest } = spans;
                          setSpans(rest);
                        })
                      }
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden />{" "}
                      {t.ai ? "AI's span" : "Synopsis span"}
                    </button>
                  )}
                </fieldset>
              </li>
            );
          })}
        </ol>
      </section>

      <section aria-labelledby="chapters-ed-title" className="mt-14">
        <h2 id="chapters-ed-title" className="display text-[30px]">
          Chapters
        </h2>
        <p className="narrator mt-1 text-[16px]">
          A title and a one-line logline per chapter. Empty a field to fall back to the synopsis
          wording.
        </p>
        <ol className="mt-5 list-none space-y-6 p-0">
          {editor.chapters.map((c) => {
            const told = editor.tellings.some((t) => {
              const s = effective(t);
              return (
                phaseIndex(s.opens) <= phaseIndex(c.phase) &&
                phaseIndex(c.phase) <= phaseIndex(s.reaches) &&
                !s.skips.includes(c.phase)
              );
            });
            const edit = chapters[c.phase];
            const setField = (field: keyof ChapterCopy, value: string | undefined) =>
              dirty(() => {
                const next = { ...edit, [field]: value };
                if (value === undefined) delete next[field];
                const { [c.phase]: _old, ...rest } = chapters;
                setChapters(Object.keys(next).length ? { ...rest, [c.phase]: next } : rest);
              });
            return (
              <li key={c.phase} className="grid gap-3 sm:grid-cols-[64px_1fr]">
                <div className="font-display text-[40px] leading-none text-bone-3" aria-hidden>
                  {c.numeral}
                </div>
                <div className="min-w-0 space-y-2">
                  <div className="label">
                    {c.generic}
                    {!told && " · untold — copy here shows only once a telling covers it"}
                  </div>
                  <CopyField
                    label={`Chapter ${c.numeral} title`}
                    ai={c.ai?.title ?? null}
                    edit={edit?.title}
                    placeholder={PHASE_TITLES[c.phase]}
                    max={80}
                    onChange={(v) => setField("title", v)}
                  />
                  <CopyField
                    label={`Chapter ${c.numeral} logline`}
                    ai={c.ai?.logline ?? null}
                    edit={edit?.logline}
                    placeholder={c.evidence ?? "No synopsis line for this chapter."}
                    max={300}
                    multiline
                    onChange={(v) => setField("logline", v)}
                  />
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <section aria-labelledby="recap-ed-title" className="mt-14">
        <h2 id="recap-ed-title" className="display text-[30px]">
          Previously on…
        </h2>
        <p className="narrator mt-1 text-[16px]">
          One recap per chapter. A reader sees only the one for their place in the story, so each
          may tell nothing past its chapter.
        </p>
        <ol className="mt-5 list-none space-y-5 p-0">
          {editor.recap
            .filter((r) => phaseIndex(r.phase) <= maxReach)
            .map((r) => (
              <li key={r.phase}>
                <CopyField
                  label={`Through Chapter ${r.numeral}, ${PHASE_TITLES[r.phase]}`}
                  showLabel
                  ai={r.ai}
                  edit={recap[r.phase]}
                  placeholder="No recap: readers here see the synopses they've watched instead."
                  max={800}
                  multiline
                  onChange={(v) =>
                    dirty(() => {
                      const { [r.phase]: _old, ...rest } = recap;
                      setRecap(v === undefined ? rest : { ...rest, [r.phase]: v });
                    })
                  }
                />
              </li>
            ))}
        </ol>
      </section>

      <div className="sticky bottom-[76px] z-10 mt-10 flex flex-wrap items-center gap-3 border border-line-2 bg-ink/95 px-5 py-3 backdrop-blur md:bottom-4">
        <button type="button" className="btn btn-sodium" disabled={busy === "save"} onClick={save}>
          <Save className="h-4 w-4" aria-hidden /> {busy === "save" ? "Saving…" : "Save edits"}
        </button>
        <span role="status" className="text-sm text-bone-2">
          {error ? (
            <span className="text-crimson-2">{error}</span>
          ) : saved ? (
            "Saved. Readers see it on their next visit."
          ) : (
            "Unsaved changes stay on this page until you save."
          )}
        </span>
      </div>
      {warnings.length > 0 && (
        <div role="alert" className="mt-4 border border-crimson-2/50 px-5 py-3 text-sm">
          <p className="m-0 text-crimson-2">
            Saved, but this copy may spoil readers who haven’t got that far:
          </p>
          <ul className="mt-1 mb-0 list-disc pl-5 text-bone-2">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

function PhaseSelect({
  label,
  value,
  edited,
  min,
  onChange,
}: {
  label: string;
  value: Phase;
  edited: boolean;
  min?: Phase;
  onChange: (p: Phase) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-xs text-bone-2">
      <span className="w-16">{label}</span>
      <select
        className={`field !min-h-9 !w-auto !py-1 ${edited ? "field-edited" : ""}`}
        value={value}
        onChange={(e) => onChange(e.target.value as Phase)}
      >
        {PHASES.map((p) => (
          <option key={p} value={p} disabled={min !== undefined && phaseIndex(p) < phaseIndex(min)}>
            {PHASE_TITLES[p]}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * One overridable line. Shows the edit if there is one, else the AI's text;
 * an emptied field falls back to the heuristic.
 */
function CopyField({
  label,
  showLabel = false,
  ai,
  edit,
  placeholder,
  max,
  multiline = false,
  onChange,
}: {
  label: string;
  showLabel?: boolean;
  ai: string | null;
  edit: string | undefined;
  placeholder: string;
  max: number;
  multiline?: boolean;
  onChange: (value: string | undefined) => void;
}) {
  const edited = edit !== undefined;
  const value = edit ?? ai ?? "";
  const cls = `field ${edited ? "field-edited" : ""}`;
  return (
    <div>
      <label className={showLabel ? "label mb-1.5 block" : "sr-only"}>
        {label}
        {multiline ? (
          <textarea
            className={`${cls} mt-1.5 block normal-case tracking-normal`}
            rows={2}
            maxLength={max}
            value={value}
            placeholder={placeholder}
            onChange={(e) => onChange(e.target.value)}
          />
        ) : null}
      </label>
      {!multiline && (
        <input
          aria-label={label}
          className={cls}
          maxLength={max}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      <div className="mt-1 flex flex-wrap gap-x-3 text-[11.5px] text-bone-3">
        <span>
          {edited
            ? edit === ""
              ? "Edited: cleared, so the synopsis wording shows"
              : "Edited by hand"
            : ai
              ? "AI draft"
              : "No AI draft: the synopsis wording shows"}
        </span>
        {edited && (
          <button
            type="button"
            className="underline underline-offset-2 hover:text-bone"
            onClick={() => onChange(undefined)}
          >
            {ai ? "Back to the AI's words" : "Undo"}
          </button>
        )}
        {edited && ai && <span className="italic">AI had: “{ai}”</span>}
      </div>
    </div>
  );
}
