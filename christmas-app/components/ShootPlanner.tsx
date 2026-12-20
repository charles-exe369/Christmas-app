"use client";

import { useState, useRef } from "react";
import { compressImageToBase64 } from "@/lib/imageUtils";

interface Swatch {
  name: string;
  hex: string;
}

interface ShotItem {
  id: string;
  label: string;
  angle: string;
  done: boolean;
  locked?: boolean;
  thumbnail?: string;
  aiNote?: string;
}

const DEFAULT_PALETTE: Swatch[] = [
  { name: "Oat", hex: "#E7E2D8" },
  { name: "Charcoal", hex: "#27272A" },
  { name: "Sage", hex: "#4A5D52" },
  { name: "Clay", hex: "#A46B56" },
];

const DEFAULT_SHOTS: ShotItem[] = [
  {
    id: "n1",
    label: "Full Silhouette",
    angle: "Eye level, clean background separation",
    done: false,
  },
  {
    id: "n2",
    label: "Fabric & Weave",
    angle: "Tighter crop showing texture and drape",
    done: false,
  },
  {
    id: "n3",
    label: "Unrushed Stride",
    angle: "Slight motion, natural weight shift",
    done: false,
  },
  {
    id: "n4",
    label: "Hardware & Details",
    angle: "Hands relaxed, quiet framing",
    done: false,
  },
  {
    id: "n5",
    label: "Side Profile",
    angle: "Soft edge light along jawline and hem",
    done: false,
  },
  {
    id: "n6",
    label: "Editorial Pause",
    angle: "Off-camera gaze, generous headroom",
    done: false,
  },
];

const VIBE_OPTIONS = ["Editorial", "Quiet Luxury", "Daylight", "Minimal", "Studio"];
const LOCATION_OPTIONS = ["Open Shade", "Morning Light", "Soft Indoors", "Dusk"];
const COUNT_OPTIONS = [4, 6, 8];

export function ShootPlanner() {
  const [title, setTitle] = useState("Morning Study");
  const [lighting, setLighting] = useState(
    "Open shade or diffused window light. Meter for highlights and keep shadows soft."
  );
  const [palette, setPalette] = useState<Swatch[]>(DEFAULT_PALETTE);
  const [shots, setShots] = useState<ShotItem[]>(DEFAULT_SHOTS);
  const [loadingMode, setLoadingMode] = useState<"generate" | "match" | null>(
    null
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  // Planning brief state
  const [setupTab, setSetupTab] = useState<"brief" | "photo">("brief");
  const [outfitText, setOutfitText] = useState("");
  const [vibe, setVibe] = useState("Editorial");
  const [location, setLocation] = useState("Open Shade");
  const [shotCount, setShotCount] = useState(6);

  // Custom shot composer
  const [newShotLabel, setNewShotLabel] = useState("");
  const [newShotAngle, setNewShotAngle] = useState("");

  const outfitInputRef = useRef<HTMLInputElement>(null);
  const batchInputRef = useRef<HTMLInputElement>(null);

  const doneCount = shots.filter((s) => s.done).length;
  const progress = Math.round((doneCount / (shots.length || 1)) * 100);

  const setNotice = (msg: string, error = false) => {
    setStatusMsg(msg);
    setIsError(error);
  };

  const applyGeneratedSheet = (data: {
    title?: string;
    lighting?: string;
    palette?: Swatch[];
    shots?: { id: string; label: string; angle: string }[];
  }) => {
    if (data.title) setTitle(data.title);
    if (data.lighting) setLighting(data.lighting);
    if (Array.isArray(data.palette) && data.palette.length > 0) {
      setPalette(data.palette.slice(0, 4));
    }
    if (Array.isArray(data.shots) && data.shots.length > 0) {
      setShots((prev) => {
        const lockedShots = prev.filter((s) => s.locked);
        const generated = data.shots!.map((s, i) => ({
          id: s.id || `gen-${i}`,
          label: s.label,
          angle: s.angle,
          done: false,
        }));
        return [...lockedShots, ...generated];
      });
    }
  };

  // 1A. Generate from Outfit Photo
  const handleOutfitUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLoadingMode("generate");
    setNotice("Reading garment proportions and tone...");

    try {
      const compressed = await compressImageToBase64(file);
      const res = await fetch("/api/shoot-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "generate",
          images: [{ base64: compressed.base64, mimeType: compressed.mimeType }],
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP ${res.status}`);
      }

      const data = await res.json();
      applyGeneratedSheet(data);
      setNotice("Plan updated from your reference photo.");
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : "Could not analyze outfit.",
        true
      );
    } finally {
      setLoadingMode(null);
      e.target.value = "";
    }
  };

  // 1B. Generate from Written Brief
  const handleBriefGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!outfitText.trim()) {
      setNotice("Add a short note on the garments before generating.", true);
      return;
    }

    setLoadingMode("generate");
    setNotice("Drafting lighting notes and frame sequence...");

    try {
      const res = await fetch("/api/shoot-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "brief",
          brief: {
            outfit: outfitText.trim(),
            vibe,
            location,
            shotCount,
          },
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP ${res.status}`);
      }

      const data = await res.json();
      applyGeneratedSheet(data);
      setNotice("Shoot plan ready for review.");
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : "Could not build shoot sheet.",
        true
      );
    } finally {
      setLoadingMode(null);
    }
  };

  // 2. Batch Match Captures After Shooting
  const handleBatchMatch = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 12);
    if (files.length === 0) return;

    setLoadingMode("match");
    setNotice(`Reviewing ${files.length} frames against your shot list...`);

    try {
      const compressedList = await Promise.all(
        files.map((f) => compressImageToBase64(f))
      );

      const res = await fetch("/api/shoot-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "match",
          images: compressedList.map((c) => ({
            base64: c.base64,
            mimeType: c.mimeType,
          })),
          shots: shots.map(({ id, label, angle }) => ({ id, label, angle })),
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP ${res.status}`);
      }

      const data = await res.json();
      const matches: { imageIndex: number; shotId: string; note: string }[] =
        data.matches || [];

      setShots((prev) =>
        prev.map((shot) => {
          if (shot.locked) return shot;
          const hit = matches.find((m) => m.shotId === shot.id);
          if (!hit) return shot;
          const img = compressedList[hit.imageIndex];
          return {
            ...shot,
            done: true,
            thumbnail: img?.dataUrl,
            aiNote: hit.note,
          };
        })
      );

      const remaining = Math.max(0, shots.length - matches.length);
      setNotice(
        `Matched ${matches.length} frame${matches.length === 1 ? "" : "s"} · ${remaining} still open.`
      );
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : "Photo review failed.",
        true
      );
    } finally {
      setLoadingMode(null);
      e.target.value = "";
    }
  };

  const addCustomShot = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newShotLabel.trim();
    if (!label) return;

    setShots((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}`,
        label,
        angle: newShotAngle.trim() || "Custom framing note",
        done: false,
      },
    ]);
    setNewShotLabel("");
    setNewShotAngle("");
  };

  const toggleDone = (id: string) => {
    setShots((prev) =>
      prev.map((s) => (s.id === id ? { ...s, done: !s.done } : s))
    );
  };

  const toggleLock = (id: string) => {
    setShots((prev) =>
      prev.map((s) => (s.id === id ? { ...s, locked: !s.locked } : s))
    );
  };

  const removeShot = (id: string) => {
    setShots((prev) => prev.filter((s) => s.id !== id));
  };

  return (
    <div className="min-h-dvh bg-[#F6F4EF] text-[#18181B]">
      <input
        ref={outfitInputRef}
        type="file"
        accept="image/*"
        onChange={handleOutfitUpload}
        className="hidden"
      />
      <input
        ref={batchInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleBatchMatch}
        className="hidden"
      />

      <div className="mx-auto max-w-6xl px-6 py-10 lg:px-10 lg:py-14">
        {/* Calm Editorial Header */}
        <header className="flex flex-col gap-4 border-b border-[#E5E0D8] pb-7 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs tracking-[0.18em] text-[#6B6B6F] uppercase">
              Shoot Planner
            </p>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Shoot title"
              className="mt-1 w-full bg-transparent font-serif text-3xl font-normal tracking-tight text-[#18181B] focus:outline-none sm:text-4xl"
            />
          </div>

          <div className="flex items-center gap-6 text-sm text-[#52525B]">
            <div>
              <span className="font-medium text-[#18181B]">{doneCount}</span> of{" "}
              {shots.length} frames
            </div>
            <div className="flex items-center gap-2.5">
              <div className="h-1.5 w-28 overflow-hidden rounded-full bg-[#E5E0D8]">
                <div
                  className="h-full rounded-full bg-[#4A5D52] transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <span className="text-xs tabular-nums text-[#6B6B6F]">
                {progress}%
              </span>
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <div className="mt-8 grid gap-8 lg:grid-cols-[360px_1fr] lg:items-start">
          {/* Left Column: Brief, Palette & Lighting */}
          <aside className="space-y-6">
            <section className="rounded-2xl border border-[#E5E0D8] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <h2 className="text-xs font-medium tracking-[0.14em] text-[#6B6B6F] uppercase">
                Mood &amp; Light
              </h2>

              <div className="mt-4 grid grid-cols-4 gap-3">
                {palette.map((swatch, idx) => (
                  <div key={`${swatch.hex}-${idx}`}>
                    <div
                      className="h-11 w-full rounded-lg border border-black/10"
                      style={{ backgroundColor: swatch.hex }}
                    />
                    <p className="mt-1.5 truncate text-xs text-[#3F3F46]">
                      {swatch.name}
                    </p>
                    <p className="text-[11px] text-[#8A8A8E]">{swatch.hex}</p>
                  </div>
                ))}
              </div>

              <div className="mt-5 border-t border-[#EFECE6] pt-4">
                <label className="block text-xs text-[#6B6B6F]">
                  Lighting direction
                </label>
                <textarea
                  rows={3}
                  value={lighting}
                  onChange={(e) => setLighting(e.target.value)}
                  className="mt-1.5 w-full resize-none rounded-xl border border-[#E5E0D8] bg-[#FAF9F6] px-3.5 py-2.5 text-sm leading-relaxed text-[#27272A] focus:border-[#4A5D52] focus:bg-white focus:outline-none"
                />
              </div>
            </section>

            <section className="rounded-2xl border border-[#E5E0D8] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-medium tracking-[0.14em] text-[#6B6B6F] uppercase">
                  Plan From
                </h2>
                <div className="inline-flex rounded-full bg-[#F3F0EA] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setSetupTab("brief")}
                    className={`cursor-pointer rounded-full px-3 py-1 transition ${
                      setupTab === "brief"
                        ? "bg-white text-[#18181B] shadow-xs"
                        : "text-[#6B6B6F] hover:text-[#18181B]"
                    }`}
                  >
                    Brief
                  </button>
                  <button
                    type="button"
                    onClick={() => setSetupTab("photo")}
                    className={`cursor-pointer rounded-full px-3 py-1 transition ${
                      setupTab === "photo"
                        ? "bg-white text-[#18181B] shadow-xs"
                        : "text-[#6B6B6F] hover:text-[#18181B]"
                    }`}
                  >
                    Photo
                  </button>
                </div>
              </div>

              {setupTab === "brief" ? (
                <form onSubmit={handleBriefGenerate} className="mt-5 space-y-4">
                  <div>
                    <label className="block text-xs text-[#52525B]">
                      Garments &amp; styling
                    </label>
                    <input
                      type="text"
                      value={outfitText}
                      onChange={(e) => setOutfitText(e.target.value)}
                      placeholder="Linen overshirt, wide trousers, loafers"
                      className="mt-1.5 w-full rounded-xl border border-[#E5E0D8] bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#18181B] placeholder:text-[#A1A1AA] focus:border-[#4A5D52] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <span className="block text-xs text-[#52525B]">Vibe</span>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {VIBE_OPTIONS.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setVibe(opt)}
                          className={`cursor-pointer rounded-full border px-3 py-1 text-xs transition ${
                            vibe === opt
                              ? "border-[#4A5D52] bg-[#4A5D52] text-white"
                              : "border-[#E5E0D8] bg-[#FAF9F6] text-[#52525B] hover:border-[#C8C2B8]"
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs text-[#52525B]">
                      Environment
                    </span>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {LOCATION_OPTIONS.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setLocation(opt)}
                          className={`cursor-pointer rounded-full border px-3 py-1 text-xs transition ${
                            location === opt
                              ? "border-[#4A5D52] bg-[#4A5D52] text-white"
                              : "border-[#E5E0D8] bg-[#FAF9F6] text-[#52525B] hover:border-[#C8C2B8]"
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs text-[#52525B]">Frame count</span>
                    <div className="flex gap-1.5">
                      {COUNT_OPTIONS.map((count) => (
                        <button
                          key={count}
                          type="button"
                          onClick={() => setShotCount(count)}
                          className={`h-8 w-9 cursor-pointer rounded-lg border text-xs transition ${
                            shotCount === count
                              ? "border-[#18181B] bg-[#18181B] text-white"
                              : "border-[#E5E0D8] bg-[#FAF9F6] text-[#52525B] hover:border-[#C8C2B8]"
                          }`}
                        >
                          {count}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loadingMode !== null}
                    className="w-full cursor-pointer rounded-xl bg-[#18181B] py-3 text-sm font-medium text-white transition hover:bg-[#27272A] disabled:opacity-40"
                  >
                    {loadingMode === "generate"
                      ? "Drafting plan..."
                      : "Generate shot plan"}
                  </button>
                </form>
              ) : (
                <div className="mt-5 space-y-3">
                  <p className="text-sm leading-relaxed text-[#52525B]">
                    Upload one flat-lay or mirror check. We&apos;ll extract a
                    calm palette, lighting note, and frame list.
                  </p>
                  <button
                    type="button"
                    disabled={loadingMode !== null}
                    onClick={() => outfitInputRef.current?.click()}
                    className="w-full cursor-pointer rounded-xl border border-[#D6D0C6] bg-[#FAF9F6] py-3 text-sm font-medium text-[#18181B] transition hover:bg-[#EFECE6] disabled:opacity-40"
                  >
                    {loadingMode === "generate"
                      ? "Reading photo..."
                      : "Choose reference photo"}
                  </button>
                </div>
              )}

              <div className="mt-4 border-t border-[#EFECE6] pt-4">
                <button
                  type="button"
                  disabled={loadingMode !== null}
                  onClick={() => batchInputRef.current?.click()}
                  className="w-full cursor-pointer rounded-xl bg-[#4A5D52] py-2.5 text-sm font-medium text-white transition hover:bg-[#3E4F45] disabled:opacity-40"
                >
                  {loadingMode === "match"
                    ? "Matching captures..."
                    : "Match post-shoot photos"}
                </button>
              </div>

              {statusMsg && (
                <p
                  className={`mt-3 text-xs leading-relaxed ${
                    isError ? "text-[#9A5B47]" : "text-[#52525B]"
                  }`}
                >
                  {statusMsg}
                </p>
              )}
            </section>
          </aside>

          {/* Right Column: Contact Sheet & Shot Planning */}
          <main className="space-y-5">
            <div>
              <h2 className="font-serif text-2xl text-[#18181B]">
                Shot Sequence
              </h2>
              <p className="text-sm text-[#6B6B6F]">
                Click a card to mark it captured, or pin frames you want to keep
                during auto-matching.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {shots.map((shot, index) => (
                <article
                  key={shot.id}
                  className={`rounded-2xl border p-4 transition ${
                    shot.done
                      ? "border-[#CBD5CE] bg-[#F1F4F2]"
                      : "border-[#E5E0D8] bg-white hover:border-[#D0C9BE]"
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    <button
                      type="button"
                      onClick={() => toggleDone(shot.id)}
                      className="relative h-16 w-16 shrink-0 cursor-pointer overflow-hidden rounded-xl border border-[#E5E0D8] bg-[#FAF9F6]"
                      aria-label={`Toggle ${shot.label}`}
                    >
                      {shot.thumbnail ? (
                        <img
                          src={shot.thumbnail}
                          alt={shot.label}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center text-xs text-[#8A8A8E]">
                          0{index + 1}
                        </span>
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => toggleDone(shot.id)}
                          className="cursor-pointer text-left text-sm font-medium text-[#18181B]"
                        >
                          {shot.label}
                        </button>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${
                            shot.done
                              ? "bg-[#4A5D52]/15 text-[#3B4C42]"
                              : "bg-[#F3F0EA] text-[#71717A]"
                          }`}
                        >
                          {shot.done ? "Captured" : "Planned"}
                        </span>
                      </div>

                      <p className="mt-1 text-xs leading-relaxed text-[#6B6B6F]">
                        {shot.aiNote || shot.angle}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-[#ECE8E0] pt-3 text-xs text-[#71717A]">
                    <button
                      type="button"
                      onClick={() => toggleLock(shot.id)}
                      className={`cursor-pointer transition ${
                        shot.locked
                          ? "font-medium text-[#18181B]"
                          : "hover:text-[#18181B]"
                      }`}
                    >
                      {shot.locked ? "Pinned" : "Pin frame"}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeShot(shot.id)}
                      className="cursor-pointer transition hover:text-[#9A5B47]"
                    >
                      Remove
                    </button>
                  </div>
                </article>
              ))}
            </div>

            {/* Add Custom Frame */}
            <form
              onSubmit={addCustomShot}
              className="flex flex-col gap-2.5 rounded-2xl border border-dashed border-[#D6D0C6] bg-[#FAF9F6] p-4 sm:flex-row sm:items-center"
            >
              <input
                type="text"
                value={newShotLabel}
                onChange={(e) => setNewShotLabel(e.target.value)}
                placeholder="Add a frame (e.g. Sitting on steps)"
                className="flex-1 rounded-xl border border-[#E5E0D8] bg-white px-3.5 py-2 text-sm text-[#18181B] placeholder:text-[#A1A1AA] focus:border-[#4A5D52] focus:outline-none"
              />
              <input
                type="text"
                value={newShotAngle}
                onChange={(e) => setNewShotAngle(e.target.value)}
                placeholder="Framing note"
                className="rounded-xl border border-[#E5E0D8] bg-white px-3.5 py-2 text-sm text-[#18181B] placeholder:text-[#A1A1AA] focus:border-[#4A5D52] focus:outline-none sm:w-52"
              />
              <button
                type="submit"
                className="cursor-pointer rounded-xl border border-[#D6D0C6] bg-white px-4 py-2 text-sm font-medium text-[#18181B] transition hover:bg-[#EFECE6]"
              >
                Add frame
              </button>
            </form>
          </main>
        </div>
      </div>
    </div>
  );
}