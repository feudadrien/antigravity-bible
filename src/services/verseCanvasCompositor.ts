import type {
  EditorialCardTheme,
  VisualAspectRatio,
  VisualOverlayMode,
} from '../data/types';

export const ASPECT_DIMENSIONS: Record<VisualAspectRatio, { width: number; height: number }> = {
  '1:1': { width: 1080, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
  '16:9': { width: 1600, height: 900 },
};

export interface CardPalette {
  id: EditorialCardTheme;
  label: string;
  bgStart: string;
  bgEnd: string;
  borderOuter: string;
  borderInner: string;
  eyebrow: string;
  ink: string;
  muted: string;
  accent: string;
  chipBg: string;
  chipBorder: string;
}

export const CARD_THEME_PALETTES: Record<EditorialCardTheme, CardPalette> = {
  parchment: {
    id: 'parchment',
    label: 'Parchment & Gold',
    bgStart: '#F8F6F0',
    bgEnd: '#ECE8DC',
    borderOuter: '#22584B',
    borderInner: '#A8741F',
    eyebrow: '#A8741F',
    ink: '#17201C',
    muted: '#4E5B54',
    accent: '#22584B',
    chipBg: '#F3E6CC',
    chipBorder: '#C79A4A',
  },
  sanctuary: {
    id: 'sanctuary',
    label: 'Forest Sanctuary',
    bgStart: '#183F36',
    bgEnd: '#0F2A24',
    borderOuter: '#DFB05C',
    borderInner: 'rgba(223, 176, 92, 0.45)',
    eyebrow: '#DFB05C',
    ink: '#F5F6F1',
    muted: '#B6C9C1',
    accent: '#DFB05C',
    chipBg: 'rgba(223, 176, 92, 0.14)',
    chipBorder: 'rgba(223, 176, 92, 0.5)',
  },
  midnight: {
    id: 'midnight',
    label: 'Midnight Study',
    bgStart: '#151B19',
    bgEnd: '#0B0F0E',
    borderOuter: '#7CC2AD',
    borderInner: 'rgba(124, 194, 173, 0.35)',
    eyebrow: '#DFB05C',
    ink: '#EDF2EE',
    muted: '#99A8A1',
    accent: '#7CC2AD',
    chipBg: 'rgba(124, 194, 173, 0.12)',
    chipBorder: 'rgba(124, 194, 173, 0.42)',
  },
};

export interface StrongsSpotlight {
  code: string;
  language: 'Greek' | 'Hebrew';
  original: string;
  transliteration: string;
  gloss: string;
}

export interface EditorialCardOptions {
  ref: string;
  verseText: string;
  aspectRatio: VisualAspectRatio;
  theme: EditorialCardTheme;
  caption?: string;
  strongs?: StrongsSpotlight;
  teachingAttribution?: string;
}

export interface IllustratedPlateOptions {
  ref: string;
  verseText: string;
  aspectRatio: VisualAspectRatio;
  overlayMode: VisualOverlayMode;
  caption?: string;
  teachingAttribution?: string;
}

export interface VisualLayoutMetrics {
  width: number;
  height: number;
  padding: number;
  maxTextWidth: number;
  fontSize: number;
  lineHeight: number;
  maxLines: number;
  artRect: { x: number; y: number; w: number; h: number };
  textRect: { x: number; y: number; w: number; h: number };
}

/**
 * Pure word-wrapping utility usable both with CanvasRenderingContext2D.measureText
 * and with deterministic character-width estimation inside Node/jsdom tests.
 */
export function wrapTextLines(
  text: string,
  maxWidth: number,
  measureWidth: (candidate: string) => number,
  maxLines = 14,
): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const words = cleaned.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measureWidth(candidate) <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines) {
        break;
      }
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  // Add graceful ellipsis if text exceeded maxLines
  const consumedWords = lines.join(' ').split(' ').length;
  if (consumedWords < words.length && lines.length > 0) {
    let last = lines[lines.length - 1];
    while (last.length > 8 && measureWidth(`${last}…`) > maxWidth) {
      last = last.replace(/\s+\S*$/, '').trim() || last.slice(0, -2);
    }
    lines[lines.length - 1] = `${last.replace(/[.,;:\s]+$/, '')}…`;
  }

  return lines;
}

export function computeVisualLayoutMetrics(
  aspectRatio: VisualAspectRatio,
  textLength: number,
  overlayMode: VisualOverlayMode = 'study-plate',
): VisualLayoutMetrics {
  const { width, height } = ASPECT_DIMENSIONS[aspectRatio];
  const padding = aspectRatio === '16:9' ? 54 : 64;

  let fontSize: number;
  if (textLength < 110) {
    fontSize = aspectRatio === '9:16' ? 46 : aspectRatio === '16:9' ? 34 : 42;
  } else if (textLength < 220) {
    fontSize = aspectRatio === '9:16' ? 38 : aspectRatio === '16:9' ? 28 : 34;
  } else if (textLength < 380) {
    fontSize = aspectRatio === '9:16' ? 32 : aspectRatio === '16:9' ? 24 : 28;
  } else {
    fontSize = aspectRatio === '9:16' ? 27 : aspectRatio === '16:9' ? 21 : 23;
  }

  if (overlayMode === 'study-plate') {
    if (aspectRatio === '16:9') {
      const artW = Math.round(width * 0.56);
      const artH = height - padding * 2;
      const textX = padding + artW + 44;
      const textW = width - textX - padding;
      return {
        width,
        height,
        padding,
        maxTextWidth: textW,
        fontSize: Math.min(fontSize, textLength > 200 ? 25 : 30),
        lineHeight: Math.round(Math.min(fontSize, textLength > 200 ? 25 : 30) * 1.48),
        maxLines: 13,
        artRect: { x: padding, y: padding, w: artW, h: artH },
        textRect: { x: textX, y: padding, w: textW, h: artH },
      };
    }

    const artFrac = aspectRatio === '9:16' ? 0.58 : 0.62;
    const artH = Math.round((height - padding * 2) * artFrac);
    const artW = width - padding * 2;
    const textY = padding + artH + 30;
    const textH = height - textY - padding;
    const plateFontSize = Math.min(fontSize, textLength > 220 ? 24 : 30);
    return {
      width,
      height,
      padding,
      maxTextWidth: artW - 24,
      fontSize: plateFontSize,
      lineHeight: Math.round(plateFontSize * 1.42),
      maxLines: aspectRatio === '9:16' ? 11 : 6,
      artRect: { x: padding, y: padding, w: artW, h: artH },
      textRect: { x: padding + 12, y: textY, w: artW - 24, h: textH },
    };
  }

  // Full-bleed or Editorial Card
  const maxTextWidth = width - padding * 2.6;
  return {
    width,
    height,
    padding,
    maxTextWidth,
    fontSize,
    lineHeight: Math.round(fontSize * 1.46),
    maxLines: aspectRatio === '9:16' ? 16 : aspectRatio === '16:9' ? 8 : 11,
    artRect: { x: 0, y: 0, w: width, h: height },
    textRect: { x: padding * 1.3, y: padding * 1.3, w: maxTextWidth, h: height - padding * 2.6 },
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  imgW: number,
  imgH: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
) {
  const imgRatio = imgW / Math.max(1, imgH);
  const boxRatio = dw / Math.max(1, dh);
  let sx = 0;
  let sy = 0;
  let sw = imgW;
  let sh = imgH;

  if (imgRatio > boxRatio) {
    sw = imgH * boxRatio;
    sx = (imgW - sw) / 2;
  } else {
    sh = imgW / boxRatio;
    sy = (imgH - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function drawCornerOrnaments(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
) {
  ctx.save();
  ctx.fillStyle = color;
  const pts: [number, number][] = [
    [x, y],
    [x + w, y],
    [x, y + h],
    [x + w, y + h],
  ];
  for (const [cx, cy] of pts) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - 5);
    ctx.lineTo(cx + 5, cy);
    ctx.lineTo(cx, cy + 5);
    ctx.lineTo(cx - 5, cy);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function renderEditorialCardToCanvas(
  canvas: HTMLCanvasElement,
  options: EditorialCardOptions,
): void {
  const palette = CARD_THEME_PALETTES[options.theme] || CARD_THEME_PALETTES.parchment;
  const metrics = computeVisualLayoutMetrics(
    options.aspectRatio,
    options.verseText.length,
    'full-bleed',
  );

  canvas.width = metrics.width;
  canvas.height = metrics.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Archival gradient ground
  const grad = ctx.createLinearGradient(0, 0, metrics.width, metrics.height);
  grad.addColorStop(0, palette.bgStart);
  grad.addColorStop(1, palette.bgEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, metrics.width, metrics.height);

  // Subtle top radial glow
  const glow = ctx.createRadialGradient(
    metrics.width * 0.5,
    metrics.height * 0.18,
    20,
    metrics.width * 0.5,
    metrics.height * 0.18,
    metrics.width * 0.62,
  );
  glow.addColorStop(0, 'rgba(168, 116, 31, 0.08)');
  glow.addColorStop(1, 'rgba(168, 116, 31, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, metrics.width, metrics.height);

  // Outer & Inner Study Bible folio rules
  const m1 = 36;
  const m2 = 52;
  ctx.strokeStyle = palette.borderOuter;
  ctx.lineWidth = 2.5;
  drawRoundedRectPath(ctx, m1, m1, metrics.width - m1 * 2, metrics.height - m1 * 2, 16);
  ctx.stroke();

  ctx.strokeStyle = palette.borderInner;
  ctx.lineWidth = 1.2;
  drawRoundedRectPath(ctx, m2, m2, metrics.width - m2 * 2, metrics.height - m2 * 2, 10);
  ctx.stroke();
  drawCornerOrnaments(ctx, m2, m2, metrics.width - m2 * 2, metrics.height - m2 * 2, palette.borderInner);

  // Header eyebrow
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = palette.eyebrow;
  ctx.font = '600 18px "JetBrains Mono", ui-monospace, monospace';
  const topY = m2 + 58;
  ctx.fillText('RCN ACADEMY STUDY BIBLE  ·  KING JAMES VERSION', metrics.width / 2, topY);

  // Ornamental hairline rule
  ctx.strokeStyle = palette.borderInner;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(metrics.width / 2 - 110, topY + 28);
  ctx.lineTo(metrics.width / 2 + 110, topY + 28);
  ctx.stroke();

  // Compute wrapped KJV lines
  ctx.font = `400 ${metrics.fontSize}px "Newsreader", Georgia, "Times New Roman", serif`;
  const quoteText = `“${options.verseText.trim()}”`;
  const lines = wrapTextLines(
    quoteText,
    metrics.maxTextWidth,
    (s) => ctx.measureText(s).width,
    metrics.maxLines,
  );

  // Vertical centering inside available study zone
  const reserveBottom =
    (options.strongs ? 115 : 0) + (options.teachingAttribution ? 48 : 0) + 145;
  const bodyTop = topY + 56;
  const bodyBottom = metrics.height - m2 - reserveBottom;
  const totalTextHeight = lines.length * metrics.lineHeight;
  let cursorY = Math.max(
    bodyTop + metrics.fontSize / 2,
    bodyTop + (bodyBottom - bodyTop - totalTextHeight) / 2 + metrics.fontSize / 2,
  );

  ctx.fillStyle = palette.ink;
  for (const line of lines) {
    ctx.fillText(line, metrics.width / 2, cursorY);
    cursorY += metrics.lineHeight;
  }

  // Reference line
  const refY = Math.min(metrics.height - m2 - (options.strongs ? 158 : 74), cursorY + 34);
  ctx.fillStyle = palette.accent;
  ctx.font = '600 28px "Newsreader", Georgia, serif';
  ctx.fillText(`— ${options.ref} (KJV)`, metrics.width / 2, refY);

  // Optional Strong's Root Spotlight pill
  if (options.strongs) {
    const pillW = Math.min(metrics.width - 170, 760);
    const pillH = 74;
    const pillX = (metrics.width - pillW) / 2;
    const pillY = refY + 34;

    ctx.fillStyle = palette.chipBg;
    ctx.strokeStyle = palette.chipBorder;
    ctx.lineWidth = 1.4;
    drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.eyebrow;
    ctx.font = '600 15px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(
      `STRONG'S ${options.strongs.code}  ·  ${options.strongs.language.toUpperCase()} WORD STUDY`,
      metrics.width / 2,
      pillY + 23,
    );

    ctx.fillStyle = palette.ink;
    ctx.font = '500 22px "Newsreader", Georgia, serif';
    const rootLine = `${options.strongs.original} (${options.strongs.transliteration}) — “${options.strongs.gloss}”`;
    ctx.fillText(rootLine.slice(0, 68), metrics.width / 2, pillY + 51);
  }

  // Footer attribution
  ctx.fillStyle = palette.muted;
  ctx.font = '500 16px "Instrument Sans", system-ui, sans-serif';
  const footerText =
    options.teachingAttribution || options.caption || 'Study in order, not in fragments.';
  ctx.fillText(footerText.slice(0, 88), metrics.width / 2, metrics.height - m2 - 30);
}

export async function renderEditorialCardToBlob(
  options: EditorialCardOptions,
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  renderEditorialCardToCanvas(canvas, options);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png'),
  );
  if (!blob) throw new Error('Unable to export Editorial Card PNG');
  return blob;
}

export function renderIllustratedPlateToCanvas(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  options: IllustratedPlateOptions,
): void {
  const metrics = computeVisualLayoutMetrics(
    options.aspectRatio,
    options.verseText.length,
    options.overlayMode,
  );
  canvas.width = metrics.width;
  canvas.height = metrics.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const imgW = img.naturalWidth || img.width || 1024;
  const imgH = img.naturalHeight || img.height || 1024;

  if (options.overlayMode === 'art-only') {
    drawImageCover(ctx, img, imgW, imgH, 0, 0, metrics.width, metrics.height);
    return;
  }

  if (options.overlayMode === 'study-plate') {
    // Museum parchment Study Bible plate folio
    const grad = ctx.createLinearGradient(0, 0, metrics.width, metrics.height);
    grad.addColorStop(0, '#F8F6F0');
    grad.addColorStop(1, '#EFECE2');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, metrics.width, metrics.height);

    // Outer scholarly hairline frame
    ctx.strokeStyle = '#C9C4B4';
    ctx.lineWidth = 2;
    drawRoundedRectPath(ctx, 22, 22, metrics.width - 44, metrics.height - 44, 14);
    ctx.stroke();

    // Framed art plate (clipped cleanly with zero text over artwork)
    const { x, y, w, h } = metrics.artRect;
    ctx.save();
    drawRoundedRectPath(ctx, x, y, w, h, 10);
    ctx.clip();
    drawImageCover(ctx, img, imgW, imgH, x, y, w, h);
    ctx.restore();

    ctx.strokeStyle = '#A8741F';
    ctx.lineWidth = 2;
    drawRoundedRectPath(ctx, x, y, w, h, 10);
    ctx.stroke();

    // Crisp KJV text block in the plate margin
    const tr = metrics.textRect;
    const isSideSpread = options.aspectRatio === '16:9';
    ctx.textAlign = isSideSpread ? 'left' : 'center';
    ctx.textBaseline = 'top';
    const anchorX = isSideSpread ? tr.x : tr.x + tr.w / 2;

    let cy = isSideSpread ? tr.y + 16 : tr.y;
    ctx.fillStyle = '#A8741F';
    ctx.font = '600 17px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(
      `${options.ref.toUpperCase()}  ·  KJV STUDY PLATE`,
      anchorX,
      cy,
    );
    cy += 34;

    if (options.caption) {
      ctx.fillStyle = '#22584B';
      ctx.font = '600 22px "Newsreader", Georgia, serif';
      const capLines = wrapTextLines(
        options.caption,
        tr.w,
        (s) => ctx.measureText(s).width,
        2,
      );
      for (const cl of capLines) {
        ctx.fillText(cl, anchorX, cy);
        cy += 28;
      }
      cy += 8;
    }

    ctx.fillStyle = '#17201C';
    ctx.font = `400 ${metrics.fontSize}px "Newsreader", Georgia, serif`;
    const vLines = wrapTextLines(
      `“${options.verseText.trim()}”`,
      tr.w,
      (s) => ctx.measureText(s).width,
      metrics.maxLines,
    );
    for (const vl of vLines) {
      ctx.fillText(vl, anchorX, cy);
      cy += metrics.lineHeight;
    }

    ctx.fillStyle = '#5B6660';
    ctx.font = '500 15px "Instrument Sans", system-ui, sans-serif';
    ctx.textBaseline = 'bottom';
    ctx.fillText(
      options.teachingAttribution || 'RCN Academy Expanded · Study Bible Edition',
      anchorX,
      metrics.height - 36,
    );
    return;
  }

  // Full-bleed with warm dark atmospheric scrim
  drawImageCover(ctx, img, imgW, imgH, 0, 0, metrics.width, metrics.height);

  const scrimStart = metrics.height * 0.42;
  const scrim = ctx.createLinearGradient(0, scrimStart, 0, metrics.height);
  scrim.addColorStop(0, 'rgba(12, 18, 16, 0)');
  scrim.addColorStop(0.42, 'rgba(12, 18, 16, 0.56)');
  scrim.addColorStop(1, 'rgba(12, 18, 16, 0.90)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, scrimStart, metrics.width, metrics.height - scrimStart);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.font = `400 ${metrics.fontSize}px "Newsreader", Georgia, serif`;
  const lines = wrapTextLines(
    `“${options.verseText.trim()}”`,
    metrics.maxTextWidth,
    (s) => ctx.measureText(s).width,
    options.aspectRatio === '16:9' ? 5 : 7,
  );

  const bottomPad = 78;
  let y = metrics.height - bottomPad - 36;
  ctx.fillStyle = '#F6F7F2';
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    ctx.fillText(lines[i], metrics.width / 2, y);
    y -= metrics.lineHeight;
  }

  ctx.fillStyle = '#DFB05C';
  ctx.font = '600 20px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(
    `${options.ref.toUpperCase()} (KJV)${options.caption ? `  ·  ${options.caption}` : ''}`.slice(0, 76),
    metrics.width / 2,
    metrics.height - 44,
  );
}

export async function renderIllustratedPlateToBlob(
  imageBlob: Blob,
  options: IllustratedPlateOptions,
): Promise<Blob> {
  const objectUrl = URL.createObjectURL(imageBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load plate artwork for export'));
      el.src = objectUrl;
    });
    const canvas = document.createElement('canvas');
    renderIllustratedPlateToCanvas(canvas, img, options);
    const out = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png'),
    );
    if (!out) throw new Error('Failed to encode Study Bible plate PNG');
    return out;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
