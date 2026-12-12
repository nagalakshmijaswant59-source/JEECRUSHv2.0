import type {EnrichedQuestion, LensSnapshotPayload} from '../types';
import {extractPlainQuestionText} from './questionClassifier';

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
      if (lines.length >= maxLines) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

export function renderQuestionToLensSnapshot(q: EnrichedQuestion): LensSnapshotPayload {
  const plainText = extractPlainQuestionText(q);
  const canvas = document.createElement('canvas');
  const width = 920;
  const padding = 44;

  const tempCtx = canvas.getContext('2d');
  let qLines: string[] = [plainText.slice(0, 400)];
  const optLines: string[] = [];
  if (tempCtx) {
    tempCtx.font = '600 22px system-ui, -apple-system, sans-serif';
    qLines = wrapLines(tempCtx, plainText, width - padding * 2, 16);
    if (q.t === 0 && q.o.length > 0) {
      tempCtx.font = '500 19px system-ui, -apple-system, sans-serif';
      q.o.slice(0, 4).forEach((opt, idx) => {
        const cleanOpt = opt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const letter = String.fromCharCode(65 + idx);
        optLines.push(...wrapLines(tempCtx, `${letter}) ${cleanOpt}`, width - padding * 2 - 20, 3));
      });
    }
  }

  const height = Math.max(
    420,
    130 + qLines.length * 32 + (optLines.length > 0 ? 30 + optLines.length * 28 : 0) + 64,
  );
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#0F4C81';
    ctx.fillRect(0, 0, width, 68);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(`JEE CRUSH ♥️ · ${q.subName} · ${q.chName} (${q.y})`, padding, 42);

    ctx.fillStyle = '#111827';
    ctx.font = '600 22px system-ui, -apple-system, sans-serif';
    let y = 114;
    for (const line of qLines) {
      ctx.fillText(line, padding, y);
      y += 32;
    }

    if (optLines.length > 0) {
      y += 14;
      ctx.fillStyle = '#1E293B';
      ctx.font = '500 19px system-ui, -apple-system, sans-serif';
      for (const line of optLines) {
        ctx.fillText(line, padding + 10, y);
        y += 28;
      }
    }

    ctx.fillStyle = '#64748B';
    ctx.font = '500 14px system-ui, -apple-system, sans-serif';
    ctx.fillText('Captured directly from JEE CRUSH ♥️ Question Screen for In-App Lens', padding, height - 24);
  }

  const dataUrl = canvas.toDataURL('image/png');
  const base64 = dataUrl.split(',')[1] || '';
  return {
    dataUrl,
    base64,
    mimeType: 'image/png',
    label: `${q.chName} (${q.y})`,
    questionText: plainText,
  };
}
