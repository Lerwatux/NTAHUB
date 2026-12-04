/**
 * Lecture du planning de pratique d'Irène (« Spa des Élèves Manager »).
 *
 * Le PDF est un tableau DATE · HORAIRE · SOIN · ESPACE · STATUT ; seules les
 * trois premières colonnes sont utilisées. Quand le PDF ne contient pas de texte
 * (impression « Microsoft Print to PDF », qui transforme les lettres en dessins),
 * la page est lue comme une image par reconnaissance de caractères (Tesseract),
 * sur l'appareil.
 */
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { IreneDayOverride, IrenePracticeSlot } from '../types';

export interface SpaTextItem {
  str: string;
  x: number;
  y: number; // depuis le haut de la page
  page: number;
}

export interface SpaSlot {
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  label: string; // soin
}

export interface SpaPlanning {
  slots: SpaSlot[];
  period: { start: string; end: string } | null; // période annoncée en tête du PDF
  expectedCount: number | null; // « 21 créneaux » en bas du PDF
  problems: string[]; // vide quand le contrôle est bon
  usedOcr: boolean;
}

const MONTHS: Record<string, number> = {
  janvier: 1,
  fevrier: 2,
  mars: 3,
  avril: 4,
  mai: 5,
  juin: 6,
  juillet: 7,
  aout: 8,
  septembre: 9,
  octobre: 10,
  novembre: 11,
  decembre: 12,
};

const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

const pad = (n: number) => String(n).padStart(2, '0');
const toIsoDate = (year: number, month: number, day: number) => `${year}-${pad(month)}-${pad(day)}`;

const ROW_PATTERN = new RegExp(
  '^(' +
    WEEKDAYS.join('|') +
    ')\\s+(\\d{1,2})(?:er)?\\s+([a-z]+)\\s+(\\d{1,2})\\s*[:h.]\\s*(\\d{2})\\s*[-–—]+\\s*(\\d{1,2})\\s*[:h.]\\s*(\\d{2})\\s*(.*)$'
);

const PERIOD_PATTERN =
  /du\s+(\d{1,2})(?:er)?\s+([a-z]+)(?:\s+(\d{4}))?\s+au\s+(\d{1,2})(?:er)?\s+([a-z]+)\s+(\d{4})/;

/** Regroupe les morceaux de texte en lignes, de haut en bas. */
function groupRows(items: SpaTextItem[], tolerance: number): SpaTextItem[][] {
  const rows: SpaTextItem[][] = [];
  const sorted = [...items].sort((a, b) => a.page - b.page || a.y - b.y);
  for (const item of sorted) {
    const row = rows[rows.length - 1];
    if (row && row[0].page === item.page && Math.abs(row[0].y - item.y) <= tolerance) row.push(item);
    else rows.push([item]);
  }
  return rows.map((row) => row.sort((a, b) => a.x - b.x));
}

function weekdayOf(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** Sans période lisible : l'année proche d'aujourd'hui où tous les jours de semaine tombent juste. */
function guessYear(rows: { day: number; month: number; weekday: string }[], today: Date): number | null {
  const thisYear = today.getFullYear();
  const matches = [thisYear - 1, thisYear, thisYear + 1].filter((year) =>
    rows.every((r) => weekdayOf(toIsoDate(year, r.month, r.day)) === r.weekday)
  );
  return matches.length === 1 ? matches[0] : null;
}

/**
 * Interprète le texte du PDF. `tolerance` : écart vertical maximal entre deux
 * morceaux d'une même ligne (dépend de l'échelle : points PDF ou pixels).
 */
export function parseSpaItems(
  items: SpaTextItem[],
  tolerance = 4,
  today = new Date(),
  usedOcr = false
): SpaPlanning {
  const problems: string[] = [];
  const rows = groupRows(items, tolerance);
  const fullText = normalize(rows.map((row) => row.map((t) => t.str).join(' ')).join('\n'));

  // Ne garder que les 3 premières colonnes : tout ce qui est à gauche de « ESPACE »
  const espaceHeaders = items.filter((t) => normalize(t.str).trim() === 'espace');
  const columnLimit = (page: number) => {
    const header = espaceHeaders.find((t) => t.page === page) ?? espaceHeaders[0];
    return header ? header.x - tolerance : Infinity;
  };

  let period: SpaPlanning['period'] = null;
  const periodMatch = fullText.match(PERIOD_PATTERN);
  if (periodMatch && MONTHS[periodMatch[2]] && MONTHS[periodMatch[5]]) {
    const endYear = Number(periodMatch[6]);
    const startMonth = MONTHS[periodMatch[2]];
    const endMonth = MONTHS[periodMatch[5]];
    const startYear = periodMatch[3] ? Number(periodMatch[3]) : startMonth > endMonth ? endYear - 1 : endYear;
    period = {
      start: toIsoDate(startYear, startMonth, Number(periodMatch[1])),
      end: toIsoDate(endYear, endMonth, Number(periodMatch[4])),
    };
  }

  const countMatch = fullText.match(/(\d+)\s+creneaux?\b/);
  const expectedCount = countMatch ? Number(countMatch[1]) : null;

  const parsed: { day: number; month: number; weekday: string; start: string; end: string; label: string }[] = [];
  for (const row of rows) {
    const limit = columnLimit(row[0].page);
    const text = normalize(
      row
        .filter((t) => t.x < limit)
        .map((t) => t.str)
        .join(' ')
    )
      .replace(/\s+/g, ' ')
      .trim();
    const match = text.match(ROW_PATTERN);
    if (!match || !MONTHS[match[3]]) continue;

    // Le libellé du soin est repris tel qu'écrit (avec accents et majuscules)
    const original = row
      .filter((t) => t.x < limit)
      .map((t) => t.str)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    const labelStart = original.length - match[8].length;
    const label = original.slice(labelStart).trim() || 'Pratique';

    parsed.push({
      weekday: match[1],
      day: Number(match[2]),
      month: MONTHS[match[3]],
      start: `${pad(Number(match[4]))}:${match[5]}`,
      end: `${pad(Number(match[6]))}:${match[7]}`,
      label,
    });
  }

  const startYear = period ? Number(period.start.slice(0, 4)) : null;
  const startMonth = period ? Number(period.start.slice(5, 7)) : null;
  const endYear = period ? Number(period.end.slice(0, 4)) : null;
  const fallbackYear = period ? null : guessYear(parsed, today);

  const slots: SpaSlot[] = [];
  for (const row of parsed) {
    const year =
      startYear !== null && startMonth !== null && endYear !== null
        ? row.month >= startMonth
          ? startYear
          : endYear
        : fallbackYear;
    if (year === null) {
      problems.push("Impossible de déterminer l'année du planning.");
      break;
    }
    const date = toIsoDate(year, row.month, row.day);
    if (weekdayOf(date) !== row.weekday) {
      problems.push(`Le ${row.day}/${pad(row.month)}/${year} n'est pas un ${row.weekday} : ligne à vérifier.`);
    }
    if (row.end <= row.start) {
      problems.push(`Horaire illisible le ${row.day}/${pad(row.month)} (${row.start} - ${row.end}).`);
      continue;
    }
    slots.push({ date, startTime: row.start, endTime: row.end, label: row.label });
  }

  if (!slots.length) {
    problems.push("Aucun créneau trouvé : ce PDF n'a pas le format attendu.");
  } else if (expectedCount !== null && expectedCount !== slots.length) {
    problems.push(`${slots.length} créneaux lus pour ${expectedCount} annoncés dans le PDF.`);
  }

  return {
    slots: slots.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)),
    period,
    expectedCount,
    problems: [...new Set(problems)],
    usedOcr,
  };
}

// Largeur de rendu des pages pour la reconnaissance de caractères
const OCR_PAGE_WIDTH = 2400;

/** Lit le fichier sur l'appareil, sans l'envoyer. pdf.js et Tesseract ne sont chargés qu'à ce moment-là. */
export async function readSpaPdf(file: File, onProgress?: (message: string) => void): Promise<SpaPlanning> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

  const document = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const items: SpaTextItem[] = [];

  for (let page = 1; page <= document.numPages; page++) {
    const pdfPage = await document.getPage(page);
    const { height } = pdfPage.getViewport({ scale: 1 });
    const content = await pdfPage.getTextContent();
    for (const item of content.items) {
      if ('str' in item && item.str.trim()) {
        items.push({ str: item.str, x: item.transform[4], y: height - item.transform[5], page });
      }
    }
  }

  if (items.length) return parseSpaItems(items);

  // Pas de texte dans le PDF : lecture de l'image de chaque page
  onProgress?.('Lecture de l’image du PDF…');
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('fra');
  try {
    for (let page = 1; page <= document.numPages; page++) {
      onProgress?.(`Lecture de la page ${page} sur ${document.numPages}…`);
      const pdfPage = await document.getPage(page);
      const viewport = pdfPage.getViewport({ scale: OCR_PAGE_WIDTH / pdfPage.getViewport({ scale: 1 }).width });
      const canvas = window.document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await pdfPage.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport }).promise;

      const { data } = await worker.recognize(canvas, {}, { blocks: true });
      for (const block of data.blocks ?? []) {
        for (const paragraph of block.paragraphs) {
          for (const line of paragraph.lines) {
            for (const word of line.words) {
              if (!word.text.trim()) continue;
              items.push({ str: word.text, x: word.bbox.x0, y: (word.bbox.y0 + word.bbox.y1) / 2, page });
            }
          }
        }
      }
    }
  } finally {
    await worker.terminate();
  }

  return parseSpaItems(items, 14, new Date(), true);
}

/**
 * Ajoute les créneaux du planning du Spa aux jours d'Irène, sans toucher à ce qui
 * existe déjà (formation, stage, activité) : ils s'ajoutent à la journée.
 * Un nouvel import remplace les créneaux du Spa déjà importés sur la même période.
 */
export function mergeSpaPlanning(
  overrides: Map<string, IreneDayOverride>,
  planning: SpaPlanning
): Map<string, IreneDayOverride> {
  const updated = new Map(overrides);
  const dates = planning.slots.map((s) => s.date);
  const from = planning.period?.start ?? dates[0];
  const to = planning.period?.end ?? dates[dates.length - 1];

  updated.forEach((override, date) => {
    if (!override.practice?.length || date < from || date > to) return;
    const kept = override.practice.filter((slot) => slot.source !== 'spa');
    updated.set(date, { ...override, practice: kept.length ? kept : undefined });
  });

  for (const slot of planning.slots) {
    const existing = updated.get(slot.date) ?? { date: slot.date, status: 'libre' as const };
    const practice: IrenePracticeSlot = {
      startTime: slot.startTime,
      endTime: slot.endTime,
      label: slot.label,
      source: 'spa',
    };
    updated.set(slot.date, { ...existing, practice: [...(existing.practice ?? []), practice] });
  }
  return updated;
}
