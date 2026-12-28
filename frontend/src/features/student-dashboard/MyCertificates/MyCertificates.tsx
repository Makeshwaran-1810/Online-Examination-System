import React, { useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { Badge } from '../../../components/Badge/Badge';
import { Card, CardHead, Button } from '@/components/ui';
import { previewCertificateUrl, downloadCertificate } from '../../../services/certificateService';
import type { ExamResultSummary } from '../../../types';
import { getErrorMessage } from '../../../utils/helpers';

export default function MyCertificates() {
  const { state } = useAuth();
  const { examHistory } = state;
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewFor, setPreviewFor] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const issued = examHistory.filter(r => r.certificateIssued);
  const pending = examHistory.filter(r => r.pass && !r.certificateIssued && r.showResult !== false && r.isFinalExam);

  const openPreview = async (r: ExamResultSummary) => {
    setBusyId(r.id);
    try {
      const url = await previewCertificateUrl(r.id);
      setPreviewUrl(url);
      setPreviewFor(r.examTitle);
    } catch (err) {
      alert(getErrorMessage(err, 'Could not load your certificate.'));
    } finally {
      setBusyId(null);
    }
  };
  const closePreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setPreviewFor(null);
  };

  if (previewUrl) {
    return (
      <div>
        <Button variant="secondary" size="sm" className="mb-4" onClick={closePreview}>
          <i className="ti ti-arrow-left" aria-hidden="true" />
          Back to My Certificates
        </Button>
        <Card className="p-0 overflow-hidden">
          <div className="px-5 py-3 border-b border-line font-display font-bold text-[14px] text-foreground">
            {previewFor}
          </div>
          <iframe title="Certificate preview" src={previewUrl} className="w-full h-[75vh] border-none" />
        </Card>
      </div>
    );
  }

  if (issued.length === 0 && pending.length === 0) {
    return (
      <Card>
        <div className="text-center px-5 py-12 text-muted">
          <div className="w-12 h-12 rounded-full bg-surface-2 border border-line flex items-center justify-center mx-auto mb-3">
            <i className="ti ti-certificate text-2xl text-primary" aria-hidden="true" />
          </div>
          <div className="font-display text-[16px] font-bold text-foreground mb-1">No Certificates Yet</div>
          <div className="text-[13px] max-w-md mx-auto">
            Pass a <strong className="text-foreground">Final Exam</strong> and the Head Admin will issue your certificate here. Unit exams do not generate certificates.
          </div>
        </div>
      </Card>
    );
  }

  return (
    <div>
      {issued.length > 0 && (
        <Card>
          <CardHead
            title="Issued Certificates"
            subtitle={`${issued.length} certificate${issued.length !== 1 ? 's' : ''} issued by the Head Admin`}
            action={<Badge cls="b-yellow">{issued.length} issued</Badge>}
          />
          <div className="flex flex-col gap-2.5">
            {issued.map(r => (
              <div
                key={r.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 bg-surface-2 rounded-lg border border-line"
              >
                <div className="min-w-0">
                  <div className="font-bold text-sm text-foreground flex items-center gap-2 flex-wrap">
                    <span>{r.examTitle}</span>
                    {r.isFinalExam && <Badge cls="b-red">Final</Badge>}
                  </div>
                  <div className="text-xs text-muted mt-0.5">
                    {r.date} · Score: <strong className="text-accent">{r.pct}%</strong> · Grade: <strong className="text-foreground">{r.grade}</strong>
                  </div>
                  {r.certId && (
                    <div className="text-[11px] text-muted mt-0.5 font-mono">Cert ID: {r.certId}</div>
                  )}
                </div>
                <div className="flex gap-2 shrink-0">
                  <Button variant="primary" size="sm" disabled={busyId === r.id} onClick={() => openPreview(r)}>
                    <i className="ti ti-eye" aria-hidden="true" />
                    {busyId === r.id ? 'Loading…' : 'View Certificate'}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busyId === r.id}
                    aria-label="Download certificate"
                    onClick={() => downloadCertificate(r.id, r.studentName)}
                  >
                    <i className="ti ti-download" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {pending.length > 0 && (
        <Card>
          <CardHead
            title="Awaiting Certificate"
            subtitle="You passed a Final Exam — the Head Admin will issue your certificate soon"
          />
          <div className="flex flex-col gap-2">
            {pending.map(r => (
              <div
                key={r.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 bg-surface-2 rounded-lg border border-line"
              >
                <div>
                  <div className="font-semibold text-[13px] text-foreground">{r.examTitle}</div>
                  <div className="text-xs text-muted mt-0.5">
                    {r.date} · Score: <strong className="text-accent">{r.pct}%</strong> · Grade: <strong className="text-foreground">{r.grade}</strong>
                  </div>
                </div>
                <Badge cls="b-yellow">Pending</Badge>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
