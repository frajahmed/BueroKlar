import { Router } from 'express';
import Anthropic from '@anthropic-ai/sdk';

export const scanRouter = Router();

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const EXTRACT_PROMPT = `Du bist ein Buchhalter-Assistent für deutsche Unternehmen.
Analysiere dieses Bild eines Kassenbons oder einer Rechnung und extrahiere die folgenden Felder.

Antworte NUR mit einem JSON-Objekt ohne Markdown-Blöcke:
{
  "vendor": "Name des Lieferanten/Händlers",
  "category": "Kategorie (z.B. Bürobedarf, Bewirtung, Reise, Software, Sonstiges)",
  "amount": 12.99,
  "vatRate": 19,
  "date": "2026-01-15",
  "note": "Kurze Beschreibung was gekauft wurde",
  "confidence": "high|medium|low"
}

Regeln:
- amount ist der Bruttobetrag (inkl. MwSt) als Dezimalzahl
- vatRate ist 0, 7 oder 19 (deutsche MwSt-Sätze)
- date im Format YYYY-MM-DD, falls nicht erkennbar: null
- confidence: high wenn alles klar lesbar, medium wenn etwas unklar, low wenn viel geraten
- Falls ein Feld nicht erkennbar ist: null setzen`;

scanRouter.post('/', async (req, res) => {
  const { imageData, mimeType } = req.body;

  if (!imageData || !mimeType) {
    return res.status(400).json({ error: 'imageData und mimeType sind erforderlich' });
  }

  // Nur Bilder erlaubt
  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  if (!allowed.includes(mimeType)) {
    return res.status(400).json({ error: 'Nur JPEG, PNG, WebP oder GIF erlaubt' });
  }

  // Max. ~10MB base64 (entspricht ~7.5MB Bild)
  if (imageData.length > 14_000_000) {
    return res.status(400).json({ error: 'Bild zu groß (max. 10 MB)' });
  }

  const message = await anthropic.messages.create({
    model: 'claude-opus-4-5',
    max_tokens: 512,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'image',
            source: { type: 'base64', media_type: mimeType, data: imageData },
          },
          { type: 'text', text: EXTRACT_PROMPT },
        ],
      },
    ],
  });

  const raw = message.content[0].text.trim();

  let extracted;
  try {
    extracted = JSON.parse(raw);
  } catch {
    // Claude hat doch Markdown gesendet — bereinigen
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) {
      return res.status(502).json({ error: 'KI-Antwort konnte nicht verarbeitet werden' });
    }
    extracted = JSON.parse(match[0]);
  }

  // vatRate auf erlaubte Werte begrenzen
  const allowed_vat = [0, 7, 19];
  if (!allowed_vat.includes(extracted.vatRate)) {
    extracted.vatRate = 19;
  }

  // amount als Zahl sicherstellen
  if (extracted.amount !== null) {
    extracted.amount = parseFloat(extracted.amount);
    if (isNaN(extracted.amount)) extracted.amount = null;
  }

  res.json({ extracted });
});
