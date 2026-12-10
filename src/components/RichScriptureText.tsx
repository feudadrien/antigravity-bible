import React from 'react';
import { Play } from 'lucide-react';
import { formatSeconds } from '../data';
import {
  type CitedClipRef,
  type InlineAiToken,
  parseInlineAiTokens,
} from '../services/aiInlineParser';

interface RichScriptureTextProps {
  text: string;
  onOpenScripture: (ref: string) => void;
}

export const RichScriptureText: React.FC<RichScriptureTextProps> = ({
  text,
  onOpenScripture,
}) => {
  const parts: React.ReactNode[] = [];
  const regex = /\[\[([^\]]+)\]\]/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const refText = match[1].trim();
    parts.push(
      <button
        key={`sref-${key++}`}
        type="button"
        className="sref"
        onClick={() => onOpenScripture(refText)}
      >
        {refText}
      </button>,
    );
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return <>{parts}</>;
};

export interface MarkdownBlockProps {
  text: string;
  citedClips?: CitedClipRef[];
  onOpenScripture?: (ref: string) => void;
  onHoverScripture?: (ref: string, anchorRect: DOMRect) => void;
  onLeaveScripture?: () => void;
  onOpenClip?: (clip: CitedClipRef) => void;
}

export const MarkdownBlock: React.FC<MarkdownBlockProps> = ({
  text,
  citedClips,
  onOpenScripture,
  onHoverScripture,
  onLeaveScripture,
  onOpenClip,
}) => {
  const lines = String(text || '').split('\n');

  const renderTokens = (tokens: InlineAiToken[], prefix: string): React.ReactNode[] =>
    tokens.map((tok, idx) => {
      const key = `${prefix}-${idx}`;
      if (tok.type === 'text') {
        return <React.Fragment key={key}>{tok.value}</React.Fragment>;
      }
      if (tok.type === 'bold') {
        return <strong key={key}>{renderTokens(tok.children, `${key}-b`)}</strong>;
      }
      if (tok.type === 'italic') {
        return <em key={key}>{renderTokens(tok.children, `${key}-i`)}</em>;
      }
      if (tok.type === 'scripture') {
        if (!onOpenScripture) {
          return <React.Fragment key={key}>{tok.display}</React.Fragment>;
        }
        return (
          <button
            key={key}
            type="button"
            className="sref"
            title={`Preview ${tok.ref} (KJV)`}
            onClick={() => {
              onLeaveScripture?.();
              onOpenScripture(tok.ref);
            }}
            onMouseEnter={(e) =>
              onHoverScripture?.(tok.ref, e.currentTarget.getBoundingClientRect())
            }
            onMouseLeave={() => onLeaveScripture?.()}
            onFocus={(e) =>
              onHoverScripture?.(tok.ref, e.currentTarget.getBoundingClientRect())
            }
            onBlur={() => onLeaveScripture?.()}
          >
            {tok.display}
          </button>
        );
      }
      if (tok.type === 'clip') {
        const clip = citedClips?.[tok.clipIndex];
        if (!clip || !onOpenClip) {
          return <React.Fragment key={key}>({tok.label})</React.Fragment>;
        }
        return (
          <button
            key={key}
            type="button"
            className="vref"
            title={`Play in app at ${formatSeconds(clip.seconds)} — ${clip.title} (${clip.teacher})`}
            aria-label={`Play clip at ${formatSeconds(clip.seconds)} from ${clip.title}`}
            onClick={() => onOpenClip(clip)}
          >
            <Play size={11} fill="currentColor" aria-hidden="true" />
            <span>{tok.label}</span>
          </button>
        );
      }
      return null;
    });

  const renderInline = (line: string, lineKey: string) =>
    renderTokens(parseInlineAiTokens(line, citedClips), lineKey);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {lines.map((raw, i) => {
        const line = raw.trim();
        if (!line) return null;
        if (line.startsWith('### ')) {
          return (
            <h4
              key={i}
              style={{
                fontFamily: 'var(--serif)',
                fontSize: 19,
                marginTop: i === 0 ? 0 : 8,
                marginBottom: 2,
              }}
            >
              {renderInline(line.slice(4), `h-${i}`)}
            </h4>
          );
        }
        if (line.startsWith('- ') || line.startsWith('• ')) {
          return (
            <div key={i} style={{ display: 'flex', gap: 8, paddingLeft: 4 }}>
              <span style={{ color: 'var(--primary)', fontWeight: 700 }}>•</span>
              <span>{renderInline(line.slice(2), `ul-${i}`)}</span>
            </div>
          );
        }
        if (/^\d+\.\s/.test(line)) {
          const numMatch = line.match(/^(\d+\.)\s+(.*)$/);
          if (numMatch) {
            return (
              <div key={i} style={{ display: 'flex', gap: 8, paddingLeft: 4 }}>
                <span className="mono" style={{ color: 'var(--primary)', fontWeight: 600 }}>
                  {numMatch[1]}
                </span>
                <span>{renderInline(numMatch[2], `ol-${i}`)}</span>
              </div>
            );
          }
        }
        return <p key={i}>{renderInline(line, `p-${i}`)}</p>;
      })}
    </div>
  );
};
