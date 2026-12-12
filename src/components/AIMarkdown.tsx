import React, {useEffect, useId, useMemo, useState} from 'react';
import katex from 'katex';
import {ExternalLink, Globe, Image as ImageIcon, Square, Volume2, VolumeX} from 'lucide-react';
import type {TeacherId, WebSource} from '../types';
import {
  isSpeechSynthesisSupported,
  speakTeacherText,
  stopSpeaking,
  subscribeSpeakingState,
} from '../lib/voiceEngine';

interface AIMarkdownProps {
  content: string;
  sources?: WebSource[];
  className?: string;
  showVoiceControls?: boolean;
  voiceEnabled?: boolean;
  onToggleVoice?: () => void;
  teacherId?: TeacherId;
  speechId?: string;
}

function renderKatexSafe(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex.trim(), {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return tex;
  }
}

/**
 * Strips any unsafe scripts, event handlers, or external embeds from an inline SVG diagram.
 */
function sanitizeInlineSvg(rawSvg: string): string | null {
  const match = rawSvg.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return null;
  let svg = match[0];
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[\s\S]*?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/xlink:href\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
    .replace(/href\s*=\s*(?:"http[^"]*"|'http[^']*')/gi, '');

  if (!/viewBox\s*=/i.test(svg)) {
    svg = svg.replace(/<svg/i, '<svg viewBox="0 0 360 200"');
  }
  svg = svg.replace(
    /<svg/i,
    '<svg class="w-full h-auto max-h-[260px] mx-auto block"',
  );
  return svg;
}

/**
 * Splits a single line of text into inline math, bold, inline code, and plain text nodes.
 */
function renderInlineNodes(line: string, keyPrefix: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const regex =
    /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?:[^$\n]|\\\$)+\$|\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      tokens.push(
        <React.Fragment key={`${keyPrefix}-t-${partIdx++}`}>
          {line.slice(lastIdx, match.index)}
        </React.Fragment>,
      );
    }

    const token = match[0];
    if (token.startsWith('$$') && token.endsWith('$$')) {
      const html = renderKatexSafe(token.slice(2, -2), true);
      tokens.push(
        <span
          key={`${keyPrefix}-dm-${partIdx++}`}
          className="block my-2 overflow-x-auto"
          dangerouslySetInnerHTML={{__html: html}}
        />,
      );
    } else if (token.startsWith('\\[') && token.endsWith('\\]')) {
      const html = renderKatexSafe(token.slice(2, -2), true);
      tokens.push(
        <span
          key={`${keyPrefix}-db-${partIdx++}`}
          className="block my-2 overflow-x-auto"
          dangerouslySetInnerHTML={{__html: html}}
        />,
      );
    } else if (token.startsWith('\\(') && token.endsWith('\\)')) {
      const html = renderKatexSafe(token.slice(2, -2), false);
      tokens.push(
        <span
          key={`${keyPrefix}-im-${partIdx++}`}
          dangerouslySetInnerHTML={{__html: html}}
        />,
      );
    } else if (token.startsWith('$') && token.endsWith('$')) {
      const html = renderKatexSafe(token.slice(1, -1), false);
      tokens.push(
        <span
          key={`${keyPrefix}-im2-${partIdx++}`}
          dangerouslySetInnerHTML={{__html: html}}
        />,
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(
        <strong
          key={`${keyPrefix}-b-${partIdx++}`}
          className="font-semibold text-slate-900 dark:text-white"
        >
          {renderInlineNodes(token.slice(2, -2), `${keyPrefix}-bi-${partIdx}`)}
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(
        <code
          key={`${keyPrefix}-c-${partIdx++}`}
          className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 font-mono text-[0.88em] text-blue-700 dark:text-sky-300"
        >
          {token.slice(1, -1)}
        </code>,
      );
    }

    lastIdx = regex.lastIndex;
  }

  if (lastIdx < line.length) {
    tokens.push(
      <React.Fragment key={`${keyPrefix}-tail`}>{line.slice(lastIdx)}</React.Fragment>,
    );
  }

  return tokens;
}

type BlockNode =
  | {type: 'heading'; level: number; text: string}
  | {type: 'math'; tex: string}
  | {type: 'svg'; svgHtml: string}
  | {type: 'ul'; items: string[]}
  | {type: 'ol'; items: string[]}
  | {type: 'paragraph'; text: string};

function parseBlocks(raw: string): BlockNode[] {
  const normalized = (raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/\[\[ACTION:[^\]]+\]\]/g, '')
    .trim();
  if (!normalized) return [];

  const lines = normalized.split('\n');
  const blocks: BlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i++;
      continue;
    }

    // Fenced SVG code block ```svg ... ```
    if (/^```(?:svg|xml|html)?$/i.test(line)) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      const joined = codeLines.join('\n');
      const cleanSvg = sanitizeInlineSvg(joined);
      if (cleanSvg) {
        blocks.push({type: 'svg', svgHtml: cleanSvg});
      }
      continue;
    }

    // Raw inline <svg ...> ... </svg>
    if (/^<svg\b/i.test(line)) {
      const svgLines: string[] = [line];
      i++;
      if (!/<\/svg>/i.test(line)) {
        while (i < lines.length && !/<\/svg>/i.test(lines[i])) {
          svgLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) {
          svgLines.push(lines[i]);
          i++;
        }
      }
      const cleanSvg = sanitizeInlineSvg(svgLines.join('\n'));
      if (cleanSvg) {
        blocks.push({type: 'svg', svgHtml: cleanSvg});
      }
      continue;
    }

    // Multi-line display math block $$ ... $$
    if (line.startsWith('$$')) {
      if (line.length > 4 && line.endsWith('$$')) {
        blocks.push({type: 'math', tex: line.slice(2, -2)});
        i++;
        continue;
      }
      const mathLines: string[] = [line.slice(2)];
      i++;
      while (i < lines.length && !lines[i].trim().endsWith('$$')) {
        mathLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) {
        mathLines.push(lines[i].trim().slice(0, -2));
        i++;
      }
      blocks.push({type: 'math', tex: mathLines.join('\n')});
      continue;
    }

    // Multi-line \[ ... \]
    if (line.startsWith('\\[')) {
      if (line.endsWith('\\]')) {
        blocks.push({type: 'math', tex: line.slice(2, -2)});
        i++;
        continue;
      }
      const mathLines: string[] = [line.slice(2)];
      i++;
      while (i < lines.length && !lines[i].trim().endsWith('\\]')) {
        mathLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) {
        mathLines.push(lines[i].trim().slice(0, -2));
        i++;
      }
      blocks.push({type: 'math', tex: mathLines.join('\n')});
      continue;
    }

    // Headings
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2],
      });
      i++;
      continue;
    }

    // Unordered list
    if (/^[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      blocks.push({type: 'ul', items});
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push({type: 'ol', items});
      continue;
    }

    // Paragraph (join consecutive normal lines)
    const paraLines: string[] = [line];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('$$') &&
      !lines[i].trim().startsWith('\\[') &&
      !lines[i].trim().startsWith('```') &&
      !/^<svg\b/i.test(lines[i].trim()) &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push({type: 'paragraph', text: paraLines.join(' ')});
  }

  return blocks;
}

export const AIMarkdown: React.FC<AIMarkdownProps> = ({
  content,
  sources,
  className = '',
  showVoiceControls = false,
  voiceEnabled = true,
  onToggleVoice,
  teacherId = 'tom',
  speechId,
}) => {
  const autoId = useId();
  const effectiveSpeechId = speechId || `aimd_${autoId}`;
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const ttsSupported = isSpeechSynthesisSupported();

  useEffect(() => {
    if (!showVoiceControls) return;
    return subscribeSpeakingState(setSpeakingId);
  }, [showVoiceControls]);

  const isSpeaking = speakingId === effectiveSpeechId;
  const blocks = useMemo(() => parseBlocks(content), [content]);

  const handleListenToggle = () => {
    if (isSpeaking) {
      stopSpeaking();
      return;
    }
    speakTeacherText(content, {id: effectiveSpeechId, teacherId});
  };

  return (
    <div className={`space-y-3 text-sm leading-relaxed text-slate-700 dark:text-slate-200 ${className}`}>
      {showVoiceControls && content.trim().length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/70 dark:border-slate-800">
          <div className="flex items-center gap-1.5">
            {ttsSupported && (
              <button
                type="button"
                onClick={handleListenToggle}
                disabled={!voiceEnabled && !isSpeaking}
                className={`min-h-[30px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  isSpeaking
                    ? 'bg-rose-600 text-white shadow-xs'
                    : voiceEnabled
                      ? 'bg-blue-700 hover:bg-blue-800 text-white shadow-xs'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                }`}
              >
                {isSpeaking ? (
                  <>
                    <Square className="w-3 h-3 fill-current" />
                    Stop Audio
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5" />
                    Listen Aloud
                  </>
                )}
              </button>
            )}
            {isSpeaking && (
              <span className="inline-flex items-end gap-0.5 h-3.5 px-1" aria-hidden="true">
                <span className="w-0.5 h-full bg-blue-600 dark:bg-sky-400 rounded-full jc-voice-bar" />
                <span
                  className="w-0.5 h-full bg-amber-500 rounded-full jc-voice-bar"
                  style={{animationDelay: '0.15s'}}
                />
                <span
                  className="w-0.5 h-full bg-blue-600 dark:bg-sky-400 rounded-full jc-voice-bar"
                  style={{animationDelay: '0.3s'}}
                />
              </span>
            )}
          </div>

          {onToggleVoice && (
            <button
              type="button"
              onClick={() => {
                if (voiceEnabled && isSpeaking) stopSpeaking();
                onToggleVoice();
              }}
              aria-label={voiceEnabled ? 'Turn voice off' : 'Turn voice on'}
              className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 border transition-colors ${
                voiceEnabled
                  ? 'border-blue-500/35 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-sky-300'
                  : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400'
              }`}
            >
              {voiceEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              Voice: {voiceEnabled ? 'ON' : 'OFF'}
            </button>
          )}
        </div>
      )}

      {blocks.map((block, idx) => {
        if (block.type === 'heading') {
          return (
            <h4
              key={idx}
              className="font-display font-bold text-slate-900 dark:text-white pt-1.5 text-[15px] tracking-tight"
            >
              {renderInlineNodes(block.text, `h-${idx}`)}
            </h4>
          );
        }
        if (block.type === 'svg') {
          return (
            <figure
              key={idx}
              className="my-3 rounded-2xl border border-blue-500/20 bg-white dark:bg-[#0B1220] p-3 shadow-xs overflow-hidden"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-sky-400 mb-2">
                <ImageIcon className="w-3.5 h-3.5" />
                Visual Concept Diagram
              </div>
              <div
                className="w-full overflow-x-auto rounded-xl bg-[#FAF9F5] dark:bg-slate-950/80 p-2"
                dangerouslySetInnerHTML={{__html: block.svgHtml}}
              />
            </figure>
          );
        }
        if (block.type === 'math') {
          const html = renderKatexSafe(block.tex, true);
          return (
            <div
              key={idx}
              className="my-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/5 overflow-x-auto"
              dangerouslySetInnerHTML={{__html: html}}
            />
          );
        }
        if (block.type === 'ul') {
          return (
            <ul key={idx} className="space-y-1.5 pl-4 list-disc marker:text-blue-600 dark:marker:text-sky-400">
              {block.items.map((item, j) => (
                <li key={j}>{renderInlineNodes(item, `ul-${idx}-${j}`)}</li>
              ))}
            </ul>
          );
        }
        if (block.type === 'ol') {
          return (
            <ol
              key={idx}
              className="space-y-1.5 pl-5 list-decimal marker:text-blue-600 dark:marker:text-sky-400 marker:font-semibold"
            >
              {block.items.map((item, j) => (
                <li key={j}>{renderInlineNodes(item, `ol-${idx}-${j}`)}</li>
              ))}
            </ol>
          );
        }
        return <p key={idx}>{renderInlineNodes(block.text, `p-${idx}`)}</p>;
      })}

      {sources && sources.length > 0 && (
        <div className="pt-3 mt-3 border-t border-slate-200/70 dark:border-white/10">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
            <Globe className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
            Verified Web References
          </div>
          <div className="flex flex-wrap gap-2">
            {sources.map((src, i) => (
              <a
                key={`${src.url}-${i}`}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 dark:bg-white/[0.05] hover:bg-blue-50 dark:hover:bg-blue-500/15 text-slate-700 dark:text-slate-200 border border-slate-200/70 dark:border-white/10 transition-colors max-w-full"
              >
                <span className="truncate max-w-[220px]">{src.title}</span>
                <ExternalLink className="w-3 h-3 shrink-0 opacity-70" />
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
