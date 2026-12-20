import { NextResponse } from "next/server";

const MODEL = "gemini-3.5-flash-lite";

const SHEET_SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    lighting: { type: "STRING" },
    palette: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          hex: { type: "STRING" },
        },
        required: ["name", "hex"],
      },
    },
    shots: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          id: { type: "STRING" },
          label: { type: "STRING" },
          angle: { type: "STRING" },
        },
        required: ["id", "label", "angle"],
      },
    },
  },
  required: ["title", "lighting", "palette", "shots"],
};

const OUTFIT_CONCEPT_PROPS = {
  id: { type: "STRING" },
  name: { type: "STRING" },
  angleTag: { type: "STRING" },
  baseTop: { type: "STRING" },
  baseBottom: { type: "STRING" },
  headwear: { type: "STRING" },
  eyewear: { type: "STRING" },
  wristHands: { type: "STRING" },
  footwear: { type: "STRING" },
  stylingMove: { type: "STRING" },
  palette: {
    type: "ARRAY",
    items: {
      type: "OBJECT",
      properties: {
        name: { type: "STRING" },
        hex: { type: "STRING" },
      },
      required: ["name", "hex"],
    },
  },
};

const CONCEPTS_SCHEMA = {
  type: "OBJECT",
  properties: {
    concepts: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: OUTFIT_CONCEPT_PROPS,
        required: [
          "id",
          "name",
          "angleTag",
          "baseTop",
          "baseBottom",
          "headwear",
          "eyewear",
          "wristHands",
          "footwear",
          "stylingMove",
          "palette",
        ],
      },
    },
  },
  required: ["concepts"],
};

const REFINE_SCHEMA = {
  type: "OBJECT",
  properties: OUTFIT_CONCEPT_PROPS,
  required: [
    "id",
    "name",
    "angleTag",
    "baseTop",
    "baseBottom",
    "headwear",
    "eyewear",
    "wristHands",
    "footwear",
    "stylingMove",
    "palette",
  ],
};

async function callGemini(parts: unknown[], responseSchema: Record<string, unknown>) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is missing in .env.local");
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema,
      },
    }),
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const errMsg = data?.error?.message || JSON.stringify(data);
    throw new Error(`HTTP ${res.status}: ${errMsg}`);
  }

  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error("Empty response from Gemini API");
  }

  return JSON.parse(text);
}

function buildTasteBlock(taste?: {
  aesthetic?: string;
  rules?: string;
  examples?: {
    baseTop: string;
    baseBottom: string;
    footwear: string;
    stylingMove: string;
  }[];
}) {
  const aesthetic = taste?.aesthetic?.trim() || "Editorial";
  const rules = taste?.rules?.trim();
  const examples = Array.isArray(taste?.examples) ? taste.examples.slice(0, 3) : [];

  const exampleLines = examples.length
    ? `Approved examples (match this exact brevity):\n${examples
        .map(
          (ex) =>
            `- baseTop: "${ex.baseTop}" | baseBottom: "${ex.baseBottom}" | footwear: "${ex.footwear}" | stylingMove: "${ex.stylingMove}"`
        )
        .join("\n")}`
    : `Examples: baseTop: "black boxy tee" | baseBottom: "grey wide-leg pants" | footwear: "black loafers" | stylingMove: "half-tuck, sleeves pushed once"`;

  return [
    `Aesthetic: ${aesthetic}`,
    "Strict brevity: baseTop, baseBottom, headwear, eyewear, wristHands, and footwear MUST each be 2-5 words. No essays, no marketing adjectives.",
    "Separate the base (top + bottom) from styling details (headwear, eyewear, watch/rings, footwear, and how it is worn).",
    exampleLines,
    rules ? `Learned taste rules: ${rules}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { mode, images, shots, brief, pieces, outfit, instruction, taste } = body;
    const tasteBlock = buildTasteBlock(taste);

    // MODE 1: Generate outfit directions (Base + Styling) from 0, 1, or multiple pieces
    if (mode === "concepts") {
      const knownPieces = Array.isArray(pieces)
        ? pieces.map((p: string) => p.trim()).filter(Boolean)
        : [];

      const startingPoint =
        knownPieces.length > 0
          ? `Pieces already planned (keep them as the anchor/base where possible): ${knownPieces.join(", ")}`
          : "No pieces picked yet. Invent 4 distinct, wearable looks from scratch.";

      const parts = [
        {
          text: `
You are an editorial stylist.
${startingPoint}
${tasteBlock}

Return 4 genuinely different styling directions around the base.
Each option needs: id, name (2-3 words), angleTag (1-2 words), baseTop, baseBottom, headwear (or "none"), eyewear (or "none"), wristHands (watch/rings), footwear, stylingMove (3-7 word tuck/cuff/layering action), and palette (4 swatches with name + hex).
          `.trim(),
        },
      ];

      const result = await callGemini(parts, CONCEPTS_SCHEMA);
      return NextResponse.json(result);
    }

    // MODE 2: Refine the active outfit while honoring learned taste
    if (mode === "refine") {
      if (!outfit) {
        return NextResponse.json({ error: "No active outfit to refine." }, { status: 400 });
      }

      const note = instruction?.trim() || "Tighten proportions and styling balance.";

      const parts = [
        {
          text: `
You are an editorial stylist refining an active look.
${tasteBlock}

Current look:
- Name: ${outfit.name || "Active Look"}
- Base Top: ${outfit.baseTop || ""}
- Base Bottom: ${outfit.baseBottom || ""}
- Headwear: ${outfit.headwear || "none"}
- Eyewear: ${outfit.eyewear || "none"}
- Wrist & Hands: ${outfit.wristHands || ""}
- Footwear: ${outfit.footwear || ""}
- Styling Move: ${outfit.stylingMove || ""}

Edit request: "${note}"

Return id, name, angleTag, baseTop, baseBottom, headwear, eyewear, wristHands, footwear, stylingMove, and 4 palette swatches.
          `.trim(),
        },
      ];

      const result = await callGemini(parts, REFINE_SCHEMA);
      return NextResponse.json(result);
    }

    // MODE 3: Generate shoot sheet from 1 outfit photo
    if (mode === "generate") {
      if (!images || !Array.isArray(images) || images.length === 0) {
        return NextResponse.json({ error: "No images provided" }, { status: 400 });
      }

      const parts = [
        {
          inlineData: {
            mimeType: images[0].mimeType || "image/jpeg",
            data: images[0].base64,
          },
        },
        {
          text: `
You are an editorial fashion photographer.
${tasteBlock}

Analyze this outfit photo and return:
- title: 2-4 words
- lighting: 1 clear sentence on exposure and light
- palette: 4 swatches (name + hex)
- shots: 6 specific shots tailored to the silhouette and styling
          `.trim(),
        },
      ];

      const result = await callGemini(parts, SHEET_SCHEMA);
      return NextResponse.json(result);
    }

    // MODE 4: Generate shoot sheet from finalized Base + Styling look
    if (mode === "brief") {
      const outfitSummary = brief?.outfit?.trim();
      if (!outfitSummary) {
        return NextResponse.json(
          { error: "Add at least one outfit piece first." },
          { status: 400 }
        );
      }

      const location = brief?.location || "Open Shade";
      const shotCount = [4, 6, 8].includes(Number(brief?.shotCount))
        ? Number(brief.shotCount)
        : 6;

      const parts = [
        {
          text: `
You are an editorial fashion photographer.
${tasteBlock}

Design a shoot sheet from this look:
- Look: ${outfitSummary}
- Location / Light: ${location}
- Shots: ${shotCount}

Return title, lighting (1 clear sentence), palette (4 swatches with name + hex), and shots (id, label, angle).
          `.trim(),
        },
      ];

      const result = await callGemini(parts, SHEET_SCHEMA);
      return NextResponse.json(result);
    }

    // MODE 5: Match post-shoot captures against shot list
    if (mode === "match") {
      if (!images || !Array.isArray(images) || images.length === 0) {
        return NextResponse.json({ error: "No images provided" }, { status: 400 });
      }

      const shotSummary = (shots || [])
        .map(
          (s: { id: string; label: string; angle: string }) =>
            `- ID: "${s.id}" | Label: "${s.label}" | Angle: "${s.angle}"`
        )
        .join("\n");

      const parts = [
        ...images.map((img: { base64: string; mimeType?: string }) => ({
          inlineData: {
            mimeType: img.mimeType || "image/jpeg",
            data: img.base64,
          },
        })),
        {
          text: `
Match these raw photos (index 0 to ${images.length - 1}) against:
${shotSummary}

Return matches with imageIndex, shotId, and a short 3-6 word note. Skip weak matches; do not reuse a shotId.
          `.trim(),
        },
      ];

      const schema = {
        type: "OBJECT",
        properties: {
          matches: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                imageIndex: { type: "INTEGER" },
                shotId: { type: "STRING" },
                note: { type: "STRING" },
              },
              required: ["imageIndex", "shotId", "note"],
            },
          },
        },
        required: ["matches"],
      };

      const result = await callGemini(parts, schema);
      return NextResponse.json(result);
    }

    return NextResponse.json({ error: "Invalid mode" }, { status: 400 });
  } catch (err: unknown) {
    console.error("Shoot AI FULL error:", err);
    const message = err instanceof Error ? err.message : JSON.stringify(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
