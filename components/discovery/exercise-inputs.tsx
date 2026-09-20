import type {
  AllocationItem,
  Competitor,
  GallerySortBucket,
  ImageItem,
  Pair,
  PerceptualMapConfig,
  RatingTrait,
  Swatch,
} from "@/lib/types";

// Pure presentational pieces for each live exercise type - pulled out of
// the old attendee-flow.tsx so workshop-flow.tsx's per-step render stays
// readable. No data-fetching or progress logic lives here; each takes its
// slice of state and callbacks from the parent, same division of labour as
// questionnaire-flow.tsx's QuestionBody.

const inputClass =
  "w-full rounded-xl border border-white/25 bg-white/[0.05] px-3.5 py-2.5 text-sm text-white placeholder:text-white/40 outline-none focus:border-brand focus:ring-2 focus:ring-brand/40";
const submitClass =
  "rounded-xl bg-brand px-4 py-3.5 text-lg font-semibold text-white transition hover:bg-brand-dark disabled:opacity-50";

function SubmitError({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  if (!error) return null;
  return (
    <p className="text-sm text-red-300">
      {error}{" "}
      <button onClick={onRetry} className="underline">
        Retry
      </button>
    </p>
  );
}

export function PairChoiceInput({
  pair,
  selectedSide,
  onSelectSide,
  note,
  onNoteChange,
  onSubmit,
  submitting,
  submitError,
}: {
  pair: Pair;
  selectedSide: "left" | "right" | null;
  onSelectSide: (side: "left" | "right") => void;
  note: string;
  onNoteChange: (v: string) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
}) {
  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      <div className="grid grid-cols-1 gap-3">
        {(["left", "right"] as const).map((side) => (
          <button
            key={side}
            onClick={() => onSelectSide(side)}
            className={`rounded-2xl border-4 px-6 py-8 text-2xl font-bold transition ${
              selectedSide === side ? "border-brand bg-brand text-white" : "border-white/20"
            }`}
          >
            {pair[side]}
          </button>
        ))}
      </div>
      {selectedSide && (
        <div className="flex flex-col gap-3">
          <textarea
            value={note}
            onChange={(e) => onNoteChange(e.target.value)}
            placeholder="Add a short note (optional)"
            maxLength={140}
            rows={2}
            className={inputClass}
          />
          <button onClick={onSubmit} disabled={submitting} className={submitClass}>
            {submitting ? "Submitting…" : "Submit"}
          </button>
          <SubmitError error={submitError} onRetry={onSubmit} />
        </div>
      )}
    </div>
  );
}

export function KeepCutInputs({
  keepText,
  cutText,
  onKeepChange,
  onCutChange,
  onSubmit,
  submitting,
  submitError,
}: {
  keepText: string;
  cutText: string;
  onKeepChange: (v: string) => void;
  onCutChange: (v: string) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
}) {
  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      <div>
        <label className="mb-1 block text-sm font-semibold text-white/70">
          One thing you couldn&apos;t lose
        </label>
        <textarea
          value={keepText}
          onChange={(e) => onKeepChange(e.target.value)}
          maxLength={200}
          rows={2}
          className={inputClass}
        />
      </div>
      <div>
        <label className="mb-1 block text-sm font-semibold text-white/70">
          One thing that needs to go
        </label>
        <textarea
          value={cutText}
          onChange={(e) => onCutChange(e.target.value)}
          maxLength={200}
          rows={2}
          className={inputClass}
        />
      </div>
      <button
        onClick={onSubmit}
        disabled={submitting || !keepText.trim() || !cutText.trim()}
        className={submitClass}
      >
        {submitting ? "Submitting…" : "Submit"}
      </button>
      <SubmitError error={submitError} onRetry={onSubmit} />
    </div>
  );
}

export function VisualReactionInput({
  imageUrl,
  label,
  reaction,
  onReaction,
  note,
  onNoteChange,
  onSubmit,
  submitting,
  submitError,
}: {
  imageUrl: string;
  label?: string;
  reaction: "up" | "down" | null;
  onReaction: (r: "up" | "down") => void;
  note: string;
  onNoteChange: (v: string) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
}) {
  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      {/* eslint-disable-next-line @next/next/no-img-element -- attendee-supplied Storage URL, not a static asset */}
      <img src={imageUrl} alt="" className="aspect-square w-full rounded-2xl object-cover" />
      {label && <p className="text-center text-white/70">{label}</p>}
      <div className="grid grid-cols-2 gap-3">
        <button
          onClick={() => onReaction("up")}
          className={`rounded-2xl border-4 py-6 text-4xl transition ${
            reaction === "up" ? "border-brand bg-brand" : "border-white/20"
          }`}
        >
          👍
        </button>
        <button
          onClick={() => onReaction("down")}
          className={`rounded-2xl border-4 py-6 text-4xl transition ${
            reaction === "down" ? "border-brand bg-brand" : "border-white/20"
          }`}
        >
          👎
        </button>
      </div>
      {reaction && (
        <div className="flex flex-col gap-3">
          <textarea
            value={note}
            onChange={(e) => onNoteChange(e.target.value)}
            placeholder="Add a short note (optional)"
            maxLength={140}
            rows={2}
            className={inputClass}
          />
          <button onClick={onSubmit} disabled={submitting} className={submitClass}>
            {submitting ? "Submitting…" : "Submit"}
          </button>
          <SubmitError error={submitError} onRetry={onSubmit} />
        </div>
      )}
    </div>
  );
}

export function PerceptualMapGrid({
  config,
  placements,
  activeCompetitorId,
  onGridClick,
  onSelectCompetitor,
  onSubmit,
  submitting,
  submitError,
}: {
  config: PerceptualMapConfig;
  placements: Record<string, { x: number; y: number }>;
  activeCompetitorId: string | null;
  onGridClick: (e: React.MouseEvent<HTMLDivElement>) => void;
  onSelectCompetitor: (id: string) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
}) {
  const allPlaced = config.competitors.every((c) => placements[c.id]);
  const activeName = config.competitors.find((c) => c.id === activeCompetitorId)?.name;

  return (
    <div className="flex w-full max-w-md flex-col gap-3">
      <div className="text-center text-sm font-semibold text-white/60">{config.yAxis.top}</div>
      <div className="flex items-stretch gap-2">
        <div className="flex items-center rotate-180 text-sm font-semibold text-white/60 [writing-mode:vertical-rl]">
          {config.xAxis.left}
        </div>
        <div
          onClick={onGridClick}
          className="relative aspect-square flex-1 rounded-2xl border-2 border-white/20 bg-white/[0.04]"
        >
          {config.competitors.map((c) => {
            const p = placements[c.id];
            if (!p) return null;
            return (
              <div
                key={c.id}
                className="absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-brand text-xs font-bold text-white"
                style={{ left: `${p.x * 100}%`, top: `${(1 - p.y) * 100}%` }}
              >
                {c.name.slice(0, 1).toUpperCase()}
              </div>
            );
          })}
        </div>
        <div className="flex items-center text-sm font-semibold text-white/60 [writing-mode:vertical-rl]">
          {config.xAxis.right}
        </div>
      </div>
      <div className="text-center text-sm font-semibold text-white/60">{config.yAxis.bottom}</div>

      <div className="mt-2 flex flex-wrap justify-center gap-2">
        {config.competitors.map((c) => (
          <button
            key={c.id}
            onClick={() => onSelectCompetitor(c.id)}
            className={`rounded-full border-2 px-4 py-2 text-sm font-semibold transition ${
              activeCompetitorId === c.id
                ? "border-brand bg-brand text-white"
                : placements[c.id]
                  ? "border-green-400/60 text-green-300"
                  : "border-white/25 text-white/80"
            }`}
          >
            {placements[c.id] ? "✓ " : ""}
            {c.name}
          </button>
        ))}
      </div>

      <p className="text-center text-sm text-white/55">
        {activeCompetitorId
          ? `Tap the grid to place ${activeName}.`
          : allPlaced
            ? "All placed — submit when ready."
            : "Tap a competitor, then tap the grid to place it."}
      </p>

      <button onClick={onSubmit} disabled={submitting || !allPlaced} className={submitClass}>
        {submitting ? "Submitting…" : "Submit"}
      </button>
      <SubmitError error={submitError} onRetry={onSubmit} />
    </div>
  );
}

export function PriorityRankingList({
  order,
  labelById,
  onMove,
  onSubmit,
  submitting,
  submitError,
}: {
  order: string[];
  labelById: Map<string, string>;
  onMove: (index: number, direction: -1 | 1) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
}) {
  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      <p className="text-center text-sm text-white/55">
        Use the arrows to put these in order — most important at the top.
      </p>
      <ol className="flex flex-col gap-2">
        {order.map((id, index) => {
          const label = labelById.get(id);
          if (!label) return null;
          return (
            <li
              key={id}
              className="flex items-center gap-3 rounded-2xl border-2 border-white/20 bg-white/[0.05] px-4 py-3"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand/15 text-sm font-bold text-brand">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1 text-lg font-semibold text-white">{label}</span>
              <div className="flex shrink-0 flex-col">
                <button
                  type="button"
                  onClick={() => onMove(index, -1)}
                  disabled={index === 0}
                  aria-label="Move up"
                  className="px-2 py-1 text-xl leading-none text-white/50 hover:text-brand disabled:opacity-20"
                >
                  ▲
                </button>
                <button
                  type="button"
                  onClick={() => onMove(index, 1)}
                  disabled={index === order.length - 1}
                  aria-label="Move down"
                  className="px-2 py-1 text-xl leading-none text-white/50 hover:text-brand disabled:opacity-20"
                >
                  ▼
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      <button onClick={onSubmit} disabled={submitting || order.length === 0} className={submitClass}>
        {submitting ? "Submitting…" : "Submit ranking"}
      </button>
      <SubmitError error={submitError} onRetry={onSubmit} />
    </div>
  );
}

export function PointAllocationInput({
  items,
  totalPoints,
  allocations,
  onChange,
  onSubmit,
  submitting,
  submitError,
}: {
  items: AllocationItem[];
  totalPoints: number;
  allocations: Record<string, number>;
  onChange: (itemId: string, points: number) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
}) {
  const used = items.reduce((sum, item) => sum + (allocations[item.id] ?? 0), 0);
  const remaining = totalPoints - used;

  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      <p className="text-center text-sm text-white/55">
        {remaining === 0 ? "All points allocated." : `${remaining} of ${totalPoints} points left to allocate.`}
      </p>
      <div className="flex flex-col gap-3">
        {items.map((item) => (
          <div key={item.id} className="flex items-center gap-3 rounded-2xl border-2 border-white/20 bg-white/[0.05] px-4 py-3">
            <span className="min-w-0 flex-1 text-lg font-semibold text-white">{item.label}</span>
            <input
              type="number"
              min={0}
              max={totalPoints}
              value={allocations[item.id] ?? 0}
              onChange={(e) => onChange(item.id, Math.max(0, Math.min(totalPoints, Number(e.target.value) || 0)))}
              className="w-20 shrink-0 rounded-xl border border-white/25 bg-white/[0.05] px-3 py-2 text-center text-lg text-white outline-none focus:border-brand focus:ring-2 focus:ring-brand/40"
            />
          </div>
        ))}
      </div>
      <button onClick={onSubmit} disabled={submitting || remaining !== 0} className={submitClass}>
        {submitting ? "Submitting…" : "Submit"}
      </button>
      <SubmitError error={submitError} onRetry={onSubmit} />
    </div>
  );
}

export function AttendeeReferencesInput({
  maxReferences,
  files,
  whys,
  onFileChange,
  onWhyChange,
  onSubmit,
  submitting,
  submitError,
}: {
  maxReferences: number;
  files: (File | null)[];
  whys: string[];
  onFileChange: (index: number, file: File | null) => void;
  onWhyChange: (index: number, value: string) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
}) {
  const completeCount = files.filter((f, i) => f && whys[i]?.trim()).length;

  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      {Array.from({ length: maxReferences }).map((_, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-2xl border-2 border-white/20 p-4">
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => onFileChange(i, e.target.files?.[0] ?? null)}
            className="text-sm text-white/70 file:mr-3 file:rounded-lg file:border-0 file:bg-brand file:px-3 file:py-1.5 file:text-white"
          />
          {files[i] && (
            // eslint-disable-next-line @next/next/no-img-element -- local file preview, not a static asset
            <img
              src={URL.createObjectURL(files[i] as File)}
              alt=""
              className="aspect-square w-full rounded-xl object-cover"
            />
          )}
          <textarea
            value={whys[i] ?? ""}
            onChange={(e) => onWhyChange(i, e.target.value)}
            placeholder="Why does this feel right?"
            maxLength={200}
            rows={2}
            className={inputClass}
          />
        </div>
      ))}
      <button onClick={onSubmit} disabled={submitting || completeCount === 0} className={submitClass}>
        {submitting ? "Uploading…" : "Submit"}
      </button>
      <SubmitError error={submitError} onRetry={onSubmit} />
    </div>
  );
}

export function GallerySortInput({
  image,
  buckets,
  selectedBucketId,
  onSelectBucket,
  onSubmit,
  submitting,
  submitError,
}: {
  image: ImageItem;
  buckets: GallerySortBucket[];
  selectedBucketId: string | null;
  onSelectBucket: (id: string) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
}) {
  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      {/* eslint-disable-next-line @next/next/no-img-element -- attendee-facing Storage URL, not a static asset */}
      <img src={image.url} alt="" className="aspect-square w-full rounded-2xl object-cover" />
      {image.label && <p className="text-center text-white/70">{image.label}</p>}
      <div className="grid grid-cols-1 gap-3">
        {buckets.map((bucket) => (
          <button
            key={bucket.id}
            onClick={() => onSelectBucket(bucket.id)}
            className={`rounded-2xl border-4 px-6 py-4 text-xl font-bold transition ${
              selectedBucketId === bucket.id ? "border-brand bg-brand text-white" : "border-white/20"
            }`}
          >
            {bucket.label}
          </button>
        ))}
      </div>
      {selectedBucketId && (
        <>
          <button onClick={onSubmit} disabled={submitting} className={submitClass}>
            {submitting ? "Submitting…" : "Submit"}
          </button>
          <SubmitError error={submitError} onRetry={onSubmit} />
        </>
      )}
    </div>
  );
}

export function GalleryChoiceInput({
  images,
  prompt,
  selectedImageId,
  onSelectImage,
  note,
  onNoteChange,
  onSubmit,
  submitting,
  submitError,
}: {
  images: ImageItem[];
  prompt?: string;
  selectedImageId: string | null;
  onSelectImage: (id: string) => void;
  note: string;
  onNoteChange: (v: string) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
}) {
  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      {prompt && (
        <p className="text-center text-lg text-white/70">
          Which one feels most <span className="font-bold text-brand">&ldquo;{prompt}&rdquo;</span>?
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        {images.map((img) => (
          <button
            key={img.id}
            onClick={() => onSelectImage(img.id)}
            className={`overflow-hidden rounded-2xl border-4 transition ${
              selectedImageId === img.id ? "border-brand" : "border-white/20"
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- attendee-facing Storage URL, not a static asset */}
            <img src={img.url} alt="" className="aspect-square w-full object-cover" />
          </button>
        ))}
      </div>
      {selectedImageId && (
        <div className="flex flex-col gap-3">
          <textarea
            value={note}
            onChange={(e) => onNoteChange(e.target.value)}
            placeholder="Add a short note (optional)"
            maxLength={140}
            rows={2}
            className={inputClass}
          />
          <button onClick={onSubmit} disabled={submitting} className={submitClass}>
            {submitting ? "Submitting…" : "Submit"}
          </button>
          <SubmitError error={submitError} onRetry={onSubmit} />
        </div>
      )}
    </div>
  );
}

export function ColourReactionInput({
  swatches,
  selections,
  onToggle,
  onSubmit,
  submitting,
  submitError,
}: {
  swatches: Swatch[];
  selections: Record<string, "right" | "wrong">;
  onToggle: (swatchId: string) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
}) {
  const anySelected = Object.keys(selections).length > 0;

  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      <p className="text-center text-sm text-white/55">
        Tap once for right for the brand, twice for wrong, again to clear.
      </p>
      <div className="grid grid-cols-4 gap-3">
        {swatches.map((swatch) => {
          const state = selections[swatch.id];
          return (
            <button
              key={swatch.id}
              onClick={() => onToggle(swatch.id)}
              title={swatch.label}
              className={`flex aspect-square flex-col items-center justify-end rounded-2xl border-4 pb-1 transition ${
                state === "right" ? "border-green-400" : state === "wrong" ? "border-red-400" : "border-transparent"
              }`}
              style={{ backgroundColor: swatch.hex }}
            >
              {state && (
                <span className="rounded-full bg-black/50 px-2 py-0.5 text-xs font-bold text-white">
                  {state === "right" ? "✓" : "✕"}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <button onClick={onSubmit} disabled={submitting || !anySelected} className={submitClass}>
        {submitting ? "Submitting…" : "Submit"}
      </button>
      <SubmitError error={submitError} onRetry={onSubmit} />
    </div>
  );
}

export function StageReactionInput({
  label,
  reaction,
  onReaction,
  note,
  onNoteChange,
  onSubmit,
  submitting,
  submitError,
}: {
  label: string;
  reaction: "up" | "down" | null;
  onReaction: (r: "up" | "down") => void;
  note: string;
  onNoteChange: (v: string) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
}) {
  return (
    <div className="flex w-full max-w-md flex-col gap-4">
      <div className="flex items-center justify-center rounded-2xl border-2 border-white/20 bg-white/[0.05] px-6 py-10 text-center font-display text-3xl">
        {label}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <button
          onClick={() => onReaction("up")}
          className={`rounded-2xl border-4 py-6 text-4xl transition ${
            reaction === "up" ? "border-brand bg-brand" : "border-white/20"
          }`}
        >
          👍
        </button>
        <button
          onClick={() => onReaction("down")}
          className={`rounded-2xl border-4 py-6 text-4xl transition ${
            reaction === "down" ? "border-brand bg-brand" : "border-white/20"
          }`}
        >
          👎
        </button>
      </div>
      {reaction && (
        <div className="flex flex-col gap-3">
          <textarea
            value={note}
            onChange={(e) => onNoteChange(e.target.value)}
            placeholder="Add a short note (optional)"
            maxLength={140}
            rows={2}
            className={inputClass}
          />
          <button onClick={onSubmit} disabled={submitting} className={submitClass}>
            {submitting ? "Submitting…" : "Submit"}
          </button>
          <SubmitError error={submitError} onRetry={onSubmit} />
        </div>
      )}
    </div>
  );
}

export function CompetitiveRatingMatrixInput({
  competitors,
  traits,
  ratings,
  onRate,
  onSubmit,
  submitting,
  submitError,
}: {
  competitors: Competitor[];
  traits: RatingTrait[];
  ratings: Record<string, number>;
  onRate: (competitorId: string, traitId: string, value: number) => void;
  onSubmit: () => void;
  submitting: boolean;
  submitError: string | null;
}) {
  const cellKey = (competitorId: string, traitId: string) => `${competitorId}:${traitId}`;
  const complete = competitors.every((c) => traits.every((t) => ratings[cellKey(c.id, t.id)]));

  return (
    <div className="flex w-full max-w-md flex-col gap-5 overflow-x-auto">
      {competitors.map((competitor) => (
        <div key={competitor.id} className="flex flex-col gap-2">
          <p className="font-display text-xl">{competitor.name}</p>
          {traits.map((trait) => (
            <div key={trait.id} className="flex items-center justify-between gap-3">
              <span className="min-w-0 flex-1 text-sm text-white/70">{trait.label}</span>
              <div className="flex shrink-0 gap-1">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    onClick={() => onRate(competitor.id, trait.id, value)}
                    className={`h-8 w-8 rounded-lg border-2 text-sm font-bold transition ${
                      ratings[cellKey(competitor.id, trait.id)] === value
                        ? "border-brand bg-brand text-white"
                        : "border-white/20 text-white/60"
                    }`}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      ))}
      <button onClick={onSubmit} disabled={submitting || !complete} className={submitClass}>
        {submitting ? "Submitting…" : "Submit"}
      </button>
      <SubmitError error={submitError} onRetry={onSubmit} />
    </div>
  );
}
