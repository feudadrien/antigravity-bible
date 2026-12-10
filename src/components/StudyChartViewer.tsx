import React from 'react';
import type { StudyChartRow } from '../data/types';

interface StudyChartViewerProps {
  layout: 'timeline' | 'table' | 'grid';
  columns?: string[];
  rows: StudyChartRow[];
  onSelectScripture?: (ref: string) => void;
}

export const StudyChartViewer: React.FC<StudyChartViewerProps> = ({
  layout,
  columns,
  rows,
  onSelectScripture,
}) => {
  if (layout === 'table') {
    const colHeaders = columns && columns.length >= 3 ? columns : ['Period / Key', 'Subject', 'Biblical Summary & References'];
    return (
      <div className="study-table-wrap" data-testid="study-chart-table">
        <table className="study-table">
          <thead>
            <tr>
              <th>{colHeaders[0]}</th>
              <th>{colHeaders[1]}</th>
              <th>{colHeaders[2]}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => (
              <tr key={`${row.title}-${idx}`}>
                <td className="mono study-table-period">
                  {row.period || `#${idx + 1}`}
                  {row.badge && (
                    <div style={{ marginTop: 4 }}>
                      <span className="pill-badge pill-badge--gold">{row.badge}</span>
                    </div>
                  )}
                </td>
                <td style={{ fontWeight: 600, color: 'var(--ink)' }}>{row.title}</td>
                <td>
                  <p style={{ fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.5 }}>
                    {row.detail}
                  </p>
                  {row.refs.length > 0 && (
                    <div className="chip-row" style={{ marginTop: 7, gap: 5 }}>
                      {row.refs.map((r) => (
                        <button
                          key={r}
                          type="button"
                          className="chip"
                          style={{ padding: '2px 8px', fontSize: 11.5 }}
                          onClick={() => onSelectScripture?.(r)}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <ol className="study-timeline" data-testid="study-chart-timeline">
      {rows.map((row, idx) => (
        <li key={`${row.title}-${idx}`} className="study-timeline-item">
          <div className="study-timeline-dot" aria-hidden="true" />
          <div className="study-timeline-card">
            <div className="chip-row" style={{ gap: 6, marginBottom: 4 }}>
              {row.period && (
                <span className="pill-badge pill-badge--primary mono">{row.period}</span>
              )}
              {row.badge && (
                <span className="pill-badge pill-badge--gold">{row.badge}</span>
              )}
            </div>
            <h4 style={{ fontSize: 17.5, lineHeight: 1.3 }}>{row.title}</h4>
            <p style={{ fontSize: 13.5, color: 'var(--muted)', marginTop: 4, lineHeight: 1.55 }}>
              {row.detail}
            </p>
            {row.refs.length > 0 && (
              <div className="chip-row" style={{ marginTop: 8, gap: 6 }}>
                {row.refs.map((r) => (
                  <button
                    key={r}
                    type="button"
                    className="chip"
                    style={{ padding: '3px 9px', fontSize: 11.5 }}
                    onClick={() => onSelectScripture?.(r)}
                  >
                    {r}
                  </button>
                ))}
              </div>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
};
