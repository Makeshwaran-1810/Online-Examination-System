import React, { useState, useEffect } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { Badge } from '../../../components/Badge/Badge';
import { Button, Card } from '../../../components/ui';
import { fetchExamResults } from '../../../services/resultService';
import { issueCertificate, previewCertificateUrl, downloadCertificate } from '../../../services/certificateService';
import type { Exam, ExamResultSummary } from '../../../types';
import { getErrorMessage } from '../../../utils/helpers';

interface Row {
  exam: Exam;
  r: ExamResultSummary;
}

export default function Certificates() {
  const { state } = useAuth();
  const { exams } = state;
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewFor, setPreviewFor] = useState<string | null>(null);

  const finalExams = exams.filter(e => e.isFinalExam);

  const load = () => {
    setLoading(true); setLoadErr('');
    Promise.all(finalExams.map(e => fetchExamResults(e.id).then(results => results.filter(r => r.pass).map(r => ({ exam: e, r })))))
      .then(lists => setRows(lists.flat()))
      .catch(err => setLoadErr(err.message || 'Could not load results.'))
      .finally(() => setLoading(false));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [exams.length]);

  const issue = async (resultId: number) => {
    setBusyId(resultId);
    const res = await issueCertificate(resultId);
    setBusyId(null);
    if (!res.success) { alert(res.error || 'Could not issue this certificate.'); return; }
    setRows(rs => rs.map(row => row.r.id === resultId
      ? { ...row, r: { ...row.r, certificateIssued: true, certId: res.certificate.certId, certIssuedDate: res.certificate.issuedAt } }
      : row));
  };

  const openPreview = async (resultId: number, studentName: string) => {
    setBusyId(resultId);
    try {
      const url = await previewCertificateUrl(resultId);
      setPreviewUrl(url); setPreviewFor(studentName);
    } catch (err) {
      alert(getErrorMessage(err, 'Could not load the certificate preview.'));
    } finally {
      setBusyId(null);
    }
  };

  const closePreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null); setPreviewFor(null);
  };

  if (previewUrl) {
    return (
      <div>
        <div className="mb-3.5 flex items-center justify-between gap-2.5 flex-wrap">
          <div className="font-display font-bold text-[15px] text-foreground">{previewFor}&apos;s Certificate</div>
          <Button variant="secondary" size="sm" onClick={closePreview}>← Back to Certificates</Button>
        </div>
        <div className="bg-surface border border-line rounded-xl shadow-card overflow-hidden">
          <iframe title="Certificate preview" src={previewUrl} className="w-full h-[75vh] border-none" />
        </div>
      </div>
    );
  }

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <div className="font-display text-[15px] font-bold text-foreground">Certificates</div>
          <div className="text-[11.5px] text-muted mt-0.5">Only Final Exams are eligible for certificates. Issue a certificate once a student has passed.</div>
        </div>
        <Badge cls="b-blue">{rows.length} eligible result{rows.length !== 1 ? 's' : ''}</Badge>
      </div>
      {loading ? (
        <div className="text-center py-8 text-[13px] text-muted">Loading…</div>
      ) : loadErr ? (
        <div className="text-center py-8 text-[13px] text-danger">{loadErr}</div>
      ) : rows.length === 0 ? (
        <div className="text-center py-8 text-[13px] text-muted">No passing Final Exam submissions yet. Only exams marked as <strong>Final Exam</strong> are eligible for certificates.</div>
      ) : (
        <div className="overflow-x-auto border border-line rounded-lg">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-surface-2">
                <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted tracking-[.4px] uppercase">Student</th>
                <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted tracking-[.4px] uppercase">Exam</th>
                <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted tracking-[.4px] uppercase">Score</th>
                <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted tracking-[.4px] uppercase">Grade</th>
                <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted tracking-[.4px] uppercase">Date</th>
                <th className="px-3.5 py-2.5 text-left text-[11px] font-bold text-muted tracking-[.4px] uppercase">Certificate</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ exam, r }) => (
                <tr key={r.id} className="hover:bg-surface-2 transition-colors">
                  <td className="px-3.5 py-2.5 text-[13px] border-t border-line text-foreground font-semibold">{r.studentName || 'Student'}</td>
                  <td className="px-3.5 py-2.5 text-[13px] border-t border-line text-foreground">
                    {exam.title} {exam.isFinalExam && <Badge cls="b-red">Final</Badge>}
                  </td>
                  <td className="px-3.5 py-2.5 text-[13px] border-t border-line font-bold text-accent">{r.pct}%</td>
                  <td className="px-3.5 py-2.5 border-t border-line"><Badge cls="b-green">{r.grade}</Badge></td>
                  <td className="px-3.5 py-2.5 text-[12px] border-t border-line text-muted whitespace-nowrap">{r.date}</td>
                  <td className="px-3.5 py-2.5 border-t border-line">
                    {r.certificateIssued ? (
                      <div className="flex gap-1.5 items-center flex-wrap">
                        <Badge cls="b-green">Issued</Badge>
                        <Button variant="secondary" size="sm" disabled={busyId === r.id} onClick={() => openPreview(r.id, r.studentName)}>
                          {busyId === r.id ? '…' : 'View'}
                        </Button>
                        <Button variant="secondary" size="sm" disabled={busyId === r.id} onClick={() => downloadCertificate(r.id, r.studentName)} title="Download PDF">
                          <i className="ti ti-download" aria-hidden="true" />
                        </Button>
                      </div>
                    ) : (
                      <Button variant="primary" size="sm" disabled={busyId === r.id} onClick={() => issue(r.id)}>
                        {busyId === r.id ? 'Issuing…' : 'Issue Certificate'}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
