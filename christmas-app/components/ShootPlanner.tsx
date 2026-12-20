"use client";

import { useState, useRef } from "react";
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

type AnchorSlot = "bottom" | "top" | "footwear" | "accessories";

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
  stylingNote: "Anchor on one known piece, generate directions, then refine before locking shots.",
  palette: DEFAULT_PALETTE,
};

const DEFAULT_SHOTS: ShotItem[] = [
  { id: "n1", label: "Full Silhouette", angle: "Eye level, clean separation", done: false },
  { id: "n2", label: "Pleat & Drape", angle: "Low angle showing movement", done: false },
  { id: "n3", label: "Footwear & Hem", angle: "Tight crop at break point", done: false },
  { id: "n4", label: "Hardware Detail", angle: "Hands near pocket, soft focus", done: false },
  { id: "n5", label: "Side Profile", angle: "Edge light along shoulder & leg", done: false },
  { id: "n6", label: "Editorial Pause", angle: "Off-camera gaze, clean negative space", done: false },
];

const SLOT_LABELS: { key: AnchorSlot; label: string; placeholder: string }[] = [
  { key: "bottom", label: "Trousers / Bottom", placeholder: "e.g. Black wide-leg pleated trousers" },
  { key: "top", label: "Top / Layer", placeholder: "e.g. Cropped Senator or overshirt" },
  { key: "footwear", label: "Footwear", placeholder: "e.g. Loafers or low skate shoes" },
  { key: "accessories", label: "Accessories", placeholder: "e.g. Silver watch, tinted frames" },
];

const VIBE_OPTIONS = ["Editorial", "Quiet Luxury", "Daylight", "Minimal", "Studio"];
const LOCATION_OPTIONS = ["Open Shade", "Morning Light", "Soft Indoors", "Dusk"];
const COUNT_OPTIONS = [4, 6, 8];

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
  const canvas = `rgb(${Math.round(246 * 0.93 + r * 0.07)}, ${Math.round(
    244 * 0.93 + g * 0.07
  )}, ${Math.round(239 * 0.93 + b * 0.07)})`;
  return {
    accent,
    accentText,
    canvas,
    surfaceTint: alphaHex(accent, 0.08),
    borderTint: alphaHex(accent, 0.28),
  };
}

export function ShootPlanner() {
  // Anchor & Outfit Exploration state (50% of the app)
  const [anchorSlot, setAnchorSlot] = useState<AnchorSlot>("bottom");
  const [anchorPiece, setAnchorPiece] = useState("");
  const [vibe, setVibe] = useState("Editorial");
  const [concepts, setConcepts] = useState<OutfitConcept[]>([]);
  const [activeOutfit, setActiveOutfit] = useState<OutfitConcept>(INITIAL_OUTFIT);
  const [refineNote, setRefineNote] = useState("");

  // Shoot & Contact Sheet state (50% of the app)
  const [title, setTitle] = useState("Pleated Baseline");
  const [lighting, setLighting] = useState(
    "Open shade or diffused side light. Keep highlights clean and shadows soft."
  );
  const [location, setLocation] = useState("Open Shade");
  const [shotCount, setShotCount] = useState(6);
  const [shots, setShots] = useState<ShotItem[]>(DEFAULT_SHOTS);
  const [newShotLabel, setNewShotLabel] = useState("");
  const [newShotAngle, setNewShotAngle] = useState("");

  // Async & status state
  const [loadingMode, setLoadingMode] = useState<
    "concepts" | "refine" | "shoot" | "photo" | "match" | null
  >(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  const outfitInputRef = useRef<HTMLInputElement>(null);
  const batchInputRef = useRef<HTMLInputElement>(null);

  const doneCount = shots.filter((s) => s.done).length;
  const progress = Math.round((doneCount / (shots.length || 1)) * 100);
  const theme = buildOutfitTheme(activeOutfit.palette);

  const setNotice = (msg: string, error = false) => {
    setStatusMsg(msg);
    setIsError(error);
  };

  const applyShootSheet = (data: {
    title?: string;
    lighting?: string;
    palette?: Swatch[];
    shots?: { id: string; label: string; angle: string }[];
  }) => {
    if (data.title) setTitle(data.title);
    if (data.lighting) setLighting(data.lighting);
    if (Array.isArray(data.palette) && data.palette.length > 0) {
      setActiveOutfit((prev) => ({ ...prev, palette: data.palette!.slice(0, 4) }));
    }
    if (Array.isArray(data.shots) && data.shots.length > 0) {
      setShots((prev) => {
        const locked = prev.filter((s) => s.locked);
        const generated = data.shots!.map((s, i) => ({
          id: s.id || `gen-${i}`,
          label: s.label,
          angle: s.angle,
          done: false,
        }));
        return [...locked, ...generated];
      });
    }
  };

  // 1. Generate multiple outfit options around one known piece
  const handleGenerateConcepts = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!anchorPiece.trim()) {
      setNotice("Enter the piece you already know you're wearing.", true);
      return;
    }

    setLoadingMode("concepts");
    setNotice("Generating distinct outfit directions around your anchor...");

    try {
      const res = await fetch("/api/shoot-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "concepts",
          anchor: { slot: anchorSlot, piece: anchorPiece.trim() },
          vibe,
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
      setNotice(`Generated ${nextConcepts.length} outfit directions. Pick one to edit.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not generate outfits.", true);
    } finally {
      setLoadingMode(null);
    }
  };

  // 2. Refine the currently selected outfit iteratively
  const handleRefineOutfit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refineNote.trim()) return;

    setLoadingMode("refine");
    setNotice("Refining the active look...");

    try {
      const res = await fetch("/api/shoot-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "refine",
          outfit: activeOutfit,
          instruction: refineNote.trim(),
          vibe,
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
      setNotice("Look updated. Keep editing or lock it into the shoot.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not refine outfit.", true);
    } finally {
      setLoadingMode(null);
    }
  };

  // 3. Turn the active outfit into a shoot plan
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
    setNotice("Building lighting note and shot sequence from your active look...");

    try {
      const res = await fetch("/api/shoot-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "brief",
          brief: { outfit: summary, vibe, location, shotCount },
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP ${res.status}`);
      }
      const data = await res.json();
      applyShootSheet({
        ...data,
        palette: activeOutfit.palette?.length ? activeOutfit.palette : data.palette,
      });
      setNotice("Shoot sequence synced to your active look.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not build shoot plan.", true);
    } finally {
      setLoadingMode(null);
    }
  };

  // 4. Optional photo import for shoot sheet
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
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP ${res.status}`);
      }
      const data = await res.json();
      applyShootSheet(data);
      setNotice("Shoot plan imported from reference photo.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not read photo.", true);
    } finally {
      setLoadingMode(null);
      e.target.value = "";
    }
  };

  // 5. Post-shoot batch match
  const handleBatchMatch = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 12);
    if (!files.length) return;
    setLoadingMode("match");
    setNotice(`Matching ${files.length} captures against your shot list...`);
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
      setNotice(err instanceof Error ? err.message : "Batch match failed.", true);
    } finally {
      setLoadingMode(null);
      e.target.value = "";
    }
  };

  const updateActiveSlot = (slot: AnchorSlot, value: string) => {
    setActiveOutfit((prev) => ({ ...prev, [slot]: value }));
  };

  const addCustomShot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newShotLabel.trim()) return;
    setShots((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}`,
        label: newShotLabel.trim(),
        angle: newShotAngle.trim() || "Custom framing note",
        done: false,
      },
    ]);
    setNewShotLabel("");
    setNewShotAngle("");
  };

  return (
    <div
      className="min-h-dvh text-[#18181B] transition-colors duration-500"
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

      <div className="mx-auto max-w-7xl px-6 py-9 lg:px-10">
        {/* Top Bar */}
        <header className="flex flex-col gap-4 border-b border-black/10 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs tracking-[0.18em] text-[#6B6B6F] uppercase">
              Editorial Studio · Outfit &amp; Shoot
            </p>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Shoot title"
              className="mt-1 w-full bg-transparent font-serif text-3xl text-[#18181B] focus:outline-none sm:text-4xl"
            />
          </div>

          <div className="flex flex-wrap items-center gap-4 text-sm text-[#52525B]">
            <div className="flex items-center gap-1.5">
              {activeOutfit.palette.map((c, idx) => (
                <span
                  key={`${c.hex}-${idx}`}
                  title={`${c.name} ${c.hex}`}
                  className="h-5 w-5 rounded-full border border-black/15"
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>
            <span>
              <strong className="font-medium text-[#18181B]">{doneCount}</strong>/
              {shots.length} frames
            </span>
            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-black/10">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${progress}%`, backgroundColor: theme.accent }}
              />
            </div>
          </div>
        </header>

        {statusMsg && (
          <p
            className={`mt-4 text-xs ${
              isError ? "text-[#9A5B47]" : "text-[#52525B]"
            }`}
          >
            {statusMsg}
          </p>
        )}

        {/* True 50/50 Split Workspace */}
        <div className="mt-7 grid gap-8 xl:grid-cols-2 xl:items-start">
          {/* HALF 1: OUTFIT STUDIO */}
          <section className="space-y-5 rounded-3xl border border-black/10 bg-white/95 p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)] lg:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] tracking-[0.16em] text-[#6B6B6F] uppercase">
                  01 · Wardrobe Exploration
                </p>
                <h2 className="mt-0.5 font-serif text-2xl text-[#18181B]">
                  Outfit Studio
                </h2>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {VIBE_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setVibe(opt)}
                    className="cursor-pointer rounded-full border border-[#E5E0D8] bg-[#FAF9F6] px-2.5 py-1 text-xs text-[#52525B] transition"
                    style={
                      vibe === opt
                        ? {
                            backgroundColor: theme.accent,
                            borderColor: theme.accent,
                            color: theme.accentText,
                          }
                        : undefined
                    }
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            {/* Anchor Prompt */}
            <form
              onSubmit={handleGenerateConcepts}
              className="space-y-3 rounded-2xl border border-[#EAE5DC] bg-[#FAF9F6] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#3F3F46]">
                  Start from one piece you know
                </span>
                <div className="flex flex-wrap gap-1">
                  {SLOT_LABELS.map((slot) => (
                    <button
                      key={slot.key}
                      type="button"
                      onClick={() => setAnchorSlot(slot.key)}
                      className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] transition ${
                        anchorSlot === slot.key
                          ? "bg-[#18181B] text-white"
                          : "bg-white text-[#6B6B6F] hover:text-[#18181B]"
                      }`}
                    >
                      {slot.label.split(" ")[0]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={anchorPiece}
                  onChange={(e) => setAnchorPiece(e.target.value)}
                  placeholder={
                    SLOT_LABELS.find((s) => s.key === anchorSlot)?.placeholder
                  }
                  className="flex-1 rounded-xl border border-[#E5E0D8] bg-white px-3.5 py-2.5 text-sm text-[#18181B] placeholder:text-[#A1A1AA] focus:border-[#4A5D52] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loadingMode !== null}
                  className="cursor-pointer rounded-xl bg-[#18181B] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#27272A] disabled:opacity-40"
                >
                  {loadingMode === "concepts"
                    ? "Generating..."
                    : "Generate directions"}
                </button>
              </div>
            </form>

            {/* Generated Concept Cards */}
            {concepts.length > 0 && (
              <div className="space-y-2.5">
                <p className="text-xs text-[#6B6B6F]">
                  Pick a direction to load and edit:
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {concepts.map((concept) => {
                    const isSelected = activeOutfit.id === concept.id;
                    return (
                      <button
                        key={concept.id}
                        type="button"
                        onClick={() => {
                          setActiveOutfit(concept);
                          setTitle(concept.name);
                        }}
                        className="cursor-pointer rounded-2xl border p-3.5 text-left transition"
                        style={
                          isSelected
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
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-[#18181B]">
                            {concept.name}
                          </span>
                          <span className="rounded-full bg-[#F3F0EA] px-2 py-0.5 text-[10px] text-[#52525B]">
                            {concept.angleTag}
                          </span>
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-xs text-[#52525B]">
                          {concept.top} · {concept.bottom}
                        </p>
                        <div className="mt-2.5 flex gap-1">
                          {concept.palette?.slice(0, 4).map((sw, idx) => (
                            <span
                              key={`${sw.hex}-${idx}`}
                              className="h-2.5 flex-1 rounded-full border border-black/10"
                              style={{ backgroundColor: sw.hex }}
                            />
                          ))}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Active Look Editor */}
            <div className="space-y-3 rounded-2xl border border-[#EAE5DC] bg-[#FAF9F6] p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#18181B]">
                  Active Look: {activeOutfit.name}
                </span>
                <button
                  type="button"
                  disabled={loadingMode !== null}
                  onClick={handleBuildShootFromOutfit}
                  className="cursor-pointer rounded-xl px-3.5 py-1.5 text-xs font-medium transition hover:opacity-90 disabled:opacity-40"
                  style={{
                    backgroundColor: theme.accent,
                    color: theme.accentText,
                  }}
                >
                  {loadingMode === "shoot"
                    ? "Syncing..."
                    : "Lock into shoot plan ->"}
                </button>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {SLOT_LABELS.map((slot) => (
                  <div key={slot.key}>
                    <label className="block text-[11px] text-[#6B6B6F]">
                      {slot.label}
                    </label>
                    <input
                      type="text"
                      value={activeOutfit[slot.key]}
                      onChange={(e) => updateActiveSlot(slot.key, e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#E5E0D8] bg-white px-3 py-2 text-xs text-[#18181B] focus:border-[#4A5D52] focus:outline-none"
                    />
                  </div>
                ))}
              </div>

              <p className="text-xs leading-relaxed text-[#52525B]">
                {activeOutfit.stylingNote}
              </p>

              {/* Iterative Edit Bar */}
              <form onSubmit={handleRefineOutfit} className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={refineNote}
                  onChange={(e) => setRefineNote(e.target.value)}
                  placeholder="Edit further (e.g. swap loafers for Vans, make it warmer)"
                  className="flex-1 rounded-xl border border-[#E5E0D8] bg-white px-3 py-2 text-xs text-[#18181B] placeholder:text-[#A1A1AA] focus:border-[#4A5D52] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loadingMode !== null}
                  className="cursor-pointer rounded-xl border border-[#D6D0C6] bg-white px-3.5 py-2 text-xs font-medium text-[#18181B] transition hover:bg-[#EFECE6] disabled:opacity-40"
                >
                  {loadingMode === "refine" ? "Refining..." : "Refine"}
                </button>
              </form>
            </div>
          </section>

          {/* HALF 2: SHOOT & CONTACT SHEET */}
          <section className="space-y-5 rounded-3xl border border-black/10 bg-white/95 p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)] lg:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] tracking-[0.16em] text-[#6B6B6F] uppercase">
                  02 · Production &amp; Culling
                </p>
                <h2 className="mt-0.5 font-serif text-2xl text-[#18181B]">
                  Shoot Sequence
                </h2>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={loadingMode !== null}
                  onClick={() => outfitInputRef.current?.click()}
                  className="cursor-pointer rounded-xl border border-[#D6D0C6] bg-[#FAF9F6] px-3 py-2 text-xs font-medium text-[#18181B] transition hover:bg-[#EFECE6] disabled:opacity-40"
                >
                  {loadingMode === "photo" ? "Reading..." : "Import fit photo"}
                </button>
                <button
                  type="button"
                  disabled={loadingMode !== null}
                  onClick={() => batchInputRef.current?.click()}
                  className="cursor-pointer rounded-xl bg-[#18181B] px-3.5 py-2 text-xs font-medium text-white transition hover:bg-[#27272A] disabled:opacity-40"
                >
                  {loadingMode === "match" ? "Scanning..." : "Match shoot photos"}
                </button>
              </div>
            </div>

            {/* Lighting & Environment Strip */}
            <div className="grid gap-3 rounded-2xl border border-[#EAE5DC] bg-[#FAF9F6] p-4 sm:grid-cols-[1fr_auto] sm:items-center">
              <div>
                <label className="block text-[11px] text-[#6B6B6F]">
                  Lighting direction
                </label>
                <input
                  type="text"
                  value={lighting}
                  onChange={(e) => setLighting(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#E5E0D8] bg-white px-3 py-2 text-xs text-[#27272A] focus:border-[#4A5D52] focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5 sm:flex-col sm:items-end">
                <div className="flex gap-1">
                  {LOCATION_OPTIONS.map((loc) => (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => setLocation(loc)}
                      className={`cursor-pointer rounded-full px-2.5 py-1 text-[10px] transition ${
                        location === loc
                          ? "bg-[#18181B] text-white"
                          : "bg-white text-[#6B6B6F]"
                      }`}
                    >
                      {loc}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-[10px] text-[#6B6B6F]">Frames:</span>
                  {COUNT_OPTIONS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setShotCount(n)}
                      className={`h-6 w-6 cursor-pointer rounded-md text-[10px] ${
                        shotCount === n
                          ? "bg-[#18181B] text-white"
                          : "bg-white text-[#6B6B6F]"
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Shot Cards */}
            <div className="grid gap-3 sm:grid-cols-2">
              {shots.map((shot, i) => (
                <article
                  key={shot.id}
                  className="rounded-2xl border border-black/10 bg-white p-3.5 transition"
                  style={
                    shot.done
                      ? {
                          backgroundColor: theme.surfaceTint,
                          borderColor: theme.borderTint,
                        }
                      : undefined
                  }
                >
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setShots((prev) =>
                          prev.map((s) =>
                            s.id === shot.id ? { ...s, done: !s.done } : s
                          )
                        )
                      }
                      className="h-14 w-14 shrink-0 cursor-pointer overflow-hidden rounded-xl border border-black/10 bg-[#FAF9F6] text-xs text-[#8A8A8E]"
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
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-sm font-medium text-[#18181B]">
                          {shot.label}
                        </p>
                        <span className="rounded-full bg-[#F3F0EA] px-2 py-0.5 text-[10px] text-[#52525B]">
                          {shot.done ? "Captured" : "Planned"}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#6B6B6F]">
                        {shot.aiNote || shot.angle}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-black/5 pt-2.5 text-[11px] text-[#71717A]">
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

            {/* Add Frame */}
            <form onSubmit={addCustomShot} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={newShotLabel}
                onChange={(e) => setNewShotLabel(e.target.value)}
                placeholder="Add custom frame"
                className="flex-1 rounded-xl border border-[#E5E0D8] bg-[#FAF9F6] px-3 py-2 text-xs text-[#18181B] focus:bg-white focus:outline-none"
              />
              <input
                type="text"
                value={newShotAngle}
                onChange={(e) => setNewShotAngle(e.target.value)}
                placeholder="Angle note"
                className="rounded-xl border border-[#E5E0D8] bg-[#FAF9F6] px-3 py-2 text-xs text-[#18181B] focus:bg-white focus:outline-none sm:w-40"
              />
              <button
                type="submit"
                className="cursor-pointer rounded-xl border border-[#D6D0C6] bg-white px-4 py-2 text-xs font-medium text-[#18181B] hover:bg-[#EFECE6]"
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
