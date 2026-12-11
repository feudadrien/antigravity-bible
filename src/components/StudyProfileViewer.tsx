import React from 'react';
import { BookOpen, Users } from 'lucide-react';
import type { BiblePeopleIndexFile, BiblicalPersonProfile } from '../data/types';
import { MarkdownBlock } from './RichScriptureText';

interface StudyProfileViewerProps {
  person: BiblicalPersonProfile;
  peopleIndex: BiblePeopleIndexFile | null;
  onSelectPerson: (person: BiblicalPersonProfile) => void;
  onSelectScripture: (ref: string) => void;
  onJumpToAnchor: (chapterId: string, verse: number) => void;
}

export const StudyProfileViewer: React.FC<StudyProfileViewerProps> = ({
  person,
  peopleIndex,
  onSelectPerson,
  onSelectScripture,
  onJumpToAnchor,
}) => {
  const father = person.fatherId ? peopleIndex?.people[person.fatherId] : undefined;
  const mother = person.motherId ? peopleIndex?.people[person.motherId] : undefined;
  const spouses = (person.spouseIds || [])
    .map((id) => peopleIndex?.people[id])
    .filter((p): p is BiblicalPersonProfile => Boolean(p));
  const children = (person.childIds || [])
    .map((id) => peopleIndex?.people[id])
    .filter((p): p is BiblicalPersonProfile => Boolean(p));

  const hasFamily = Boolean(father || mother || spouses.length > 0 || children.length > 0);

  return (
    <div className="profile-viewer" data-testid="study-profile-viewer">
      <div className="chip-row" style={{ gap: 6, marginBottom: 10 }}>
        {person.era && <span className="pill-badge pill-badge--gold">{person.era}</span>}
        {person.gender && <span className="pill-badge">{person.gender}</span>}
        {person.birthYear && (
          <span className="pill-badge mono">
            {person.birthYear}
            {person.deathYear ? ` – ${person.deathYear}` : ''}
          </span>
        )}
        <span className="pill-badge mono">
          {person.verseCount} KJV verse{person.verseCount === 1 ? '' : 's'}
        </span>
      </div>

      <div className="card" style={{ padding: 18, background: 'var(--surface-elevated)' }}>
        <span className="eyebrow" style={{ display: 'block', marginBottom: 8 }}>
          Biographical Overview · Easton’s Bible Dictionary &amp; Theographic
        </span>
        <div style={{ fontSize: 15, lineHeight: 1.68, color: 'var(--ink)' }}>
          <MarkdownBlock
            text={person.bio}
            onOpenScripture={onSelectScripture}
          />
        </div>
      </div>

      {hasFamily && (
        <div className="card" style={{ padding: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 10 }}>
            <Users size={15} color="var(--primary)" />
            <span className="eyebrow">Biblical Family &amp; Lineage</span>
          </div>
          <div className="profile-family-grid">
            {father && (
              <div>
                <span className="eyebrow" style={{ display: 'block', marginBottom: 4 }}>
                  Father
                </span>
                <button
                  type="button"
                  className="chip"
                  onClick={() => onSelectPerson(father)}
                >
                  {father.name} · {father.anchorRef}
                </button>
              </div>
            )}
            {mother && (
              <div>
                <span className="eyebrow" style={{ display: 'block', marginBottom: 4 }}>
                  Mother
                </span>
                <button
                  type="button"
                  className="chip"
                  onClick={() => onSelectPerson(mother)}
                >
                  {mother.name} · {mother.anchorRef}
                </button>
              </div>
            )}
            {spouses.length > 0 && (
              <div>
                <span className="eyebrow" style={{ display: 'block', marginBottom: 4 }}>
                  Spouse{spouses.length > 1 ? 's' : ''}
                </span>
                <div className="chip-row" style={{ gap: 6 }}>
                  {spouses.map((sp) => (
                    <button
                      key={sp.id}
                      type="button"
                      className="chip"
                      onClick={() => onSelectPerson(sp)}
                    >
                      {sp.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {children.length > 0 && (
              <div style={{ gridColumn: '1 / -1' }}>
                <span className="eyebrow" style={{ display: 'block', marginBottom: 4 }}>
                  Children ({children.length})
                </span>
                <div className="chip-row" style={{ gap: 6 }}>
                  {children.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      className="chip"
                      onClick={() => onSelectPerson(ch)}
                    >
                      {ch.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            marginBottom: 8,
          }}
        >
          <span className="eyebrow">Key Scripture Occurrences</span>
          <button
            type="button"
            className="link-btn"
            style={{ fontSize: 12.5 }}
            onClick={() => onJumpToAnchor(person.anchorChapterId, person.anchorVerse)}
          >
            <BookOpen size={13} /> Jump to {person.anchorRef} ›
          </button>
        </div>
        <div className="chip-row" style={{ gap: 6 }}>
          {person.keyRefs.map((ref) => (
            <button
              key={ref}
              type="button"
              className="chip"
              onClick={() => onSelectScripture(ref)}
            >
              {ref}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
