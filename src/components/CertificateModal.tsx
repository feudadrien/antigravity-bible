import React, { useId } from 'react';
import { Award, Download, Printer, X } from 'lucide-react';
import type { CertificateRecord } from '../data/types';
import { useModalDialog } from '../hooks/useModalDialog';

interface CertificateModalProps {
  certificate: CertificateRecord | null;
  learnerName: string;
  onChangeLearnerName: (name: string) => void;
  onClose: () => void;
}

function buildCertificateSvg(cert: CertificateRecord, learnerName: string): string {
  const safe = (str: string) =>
    String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  const dateStr = cert.earnedAt.slice(0, 10);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="620" viewBox="0 0 960 620">
  <rect width="960" height="620" fill="#F3F4EF"/>
  <rect x="28" y="28" width="904" height="564" rx="14" fill="#FFFFFF" stroke="#22584B" stroke-width="2.5"/>
  <rect x="42" y="42" width="876" height="536" rx="10" fill="none" stroke="#A8741F" stroke-width="1" stroke-dasharray="4 4"/>
  <text x="480" y="110" text-anchor="middle" font-family="monospace" font-size="14" letter-spacing="4" fill="#A8741F">RCN ACADEMY · EXPANDED EDITION</text>
  <text x="480" y="170" text-anchor="middle" font-family="Georgia, serif" font-size="40" fill="#17201C">Certificate of Completion</text>
  <text x="480" y="232" text-anchor="middle" font-family="sans-serif" font-size="16" fill="#5B6660">This certifies that</text>
  <text x="480" y="294" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="38" fill="#22584B">${safe(learnerName || cert.learnerName)}</text>
  <line x1="220" y1="314" x2="740" y2="314" stroke="#D9DDD4" stroke-width="1.5"/>
  <text x="480" y="362" text-anchor="middle" font-family="sans-serif" font-size="16" fill="#5B6660">has faithfully completed all ${safe(String(cert.lessonsCount))} interactive lessons in</text>
  <text x="480" y="416" text-anchor="middle" font-family="Georgia, serif" font-size="30" fill="#17201C">${safe(cert.title)}</text>
  <text x="480" y="452" text-anchor="middle" font-family="monospace" font-size="13" fill="#5B6660">${safe(cert.subtitle)}</text>
  <text x="200" y="534" text-anchor="middle" font-family="monospace" font-size="13" fill="#5B6660">Awarded ${safe(dateStr)}</text>
  <text x="760" y="534" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="16" fill="#22584B">Study in order, not in fragments.</text>
</svg>`;
}

export const CertificateModal: React.FC<CertificateModalProps> = ({
  certificate,
  learnerName,
  onChangeLearnerName,
  onClose,
}) => {
  const titleId = useId();
  const dialogRef = useModalDialog(Boolean(certificate), onClose);

  if (!certificate) return null;

  const downloadSvg = () => {
    const svg = buildCertificateSvg(certificate, learnerName);
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${certificate.id}.svg`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="rcn-dialog-panel"
      >
        <div className="dialog-head no-print">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Award size={20} color="var(--gold)" aria-hidden="true" />
            <h2 id={titleId} style={{ fontSize: 20 }}>
              Path Certificate
            </h2>
          </div>
          <button type="button" className="icon-btn" aria-label="Close certificate" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="dialog-body">
          <div
            style={{
              border: '2px solid var(--primary)',
              borderRadius: 'var(--radius-lg)',
              padding: '28px 24px',
              textAlign: 'center',
              background: 'var(--surface-elevated)',
            }}
          >
            <p className="eyebrow" style={{ color: 'var(--gold)' }}>
              RCN Academy · Expanded Edition
            </p>
            <h3 style={{ fontSize: 32, margin: '10px 0 14px' }}>Certificate of Completion</h3>
            <p style={{ color: 'var(--muted)', fontSize: 14 }}>This certifies that</p>
            <p
              style={{
                fontFamily: 'var(--serif)',
                fontStyle: 'italic',
                fontSize: 30,
                color: 'var(--primary)',
                margin: '8px 0 6px',
              }}
            >
              {learnerName || certificate.learnerName}
            </p>
            <div style={{ height: 1, background: 'var(--line)', maxWidth: 320, margin: '8px auto 14px' }} />
            <p style={{ color: 'var(--muted)', fontSize: 14 }}>
              has completed all {certificate.lessonsCount} guided lessons in
            </p>
            <h4 style={{ fontSize: 24, margin: '8px 0 4px' }}>{certificate.title}</h4>
            <p className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>
              {certificate.subtitle} · Awarded {certificate.earnedAt.slice(0, 10)}
            </p>
          </div>

          <div className="no-print" style={{ marginTop: 16 }}>
            <label htmlFor="cert-learner-name" className="eyebrow" style={{ display: 'block', marginBottom: 6 }}>
              Personalize Name on Certificate
            </label>
            <input
              id="cert-learner-name"
              className="input"
              value={learnerName}
              onChange={(e) => onChangeLearnerName(e.target.value)}
              placeholder="Enter your name"
            />
          </div>
        </div>

        <div className="dialog-foot no-print">
          <button type="button" className="btn secondary sm" onClick={() => window.print()}>
            <Printer size={14} />
            Print / Save PDF
          </button>
          <button type="button" className="btn sm" onClick={downloadSvg}>
            <Download size={14} />
            Download SVG
          </button>
        </div>
      </div>
    </div>
  );
};
