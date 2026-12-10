import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Download,
  Edit3,
  Plus,
  Printer,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { SavedVisualsGallery } from '../components/SavedVisualsGallery';
import { StudyPlateThumb } from '../components/StudyPlateThumb';
import { getCategoryLabel, parseAnchorChapter } from '../data/resourcesLoader';
import type { CertificateRecord } from '../data/types';
import { deleteSharedStudyPlate } from '../services/sharedStudyPlateStore';
import { useStore } from '../state/store';

interface JournalViewProps {
  initialTab?: string;
  initialQuery?: string;
  onOpenBible: (bookSlug: string, chapter: number, verse?: number) => void;
  onOpenLesson: (pathId: string, lessonId: string) => void;
  onOpenDevotion: (isoDate?: string) => void;
  onOpenWatch: (videoId: string, seconds?: number) => void;
  onOpenAsk: () => void;
  onOpenCertificate: (cert: CertificateRecord) => void;
}

type JournalTab =
  | 'all'
  | 'visuals'
  | 'lesson'
  | 'devotion'
  | 'highlights'
  | 'verse-notes'
  | 'notes'
  | 'saved'
  | 'certificates';

export const JournalView: React.FC<JournalViewProps> = ({
  initialTab = 'all',
  initialQuery = '',
  onOpenBible,
  onOpenLesson,
  onOpenDevotion,
  onOpenWatch,
  onOpenAsk,
  onOpenCertificate,
}) => {
  const {
    state,
    addJournalNote,
    updateJournalEntry,
    deleteJournalEntry,
    setVerseHighlight,
    removePhraseHighlight,
    deleteVerseNote,
    deleteBibleVisual,
    deleteCustomStudyResource,
    toggleSavedItem,
    exportMarkdown,
    exportJsonBackup,
    importJsonBackup,
    showToast,
  } = useStore();

  const [tab, setTab] = useState<JournalTab>((initialTab as JournalTab) || 'all');
  const [query, setQuery] = useState(initialQuery);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialTab) setTab(initialTab as JournalTab);
  }, [initialTab]);

  const qLower = query.trim().toLowerCase();

  const filteredEntries = useMemo(() => {
    return state.journalEntries.filter((e) => {
      if (tab === 'lesson' && e.type !== 'lesson') return false;
      if (tab === 'devotion' && e.type !== 'devotion') return false;
      if (
        tab === 'notes' &&
        e.type !== 'note' &&
        e.type !== 'ai-save' &&
        e.type !== 'watch-note'
      ) {
        return false;
      }
      if (
        tab !== 'all' &&
        tab !== 'lesson' &&
        tab !== 'devotion' &&
        tab !== 'notes'
      ) {
        return false;
      }
      if (!qLower) return true;
      return `${e.title} ${e.subtitle || ''} ${e.body}`.toLowerCase().includes(qLower);
    });
  }, [state.journalEntries, tab, qLower]);

  const verseHighlightKeys = Object.entries(state.bibleHighlights).filter(
    ([k, cat]) => !qLower || `${k} ${cat}`.toLowerCase().includes(qLower),
  );
  const phraseHighlights = state.phraseHighlights.filter(
    (p) => !qLower || `${p.ref} ${p.text} ${p.category}`.toLowerCase().includes(qLower),
  );
  const verseNotes = Object.values(state.verseNotes).filter(
    (n) => !qLower || `${n.ref} ${n.text}`.toLowerCase().includes(qLower),
  );
  const savedVisuals = state.savedVisuals.filter(
    (v) =>
      !qLower ||
      `${v.ref} ${v.title} ${v.style} ${v.panels.map((p) => `${p.caption} ${p.verseText}`).join(' ')}`
        .toLowerCase()
        .includes(qLower),
  );

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const parseChapterSlug = (chapterId: string) => {
    const idx = chapterId.lastIndexOf('-');
    return {
      slug: idx > 0 ? chapterId.slice(0, idx) : 'john',
      chapter: idx > 0 ? Number(chapterId.slice(idx + 1)) || 1 : 1,
    };
  };

  const tabOptions: [JournalTab, string][] = [
    ['all', 'All Entries'],
    ['visuals', `Visuals (${state.savedVisuals.length + state.customStudyResources.length})`],
    ['lesson', `Lesson Reflections (${state.journalEntries.filter((j) => j.type === 'lesson').length})`],
    ['devotion', `Today's Word (${state.journalEntries.filter((j) => j.type === 'devotion').length})`],
    ['highlights', `Bible Highlights (${Object.keys(state.bibleHighlights).length + state.phraseHighlights.length})`],
    ['verse-notes', `Verse Notes (${Object.keys(state.verseNotes).length})`],
    ['notes', `Personal & Saved Notes (${state.journalEntries.filter((j) => j.type === 'note' || j.type === 'ai-save' || j.type === 'watch-note').length})`],
    ['saved', `Saved (${state.savedItems.length})`],
    ['certificates', `Certificates (${state.certificates.length})`],
  ];

  return (
    <div>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: 14,
          marginBottom: 18,
        }}
      >
        <div>
          <span className="eyebrow">Personal Study Journal · Local Browser Storage</span>
          <h1 style={{ fontSize: 'clamp(30px, 4vw, 40px)', marginTop: 4 }}>
            Reflections &amp; Study Notes
          </h1>
          <p style={{ color: 'var(--muted)', marginTop: 6 }}>
            Everything you write in Today&apos;s Word, Lesson Apply, Watch Notes, Bible Highlights,
            and Ask Teachers—kept privately on this device.{' '}
            <button type="button" className="link-btn" onClick={onOpenAsk}>
              Your saved Ask Teachers chats ({state.chatSessions.length}) →
            </button>
          </p>
        </div>

        <div className="chip-row no-print">
          <button
            type="button"
            className="btn secondary sm"
            onClick={() =>
              downloadFile(
                exportMarkdown(),
                `rcn-academy-journal-${new Date().toISOString().slice(0, 10)}.md`,
                'text/markdown;charset=utf-8',
              )
            }
          >
            <Download size={14} /> Export Markdown (.md)
          </button>
          <button
            type="button"
            className="btn secondary sm"
            onClick={() =>
              downloadFile(
                exportJsonBackup(),
                `rcn-academy-backup-${new Date().toISOString().slice(0, 10)}.json`,
                'application/json;charset=utf-8',
              )
            }
          >
            <Download size={14} /> JSON Backup
          </button>
          <button
            type="button"
            className="btn secondary sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={14} /> Import JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              file.text().then((txt) => {
                const ok = importJsonBackup(txt);
                showToast(ok ? 'Study backup imported successfully' : 'Invalid backup JSON file');
              });
            }}
          />
          <button type="button" className="btn secondary sm" onClick={() => window.print()}>
            <Printer size={14} /> Print / PDF
          </button>
        </div>
      </div>

      {/* Search & Filter Tabs */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 22 }} className="no-print">
        <div style={{ position: 'relative', maxWidth: 460 }}>
          <Search
            size={15}
            style={{
              position: 'absolute',
              left: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--muted)',
            }}
          />
          <input
            className="input"
            style={{ paddingLeft: 34 }}
            aria-label="Search journal entries"
            placeholder="Search reflections, notes, verse references, or highlights..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="chip-row" role="tablist" aria-label="Journal categories">
          {tabOptions.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`chip ${tab === id ? 'active' : ''}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Add Study Note Composer */}
      {(tab === 'all' || tab === 'notes') && (
        <form
          className="card no-print"
          style={{ padding: 18, marginBottom: 24 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (!noteBody.trim()) return;
            addJournalNote({
              type: 'note',
              title: noteTitle || 'Personal Study Note',
              body: noteBody,
            });
            setNoteTitle('');
            setNoteBody('');
            showToast('Study note saved to Journal');
          }}
        >
          <span className="eyebrow">Add Study Note</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
            <input
              className="input"
              placeholder="Title (e.g., Sermon takeaway or Scripture insight)"
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
            />
            <textarea
              className="textarea"
              style={{ minHeight: 84 }}
              placeholder="Write your reflection or study note..."
              value={noteBody}
              onChange={(e) => setNoteBody(e.target.value)}
            />
            <div>
              <button type="submit" className="btn sm" disabled={!noteBody.trim()}>
                <Plus size={14} /> Save to Journal
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Study Bible Visuals Gallery (On-Demand Study Plates + Editorial Cards) */}
      {(tab === 'visuals' ||
        (tab === 'all' && (savedVisuals.length > 0 || state.customStudyResources.length > 0))) && (
        <section style={{ marginBottom: 26 }}>
          <h2 style={{ fontSize: 22, marginBottom: 12 }}>Study Bible Visuals</h2>
          {state.customStudyResources.length > 0 && (
            <div style={{ marginBottom: savedVisuals.length > 0 ? 20 : 0 }}>
              <span className="eyebrow" style={{ color: 'var(--gold)', display: 'block', marginBottom: 10 }}>
                On-Demand Study Bible Plates ({state.customStudyResources.length})
              </span>
              <div className="sres-gallery-grid">
                {state.customStudyResources
                  .filter((res) => {
                    const q = query.trim().toLowerCase();
                    if (!q) return true;
                    return `${res.title} ${res.anchor.label} ${res.summary} ${res.tags.join(' ')}`
                      .toLowerCase()
                      .includes(q);
                  })
                  .map((res) => {
                    const parsed = parseAnchorChapter(res.anchor.chapterId);
                    return (
                      <article key={res.id} className="card sres-gallery-card">
                        <div className="sres-gallery-media">
                          <StudyPlateThumb resource={res} variant="gallery" />
                        </div>
                        <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                          <div className="chip-row" style={{ gap: 5 }}>
                            <span className="pill-badge pill-badge--gold">
                              {getCategoryLabel(res.category)}
                            </span>
                            {res.isSharedCloud && (
                              <span className="pill-badge pill-badge--primary">Shared</span>
                            )}
                          </div>
                          <h3 style={{ fontSize: 17, lineHeight: 1.3 }}>{res.title}</h3>
                          <span className="mono" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                            {res.anchor.label}
                          </span>
                          <p style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.45, flex: 1 }}>
                            {res.summary.length > 130
                              ? `${res.summary.slice(0, 127).trimEnd()}…`
                              : res.summary}
                          </p>
                          <div className="chip-row" style={{ justifyContent: 'space-between', marginTop: 6 }}>
                            <button
                              type="button"
                              className="btn secondary sm"
                              onClick={() =>
                                onOpenBible(parsed.bookSlug, parsed.chapter, res.anchor.verseStart)
                              }
                            >
                              Open in Study Bible ›
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              aria-label={`Delete Study Plate ${res.title}`}
                              onClick={() => {
                                deleteCustomStudyResource(res.id);
                                void deleteSharedStudyPlate(res.id, res.mediaKey, res.creatorUid);
                                showToast('Study Bible plate removed');
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
              </div>
            </div>
          )}
          {(savedVisuals.length > 0 || state.customStudyResources.length === 0) && (
            <SavedVisualsGallery
              visuals={savedVisuals}
              onOpenBible={onOpenBible}
              onDeleteVisual={deleteBibleVisual}
              onToast={showToast}
            />
          )}
        </section>
      )}

      {/* Certificates Section */}
      {(tab === 'all' || tab === 'certificates') && state.certificates.length > 0 && (
        <section style={{ marginBottom: 26 }}>
          <h2 style={{ fontSize: 22, marginBottom: 12 }}>Certificates Earned</h2>
          <div className="paths-grid">
            {state.certificates.map((cert) => (
              <div key={cert.id} className="card" style={{ padding: 18 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--gold)' }}>
                  <Award size={18} />
                  <span className="eyebrow" style={{ color: 'var(--gold)' }}>
                    Certificate Unlocked
                  </span>
                </div>
                <h3 style={{ fontSize: 21, margin: '6px 0 4px' }}>{cert.title}</h3>
                <p className="mono" style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 12 }}>
                  {cert.subtitle} · {cert.earnedAt.slice(0, 10)}
                </p>
                <button
                  type="button"
                  className="btn secondary sm"
                  onClick={() => onOpenCertificate(cert)}
                >
                  Open &amp; Download Certificate
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Verse Notes */}
      {(tab === 'all' || tab === 'verse-notes') && verseNotes.length > 0 && (
        <section style={{ marginBottom: 26 }}>
          <h2 style={{ fontSize: 22, marginBottom: 12 }}>Bible Verse Notes</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {verseNotes.map((n) => {
              const ch = parseChapterSlug(n.chapterId);
              return (
                <div key={n.verseKey} className="card" style={{ padding: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => onOpenBible(ch.slug, ch.chapter, n.verseNum)}
                    >
                      {n.ref}
                    </button>
                    <button
                      type="button"
                      aria-label="Delete verse note"
                      onClick={() => deleteVerseNote(n.verseKey)}
                    >
                      <Trash2 size={14} color="var(--muted)" />
                    </button>
                  </div>
                  <p style={{ marginTop: 6 }}>{n.text}</p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Bible Highlights (Verse + Phrase) */}
      {(tab === 'all' || tab === 'highlights') &&
        (verseHighlightKeys.length > 0 || phraseHighlights.length > 0) && (
          <section style={{ marginBottom: 26 }}>
            <h2 style={{ fontSize: 22, marginBottom: 12 }}>Bible Highlights</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {verseHighlightKeys.map(([key, cat]) => {
                const [chId, vStr] = key.split(':');
                const ch = parseChapterSlug(chId);
                return (
                  <div
                    key={key}
                    className="card"
                    style={{
                      padding: 14,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <div>
                      <span className="pill-badge" style={{ marginRight: 8 }}>
                        {cat}
                      </span>
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => onOpenBible(ch.slug, ch.chapter, Number(vStr))}
                      >
                        {ch.slug.replace(/-/g, ' ')} {ch.chapter}:{vStr}
                      </button>
                    </div>
                    <button
                      type="button"
                      aria-label="Remove highlight"
                      onClick={() => setVerseHighlight(key, null)}
                    >
                      <Trash2 size={14} color="var(--muted)" />
                    </button>
                  </div>
                );
              })}

              {phraseHighlights.map((ph) => {
                const ch = parseChapterSlug(ph.chapterId);
                return (
                  <div
                    key={ph.id}
                    className="card"
                    style={{
                      padding: 14,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <div>
                      <span className="pill-badge" style={{ marginRight: 8 }}>
                        {ph.category} phrase
                      </span>
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => onOpenBible(ch.slug, ch.chapter, ph.verseNum)}
                      >
                        {ph.ref}
                      </button>
                      <p style={{ fontStyle: 'italic', marginTop: 4 }}>&ldquo;{ph.text}&rdquo;</p>
                    </div>
                    <button
                      type="button"
                      aria-label="Remove phrase highlight"
                      onClick={() => removePhraseHighlight(ph.id)}
                    >
                      <Trash2 size={14} color="var(--muted)" />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

      {/* Saved Items Tab */}
      {tab === 'saved' && (
        <section style={{ marginBottom: 26 }}>
          {state.savedItems.length === 0 ? (
            <p style={{ color: 'var(--muted)' }}>No starred sermons, moments, or themes yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {state.savedItems.map((item) => (
                <div
                  key={item.id}
                  className="card"
                  style={{
                    padding: 16,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <div>
                    <span className="pill-badge">{item.kind}</span>
                    <div style={{ fontWeight: 600, marginTop: 4 }}>{item.title}</div>
                    {item.subtitle && (
                      <div style={{ fontSize: 13, color: 'var(--muted)' }}>{item.subtitle}</div>
                    )}
                  </div>
                  <div className="chip-row">
                    {item.videoId && (
                      <button
                        type="button"
                        className="btn secondary sm"
                        onClick={() => onOpenWatch(item.videoId!, item.seconds)}
                      >
                        Open
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn ghost sm"
                      onClick={() => toggleSavedItem(item)}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Journal Reflections & Notes List */}
      {(tab === 'all' || tab === 'lesson' || tab === 'devotion' || tab === 'notes') && (
        <section>
          {filteredEntries.length === 0 &&
          verseHighlightKeys.length === 0 &&
          phraseHighlights.length === 0 &&
          verseNotes.length === 0 &&
          savedVisuals.length === 0 ? (
            <div className="card" style={{ padding: 28, textAlign: 'center' }}>
              <h2 style={{ fontSize: 22, marginBottom: 6 }}>No reflections yet</h2>
              <p style={{ color: 'var(--muted)', marginBottom: 16 }}>
                Answer the prompt in Today&apos;s Word, finish a lesson&apos;s Apply step, or write
                a note above.
              </p>
              <div className="chip-row" style={{ justifyContent: 'center' }}>
                <button type="button" className="btn" onClick={() => onOpenDevotion()}>
                  Open Today&apos;s Word
                </button>
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => onOpenLesson('consecrated-life', 'core-consecrated-life-01')}
                >
                  Start the first lesson
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {filteredEntries.map((entry) => (
                <article key={entry.id} className="card" style={{ padding: 18 }}>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      gap: 8,
                      marginBottom: 8,
                    }}
                  >
                    <div>
                      <span className="eyebrow">
                        {entry.subtitle || entry.type} · {entry.updatedAt.slice(0, 10)}
                      </span>
                      <h3 style={{ fontSize: 20, marginTop: 2 }}>{entry.title}</h3>
                    </div>

                    <div className="chip-row no-print">
                      {entry.lessonId && entry.pathId && (
                        <button
                          type="button"
                          className="btn secondary sm"
                          onClick={() => onOpenLesson(entry.pathId!, entry.lessonId!)}
                        >
                          Open Lesson
                        </button>
                      )}
                      {entry.videoId && (
                        <button
                          type="button"
                          className="btn secondary sm"
                          onClick={() => onOpenWatch(entry.videoId!, entry.seconds)}
                        >
                          Open Video
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Edit entry"
                        onClick={() => {
                          setEditingId(entry.id);
                          setEditBody(entry.body);
                        }}
                      >
                        <Edit3 size={14} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Delete entry"
                        onClick={() => deleteJournalEntry(entry.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {editingId === entry.id ? (
                    <div>
                      <textarea
                        className="textarea"
                        value={editBody}
                        onChange={(e) => setEditBody(e.target.value)}
                      />
                      <div className="chip-row" style={{ marginTop: 8 }}>
                        <button
                          type="button"
                          className="btn sm"
                          onClick={() => {
                            updateJournalEntry(entry.id, editBody);
                            setEditingId(null);
                            showToast('Journal entry updated');
                          }}
                        >
                          Save changes
                        </button>
                        <button
                          type="button"
                          className="btn secondary sm"
                          onClick={() => setEditingId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.65 }}>{entry.body}</p>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
