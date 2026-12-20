"use client";

import { useState, useEffect, useRef } from "react";
import { compressImageToBase64 } from "@/lib/imageUtils";

interface Swatch {
  name: string;
  hex: string;
}

interface OutfitConcept {
  id: string;
  name: string;
  angleTag: string;
  top: string;
  bottom: string;
  footwear: string;
  accessories: string;
  stylingNote: string;
  palette: Swatch[];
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

const STORAGE_KEY = "studio_planner_taste_v1";

const DEFAULT_PALETTE: Swatch[] = [
  { name: "Oat", hex: "#E7E2D8" },
  { name: "Charcoal", hex: "#27272A" },
  { name: "Sage", hex: "#4A5D52" },
  { name: "Clay", hex: "#A46B56" },
];

const INITIAL_OUTFIT: OutfitConcept = {
  id: "base",
  name: "Pleated Baseline",
  angleTag: "Starting look",
  top: "Cropped charcoal overshirt",
  bottom: "Wide-leg double-pleated trousers",
  footwear: "Black leather loafers",
  accessories: "Silver watch, subtle rings",
  stylingNote:
    "Start with one piece, a few pieces you want to pair, or leave it blank to explore options.",
  palette: DEFAULT_PALETTE,
};

const DEFAULT_SHOTS: ShotItem[] = [
  { id: "n1", label: "Full Silhouette", angle: "Eye level, clean background", done: false },
  { id: "n2", label: "Pleat & Drape", angle: "Low angle showing movement", done: false },
  { id: "n3", label: "Footwear & Hem", angle: "Crop at the trouser break", done: false },
  { id: "n4", label: "Details", angle: "Hands near pocket, soft focus", done: false },
  { id: "n5", label: "Side Profile", angle: "Edge light along shoulder and leg", done: false },
  { id: "n6", label: "Editorial Pause", angle: "Off-camera gaze, clean space", done: false },
];

const AESTHETICS = ["Editorial", "Simple Minimal", "Relaxed Tailored", "Street Quiet"];
const LOCATIONS = ["Open Shade", "Morning Light", "Soft Indoors", "Dusk"];
const SHOT_COUNTS = [4, 6, 8];

function hexToRgb(hex: string) {
  const clean = hex.replace("#", "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return { r: 74, g: 93, b: 82 };
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function getLuminance(hex: string) {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function getSaturation(hex: string) {
  const { r, g, b } = hexToRgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

function alphaHex(hex: string, alpha: number) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function buildOutfitTheme(palette: Swatch[]) {
  const valid = palette.filter((p) => /^#[0-9a-fA-F]{6}$/.test(p.hex));
  const fallback = "#4A5D52";
  if (!valid.length) {
    return {
      accent: fallback,
      accentText: "#FFFFFF",
      canvas: "#F6F4EF",
      surfaceTint: "rgba(74, 93, 82, 0.08)",
      borderTint: "rgba(74, 93, 82, 0.28)",
    };
  }
  const scored = [...valid].sort((a, b) => {
    const lumA = getLuminance(a.hex);
    const lumB = getLuminance(b.hex);
    const usableA = lumA > 0.04 && lumA < 0.85 ? 1 : 0;
    const usableB = lumB > 0.04 && lumB < 0.85 ? 1 : 0;
    if (usableA !== usableB) return usableB - usableA;
    return getSaturation(b.hex) - getSaturation(a.hex);
  });
  const accent = scored[0]?.hex || fallback;
  const accentText = getLuminance(accent) > 0.52 ? "#18181B" : "#FFFFFF";
  const { r, g, b } = hexToRgb(accent);
  const canvas = `rgb(${Math.round(246 * 0.94 + r * 0.06)}, ${Math.round(
    244 * 0.94 + g * 0.06
  )}, ${Math.round(239 * 0.94 + b * 0.06)})`;
  return {
    accent,
    accentText,
    canvas,
    surfaceTint: alphaHex(accent, 0.08),
    borderTint: alphaHex(accent, 0.28),
  };
}

export function ShootPlanner() {
  // Teachable aesthetic & taste memory
  const [aesthetic, setAesthetic] = useState("Editorial");
  const [tasteRules, setTasteRules] = useState(
    "Keep silhouettes clean, avoid loud logos, favor natural textures."
  );

  // Multi-piece outfit exploration
  const [piecesInput, setPiecesInput] = useState("");
  const [concepts, setConcepts] = useState<OutfitConcept[]>([]);
  const [activeOutfit, setActiveOutfit] = useState<OutfitConcept>(INITIAL_OUTFIT);
  const [refineNote, setRefineNote] = useState("");

  // Shoot planner
  const [title, setTitle] = useState("Pleated Baseline");
  const [lighting, setLighting] = useState(
    "Open shade or diffused side light. Keep highlights clean and shadows soft."
  );
  const [location, setLocation] = useState("Open Shade");
  const [shotCount, setShotCount] = useState(6);
  const [shots, setShots] = useState<ShotItem[]>(DEFAULT_SHOTS);
  const [newShotLabel, setNewShotLabel] = useState("");
  const [newShotAngle, setNewShotAngle] = useState("");

  // Status
  const [loadingMode, setLoadingMode] = useState<
    "concepts" | "refine" | "shoot" | "photo" | "match" | null
  >(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  const outfitInputRef = useRef<HTMLInputElement>(null);
  const batchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved.aesthetic) setAesthetic(saved.aesthetic);
      if (typeof saved.tasteRules === "string") setTasteRules(saved.tasteRules);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ aesthetic, tasteRules })
      );
    } catch {
      // ignore storage errors
    }
  }, [aesthetic, tasteRules]);

  const doneCount = shots.filter((s) => s.done).length;
  const progress = Math.round((doneCount / (shots.length || 1)) * 100);
  const theme = buildOutfitTheme(activeOutfit.palette);

  const setNotice = (msg: string, error = false) => {
    setStatusMsg(msg);
    setIsError(error);
  };

  const parsePieces = () =>
    piecesInput
      .split(/[,\n]/)
      .map((p) => p.trim())
      .filter(Boolean);

  const handleGenerateConcepts = async (surpriseMe = false) => {
    const pieces = surpriseMe ? [] : parsePieces();
    setLoadingMode("concepts");
    setNotice(
      pieces.length > 0
        ? `Styling ${pieces.length} piece${pieces.length > 1 ? "s" : ""} into directions...`
        : "Generating full outfit options..."
    );

    try {
      const res = await fetch("/api/shoot-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "concepts",
          pieces,
          taste: { aesthetic, rules: tasteRules },
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP ${res.status}`);
      }
      const data = await res.json();
      const nextConcepts: OutfitConcept[] = Array.isArray(data.concepts)
        ? data.concepts
        : [];
      setConcepts(nextConcepts);
      if (nextConcepts[0]) {
        setActiveOutfit(nextConcepts[0]);
        setTitle(nextConcepts[0].name);
      }
      setNotice("Pick an outfit below to edit or lock into your shoot.");
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : "Could not generate outfits.",
        true
      );
    } finally {
      setLoadingMode(null);
    }
  };

  const handleRefineOutfit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refineNote.trim()) return;
    setLoadingMode("refine");
    setNotice("Refining the active outfit...");

    try {
      const res = await fetch("/api/shoot-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "refine",
          outfit: activeOutfit,
          instruction: refineNote.trim(),
          taste: { aesthetic, rules: tasteRules },
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP ${res.status}`);
      }
      const updated: OutfitConcept = await res.json();
      setActiveOutfit(updated);
      setTitle(updated.name || title);
      setConcepts((prev) =>
        prev.some((c) => c.id === updated.id)
          ? prev.map((c) => (c.id === updated.id ? updated : c))
          : [updated, ...prev]
      );
      setRefineNote("");
      setNotice("Outfit updated.");
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : "Could not refine outfit.",
        true
      );
    } finally {
      setLoadingMode(null);
    }
  };

  const handleBuildShootFromOutfit = async () => {
    const summary = [
      activeOutfit.top && `Top: ${activeOutfit.top}`,
      activeOutfit.bottom && `Bottom: ${activeOutfit.bottom}`,
      activeOutfit.footwear && `Footwear: ${activeOutfit.footwear}`,
      activeOutfit.accessories && `Accessories: ${activeOutfit.accessories}`,
    ]
      .filter(Boolean)
      .join(" · ");

    if (!summary) {
      setNotice("Add at least one outfit piece first.", true);
      return;
    }

    setLoadingMode("shoot");
    setNotice("Updating shot list and lighting...");

    try {
      const res = await fetch("/api/shoot-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "brief",
          brief: { outfit: summary, location, shotCount },
          taste: { aesthetic, rules: tasteRules },
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP ${res.status}`);
      }
      const data = await res.json();
      if (data.title) setTitle(data.title);
      if (data.lighting) setLighting(data.lighting);
      if (Array.isArray(data.palette) && data.palette.length > 0) {
        setActiveOutfit((prev) => ({
          ...prev,
          palette: data.palette.slice(0, 4),
        }));
      }
      if (Array.isArray(data.shots) && data.shots.length > 0) {
        setShots((prev) => {
          const locked = prev.filter((s) => s.locked);
          const generated = data.shots.map(
            (s: { id: string; label: string; angle: string }, i: number) => ({
              id: s.id || `gen-${i}`,
              label: s.label,
              angle: s.angle,
              done: false,
            })
          );
          return [...locked, ...generated];
        });
      }
      setNotice("Shoot plan synced to your active outfit.");
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : "Could not build shoot plan.",
        true
      );
    } finally {
      setLoadingMode(null);
    }
  };

  const handleOutfitUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoadingMode("photo");
    setNotice("Reading reference photo...");
    try {
      const compressed = await compressImageToBase64(file);
      const res = await fetch("/api/shoot-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "generate",
          images: [{ base64: compressed.base64, mimeType: compressed.mimeType }],
          taste: { aesthetic, rules: tasteRules },
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP ${res.status}`);
      }
      const data = await res.json();
      if (data.title) setTitle(data.title);
      if (data.lighting) setLighting(data.lighting);
      if (Array.isArray(data.palette) && data.palette.length > 0) {
        setActiveOutfit((prev) => ({
          ...prev,
          palette: data.palette.slice(0, 4),
        }));
      }
      if (Array.isArray(data.shots) && data.shots.length > 0) {
        setShots((prev) => {
          const locked = prev.filter((s) => s.locked);
          const generated = data.shots.map(
            (s: { id: string; label: string; angle: string }, i: number) => ({
              id: s.id || `gen-${i}`,
              label: s.label,
              angle: s.angle,
              done: false,
            })
          );
          return [...locked, ...generated];
        });
      }
      setNotice("Shoot plan imported from photo.");
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : "Could not read photo.",
        true
      );
    } finally {
      setLoadingMode(null);
      e.target.value = "";
    }
  };

  const handleBatchMatch = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 12);
    if (!files.length) return;
    setLoadingMode("match");
    setNotice(`Matching ${files.length} photos...`);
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
      setNotice(`Matched ${matches.length} frame${matches.length === 1 ? "" : "s"}.`);
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : "Batch match failed.",
        true
      );
    } finally {
      setLoadingMode(null);
      e.target.value = "";
    }
  };

  const addCustomShot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newShotLabel.trim()) return;
    setShots((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}`,
        label: newShotLabel.trim(),
        angle: newShotAngle.trim() || "Custom framing",
        done: false,
      },
    ]);
    setNewShotLabel("");
    setNewShotAngle("");
  };

  return (
    <div
      className="min-h-dvh text-base text-[#18181B] transition-colors duration-500"
      style={{ backgroundColor: theme.canvas }}
    >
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

      <div className="mx-auto max-w-7xl px-6 py-10 lg:px-10">
        {/* Clean Header */}
        <header className="flex flex-col gap-4 border-b border-black/10 pb-7 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 flex-1">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Shoot title"
              className="w-full bg-transparent font-serif text-3xl text-[#18181B] focus:outline-none sm:text-4xl"
            />
            <p className="mt-1 text-sm text-[#52525B]">
              {aesthetic} · {doneCount} of {shots.length} frames ready
            </p>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex gap-1.5">
              {activeOutfit.palette.slice(0, 4).map((c, idx) => (
                <span
                  key={`${c.hex}-${idx}`}
                  title={c.name}
                  className="h-6 w-6 rounded-md border border-black/15"
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>
            <div className="h-2 w-28 overflow-hidden rounded-full bg-black/10">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${progress}%`, backgroundColor: theme.accent }}
              />
            </div>
          </div>
        </header>

        {statusMsg && (
          <p
            className={`mt-5 text-sm ${
              isError ? "text-[#9A5B47]" : "text-[#52525B]"
            }`}
          >
            {statusMsg}
          </p>
        )}

        {/* 50/50 Studio */}
        <div className="mt-8 grid gap-8 xl:grid-cols-2 xl:items-start">
          {/* LEFT 50%: OUTFIT PLANNER */}
          <section className="space-y-6 rounded-3xl border border-black/10 bg-white/95 p-7">
            <div>
              <h2 className="font-serif text-2xl text-[#18181B]">
                Outfit Planner
              </h2>
              <p className="mt-1 text-sm text-[#52525B]">
                Enter one piece, a few pieces you want to pair, or leave it blank.
              </p>
            </div>

            {/* Pieces Input + Aesthetic */}
            <div className="space-y-4 rounded-2xl border border-[#EAE5DC] bg-[#FAF9F6] p-5">
              <div>
                <label className="block text-sm font-medium text-[#27272A]">
                  Pieces you already have in mind
                </label>
                <textarea
                  rows={2}
                  value={piecesInput}
                  onChange={(e) => setPiecesInput(e.target.value)}
                  placeholder="e.g. Black pleated trousers, cropped overshirt"
                  className="mt-2 w-full resize-none rounded-xl border border-[#E5E0D8] bg-white px-4 py-3 text-sm text-[#18181B] placeholder:text-[#A1A1AA] focus:border-[#4A5D52] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                {AESTHETICS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setAesthetic(item)}
                    className="cursor-pointer rounded-xl border border-[#E5E0D8] bg-white px-3.5 py-2 text-sm text-[#3F3F46] transition"
                    style={
                      aesthetic === item
                        ? {
                            backgroundColor: theme.accent,
                            borderColor: theme.accent,
                            color: theme.accentText,
                          }
                        : undefined
                    }
                  >
                    {item}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-sm font-medium text-[#27272A]">
                  Saved taste notes
                </label>
                <input
                  type="text"
                  value={tasteRules}
                  onChange={(e) => setTasteRules(e.target.value)}
                  placeholder="Teach it what you like or avoid"
                  className="mt-2 w-full rounded-xl border border-[#E5E0D8] bg-white px-4 py-2.5 text-sm text-[#18181B] focus:border-[#4A5D52] focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row">
                <button
                  type="button"
                  disabled={loadingMode !== null}
                  onClick={() => handleGenerateConcepts(false)}
                  className="flex-1 cursor-pointer rounded-xl bg-[#18181B] px-4 py-3 text-sm font-medium text-white transition hover:bg-[#27272A] disabled:opacity-40"
                >
                  {loadingMode === "concepts" ? "Generating..." : "Style my pieces"}
                </button>
                <button
                  type="button"
                  disabled={loadingMode !== null}
                  onClick={() => handleGenerateConcepts(true)}
                  className="cursor-pointer rounded-xl border border-[#D6D0C6] bg-white px-4 py-3 text-sm font-medium text-[#18181B] transition hover:bg-[#EFECE6] disabled:opacity-40"
                >
                  Surprise me
                </button>
              </div>
            </div>

            {/* Generated Options */}
            {concepts.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-sm font-medium text-[#3F3F46]">
                  Generated options
                </h3>
                <div className="grid gap-3.5 sm:grid-cols-2">
                  {concepts.map((concept) => {
                    const selected = activeOutfit.id === concept.id;
                    return (
                      <button
                        key={concept.id}
                        type="button"
                        onClick={() => {
                          setActiveOutfit(concept);
                          setTitle(concept.name);
                        }}
                        className="cursor-pointer rounded-2xl border p-4 text-left transition"
                        style={
                          selected
                            ? {
                                backgroundColor: theme.surfaceTint,
                                borderColor: theme.accent,
                              }
                            : {
                                backgroundColor: "#FFFFFF",
                                borderColor: "#E5E0D8",
                              }
                        }
                      >
                        <p className="text-base font-medium text-[#18181B]">
                          {concept.name}
                        </p>
                        <p className="mt-1 text-sm text-[#52525B]">
                          {concept.top} · {concept.bottom}
                        </p>
                        <p className="mt-1 text-sm text-[#71717A]">
                          {concept.footwear}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Active Outfit Editor */}
            <div className="space-y-4 rounded-2xl border border-[#EAE5DC] bg-[#FAF9F6] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-base font-medium text-[#18181B]">
                  {activeOutfit.name}
                </h3>
                <button
                  type="button"
                  disabled={loadingMode !== null}
                  onClick={handleBuildShootFromOutfit}
                  className="cursor-pointer rounded-xl px-4 py-2.5 text-sm font-medium transition hover:opacity-90 disabled:opacity-40"
                  style={{
                    backgroundColor: theme.accent,
                    color: theme.accentText,
                  }}
                >
                  {loadingMode === "shoot" ? "Syncing..." : "Lock into shoot"}
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {(
                  [
                    ["top", "Top / Layer"],
                    ["bottom", "Bottom"],
                    ["footwear", "Footwear"],
                    ["accessories", "Accessories"],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key}>
                    <label className="block text-sm text-[#52525B]">
                      {label}
                    </label>
                    <input
                      type="text"
                      value={activeOutfit[key]}
                      onChange={(e) =>
                        setActiveOutfit((prev) => ({
                          ...prev,
                          [key]: e.target.value,
                        }))
                      }
                      className="mt-1.5 w-full rounded-xl border border-[#E5E0D8] bg-white px-3.5 py-2.5 text-sm text-[#18181B] focus:border-[#4A5D52] focus:outline-none"
                    />
                  </div>
                ))}
              </div>

              <p className="text-sm leading-relaxed text-[#52525B]">
                {activeOutfit.stylingNote}
              </p>

              <form onSubmit={handleRefineOutfit} className="flex gap-2.5">
                <input
                  type="text"
                  value={refineNote}
                  onChange={(e) => setRefineNote(e.target.value)}
                  placeholder="Ask for a tweak (e.g. swap loafers for boots)"
                  className="flex-1 rounded-xl border border-[#E5E0D8] bg-white px-3.5 py-2.5 text-sm text-[#18181B] placeholder:text-[#A1A1AA] focus:border-[#4A5D52] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loadingMode !== null}
                  className="cursor-pointer rounded-xl border border-[#D6D0C6] bg-white px-4 py-2.5 text-sm font-medium text-[#18181B] hover:bg-[#EFECE6] disabled:opacity-40"
                >
                  {loadingMode === "refine" ? "Updating..." : "Refine"}
                </button>
              </form>
            </div>
          </section>

          {/* RIGHT 50%: SHOOT PLANNER */}
          <section className="space-y-6 rounded-3xl border border-black/10 bg-white/95 p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-2xl text-[#18181B]">
                  Shoot Sequence
                </h2>
                <p className="mt-1 text-sm text-[#52525B]">
                  Tap a frame to mark it captured, or pin ones you want to keep.
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={loadingMode !== null}
                  onClick={() => outfitInputRef.current?.click()}
                  className="cursor-pointer rounded-xl border border-[#D6D0C6] bg-[#FAF9F6] px-4 py-2.5 text-sm font-medium text-[#18181B] hover:bg-[#EFECE6] disabled:opacity-40"
                >
                  {loadingMode === "photo" ? "Reading..." : "Import photo"}
                </button>
                <button
                  type="button"
                  disabled={loadingMode !== null}
                  onClick={() => batchInputRef.current?.click()}
                  className="cursor-pointer rounded-xl bg-[#18181B] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#27272A] disabled:opacity-40"
                >
                  {loadingMode === "match" ? "Scanning..." : "Match photos"}
                </button>
              </div>
            </div>

            {/* Lighting & Count */}
            <div className="space-y-3 rounded-2xl border border-[#EAE5DC] bg-[#FAF9F6] p-5">
              <div>
                <label className="block text-sm font-medium text-[#27272A]">
                  Lighting direction
                </label>
                <input
                  type="text"
                  value={lighting}
                  onChange={(e) => setLighting(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-[#E5E0D8] bg-white px-3.5 py-2.5 text-sm text-[#27272A] focus:border-[#4A5D52] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  {LOCATIONS.map((loc) => (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => setLocation(loc)}
                      className={`cursor-pointer rounded-xl border px-3 py-1.5 text-sm transition ${
                        location === loc
                          ? "border-[#18181B] bg-[#18181B] text-white"
                          : "border-[#E5E0D8] bg-white text-[#52525B]"
                      }`}
                    >
                      {loc}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  {SHOT_COUNTS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setShotCount(n)}
                      className={`h-9 w-10 cursor-pointer rounded-xl border text-sm ${
                        shotCount === n
                          ? "border-[#18181B] bg-[#18181B] text-white"
                          : "border-[#E5E0D8] bg-white text-[#52525B]"
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Shot Cards */}
            <div className="grid gap-4 sm:grid-cols-2">
              {shots.map((shot, i) => (
                <article
                  key={shot.id}
                  className="rounded-2xl border border-black/10 bg-white p-4 transition"
                  style={
                    shot.done
                      ? {
                          backgroundColor: theme.surfaceTint,
                          borderColor: theme.borderTint,
                        }
                      : undefined
                  }
                >
                  <div className="flex items-start gap-3.5">
                    <button
                      type="button"
                      onClick={() =>
                        setShots((prev) =>
                          prev.map((s) =>
                            s.id === shot.id ? { ...s, done: !s.done } : s
                          )
                        )
                      }
                      className="h-16 w-16 shrink-0 cursor-pointer overflow-hidden rounded-xl border border-black/10 bg-[#FAF9F6] text-sm text-[#71717A]"
                    >
                      {shot.thumbnail ? (
                        <img
                          src={shot.thumbnail}
                          alt={shot.label}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        `0${i + 1}`
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <p className="text-base font-medium text-[#18181B]">
                        {shot.label}
                      </p>
                      <p className="mt-1 text-sm leading-snug text-[#52525B]">
                        {shot.aiNote || shot.angle}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-black/5 pt-3 text-sm text-[#52525B]">
                    <button
                      type="button"
                      onClick={() =>
                        setShots((prev) =>
                          prev.map((s) =>
                            s.id === shot.id ? { ...s, locked: !s.locked } : s
                          )
                        )
                      }
                      className="cursor-pointer hover:text-[#18181B]"
                    >
                      {shot.locked ? "Pinned" : "Pin frame"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setShots((prev) => prev.filter((s) => s.id !== shot.id))
                      }
                      className="cursor-pointer hover:text-[#9A5B47]"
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
              className="flex flex-col gap-2.5 sm:flex-row"
            >
              <input
                type="text"
                value={newShotLabel}
                onChange={(e) => setNewShotLabel(e.target.value)}
                placeholder="Add custom frame"
                className="flex-1 rounded-xl border border-[#E5E0D8] bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#18181B] focus:bg-white focus:outline-none"
              />
              <input
                type="text"
                value={newShotAngle}
                onChange={(e) => setNewShotAngle(e.target.value)}
                placeholder="Framing note"
                className="rounded-xl border border-[#E5E0D8] bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#18181B] focus:bg-white focus:outline-none sm:w-44"
              />
              <button
                type="submit"
                className="cursor-pointer rounded-xl border border-[#D6D0C6] bg-white px-4 py-2.5 text-sm font-medium text-[#18181B] hover:bg-[#EFECE6]"
              >
                Add
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
