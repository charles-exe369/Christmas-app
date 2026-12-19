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
  thumbnail?: string;
  aiNote?: string;
}

const DEFAULT_PALETTE: Swatch[] = [
  { name: "Obsidian", hex: "#0A0A0A" },
  { name: "Crimson", hex: "#DC2626" },
  { name: "Charcoal", hex: "#262626" },
  { name: "Silver", hex: "#D4D4D8" },
];

const DEFAULT_SHOTS: ShotItem[] = [
  { id: "n1", label: "Full Fit — Straight On", angle: "Chest height, 1x lens", done: false },
  { id: "n2", label: "Red Accent Detail", angle: "Tight crop on fabric", done: false },
  { id: "n3", label: "Walking / Motion Frame", angle: "Low angle, slight blur", done: false },
  { id: "n4", label: "Watch & Accessories", angle: "Hands near pocket", done: false },
  { id: "n5", label: "Side Silhouette", angle: "Backlit rim light", done: false },
  { id: "n6", label: "Candid Look Away", angle: "Off-center editorial crop", done: false },
];

export function ShootPlanner() {
  const [title, setTitle] = useState("Black + Red Shoot");
  const [lighting, setLighting] = useState(
    "Harsh flash or street lamp rim light. Lock exposure low (-0.7)."
  );
  const [palette, setPalette] = useState<Swatch[]>(DEFAULT_PALETTE);
  const [shots, setShots] = useState<ShotItem[]>(DEFAULT_SHOTS);
  const [loadingMode, setLoadingMode] = useState<"generate" | "match" | null>(
    null
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const outfitInputRef = useRef<HTMLInputElement>(null);
  const batchInputRef = useRef<HTMLInputElement>(null);

  const doneCount = shots.filter((s) => s.done).length;
  const progress = Math.round((doneCount / (shots.length || 1)) * 100);

  // 1. Auto-Generate Shoot Sheet from 1 Outfit Photo
  const handleOutfitUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLoadingMode("generate");
    setStatusMsg("Analyzing outfit & building shot list...");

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

      if (data.title) setTitle(data.title);
      if (data.lighting) setLighting(data.lighting);
      if (Array.isArray(data.palette) && data.palette.length > 0) {
        setPalette(data.palette.slice(0, 4));
      }
      if (Array.isArray(data.shots) && data.shots.length > 0) {
        setShots(
          data.shots.map((s: { id: string; label: string; angle: string }) => ({
            ...s,
            done: false,
          }))
        );
      }

      setStatusMsg("Shoot sheet generated from outfit.");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not analyze outfit.");
    } finally {
      setLoadingMode(null);
      e.target.value = "";
    }
  };

  // 2. Batch Auto-Match Raw Shoot Photos to Checklist
  const handleBatchMatch = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 12);
    if (files.length === 0) return;

    setLoadingMode("match");
    setStatusMsg(`Scanning ${files.length} photos against shot list...`);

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

      const missing = shots.length - matches.length;
      setStatusMsg(
        `Auto-checked ${matches.length} shot${matches.length === 1 ? "" : "s"}${
          missing > 0 ? ` · ${missing} left to capture` : " · Sheet complete"
        }`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Batch scan failed.");
    } finally {
      setLoadingMode(null);
      e.target.value = "";
    }
  };

  const toggleManual = (id: string) => {
    setShots((prev) =>
      prev.map((s) => (s.id === id ? { ...s, done: !s.done } : s))
    );
  };

  return (
    <div className="mx-auto min-h-dvh w-full max-w-md bg-[#070707] px-5 py-8 text-[#F5F5F5]">
      {/* Hidden File Inputs */}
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

      {/* Header */}
      <header className="mb-6 flex items-center justify-between font-mono text-[10px] tracking-[0.22em] text-neutral-500 uppercase">
        <span>CHARLES.EXE</span>
        <span className="text-[#EF4444]">AI SHOOT SHEET // 12.26</span>
      </header>

      {/* Active Sheet Card */}
      <section className="relative overflow-hidden border border-white/10 bg-[#0D0D0D] p-5">
        <div className="absolute inset-x-0 top-0 h-[2px] bg-[#DC2626]" />
        <div className="flex items-start justify-between">
          <div>
            <p className="font-mono text-[9px] tracking-[0.2em] text-neutral-500 uppercase">
              Active Drop
            </p>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-white uppercase">
              {title}
            </h1>
          </div>
          <span className="font-mono text-xs text-[#EF4444]">{progress}%</span>
        </div>

        {/* Palette Swatches */}
        <div className="mt-4 grid grid-cols-4 gap-2">
          {palette.map((c, idx) => (
            <div key={`${c.hex}-${idx}`} className="space-y-1">
              <div
                className="h-6 w-full border border-white/15"
                style={{ backgroundColor: c.hex }}
              />
              <p className="truncate font-mono text-[8px] tracking-wider text-neutral-400 uppercase">
                {c.name}
              </p>
            </div>
          ))}
        </div>

        {/* Lighting Note */}
        <p className="mt-4 border-t border-white/10 pt-3 text-xs leading-relaxed text-neutral-300">
          <span className="font-mono text-[9px] tracking-[0.16em] text-[#EF4444] uppercase">
            Light:{" "}
          </span>
          {lighting}
        </p>

        {/* Progress Bar */}
        <div className="mt-4 h-[3px] w-full bg-white/10">
          <div
            className="h-full bg-[#DC2626] transition-all duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
      </section>

      {/* AI Action Buttons */}
      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <button
          type="button"
          disabled={loadingMode !== null}
          onClick={() => outfitInputRef.current?.click()}
          className="cursor-pointer border border-white/20 bg-[#0D0D0D] py-3 font-mono text-[10px] tracking-[0.16em] text-white uppercase transition hover:border-white/40 disabled:opacity-40"
        >
          {loadingMode === "generate" ? "Analyzing..." : "1. Setup From Fit"}
        </button>
        <button
          type="button"
          disabled={loadingMode !== null}
          onClick={() => batchInputRef.current?.click()}
          className="cursor-pointer bg-[#DC2626] py-3 font-mono text-[10px] font-semibold tracking-[0.16em] text-white uppercase transition hover:bg-[#B91C1C] disabled:opacity-40"
        >
          {loadingMode === "match" ? "Scanning..." : "2. Auto-Tick Photos"}
        </button>
      </div>

      {/* Live Status / Error Line */}
      {statusMsg && (
        <p className="mt-3 break-words font-mono text-[10px] tracking-[0.12em] text-[#EF4444] uppercase">
          {statusMsg}
        </p>
      )}

      {/* Shot List / Contact Sheet */}
      <section className="mt-5 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="font-mono text-[10px] tracking-[0.2em] text-neutral-400 uppercase">
            Contact Sheet ({doneCount}/{shots.length})
          </h2>
        </div>

        <div className="space-y-2">
          {shots.map((shot) => (
            <button
              key={shot.id}
              type="button"
              onClick={() => toggleManual(shot.id)}
              className={`flex w-full cursor-pointer items-center justify-between gap-3 border px-3.5 py-3 text-left transition ${
                shot.done
                  ? "border-[#DC2626]/40 bg-[#DC2626]/10"
                  : "border-white/10 bg-[#0D0D0D] hover:border-white/25"
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                {shot.thumbnail ? (
                  <img
                    src={shot.thumbnail}
                    alt={shot.label}
                    className="h-11 w-11 shrink-0 border border-[#DC2626]/60 object-cover"
                  />
                ) : (
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-white/10 bg-[#070707] font-mono text-[9px] text-neutral-600 uppercase">
                    RAW
                  </div>
                )}
                <div className="min-w-0">
                  <p
                    className={`truncate text-sm font-medium ${
                      shot.done ? "text-neutral-200" : "text-white"
                    }`}
                  >
                    {shot.label}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-[9px] tracking-wider text-neutral-500 uppercase">
                    {shot.aiNote ? shot.aiNote : shot.angle}
                  </p>
                </div>
              </div>
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center border font-mono text-[10px] ${
                  shot.done
                    ? "border-[#DC2626] bg-[#DC2626] text-white"
                    : "border-white/25 text-transparent"
                }`}
              >
                ✓
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
