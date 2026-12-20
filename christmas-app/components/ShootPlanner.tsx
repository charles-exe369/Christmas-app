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

interface OutfitSlots {
  top: string;
  bottom: string;
  footwear: string;
  accessories: string;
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

  if (valid.length === 0) {
    return {
      accent: fallback,
      accentText: "#FFFFFF",
      canvas: "#F6F4EF",
      surfaceTint: "rgba(74, 93, 82, 0.07)",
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
  const canvas = `rgb(${Math.round(246 * 0.92 + r * 0.08)}, ${Math.round(
    244 * 0.92 + g * 0.08
  )}, ${Math.round(239 * 0.92 + b * 0.08)})`;

  return {
    accent,
    accentText,
    canvas,
    surfaceTint: alphaHex(accent, 0.08),
    borderTint: alphaHex(accent, 0.28),
  };
}

export function ShootPlanner() {
  const [title, setTitle] = useState("Morning Study");
  const [lighting, setLighting] = useState(
    "Open shade or diffused window light. Meter for highlights and keep shadows soft."
  );
  const [palette, setPalette] = useState<Swatch[]>(DEFAULT_PALETTE);
  const [shots, setShots] = useState<ShotItem[]>(DEFAULT_SHOTS);
  const [loadingMode, setLoadingMode] = useState<
    "outfit" | "generate" | "match" | null
  >(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  // Outfit planner state
  const [setupTab, setSetupTab] = useState<"outfit" | "photo">("outfit");
  const [outfit, setOutfit] = useState<OutfitSlots>({
    top: "",
    bottom: "",
    footwear: "",
    accessories: "",
  });
  const [stylingNote, setStylingNote] = useState<string | null>(null);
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
  const theme = buildOutfitTheme(palette);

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

  const updateSlot = (key: keyof OutfitSlots, value: string) => {
    setOutfit((prev) => ({ ...prev, [key]: value }));
  };

  const formatOutfitSummary = () => {
    return [
      outfit.top.trim() && `Top: ${outfit.top.trim()}`,
      outfit.bottom.trim() && `Bottom: ${outfit.bottom.trim()}`,
      outfit.footwear.trim() && `Footwear: ${outfit.footwear.trim()}`,
      outfit.accessories.trim() && `Accessories: ${outfit.accessories.trim()}`,
    ]
      .filter(Boolean)
      .join(" · ");
  };

  // 1A. AI Complete Missing Outfit Pieces
  const handleCompleteOutfit = async () => {
    const hasAny = Object.values(outfit).some((v) => v.trim().length > 0);
    setLoadingMode("outfit");
    setNotice(
      hasAny
        ? "Balancing proportions and completing missing pieces..."
        : "Drafting a balanced outfit for this vibe..."
    );

    try {
      const res = await fetch("/api/shoot-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "outfit",
          outfit: { ...outfit, vibe },
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP ${res.status}`);
      }

      const data = await res.json();
      setOutfit({
        top: data.top || outfit.top,
        bottom: data.bottom || outfit.bottom,
        footwear: data.footwear || outfit.footwear,
        accessories: data.accessories || outfit.accessories,
      });
      if (data.stylingNote) setStylingNote(data.stylingNote);
      setNotice("Outfit completed. Tweak any piece before generating your shoot.");
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : "Could not complete outfit.",
        true
      );
    } finally {
      setLoadingMode(null);
    }
  };

  // 1B. Generate Shoot Sheet from Outfit Planner
  const handleBriefGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const summary = formatOutfitSummary();
    if (!summary) {
      setNotice("Add at least one piece to your outfit first.", true);
      return;
    }

    setLoadingMode("generate");
    setNotice("Building palette, lighting note, and shot sequence...");

    try {
      const res = await fetch("/api/shoot-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "brief",
          brief: {
            outfit: summary,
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
      setNotice("Shoot plan and theme updated from your outfit.");
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : "Could not build shoot sheet.",
        true
      );
    } finally {
      setLoadingMode(null);
    }
  };

  // 1C. Generate Shoot Sheet from Outfit Photo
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
      setNotice("Plan and theme updated from your reference photo.");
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

      <div className="mx-auto max-w-6xl px-6 py-10 lg:px-10 lg:py-14">
        {/* Calm Editorial Header */}
        <header className="flex flex-col gap-4 border-b border-black/10 pb-7 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs tracking-[0.18em] text-[#6B6B6F] uppercase">
              Outfit &amp; Shoot Planner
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
              <div className="h-1.5 w-28 overflow-hidden rounded-full bg-black/10">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${progress}%`,
                    backgroundColor: theme.accent,
                  }}
                />
              </div>
              <span className="text-xs tabular-nums text-[#6B6B6F]">
                {progress}%
              </span>
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <div className="mt-8 grid gap-8 lg:grid-cols-[380px_1fr] lg:items-start">
          {/* Left Column: Mood, Outfit Planner & Photo Match */}
          <aside className="space-y-6">
            <section className="rounded-2xl border border-black/10 bg-white/95 p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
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

              <div className="mt-5 border-t border-black/5 pt-4">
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

            {/* Outfit Planner Card */}
            <section className="rounded-2xl border border-black/10 bg-white/95 p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-medium tracking-[0.14em] text-[#6B6B6F] uppercase">
                  Outfit Planner
                </h2>
                <div className="inline-flex rounded-full bg-[#F3F0EA] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setSetupTab("outfit")}
                    className={`cursor-pointer rounded-full px-3 py-1 transition ${
                      setupTab === "outfit"
                        ? "bg-white text-[#18181B] shadow-xs"
                        : "text-[#6B6B6F] hover:text-[#18181B]"
                    }`}
                  >
                    Build Fit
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
                    From Photo
                  </button>
                </div>
              </div>

              {setupTab === "outfit" ? (
                <form onSubmit={handleBriefGenerate} className="mt-5 space-y-3.5">
                  <div>
                    <label className="block text-xs text-[#52525B]">
                      Top / Layer
                    </label>
                    <input
                      type="text"
                      value={outfit.top}
                      onChange={(e) => updateSlot("top", e.target.value)}
                      placeholder="e.g. Charcoal cropped overshirt"
                      className="mt-1 w-full rounded-xl border border-[#E5E0D8] bg-[#FAF9F6] px-3.5 py-2 text-sm text-[#18181B] placeholder:text-[#A1A1AA] focus:border-[#4A5D52] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-[#52525B]">Bottom</label>
                    <input
                      type="text"
                      value={outfit.bottom}
                      onChange={(e) => updateSlot("bottom", e.target.value)}
                      placeholder="e.g. Double-pleated wide-leg trousers"
                      className="mt-1 w-full rounded-xl border border-[#E5E0D8] bg-[#FAF9F6] px-3.5 py-2 text-sm text-[#18181B] placeholder:text-[#A1A1AA] focus:border-[#4A5D52] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-[#52525B]">
                      Footwear
                    </label>
                    <input
                      type="text"
                      value={outfit.footwear}
                      onChange={(e) => updateSlot("footwear", e.target.value)}
                      placeholder="e.g. Black leather loafers"
                      className="mt-1 w-full rounded-xl border border-[#E5E0D8] bg-[#FAF9F6] px-3.5 py-2 text-sm text-[#18181B] placeholder:text-[#A1A1AA] focus:border-[#4A5D52] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-[#52525B]">
                      Accessories
                    </label>
                    <input
                      type="text"
                      value={outfit.accessories}
                      onChange={(e) => updateSlot("accessories", e.target.value)}
                      placeholder="e.g. Silver Casio watch, rings"
                      className="mt-1 w-full rounded-xl border border-[#E5E0D8] bg-[#FAF9F6] px-3.5 py-2 text-sm text-[#18181B] placeholder:text-[#A1A1AA] focus:border-[#4A5D52] focus:bg-white focus:outline-none"
                    />
                  </div>

                  {stylingNote && (
                    <p
                      className="rounded-xl px-3.5 py-2.5 text-xs leading-relaxed text-[#3F3F46]"
                      style={{ backgroundColor: theme.surfaceTint }}
                    >
                      {stylingNote}
                    </p>
                  )}

                  <div className="pt-1">
                    <span className="block text-xs text-[#52525B]">Vibe</span>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {VIBE_OPTIONS.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setVibe(opt)}
                          className="cursor-pointer rounded-full border border-[#E5E0D8] bg-[#FAF9F6] px-3 py-1 text-xs text-[#52525B] transition hover:border-[#C8C2B8]"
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
                          className="cursor-pointer rounded-full border border-[#E5E0D8] bg-[#FAF9F6] px-3 py-1 text-xs text-[#52525B] transition hover:border-[#C8C2B8]"
                          style={
                            location === opt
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

                  <div className="grid grid-cols-2 gap-2.5 pt-2">
                    <button
                      type="button"
                      disabled={loadingMode !== null}
                      onClick={handleCompleteOutfit}
                      className="cursor-pointer rounded-xl border border-[#D6D0C6] bg-[#FAF9F6] py-2.5 text-xs font-medium text-[#18181B] transition hover:bg-[#EFECE6] disabled:opacity-40"
                    >
                      {loadingMode === "outfit"
                        ? "Styling..."
                        : "Complete my fit"}
                    </button>
                    <button
                      type="submit"
                      disabled={loadingMode !== null}
                      className="cursor-pointer rounded-xl bg-[#18181B] py-2.5 text-xs font-medium text-white transition hover:bg-[#27272A] disabled:opacity-40"
                    >
                      {loadingMode === "generate"
                        ? "Drafting..."
                        : "Generate shoot plan"}
                    </button>
                  </div>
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

              <div className="mt-4 border-t border-black/5 pt-4">
                <button
                  type="button"
                  disabled={loadingMode !== null}
                  onClick={() => batchInputRef.current?.click()}
                  className="w-full cursor-pointer rounded-xl py-2.5 text-sm font-medium transition hover:opacity-90 disabled:opacity-40"
                  style={{
                    backgroundColor: theme.accent,
                    color: theme.accentText,
                  }}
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
                  className="rounded-2xl border border-black/10 bg-white/95 p-4 transition"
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
                      onClick={() => toggleDone(shot.id)}
                      className="relative h-16 w-16 shrink-0 cursor-pointer overflow-hidden rounded-xl border border-black/10 bg-[#FAF9F6]"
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
                            shot.done ? "" : "bg-[#F3F0EA] text-[#71717A]"
                          }`}
                          style={
                            shot.done
                              ? {
                                  backgroundColor: theme.surfaceTint,
                                  color: theme.accent,
                                }
                              : undefined
                          }
                        >
                          {shot.done ? "Captured" : "Planned"}
                        </span>
                      </div>

                      <p className="mt-1 text-xs leading-relaxed text-[#6B6B6F]">
                        {shot.aiNote || shot.angle}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-black/5 pt-3 text-xs text-[#71717A]">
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
              className="flex flex-col gap-2.5 rounded-2xl border border-dashed border-black/15 bg-white/60 p-4 sm:flex-row sm:items-center"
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
