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
  baseTop: string;
  baseBottom: string;
  headwear: string;
  eyewear: string;
  wristHands: string;
  footwear: string;
  stylingMove: string;
  palette: Swatch[];
}

interface TasteExample {
  baseTop: string;
  baseBottom: string;
  footwear: string;
  stylingMove: string;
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

type OutfitStage = "setup" | "options" | "board";
type ShootStage = "frames" | "review";

const STORAGE_KEY = "studio_planner_taste_v2";

const DEFAULT_PALETTE: Swatch[] = [
  { name: "Oat", hex: "#E7E2D8" },
  { name: "Charcoal", hex: "#27272A" },
  { name: "Sage", hex: "#4A5D52" },
  { name: "Clay", hex: "#A46B56" },
];

const DEFAULT_EXAMPLES: TasteExample[] = [
  {
    baseTop: "black boxy tee",
    baseBottom: "grey wide-leg pants",
    footwear: "black loafers",
    stylingMove: "half-tuck, sleeves pushed once",
  },
];

const INITIAL_OUTFIT: OutfitConcept = {
  id: "base",
  name: "Pleated Study",
  angleTag: "Base + styling",
  baseTop: "cropped black top",
  baseBottom: "grey wide-leg pants",
  headwear: "low cap",
  eyewear: "clear frames",
  wristHands: "silver watch, two rings",
  footwear: "black loafers",
  stylingMove: "half-tuck, cuff stacked at ankle",
  palette: DEFAULT_PALETTE,
};

const DEFAULT_SHOTS: ShotItem[] = [
  { id: "n1", label: "Full Silhouette", angle: "Eye level, clean background", done: false },
  { id: "n2", label: "Base & Tuck", angle: "Waistline crop showing drape", done: false },
  { id: "n3", label: "Styling Details", angle: "Watch, rings, and frames", done: false },
  { id: "n4", label: "Footwear & Hem", angle: "Low angle at trouser break", done: false },
  { id: "n5", label: "Side Profile", angle: "Soft edge light along silhouette", done: false },
  { id: "n6", label: "Editorial Pause", angle: "Off-camera gaze, calm space", done: false },
];

const AESTHETICS = ["Editorial", "Simple Minimal", "Relaxed Tailored", "Street Quiet"];
const LOCATIONS = ["Open Shade", "Morning Light", "Soft Indoors", "Dusk"];
const SHOT_COUNTS = [4, 6, 8];

function clampWords(value: string, maxWords = 6) {
  const words = value.trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return value.trim();
  return words.slice(0, maxWords).join(" ");
}

function normalizeConcept(raw: Partial<OutfitConcept>, index: number): OutfitConcept {
  return {
    id: raw.id || `look-${index}`,
    name: clampWords(raw.name || "Untitled Look", 4),
    angleTag: clampWords(raw.angleTag || "Styling", 3),
    baseTop: clampWords(raw.baseTop || "plain tee", 5),
    baseBottom: clampWords(raw.baseBottom || "wide trousers", 5),
    headwear: clampWords(raw.headwear || "none", 4),
    eyewear: clampWords(raw.eyewear || "none", 4),
    wristHands: clampWords(raw.wristHands || "watch", 5),
    footwear: clampWords(raw.footwear || "loafers", 5),
    stylingMove: clampWords(raw.stylingMove || "relaxed tuck", 7),
    palette:
      Array.isArray(raw.palette) && raw.palette.length > 0
        ? raw.palette.slice(0, 4)
        : DEFAULT_PALETTE,
  };
}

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
  // Focused stage controls (nothing stacks all at once)
  const [outfitStage, setOutfitStage] = useState<OutfitStage>("setup");
  const [shootStage, setShootStage] = useState<ShootStage>("frames");

  // Teachable taste memory
  const [aesthetic, setAesthetic] = useState("Editorial");
  const [tasteRules, setTasteRules] = useState(
    "Short labels only. Keep silhouettes clean and uncrowded."
  );
  const [examples, setExamples] = useState<TasteExample[]>(DEFAULT_EXAMPLES);

  // Outfit exploration & live flat-lay mockup
  const [piecesInput, setPiecesInput] = useState("");
  const [concepts, setConcepts] = useState<OutfitConcept[]>([]);
  const [activeOutfit, setActiveOutfit] = useState<OutfitConcept>(INITIAL_OUTFIT);
  const [refineNote, setRefineNote] = useState("");

  // Shoot planner
  const [title, setTitle] = useState("Pleated Study");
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
      if (Array.isArray(saved.examples) && saved.examples.length > 0) {
        setExamples(saved.examples.slice(0, 3));
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ aesthetic, tasteRules, examples })
      );
    } catch {
      // ignore storage errors
    }
  }, [aesthetic, tasteRules, examples]);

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
        ? `Styling ${pieces.length} piece${pieces.length > 1 ? "s" : ""} into options...`
        : "Generating full base + styling options..."
    );

    try {
      const res = await fetch("/api/shoot-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "concepts",
          pieces,
          taste: { aesthetic, rules: tasteRules, examples },
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP ${res.status}`);
      }
      const data = await res.json();
      const nextConcepts: OutfitConcept[] = Array.isArray(data.concepts)
        ? data.concepts.map((c: Partial<OutfitConcept>, i: number) =>
            normalizeConcept(c, i)
          )
        : [];
      setConcepts(nextConcepts);
      if (nextConcepts[0]) {
        setActiveOutfit(nextConcepts[0]);
        setTitle(nextConcepts[0].name);
      }
      setOutfitStage("options");
      setNotice("Choose a styling option to open its flat-lay board.");
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : "Could not generate outfits.",
        true
      );
    } finally {
      setLoadingMode(null);
    }
  };

  const handleSelectOption = (concept: OutfitConcept) => {
    setActiveOutfit(concept);
    setTitle(concept.name);
    setOutfitStage("board");
    setNotice(`Loaded ${concept.name} into the flat-lay board.`);
  };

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
          taste: { aesthetic, rules: tasteRules, examples },
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP ${res.status}`);
      }
      const raw = await res.json();
      const updated = normalizeConcept(raw, 0);
      setActiveOutfit(updated);
      setTitle(updated.name);
      setConcepts((prev) =>
        prev.some((c) => c.id === updated.id)
          ? prev.map((c) => (c.id === updated.id ? updated : c))
          : [updated, ...prev]
      );
      setRefineNote("");
      setNotice("Flat-lay updated.");
    } catch (err) {
      setNotice(
        err instanceof Error ? err.message : "Could not refine look.",
        true
      );
    } finally {
      setLoadingMode(null);
    }
  };

  const handleSaveExample = () => {
    const next: TasteExample = {
      baseTop: activeOutfit.baseTop,
      baseBottom: activeOutfit.baseBottom,
      footwear: activeOutfit.footwear,
      stylingMove: activeOutfit.stylingMove,
    };
    setExamples((prev) => [next, ...prev].slice(0, 3));
    setNotice("Saved this look as a style example for future generations.");
  };

  const handleBuildShootFromOutfit = async () => {
    const summary = [
      `Base: ${activeOutfit.baseTop} + ${activeOutfit.baseBottom}`,
      activeOutfit.headwear !== "none" && `Headwear: ${activeOutfit.headwear}`,
      activeOutfit.eyewear !== "none" && `Eyewear: ${activeOutfit.eyewear}`,
      `Wrist/Hands: ${activeOutfit.wristHands}`,
      `Footwear: ${activeOutfit.footwear}`,
      `Styling move: ${activeOutfit.stylingMove}`,
    ]
      .filter(Boolean)
      .join(" · ");

    setLoadingMode("shoot");
    setNotice("Syncing shot list and lighting...");

    try {
      const res = await fetch("/api/shoot-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "brief",
          brief: { outfit: summary, location, shotCount },
          taste: { aesthetic, rules: tasteRules, examples },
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
      setShootStage("frames");
      setNotice("Shoot plan locked to your flat-lay look.");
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
          taste: { aesthetic, rules: tasteRules, examples },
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
      setShootStage("frames");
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
      setShootStage("review");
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

  const updateField = (
    key: keyof Omit<OutfitConcept, "id" | "palette">,
    value: string
  ) => {
    setActiveOutfit((prev) => ({ ...prev, [key]: value }));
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
        {/* Header */}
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

        {/* 50/50 Studio with Stage Switching */}
        <div className="mt-8 grid gap-8 xl:grid-cols-2 xl:items-start">
          {/* LEFT 50%: OUTFIT PLANNER (1 stage at a time) */}
          <section className="space-y-6 rounded-3xl border border-black/10 bg-white/95 p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-2xl text-[#18181B]">
                  Outfit Planner
                </h2>
                <p className="mt-1 text-sm text-[#52525B]">
                  {outfitStage === "setup" &&
                    "Start with one piece, a few pieces, or leave it blank."}
                  {outfitStage === "options" &&
                    "Pick a direction to open its flat-lay board."}
                  {outfitStage === "board" &&
                    `${activeOutfit.name} · ${activeOutfit.stylingMove}`}
                </p>
              </div>

              {/* Section Switcher */}
              <div className="flex rounded-xl border border-[#E5E0D8] bg-[#FAF9F6] p-1 text-sm">
                <button
                  type="button"
                  onClick={() => setOutfitStage("setup")}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 transition ${
                    outfitStage === "setup"
                      ? "bg-[#18181B] text-white"
                      : "text-[#52525B] hover:text-[#18181B]"
                  }`}
                >
                  Brief
                </button>
                <button
                  type="button"
                  disabled={concepts.length === 0}
                  onClick={() => setOutfitStage("options")}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 transition disabled:opacity-40 ${
                    outfitStage === "options"
                      ? "bg-[#18181B] text-white"
                      : "text-[#52525B] hover:text-[#18181B]"
                  }`}
                >
                  Options ({concepts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setOutfitStage("board")}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 transition ${
                    outfitStage === "board"
                      ? "bg-[#18181B] text-white"
                      : "text-[#52525B] hover:text-[#18181B]"
                  }`}
                >
                  Flat-Lay
                </button>
              </div>
            </div>

            {/* STAGE 1: BRIEF & TASTE */}
            {outfitStage === "setup" && (
              <div className="space-y-5 rounded-2xl border border-[#EAE5DC] bg-[#FAF9F6] p-5">
                <div>
                  <label className="block text-sm font-medium text-[#27272A]">
                    Pieces you already have
                  </label>
                  <input
                    type="text"
                    value={piecesInput}
                    onChange={(e) => setPiecesInput(e.target.value)}
                    placeholder="e.g. grey wide-leg pants, silver watch"
                    className="mt-2 w-full rounded-xl border border-[#E5E0D8] bg-white px-4 py-3 text-sm text-[#18181B] placeholder:text-[#A1A1AA] focus:border-[#4A5D52] focus:outline-none"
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
                    Taste rules ({examples.length} saved example
                    {examples.length === 1 ? "" : "s"})
                  </label>
                  <input
                    type="text"
                    value={tasteRules}
                    onChange={(e) => setTasteRules(e.target.value)}
                    placeholder="Teach it your preferred length, fit, or limits"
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
                    {loadingMode === "concepts"
                      ? "Generating..."
                      : "Style my pieces"}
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
            )}

            {/* STAGE 2: STYLING OPTIONS */}
            {outfitStage === "options" && (
              <div className="space-y-4">
                <div className="grid gap-3.5 sm:grid-cols-2">
                  {concepts.map((concept) => {
                    const selected = activeOutfit.id === concept.id;
                    return (
                      <button
                        key={concept.id}
                        type="button"
                        onClick={() => handleSelectOption(concept)}
                        className="cursor-pointer rounded-2xl border p-4 text-left transition"
                        style={
                          selected
                            ? {
                                backgroundColor: theme.surfaceTint,
                                borderColor: theme.accent,
                              }
                            : {
                                backgroundColor: "#FAF9F6",
                                borderColor: "#E5E0D8",
                              }
                        }
                      >
                        <p className="text-base font-medium text-[#18181B]">
                          {concept.name}
                        </p>
                        <p className="mt-1.5 text-sm text-[#52525B]">
                          {concept.baseTop} + {concept.baseBottom}
                        </p>
                        <p className="mt-1 text-sm text-[#71717A]">
                          {concept.stylingMove}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <div className="flex justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => setOutfitStage("setup")}
                    className="cursor-pointer rounded-xl border border-[#D6D0C6] bg-white px-4 py-2.5 text-sm font-medium text-[#18181B] hover:bg-[#EFECE6]"
                  >
                    Back to brief
                  </button>
                  <button
                    type="button"
                    onClick={() => setOutfitStage("board")}
                    className="cursor-pointer rounded-xl bg-[#18181B] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#27272A]"
                  >
                    Open flat-lay
                  </button>
                </div>
              </div>
            )}

            {/* STAGE 3: FLAT-LAY BOARD & REFINEMENT */}
            {outfitStage === "board" && (
              <div className="space-y-5 rounded-2xl border border-[#EAE5DC] bg-[#FAF9F6] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      setOutfitStage(concepts.length > 0 ? "options" : "setup")
                    }
                    className="cursor-pointer rounded-xl border border-[#D6D0C6] bg-white px-3.5 py-2 text-sm font-medium text-[#18181B] hover:bg-[#EFECE6]"
                  >
                    {concepts.length > 0 ? "Change option" : "Edit brief"}
                  </button>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleSaveExample}
                      className="cursor-pointer rounded-xl border border-[#D6D0C6] bg-white px-3.5 py-2 text-sm font-medium text-[#18181B] hover:bg-[#EFECE6]"
                    >
                      Teach taste
                    </button>
                    <button
                      type="button"
                      disabled={loadingMode !== null}
                      onClick={handleBuildShootFromOutfit}
                      className="cursor-pointer rounded-xl px-4 py-2 text-sm font-medium transition hover:opacity-90 disabled:opacity-40"
                      style={{
                        backgroundColor: theme.accent,
                        color: theme.accentText,
                      }}
                    >
                      {loadingMode === "shoot"
                        ? "Syncing..."
                        : "Lock into shoot"}
                    </button>
                  </div>
                </div>

                {/* Visual Flat-Lay Arrangement */}
                <div className="grid gap-3 rounded-2xl border border-black/10 bg-white p-4 sm:grid-cols-3">
                  <div className="rounded-xl border border-[#EAE5DC] bg-[#FAF9F6] p-3.5">
                    <p className="text-xs text-[#71717A]">Headwear</p>
                    <p className="mt-1 text-sm font-medium text-[#18181B]">
                      {activeOutfit.headwear}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#EAE5DC] bg-[#FAF9F6] p-3.5">
                    <p className="text-xs text-[#71717A]">Eyewear</p>
                    <p className="mt-1 text-sm font-medium text-[#18181B]">
                      {activeOutfit.eyewear}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#EAE5DC] bg-[#FAF9F6] p-3.5">
                    <p className="text-xs text-[#71717A]">Watch &amp; Rings</p>
                    <p className="mt-1 text-sm font-medium text-[#18181B]">
                      {activeOutfit.wristHands}
                    </p>
                  </div>

                  <div
                    className="rounded-xl border p-4 sm:col-span-3"
                    style={{
                      backgroundColor: theme.surfaceTint,
                      borderColor: theme.borderTint,
                    }}
                  >
                    <p className="text-xs text-[#52525B]">Base — Top</p>
                    <p className="mt-1 text-base font-medium text-[#18181B]">
                      {activeOutfit.baseTop}
                    </p>
                  </div>

                  <div
                    className="rounded-xl border p-4 sm:col-span-2"
                    style={{
                      backgroundColor: theme.surfaceTint,
                      borderColor: theme.borderTint,
                    }}
                  >
                    <p className="text-xs text-[#52525B]">Base — Bottom</p>
                    <p className="mt-1 text-base font-medium text-[#18181B]">
                      {activeOutfit.baseBottom}
                    </p>
                  </div>

                  <div className="rounded-xl border border-[#EAE5DC] bg-[#FAF9F6] p-4">
                    <p className="text-xs text-[#71717A]">Footwear</p>
                    <p className="mt-1 text-base font-medium text-[#18181B]">
                      {activeOutfit.footwear}
                    </p>
                  </div>
                </div>

                {/* Editable Slots */}
                <div className="grid gap-3 sm:grid-cols-2">
                  {(
                    [
                      ["baseTop", "Base Top"],
                      ["baseBottom", "Base Bottom"],
                      ["headwear", "Headwear"],
                      ["eyewear", "Eyewear"],
                      ["wristHands", "Watch & Rings"],
                      ["footwear", "Footwear"],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key}>
                      <label className="block text-sm text-[#52525B]">
                        {label}
                      </label>
                      <input
                        type="text"
                        value={activeOutfit[key]}
                        onChange={(e) => updateField(key, e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-[#E5E0D8] bg-white px-3.5 py-2 text-sm text-[#18181B] focus:border-[#4A5D52] focus:outline-none"
                      />
                    </div>
                  ))}
                </div>

                <form onSubmit={handleRefineOutfit} className="flex gap-2.5">
                  <input
                    type="text"
                    value={refineNote}
                    onChange={(e) => setRefineNote(e.target.value)}
                    placeholder="Refine styling (e.g. drop cap, add tinted frames)"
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
            )}
          </section>

          {/* RIGHT 50%: SHOOT PLANNER (Frames vs. Review) */}
          <section className="space-y-6 rounded-3xl border border-black/10 bg-white/95 p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-2xl text-[#18181B]">
                  Shoot Sequence
                </h2>
                <p className="mt-1 text-sm text-[#52525B]">
                  {shootStage === "frames"
                    ? "Tap a frame to mark it captured, or pin ones to keep."
                    : `${doneCount} of ${shots.length} frames matched after shooting.`}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex rounded-xl border border-[#E5E0D8] bg-[#FAF9F6] p-1 text-sm">
                  <button
                    type="button"
                    onClick={() => setShootStage("frames")}
                    className={`cursor-pointer rounded-lg px-3 py-1.5 transition ${
                      shootStage === "frames"
                        ? "bg-[#18181B] text-white"
                        : "text-[#52525B] hover:text-[#18181B]"
                    }`}
                  >
                    Frames
                  </button>
                  <button
                    type="button"
                    onClick={() => setShootStage("review")}
                    className={`cursor-pointer rounded-lg px-3 py-1.5 transition ${
                      shootStage === "review"
                        ? "bg-[#18181B] text-white"
                        : "text-[#52525B] hover:text-[#18181B]"
                    }`}
                  >
                    Review ({doneCount})
                  </button>
                </div>

                <button
                  type="button"
                  disabled={loadingMode !== null}
                  onClick={() => outfitInputRef.current?.click()}
                  className="cursor-pointer rounded-xl border border-[#D6D0C6] bg-[#FAF9F6] px-3.5 py-2 text-sm font-medium text-[#18181B] hover:bg-[#EFECE6] disabled:opacity-40"
                >
                  {loadingMode === "photo" ? "Reading..." : "Import"}
                </button>
                <button
                  type="button"
                  disabled={loadingMode !== null}
                  onClick={() => batchInputRef.current?.click()}
                  className="cursor-pointer rounded-xl bg-[#18181B] px-3.5 py-2 text-sm font-medium text-white hover:bg-[#27272A] disabled:opacity-40"
                >
                  {loadingMode === "match" ? "Scanning..." : "Match photos"}
                </button>
              </div>
            </div>

            {shootStage === "frames" ? (
              <>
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
                                s.id === shot.id
                                  ? { ...s, locked: !s.locked }
                                  : s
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
                            setShots((prev) =>
                              prev.filter((s) => s.id !== shot.id)
                            )
                          }
                          className="cursor-pointer hover:text-[#9A5B47]"
                        >
                          Remove
                        </button>
                      </div>
                    </article>
                  ))}
                </div>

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
              </>
            ) : (
              <div className="space-y-4 rounded-2xl border border-[#EAE5DC] bg-[#FAF9F6] p-5">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-[#52525B]">
                    Matched captures ({doneCount}/{shots.length})
                  </p>
                  <button
                    type="button"
                    onClick={() => batchInputRef.current?.click()}
                    className="cursor-pointer rounded-xl bg-[#18181B] px-3.5 py-2 text-sm font-medium text-white hover:bg-[#27272A]"
                  >
                    Match more photos
                  </button>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  {shots
                    .filter((s) => s.done || s.thumbnail)
                    .map((shot) => (
                      <div
                        key={shot.id}
                        className="rounded-2xl border border-black/10 bg-white p-3.5"
                      >
                        {shot.thumbnail && (
                          <img
                            src={shot.thumbnail}
                            alt={shot.label}
                            className="mb-3 h-36 w-full rounded-xl object-cover"
                          />
                        )}
                        <p className="text-sm font-medium text-[#18181B]">
                          {shot.label}
                        </p>
                        <p className="mt-0.5 text-xs text-[#6B6B6F]">
                          {shot.aiNote || shot.angle}
                        </p>
                      </div>
                    ))}
                </div>

                {shots.every((s) => !s.done && !s.thumbnail) && (
                  <p className="py-8 text-center text-sm text-[#6B6B6F]">
                    No captures matched yet. Switch to Frames or click Match
                    photos.
                  </p>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
