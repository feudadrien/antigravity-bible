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
  activePopoverId?: string;
  activePopoverRef?: string | null;
}

type MarkdownChunk =
  | { kind: 'heading'; text: string; key: number }
  | { kind: 'paragraph'; text: string; key: number }
  | { kind: 'ul'; items: { text: string; key: number }[]; key: number }
  | { kind: 'ol'; items: { text: string; key: number }[]; key: number };

function groupMarkdownLines(lines: string[]): MarkdownChunk[] {
  const chunks: MarkdownChunk[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (line.startsWith('### ')) {
      chunks.push({ kind: 'heading', text: line.slice(4), key: i });
      continue;
    }
    if (line.startsWith('- ') || line.startsWith('* ') || line.startsWith('• ')) {
      const itemText = line.slice(2);
      const prev = chunks[chunks.length - 1];
      if (prev && prev.kind === 'ul') {
        prev.items.push({ text: itemText, key: i });
      } else {
        chunks.push({ kind: 'ul', items: [{ text: itemText, key: i }], key: i });
      }
      continue;
    }
    const numMatch = line.match(/^\d+\.\s+(.*)$/);
    if (numMatch) {
      const prev = chunks[chunks.length - 1];
      if (prev && prev.kind === 'ol') {
        prev.items.push({ text: numMatch[1], key: i });
      } else {
        chunks.push({ kind: 'ol', items: [{ text: numMatch[1], key: i }], key: i });
      }
      continue;
    }
    chunks.push({ kind: 'paragraph', text: line, key: i });
  }
  return chunks;
}

export const MarkdownBlock: React.FC<MarkdownBlockProps> = ({
  text,
  citedClips,
  onOpenScripture,
  onHoverScripture,
  onLeaveScripture,
  onOpenClip,
  activePopoverId,
  activePopoverRef,
}) => {
  const lines = String(text || '').split('\n');
  const chunks = groupMarkdownLines(lines);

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
        const describedBy =
          activePopoverId && activePopoverRef === tok.ref ? activePopoverId : undefined;
        return (
          <button
            key={key}
            type="button"
            className="sref"
            title={onHoverScripture ? undefined : `Preview ${tok.ref} (KJV)`}
            aria-describedby={describedBy}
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
      {chunks.map((chunk, idx) => {
        if (chunk.kind === 'heading') {
          return (
            <h4
              key={chunk.key}
              style={{
                fontFamily: 'var(--serif)',
                fontSize: 19,
                marginTop: idx === 0 ? 0 : 8,
                marginBottom: 2,
              }}
            >
              {renderInline(chunk.text, `h-${chunk.key}`)}
            </h4>
          );
        }
        if (chunk.kind === 'ul') {
          return (
            <ul
              key={chunk.key}
              style={{
                margin: 0,
                paddingLeft: 20,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                listStyleType: 'disc',
              }}
            >
              {chunk.items.map((item) => (
                <li key={item.key}>{renderInline(item.text, `ul-${item.key}`)}</li>
              ))}
            </ul>
          );
        }
        if (chunk.kind === 'ol') {
          return (
            <ol
              key={chunk.key}
              style={{
                margin: 0,
                paddingLeft: 22,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              {chunk.items.map((item) => (
                <li key={item.key}>{renderInline(item.text, `ol-${item.key}`)}</li>
              ))}
            </ol>
          );
        }
        return <p key={chunk.key}>{renderInline(chunk.text, `p-${chunk.key}`)}</p>;
      })}
    </div>
  );
};
