import React, { useState, useRef } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { byType, checkAccess, getErrorMessage } from '../../../utils/helpers';
import { Badge } from '../../../components/Badge/Badge';
import Modal from '../../../components/Modal/Modal';
import { Card, CardHead, Button, Field, Input, Textarea } from '../../../components/ui';
import { downloadExamMCQTemplate, parseMCQWorkbook, type ParsedQuestionsResult } from '../../../utils/bulkQuestions';
import {
  createExam,
  updateExam,
  deleteExam,
  closeExam,
  openExam,
  toggleExamResult,
  appendMcqQuestions,
} from '../../../services/examService';
import { addQuestion } from '../../../services/questionService';
import type {
  Exam,
  ExamMode,
  MCQQuestion,
  CodingQuestion,
  SqlQuestion,
  WebDevQuestion,
  ApiResult,
  ExamFormState,
} from '../../../types';
import type { Action } from '../../../store/reducer';

type Dispatch = React.Dispatch<Action>;

const MODES: Array<{ id: ExamMode; icon: string; name: string; desc: string }> = [
  { id: 'mcq', icon: 'ti-list-check', name: 'MCQ Only', desc: 'Multiple choice' },
  { id: 'coding', icon: 'ti-code', name: 'Coding Only', desc: 'Programming' },
  { id: 'sql', icon: 'ti-database', name: 'SQL Only', desc: 'Database' },
  { id: 'webdev', icon: 'ti-browser', name: 'Web Dev', desc: 'HTML/CSS/JS' },
  { id: 'both', icon: 'ti-layers-subtract', name: 'MCQ + Coding', desc: 'Both sections' },
  { id: 'all', icon: 'ti-layout-grid', name: 'All Sections', desc: 'Everything' },
];

export default function ExamConfig() {
  const { state, dispatch } = useAuth();
  const { exams, allQ, modal, deleteExamId, bulkExamId, editExamId } = state;
  const examForm = state.examForm;
  const mcqQ = byType(allQ, 'mcq') as MCQQuestion[];
  const codingQ = byType(allQ, 'coding') as CodingQuestion[];
  const sqlQ = byType(allQ, 'sql') as SqlQuestion[];
  const webQ = byType(allQ, 'webdev') as WebDevQuestion[];
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ examId: number; type: 'close' | 'open' } | null>(null);

  const blankForm: ExamFormState = {
    title: '',
    mode: 'both',
    duration: 75,
    date: '',
    startTime: '',
    endTime: '',
    instructions: '',
    showResult: true,
    isFinalExam: false,
    webcamEnabled: true,
    maxTabSwitches: 5,
    randomizeQ: false,
    randomizeOpts: false,
    negativeMarking: false,
    negativeMarkPercent: 0,
    passingMarks: 0,
    mcqIds: [],
    codingIds: [],
    sqlIds: [],
    webIds: [],
  };

  const replaceExam = (updated: Exam) =>
    dispatch({ type: 'SET', payload: { exams: exams.map(e => (e.id === updated.id ? updated : e)) } });

  const openCreate = () =>
    dispatch({ type: 'SET', payload: { modal: 'create-exam', examForm: blankForm, editExamId: null } });

  const formatTime = (value?: string | null) => {
    if (!value) return '';
    const d = new Date(value);
    return d.toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  };

  const openEdit = (e: Exam) => {
    dispatch({
      type: 'SET',
      payload: {
        modal: 'create-exam',
        editExamId: e.id,
        examForm: {
          title: e.title,
          mode: e.mode,
          duration: e.duration,
          date: e.date || '',
          startTime: formatTime(e.startTime),
          endTime: formatTime(e.endTime),
          instructions: e.instructions || '',
          showResult: e.showResult !== false,
          isFinalExam: !!e.isFinalExam,
          webcamEnabled: e.webcamEnabled !== false,
          maxTabSwitches: e.maxTabSwitches ?? 5,
          randomizeQ: !!e.randomizeQ,
          randomizeOpts: !!e.randomizeOpts,
          negativeMarking: e.negativeMarking,
          negativeMarkPercent: e.negativeMarkPercent,
          passingMarks: e.passingMarks,
          mcqIds: (e.mcqQ || []).map(q => q.id),
          codingIds: (e.codingP || []).map(q => q.id),
          sqlIds: (e.sqlP || []).map(q => q.id),
          webIds: (e.webP || []).map(q => q.id),
        } satisfies ExamFormState,
      },
    });
  };

  const buildExamObj = (f: ExamFormState): Partial<Exam> => {
    return {
      title: f.title.trim(),
      mode: f.mode,
      duration: f.duration || 75,
      startTime: f.date && f.startTime ? `${f.date}T${f.startTime}:00` : null,
      endTime: f.date && f.endTime ? `${f.date}T${f.endTime}:00` : null,
      showResult: f.showResult !== false,
      isFinalExam: !!f.isFinalExam,
      webcamEnabled: f.webcamEnabled !== false,
      maxTabSwitches: f.maxTabSwitches || 5,
      randomizeQ: !!f.randomizeQ,
      randomizeOpts: !!f.randomizeOpts,
      negativeMarking: !!f.negativeMarking,
      negativeMarkPercent: f.negativeMarkPercent ?? 0,
      passingMarks: f.passingMarks ?? 0,
      mcqQ: mcqQ.filter(q => (f.mcqIds || []).includes(q.id)),
      codingP: codingQ.filter(q => (f.codingIds || []).includes(q.id)),
      sqlP: sqlQ.filter(q => (f.sqlIds || []).includes(q.id)),
      webP: webQ.filter(q => (f.webIds || []).includes(q.id)),
    };
  };

  const persist = async () => {
    if (!examForm) return;
    setFormErr('');
    const title = examForm.title.trim();
    if (!title) {
      setFormErr('Exam title is required.');
      return;
    }
    if (title.length > 100) {
      setFormErr('Exam title cannot exceed 100 characters.');
      return;
    }
    const start = new Date(`${examForm.date}T${examForm.startTime}:00`);
    const end = new Date(`${examForm.date}T${examForm.endTime}:00`);
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      setFormErr('Please select valid date and time.');
      return;
    }
    if (start >= end) {
      setFormErr('End time must be later than start time.');
      return;
    }

    const exists = exams.some(
      e => e.id !== editExamId && e.title.trim().toLowerCase() === title.toLowerCase(),
    );
    if (exists) {
      setFormErr('An exam with this title already exists.');
      return;
    }
    if (examForm.duration < 15 || examForm.duration > 300) {
      setFormErr('Duration must be between 15 and 300 minutes.');
      return;
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const selected = new Date(examForm.date);
    selected.setHours(0, 0, 0, 0);
    if (examForm.date && selected < today) {
      setFormErr('Exam date cannot be in the past.');
      return;
    }
    if (examForm.date && examForm.startTime) {
      const now = new Date();
      const selectedDate = new Date(examForm.date);
      selectedDate.setHours(0, 0, 0, 0);
      const currentDate = new Date();
      currentDate.setHours(0, 0, 0, 0);
      if (selectedDate.getTime() === currentDate.getTime()) {
        const [hours, minutes] = examForm.startTime.split(':').map(Number);
        const startDateTime = new Date();
        startDateTime.setHours(hours, minutes, 0, 0);
        if (startDateTime <= now) {
          setFormErr('Start time must be later than the current time.');
          return;
        }
      }
    }
    const totalQuestions =
      examForm.mcqIds.length +
      examForm.codingIds.length +
      examForm.sqlIds.length +
      examForm.webIds.length;
    if (totalQuestions === 0) {
      setFormErr('Please select at least one question.');
      return;
    }
    if (examForm.mode === 'mcq' && examForm.mcqIds.length === 0) {
      setFormErr('Please select at least one MCQ question.');
      return;
    }
    if (examForm.mode === 'coding' && examForm.codingIds.length === 0) {
      setFormErr('Please select at least one coding problem.');
      return;
    }
    if (examForm.mode === 'sql' && examForm.sqlIds.length === 0) {
      setFormErr('Please select at least one SQL problem.');
      return;
    }
    if (examForm.mode === 'webdev' && examForm.webIds.length === 0) {
      setFormErr('Please select at least one Web Development problem.');
      return;
    }
    if (examForm.mode === 'both') {
      if (examForm.mcqIds.length === 0 || examForm.codingIds.length === 0) {
        setFormErr('MCQ + Coding exams require at least one MCQ and one Coding question.');
        return;
      }
    }
    if (examForm.mode === 'all') {
      if (
        examForm.mcqIds.length === 0 ||
        examForm.codingIds.length === 0 ||
        examForm.sqlIds.length === 0 ||
        examForm.webIds.length === 0
      ) {
        setFormErr('All Sections exams require at least one question from every section.');
        return;
      }
    }
    setSaving(true);
    const exam = buildExamObj(examForm);
    const res = editExamId ? await updateExam(editExamId, exam) : await createExam(exam);
    setSaving(false);
    if (!res.success) {
      setFormErr(res.error || 'Could not save the exam.');
      return;
    }
    dispatch({
      type: 'SET',
      payload: {
        exams: editExamId ? exams.map(e => (e.id === editExamId ? res.exam : e)) : [...exams, res.exam],
        modal: null,
        examForm: null,
        editExamId: null,
      },
    });
  };
  const saveDraft = () => persist();

  const runRowAction = async (id: number, fn: (id: number) => Promise<ApiResult<{ exam: Exam }>>) => {
    setBusyId(id);
    const res = await fn(id);
    setBusyId(null);
    if (!res.success) {
      alert(res.error || 'That action failed.');
      return;
    }
    if (res.exam) replaceExam(res.exam);
  };

  const doDelete = async () => {
    if (deleteExamId === null) return;
    setBusyId(deleteExamId);
    const res = await deleteExam(deleteExamId);
    setBusyId(null);
    if (!res.success) {
      alert(res.error || 'Could not delete exam.');
      return;
    }
    dispatch({ type: 'SET', payload: { exams: exams.filter(e => e.id !== deleteExamId), deleteExamId: null } });
  };

  const nm = examForm?.mode || 'both';
  const needsMCQ = (['mcq', 'both', 'all'] as ExamMode[]).includes(nm);
  const needsCoding = (['coding', 'both', 'all'] as ExamMode[]).includes(nm);
  const needsSQL = (['sql', 'all'] as ExamMode[]).includes(nm);
  const needsWeb = (['webdev', 'all'] as ExamMode[]).includes(nm);

  const setForm = (patch: Partial<ExamFormState>) =>
    dispatch({ type: 'SET', payload: { examForm: { ...examForm!, ...patch } } });

  return (
    <div>
      <Card>
        <CardHead
          title="Exam Configuration"
          subtitle="Create, manage, close, or delete exams."
          action={
            <Button variant="primary" size="sm" onClick={openCreate}>
              <i className="ti ti-plus" aria-hidden="true" />
              Create Exam
            </Button>
          }
        />

        {exams.length === 0 ? (
          <div className="text-center py-8 px-4 text-[13px] text-muted border border-dashed border-line-strong rounded-lg bg-surface-2">
            No exams created yet. Click &ldquo;Create Exam&rdquo; to get started.
          </div>
        ) : (
          <div className="overflow-x-auto border border-line rounded-lg">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-surface-2">
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Title</th>
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Mode</th>
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Duration</th>
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Window</th>
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Result</th>
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Approval</th>
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Status</th>
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody>
                {exams.map(e => {
                  const a = checkAccess(e);
                  const closed = e.status === 'closed';
                  const rowBusy = busyId === e.id;
                  return (
                    <tr key={e.id} className="hover:bg-surface-2 transition-colors">
                      <td className="px-3.5 py-2.5 text-[13px] border-t border-line text-foreground font-semibold">
                        <span className="inline-flex items-center gap-1.5 flex-wrap">
                          {e.title}
                          {e.isFinalExam && <Badge cls="b-red">Final</Badge>}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-[13px] border-t border-line">
                        <Badge cls="b-purple">{e.mode.toUpperCase()}</Badge>
                      </td>
                      <td className="px-3.5 py-2.5 text-[13px] border-t border-line text-foreground whitespace-nowrap">
                        {e.duration} min
                      </td>
                      <td className="px-3.5 py-2.5 border-t border-line text-[11px] text-muted font-mono whitespace-nowrap">
                        {e.startTime && e.endTime ? (
                          <>
                            <div>
                              {new Date(e.startTime).toLocaleDateString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </div>
                            <div>
                              {new Date(e.startTime).toLocaleTimeString('en-IN', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                              {' – '}
                              {new Date(e.endTime).toLocaleTimeString('en-IN', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </div>
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-[13px] border-t border-line">
                        <Badge cls={e.showResult ? 'b-green' : 'b-red'}>
                          {e.showResult ? 'Visible' : 'Hidden'}
                        </Badge>
                      </td>
                      <td className="px-3.5 py-2.5 text-[13px] border-t border-line whitespace-nowrap">
                        {e.status === 'pending_approval' && <Badge cls="b-yellow">Pending</Badge>}
                        {e.status === 'rejected' && <Badge cls="b-red">Rejected</Badge>}
                        {e.status === 'draft' && <Badge cls="b-blue">Draft</Badge>}
                        {(e.status === 'active' || e.status === 'closed') &&
                          (e.reviewedById === state.currentUser?.id ? (
                            <Badge cls="b-purple">Self Approved</Badge>
                          ) : (
                            <Badge cls="b-green">Approved</Badge>
                          ))}
                      </td>
                      <td className="px-3.5 py-2.5 text-[13px] border-t border-line whitespace-nowrap">
                        {closed ? (
                          <Badge cls="b-red">Closed</Badge>
                        ) : e.status === 'draft' ? (
                          <Badge cls="b-blue">Draft</Badge>
                        ) : e.status === 'pending_approval' ? (
                          <Badge cls="b-yellow">Pending Approval</Badge>
                        ) : e.status === 'rejected' ? (
                          <Badge cls="b-red">Rejected</Badge>
                        ) : a.ok ? (
                          <Badge cls="b-green">Live</Badge>
                        ) : a.status === 'upcoming' ? (
                          <Badge cls="b-blue">Soon</Badge>
                        ) : (
                          <Badge cls="b-yellow">Expired</Badge>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-[13px] border-t border-line">
                        <div className="flex flex-wrap gap-1.5 items-center">
                          {e.status === 'pending_approval' && (
                            <Badge cls="b-yellow">Waiting for Approval</Badge>
                          )}
                          {(e.status === 'draft' || e.status === 'rejected') && (
                            <Button size="sm" variant="secondary" title="Edit exam" onClick={() => openEdit(e)}>
                              <i className="ti ti-edit" aria-hidden="true" />
                              Edit
                            </Button>
                          )}
                          {(e.status === 'draft' || e.status === 'rejected') && (
                            <Button
                              size="sm"
                              variant="secondary"
                              title="Bulk questions (Excel)"
                              onClick={() => dispatch({ type: 'SET', payload: { bulkExamId: e.id } })}
                            >
                              <i className="ti ti-table-import" aria-hidden="true" />
                            </Button>
                          )}
                          {(e.status === 'active' || e.status === 'closed') && (
                            <Button
                              size="sm"
                              variant={e.showResult !== false ? 'success' : 'warning'}
                              disabled={rowBusy}
                              title={e.showResult ? 'Results visible — click to hide' : 'Results hidden — click to release'}
                              onClick={() => runRowAction(e.id, toggleExamResult)}
                            >
                              <i className={`ti ${e.showResult ? 'ti-eye' : 'ti-eye-off'}`} aria-hidden="true" />
                              {e.showResult ? 'Visible' : 'Hidden'}
                            </Button>
                          )}
                          {e.status !== 'pending_approval' && e.status !== 'rejected' && e.status !== 'draft' &&
                            (!closed ? (
                              <Button
                                size="sm"
                                variant="warning"
                                disabled={rowBusy}
                                title="Close exam"
                                onClick={() => setConfirmAction({ examId: e.id, type: 'close' })}
                              >
                                {rowBusy ? '…' : <i className="ti ti-ban" aria-hidden="true" />}
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="success"
                                disabled={rowBusy}
                                title="Re-open exam"
                                onClick={() => setConfirmAction({ examId: e.id, type: 'open' })}
                              >
                                {rowBusy ? '…' : <i className="ti ti-refresh" aria-hidden="true" />}
                              </Button>
                            ))}
                          {(e.status === 'draft' || e.status === 'rejected' || e.status === 'active' || e.status === 'closed') && (
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={rowBusy}
                              title="Delete exam"
                              onClick={() => dispatch({ type: 'SET', payload: { deleteExamId: e.id } })}
                            >
                              <i className="ti ti-trash" aria-hidden="true" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {exams.some(e => e.status === 'rejected') && (
          <div className="mt-3.5 flex flex-col gap-1.5">
            {exams
              .filter(e => e.status === 'rejected')
              .map(e => (
                <div
                  key={e.id}
                  className="text-xs text-danger bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.2)] rounded-lg px-3 py-2"
                >
                  <strong>{e.title}</strong> was rejected{e.rejectReason ? `: ${e.rejectReason}` : '.'}
                </div>
              ))}
          </div>
        )}
      </Card>

      {deleteExamId && (
        <div className="fixed inset-0 bg-[rgba(52,48,57,0.45)] z-500 flex items-center justify-center p-4">
          <div className="bg-surface border border-line-strong rounded-xl p-6 max-h-[88vh] overflow-y-auto shadow-card-xl w-full max-w-sm text-center">
            <div className="w-11 h-11 rounded-full bg-[rgba(185,28,28,0.08)] flex items-center justify-center mx-auto mb-3">
              <i className="ti ti-alert-triangle text-xl text-danger" aria-hidden="true" />
            </div>
            <div className="font-display text-[17px] font-bold text-foreground mb-1">Delete Exam?</div>
            <div className="text-[13px] font-semibold text-primary mb-2">
              {exams.find(e => e.id === deleteExamId)?.title}
            </div>
            <div className="text-[13px] text-muted mb-5">
              This will permanently remove the exam, its question mappings, and all related data. This action cannot be undone.
            </div>
            <div className="flex gap-2 justify-center">
              <Button variant="danger" disabled={busyId === deleteExamId} onClick={doDelete}>
                {busyId === deleteExamId ? 'Deleting…' : 'Yes, Delete'}
              </Button>
              <Button
                variant="secondary"
                onClick={() => dispatch({ type: 'SET', payload: { deleteExamId: null } })}
              >
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}

      {confirmAction && (
        <div className="fixed inset-0 bg-[rgba(52,48,57,0.45)] z-500 flex items-center justify-center p-4">
          <div className="bg-surface border border-line-strong rounded-xl p-6 shadow-card-xl w-full max-w-sm text-center">
            <div className="w-11 h-11 rounded-full bg-primary-light flex items-center justify-center mx-auto mb-3">
              <i
                className={`ti ${confirmAction.type === 'close' ? 'ti-ban' : 'ti-refresh'} text-xl text-primary`}
                aria-hidden="true"
              />
            </div>
            <div className="font-display text-[17px] font-bold text-foreground mb-1">
              {confirmAction.type === 'close' ? 'Close this exam?' : 'Re-open this exam?'}
            </div>
            <div className="text-[13px] font-semibold text-primary mb-2">
              {exams.find(e => e.id === confirmAction.examId)?.title}
            </div>
            <div className="text-[13px] text-muted mb-5">
              {confirmAction.type === 'close'
                ? 'Students will no longer be able to continue attempting this exam.'
                : 'This exam will become available again according to its scheduled time.'}
            </div>
            <div className="flex gap-2 justify-center">
              <Button
                variant="primary"
                disabled={busyId === confirmAction.examId}
                onClick={async () => {
                  const id = confirmAction.examId;
                  const type = confirmAction.type;
                  setConfirmAction(null);
                  await runRowAction(id, type === 'close' ? closeExam : openExam);
                }}
              >
                {confirmAction.type === 'close' ? 'Yes, Close' : 'Yes, Re-open'}
              </Button>
              <Button variant="secondary" onClick={() => setConfirmAction(null)}>
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}

      {bulkExamId && (
        <BulkUploadModal
          exam={exams.find(e => e.id === bulkExamId)}
          onSaved={replaceExam}
          onClose={() => dispatch({ type: 'SET', payload: { bulkExamId: null } })}
        />
      )}

      {modal === 'create-exam' && examForm && (
        <Modal
          title={editExamId ? 'Edit Exam' : 'Create New Exam'}
          onClose={() => dispatch({ type: 'SET', payload: { modal: null } })}
          width={580}
        >
          <Field label="Exam Title">
            <Input
              value={examForm.title || ''}
              onChange={e => setForm({ title: e.target.value })}
              placeholder="Mid-Semester CS Exam"
            />
          </Field>

          <Field label="Exam Mode">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-1">
              {MODES.map(m => (
                <button
                  type="button"
                  key={m.id}
                  onClick={() => setForm({ mode: m.id })}
                  className={`border rounded-lg p-3 cursor-pointer transition-colors text-left select-none ${
                    nm === m.id
                      ? 'border-primary bg-primary-light'
                      : 'border-line-strong bg-surface-2 hover:border-primary hover:bg-surface'
                  }`}
                >
                  <i
                    className={`ti ${m.icon} text-lg mb-1 block ${nm === m.id ? 'text-primary' : 'text-secondary'}`}
                    aria-hidden="true"
                  />
                  <div className="font-display text-[12.5px] font-bold text-foreground">{m.name}</div>
                  <div className="text-[11px] text-muted">{m.desc}</div>
                </button>
              ))}
            </div>
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Duration (min)">
              <Input
                className="no-spinner-scroll no-spinner"
                type="number"
                min="15"
                max="300"
                value={examForm.duration || 75}
                onChange={e => setForm({ duration: +e.target.value })}
                onWheel={e => e.currentTarget.blur()}
              />
            </Field>
            <Field label="Date">
              <Input
                type="date"
                value={examForm.date || ''}
                onChange={e => setForm({ date: e.target.value })}
              />
            </Field>
          </div>

          <div className="bg-surface-2 rounded-lg px-3.5 py-3 mb-3.5 border border-line">
            <div className="font-semibold text-xs mb-2.5 text-secondary flex items-center gap-1.5">
              <i className="ti ti-clock text-sm text-primary" aria-hidden="true" />
              Access Window
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Start Time" className="mb-0">
                <Input
                  type="time"
                  value={examForm.startTime || ''}
                  onChange={e => setForm({ startTime: e.target.value })}
                  className="bg-surface"
                />
              </Field>
              <Field label="End Time" className="mb-0">
                <Input
                  type="time"
                  value={examForm.endTime || ''}
                  onChange={e => setForm({ endTime: e.target.value })}
                  className="bg-surface"
                />
              </Field>
            </div>
          </div>

          <Field label="Instructions for students (optional)">
            <Textarea
              rows={3}
              value={examForm.instructions || ''}
              onChange={e => setForm({ instructions: e.target.value })}
              placeholder="e.g. No negative marking. Calculators are not allowed. Read each question carefully before answering."
            />
          </Field>

          <div className="bg-surface-2 rounded-lg px-3.5 py-3 mb-3.5 border border-line">
            <div className="font-semibold text-xs mb-2.5 text-secondary flex items-center gap-1.5">
              <i className="ti ti-adjustments text-sm text-primary" aria-hidden="true" />
              Exam Settings
            </div>
            <div className="flex gap-4 flex-wrap">
              <label className="flex items-center gap-2 cursor-pointer text-[12.5px] text-foreground">
                <input
                  type="checkbox"
                  checked={examForm.showResult !== false}
                  onChange={e => setForm({ showResult: e.target.checked })}
                  className="w-auto accent-primary"
                />
                Show result to students
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-[12.5px] text-foreground">
                <input
                  type="checkbox"
                  checked={!!examForm.isFinalExam}
                  onChange={e => setForm({ isFinalExam: e.target.checked })}
                  className="w-auto accent-primary"
                />
                Mark as Final Exam
              </label>
            </div>
            <div className="text-[11.5px] text-muted mt-2 leading-[1.6]">
              After saving as a draft, continue the approval workflow from the Faculty Approval Center.
            </div>
          </div>

          <div className="bg-surface-2 rounded-lg px-3.5 py-3 mb-3.5 border border-line">
            <div className="font-semibold text-xs mb-2.5 text-secondary flex items-center gap-1.5">
              <i className="ti ti-shield-lock text-sm text-primary" aria-hidden="true" />
              Monitoring &amp; Randomization
            </div>
            <div className="flex flex-col gap-2.5">
              <label className="flex items-center gap-3 text-[12.5px] text-foreground">
                <span className="flex-1">
                  <strong>Max tab switches</strong>
                  <br />
                  <span className="text-[11px] text-muted">
                    Auto-submit once a student exceeds this many tab switches
                  </span>
                </span>
                <Input
                  type="number"
                  min={1}
                  max={20}
                  value={examForm.maxTabSwitches ?? 5}
                  onChange={e =>
                    setForm({ maxTabSwitches: Math.max(1, parseInt(e.target.value, 10) || 5) })
                  }
                  onWheel={e => e.currentTarget.blur()}
                  className="w-16 text-center no-spinner-scroll no-spinner bg-surface"
                />
              </label>

              <label className="flex items-start gap-2 cursor-pointer text-[12.5px] text-foreground">
                <input
                  type="checkbox"
                  checked={examForm.webcamEnabled !== false}
                  onChange={e => setForm({ webcamEnabled: e.target.checked })}
                  className="w-auto mt-0.5 accent-primary"
                />
                <span>
                  <strong>Webcam monitoring</strong>
                  <br />
                  <span className="text-[11px] text-muted">
                    Take snapshots every 30 seconds and flag face violations during the exam
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2 cursor-pointer text-[12.5px] text-foreground">
                <input
                  type="checkbox"
                  checked={!!examForm.randomizeQ}
                  onChange={e => setForm({ randomizeQ: e.target.checked })}
                  className="w-auto mt-0.5 accent-primary"
                />
                <span>
                  <strong>Randomize question order</strong>
                  <br />
                  <span className="text-[11px] text-muted">
                    Shuffle questions per student so each attempt has a different order
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2 cursor-pointer text-[12.5px] text-foreground">
                <input
                  type="checkbox"
                  checked={!!examForm.randomizeOpts}
                  onChange={e => setForm({ randomizeOpts: e.target.checked })}
                  className="w-auto mt-0.5 accent-primary"
                />
                <span>
                  <strong>Randomize option order</strong>
                  <br />
                  <span className="text-[11px] text-muted">
                    Shuffle MCQ answer choices per question to prevent answer pattern copying
                  </span>
                </span>
              </label>
            </div>
          </div>

          {needsMCQ && (
            <QuestionPicker
              label="MCQ Questions"
              field="mcqIds"
              items={mcqQ}
              examForm={examForm}
              dispatch={dispatch}
              render={q => (
                <>
                  {q.q} <span className="text-muted">({q.marks}m)</span>
                </>
              )}
            />
          )}
          {needsCoding && (
            <QuestionPicker
              label="Coding Problems"
              field="codingIds"
              items={codingQ}
              examForm={examForm}
              dispatch={dispatch}
              render={q => (
                <>
                  {q.title} <span className="text-muted">({q.marks}m)</span>
                </>
              )}
            />
          )}
          {needsSQL && (
            <QuestionPicker
              label="SQL Problems"
              field="sqlIds"
              items={sqlQ}
              examForm={examForm}
              dispatch={dispatch}
              render={q => (
                <>
                  {q.title} <span className="text-muted">({q.marks}m)</span>
                </>
              )}
            />
          )}
          {needsWeb && (
            <QuestionPicker
              label="Web Dev Problems"
              field="webIds"
              items={webQ}
              examForm={examForm}
              dispatch={dispatch}
              render={q => (
                <>
                  {q.title} <span className="text-muted">({q.marks}m)</span>
                </>
              )}
            />
          )}

          {formErr && (
            <div className="bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.25)] rounded-lg px-3.5 py-2 mb-3 text-[12.5px] text-danger">
              {formErr}
            </div>
          )}

          <div className="flex gap-2 mt-1">
            {(() => {
              const currentStatus = editExamId ? exams.find(e => e.id === editExamId)?.status : null;
              const label =
                currentStatus === 'rejected'
                  ? 'Save as Draft'
                  : editExamId
                    ? 'Save Changes'
                    : 'Save as Draft';
              return (
                <Button
                  variant="primary"
                  fullWidth
                  disabled={!examForm.title || saving}
                  onClick={saveDraft}
                >
                  {saving ? 'Saving…' : label}
                </Button>
              );
            })()}
          </div>
        </Modal>
      )}
    </div>
  );
}

interface QuestionPickerProps<T extends { id: number }> {
  label: string;
  field: keyof Pick<ExamFormState, 'mcqIds' | 'codingIds' | 'sqlIds' | 'webIds'>;
  items: T[];
  examForm: ExamFormState;
  dispatch: Dispatch;
  render: (q: T) => React.ReactNode;
}

function QuestionPicker<T extends { id: number }>({
  label,
  field,
  items,
  examForm,
  dispatch,
  render,
}: QuestionPickerProps<T>) {
  const selected = examForm[field] || [];
  return (
    <div className="mb-3.5">
      <label
        id={`eq-label-${field}`}
        className="block text-[11.5px] text-muted mb-1.5 font-semibold tracking-[.2px]"
      >
        {label} ({selected.length} selected)
      </label>
      <div className="bg-surface-2 border border-line rounded-lg p-2 max-h-36 overflow-y-auto mt-1">
        {items.length === 0 ? (
          <div className="text-xs text-muted p-2 text-center">None in bank.</div>
        ) : (
          items.map(q => (
            <label
              key={q.id}
              className="flex items-start gap-2 px-1 py-1.5 cursor-pointer border-b border-line last:border-b-0 text-xs hover:bg-surface rounded"
            >
              <input
                type="checkbox"
                checked={selected.includes(q.id)}
                onChange={() => dispatch({ type: 'TOGGLE_EXAM_Q', field, id: q.id })}
                className="w-auto mt-0.5 accent-primary"
              />
              <span className="flex-1 text-foreground">{render(q)}</span>
            </label>
          ))
        )}
      </div>
    </div>
  );
}

function BulkUploadModal({
  exam,
  onSaved,
  onClose,
}: {
  exam: Exam | undefined;
  onSaved: (exam: Exam) => void;
  onClose: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ParsedQuestionsResult | null>(null);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');

  if (!exam) return null;
  const currentCount = (exam.mcqQ || []).length;

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setResult(null);
    setBusy(true);
    setFileName(file.name);
    try {
      const res = await parseMCQWorkbook(file);
      setResult(res);
    } catch {
      setError('Could not read that file. Make sure it is the .xlsx template downloaded from here.');
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    if (!result?.questions?.length) return;
    setBusy(true);
    setError('');
    // Create each question, tracking successes so a partial failure doesn't strand
    // already-created questions unattached.
    const created: number[] = [];
    let failedAt: string | null = null;
    for (const q of result.questions) {
      try {
        const res = await addQuestion(q);
        if (!res.success) throw new Error(res.error || 'Could not save a question.');
        created.push(res.question.id);
      } catch (err) {
        failedAt = getErrorMessage(err, 'Could not save a question.');
        break;
      }
    }
    try {
      if (created.length) {
        const attachRes = await appendMcqQuestions(exam.id, created);
        if (!attachRes.success) throw new Error(attachRes.error || 'Could not attach questions to the exam.');
        onSaved(attachRes.exam);
      }
      if (failedAt) {
        setError(`${created.length} of ${result.questions.length} question(s) added before this failed: ${failedAt}`);
      } else {
        onClose();
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Bulk upload failed partway through.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Bulk Questions" onClose={onClose} width={520}>
      <div className="text-[12.5px] text-muted mb-4 leading-[1.6]">
        Manage MCQs for <strong className="text-foreground">{exam.title}</strong> in Excel. Download the sheet, add
        new questions on fresh rows, then upload it back — existing questions are kept and only new rows are added.
      </div>

      <div className="grid grid-cols-2 gap-3 mb-4">
        <div className="bg-surface-2 rounded-lg p-3.5 border border-line text-center">
          <div className="font-display text-[21px] font-extrabold text-primary">{currentCount}</div>
          <div className="text-[10.5px] text-muted mt-0.5">MCQs in this exam</div>
        </div>
        <div className="bg-surface-2 rounded-lg p-3.5 border border-line text-center">
          <div className="font-display text-[21px] font-extrabold text-primary">.xlsx</div>
          <div className="text-[10.5px] text-muted mt-0.5">Template format</div>
        </div>
      </div>

      <div className="font-bold text-xs mb-2 text-foreground">1. Download the sheet</div>
      <Button
        variant="secondary"
        fullWidth
        className="mb-4"
        onClick={() => downloadExamMCQTemplate(exam)}
      >
        <i className="ti ti-download" aria-hidden="true" />
        Download Excel{currentCount > 0 ? ' with existing questions' : ' template'}
      </Button>

      <div className="font-bold text-xs mb-2 text-foreground">2. Upload the filled sheet</div>
      <input
        ref={fileRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={e => handleFile(e.target.files?.[0])}
      />
      <Button variant="primary" fullWidth disabled={busy} onClick={() => fileRef.current?.click()}>
        <i className="ti ti-upload" aria-hidden="true" />
        {busy ? 'Working…' : fileName ? 'Choose a different file' : 'Choose Excel file'}
      </Button>
      {fileName && <div className="text-[11.5px] text-muted mt-1.5 text-center">{fileName}</div>}

      {error && (
        <div className="bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.25)] rounded-lg px-3.5 py-2.5 mt-3.5 text-[12.5px] text-danger">
          {error}
        </div>
      )}

      {result && (
        <div className="mt-4">
          <div className="flex gap-2 mb-2.5 flex-wrap">
            <Badge cls="b-green">
              {result.added} new question{result.added !== 1 ? 's' : ''}
            </Badge>
            {result.skipped > 0 && <Badge cls="b-blue">{result.skipped} existing kept</Badge>}
            {result.errors.length > 0 && (
              <Badge cls="b-red">
                {result.errors.length} issue{result.errors.length !== 1 ? 's' : ''}
              </Badge>
            )}
          </div>
          {result.errors.length > 0 && (
            <div className="bg-surface-2 border border-line rounded-lg px-3.5 py-2.5 mb-3 text-xs text-muted max-h-28 overflow-y-auto">
              {result.errors.map((er, i) => (
                <div key={i} className="py-0.5">
                  • {er}
                </div>
              ))}
            </div>
          )}
          {result.added > 0 ? (
            <Button variant="primary" fullWidth disabled={busy} onClick={apply}>
              {busy
                ? 'Saving…'
                : `Add ${result.added} question${result.added !== 1 ? 's' : ''} to "${exam.title}"`}
            </Button>
          ) : (
            <div className="text-[12.5px] text-muted text-center py-1.5">
              No new questions found. Add rows with a blank &ldquo;Existing ID&rdquo; and upload again.
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
