import React, { useEffect, useRef, useState } from 'react';
import { Check, Minus, Move, Plus, RotateCcw } from 'lucide-react';
import type { StudyDiagramHotspot } from '../data/types';

interface StudyAnnotatedImageViewerProps {
  imageUrl: string;
  title: string;
  hotspots: StudyDiagramHotspot[];
  canEditPins?: boolean;
  onSaveHotspots?: (updated: StudyDiagramHotspot[]) => void;
  onSelectScripture?: (ref: string) => void;
}

export const StudyAnnotatedImageViewer: React.FC<StudyAnnotatedImageViewerProps> = ({
  imageUrl,
  title,
  hotspots,
  canEditPins = false,
  onSaveHotspots,
  onSelectScripture,
}) => {
  const [zoom, setZoom] = useState(1);
  const [activeId, setActiveId] = useState<string>(hotspots[0]?.id || '');
  const [editMode, setEditMode] = useState(false);
  const [localHotspots, setLocalHotspots] = useState<StudyDiagramHotspot[]>(hotspots);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLocalHotspots(hotspots);
    if (hotspots.length > 0 && !hotspots.some((h) => h.id === activeId)) {
      setActiveId(hotspots[0].id);
    }
  }, [hotspots, activeId]);

  const active = localHotspots.find((h) => h.id === activeId) || localHotspots[0] || null;

  const updatePinFromPointer = (clientX: number, clientY: number, pinId: string) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.max(45, Math.min(955, Math.round(((clientX - rect.left) / rect.width) * 1000)));
    const y = Math.max(45, Math.min(955, Math.round(((clientY - rect.top) / rect.height) * 1000)));
    setLocalHotspots((prev) => prev.map((h) => (h.id === pinId ? { ...h, x, y } : h)));
  };

  const nudgePin = (pinId: string, dx: number, dy: number) => {
    setLocalHotspots((prev) =>
      prev.map((h) =>
        h.id === pinId
          ? {
              ...h,
              x: Math.max(45, Math.min(955, h.x + dx)),
              y: Math.max(45, Math.min(955, h.y + dy)),
            }
          : h,
      ),
    );
  };

  const handleToggleEdit = () => {
    if (editMode) {
      setEditMode(false);
      setDraggingId(null);
      onSaveHotspots?.(localHotspots);
    } else {
      setZoom(1);
      setEditMode(true);
    }
  };

  return (
    <div className="diagram-shell" data-testid="study-annotated-viewer">
      <div className="atlas-toolbar no-print">
        <span className="eyebrow" style={{ color: 'var(--gold)' }}>
          {editMode
            ? 'Drag or use Arrow keys (Shift for larger steps) to adjust pins, then click Done'
            : 'Annotated Study Diagram · Click Numbered Pins to Inspect'}
        </span>
        <div className="chip-row" style={{ gap: 6 }}>
          {canEditPins && localHotspots.length > 0 && (
            <button
              type="button"
              className={`chip ${editMode ? 'active' : ''}`}
              aria-pressed={editMode}
              style={{ padding: '4px 10px', fontSize: 11.5 }}
              onClick={handleToggleEdit}
            >
              {editMode ? (
                <>
                  <Check size={12} /> Done adjusting
                </>
              ) : (
                <>
                  <Move size={12} /> Adjust pins
                </>
              )}
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            aria-label="Zoom out annotated diagram"
            onClick={() => setZoom((z) => Math.max(1, Number((z / 1.25).toFixed(2))))}
          >
            <Minus size={14} />
          </button>
          <span className="mono" style={{ fontSize: 11.5, minWidth: 40, textAlign: 'center' }}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className="icon-btn"
            aria-label="Zoom in annotated diagram"
            onClick={() => setZoom((z) => Math.min(2.25, Number((z * 1.25).toFixed(2))))}
          >
            <Plus size={14} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Reset annotated diagram zoom"
            onClick={() => setZoom(1)}
          >
            <RotateCcw size={14} />
          </button>
        </div>
      </div>

      <div className="sres-illustration-stage sres-illustration-stage--annotated">
        <div
          ref={stageRef}
          className="annotated-canvas-wrap"
          style={{ width: zoom === 1 ? 'auto' : `${zoom * 100}%` }}
          onPointerMove={(e) => {
            if (!editMode || !draggingId) return;
            updatePinFromPointer(e.clientX, e.clientY, draggingId);
          }}
          onPointerUp={() => setDraggingId(null)}
          onPointerLeave={() => setDraggingId(null)}
        >
          <img
            src={imageUrl}
            alt={title}
            draggable={false}
            style={
              zoom === 1
                ? { width: 'auto', maxWidth: '100%', maxHeight: '390px', objectFit: 'contain' }
                : { width: '100%', maxWidth: 'none' }
            }
          />
          {localHotspots.map((h) => {
            const isSelected = active?.id === h.id;
            const isDragging = draggingId === h.id;
            return (
              <button
                key={h.id}
                type="button"
                className={`annotated-pin ${isSelected ? 'active' : ''} ${editMode ? 'editable' : ''} ${isDragging ? 'dragging' : ''}`}
                style={{
                  left: `${(h.x / 10).toFixed(2)}%`,
                  top: `${(h.y / 10).toFixed(2)}%`,
                }}
                aria-pressed={isSelected}
                aria-label={
                  editMode
                    ? `${h.num}. ${h.label} — use Arrow keys to reposition`
                    : `${h.num}. ${h.label}`
                }
                title={`${h.num}. ${h.label}`}
                onClick={() => setActiveId(h.id)}
                onPointerDown={(e) => {
                  setActiveId(h.id);
                  if (editMode) {
                    e.preventDefault();
                    setDraggingId(h.id);
                  }
                }}
                onKeyDown={(e) => {
                  if (!editMode) return;
                  const step = e.shiftKey ? 25 : 8;
                  if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    setActiveId(h.id);
                    nudgePin(h.id, -step, 0);
                  } else if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    setActiveId(h.id);
                    nudgePin(h.id, step, 0);
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActiveId(h.id);
                    nudgePin(h.id, 0, -step);
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActiveId(h.id);
                    nudgePin(h.id, 0, step);
                  }
                }}
              >
                {h.num}
              </button>
            );
          })}
        </div>
      </div>

      {/* Numbered Callout Chips */}
      {localHotspots.length > 0 && (
        <div className="chip-row" style={{ gap: 6 }}>
          {localHotspots.map((h) => (
            <button
              key={h.id}
              type="button"
              className={`chip ${active?.id === h.id ? 'active' : ''}`}
              aria-pressed={active?.id === h.id}
              style={{ padding: '4px 10px', fontSize: 12 }}
              onClick={() => setActiveId(h.id)}
            >
              <span className="mono">{h.num}.</span> {h.label}
            </button>
          ))}
        </div>
      )}

      {/* Active Callout Explanation Card */}
      {active && (
        <div className="atlas-pin-card">
          <strong style={{ fontSize: 15.5 }}>
            {active.num}. {active.label}
          </strong>
          <p style={{ fontSize: 13.5, color: 'var(--muted)', marginTop: 4 }}>{active.summary}</p>
          {active.refs.length > 0 && (
            <div className="chip-row" style={{ marginTop: 8, gap: 6 }}>
              {active.refs.map((r) => (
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
      )}
    </div>
  );
};
