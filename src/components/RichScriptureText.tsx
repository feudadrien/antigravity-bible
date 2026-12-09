import React from 'react';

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

export const MarkdownBlock: React.FC<{ text: string }> = ({ text }) => {
  const lines = String(text || '').split('\n');

  const renderInline = (line: string) => {
    const out: React.ReactNode[] = [];
    const rx = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
    let idx = 0;
    let m: RegExpExecArray | null;
    let k = 0;
    while ((m = rx.exec(line)) !== null) {
      if (m.index > idx) out.push(line.slice(idx, m.index));
      const token = m[0];
      if (token.startsWith('**') && token.endsWith('**')) {
        out.push(<strong key={`b-${k++}`}>{token.slice(2, -2)}</strong>);
      } else {
        out.push(<em key={`i-${k++}`}>{token.slice(1, -1)}</em>);
      }
      idx = rx.lastIndex;
    }
    if (idx < line.length) out.push(line.slice(idx));
    return out;
  };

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
              {line.slice(4)}
            </h4>
          );
        }
        if (line.startsWith('- ') || line.startsWith('• ')) {
          return (
            <div key={i} style={{ display: 'flex', gap: 8, paddingLeft: 4 }}>
              <span style={{ color: 'var(--primary)', fontWeight: 700 }}>•</span>
              <span>{renderInline(line.slice(2))}</span>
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
                <span>{renderInline(numMatch[2])}</span>
              </div>
            );
          }
        }
        return <p key={i}>{renderInline(line)}</p>;
      })}
    </div>
  );
};
