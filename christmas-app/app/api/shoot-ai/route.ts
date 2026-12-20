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
  top: { type: "STRING" },
  bottom: { type: "STRING" },
  footwear: { type: "STRING" },
  accessories: { type: "STRING" },
  stylingNote: { type: "STRING" },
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
          "top",
          "bottom",
          "footwear",
          "accessories",
          "stylingNote",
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
    "top",
    "bottom",
    "footwear",
    "accessories",
    "stylingNote",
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

function buildTasteBlock(taste?: { aesthetic?: string; rules?: string }) {
  const aesthetic = taste?.aesthetic?.trim() || "Editorial";
  const rules = taste?.rules?.trim();
  return [
    `Aesthetic: ${aesthetic}`,
    rules ? `Learned taste rules (always honor): ${rules}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { mode, images, shots, brief, pieces, outfit, instruction, taste } = body;
    const tasteBlock = buildTasteBlock(taste);

    // MODE 1: Generate outfit directions from 0, 1, or multiple pieces
    if (mode === "concepts") {
      const knownPieces = Array.isArray(pieces)
        ? pieces.map((p: string) => p.trim()).filter(Boolean)
        : [];

      const startingPoint =
        knownPieces.length > 0
          ? `Pieces the user already plans to wear (incorporate them naturally across the options): ${knownPieces.join(", ")}`
          : "No pieces chosen yet. Invent 4 distinct, cohesive outfits from scratch.";

      const parts = [
        {
          text: `
You are an editorial wardrobe director.
${startingPoint}
${tasteBlock}

Return 4 genuinely different outfit options so the user can compare and pick one.
Each option needs: id, name (2-3 words), angleTag (short direction label), top, bottom, footwear, accessories, stylingNote (1 clear sentence), and palette (4 swatches with name + hex).
          `.trim(),
        },
      ];

      const result = await callGemini(parts, CONCEPTS_SCHEMA);
      return NextResponse.json(result);
    }

    // MODE 2: Refine the selected outfit while respecting learned taste rules
    if (mode === "refine") {
      if (!outfit) {
        return NextResponse.json({ error: "No active outfit to refine." }, { status: 400 });
      }

      const note = instruction?.trim() || "Refine proportions and color balance.";

      const parts = [
        {
          text: `
You are an editorial wardrobe director refining an outfit.
${tasteBlock}

Current outfit:
- Name: ${outfit.name || "Active Look"}
- Top: ${outfit.top || ""}
- Bottom: ${outfit.bottom || ""}
- Footwear: ${outfit.footwear || ""}
- Accessories: ${outfit.accessories || ""}

Edit request: "${note}"

Return id, name, angleTag, top, bottom, footwear, accessories, stylingNote, and 4 palette swatches (name + hex).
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
- shots: 6 specific shots tailored to the silhouette and pieces
          `.trim(),
        },
      ];

      const result = await callGemini(parts, SHEET_SCHEMA);
      return NextResponse.json(result);
    }

    // MODE 4: Generate shoot sheet from the finalized outfit
    if (mode === "brief") {
      const outfitSummary = brief?.outfit?.trim();
      if (!outfitSummary) {
        return NextResponse.json(
          { error: "Pick or enter an outfit before building the shoot plan." },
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

Design a shoot sheet from this outfit:
- Outfit: ${outfitSummary}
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
