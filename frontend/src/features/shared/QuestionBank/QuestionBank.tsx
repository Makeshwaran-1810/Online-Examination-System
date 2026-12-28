import React, { useState, useEffect } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { byType } from '../../../utils/helpers';
import { DiffBadge, Badge } from '../../../components/Badge/Badge';
import Modal from '../../../components/Modal/Modal';
import { Card, CardHead, Button, Field, Input, Select, Textarea } from '../../../components/ui';
import { addQuestion, updateQuestion, deleteQuestion, fetchQuestionById } from '../../../services/questionService';
import type {
  Question,
  QuestionType,
  Difficulty,
  MCQQuestion,
  CodingQuestion,
  SqlQuestion,
  WebDevQuestion,
} from '../../../types';
import type { Action } from '../../../store/reducer';

type Dispatch = React.Dispatch<Action>;

export default function QuestionBank() {
  const { state, dispatch } = useAuth();
  const [deleteQuestionId, setDeleteQuestionId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const { allQ, searchQ, qTab, modal } = state;
  const tabs = [
    { id: 'mcq', lbl: 'MCQ', icon: 'ti-list-check' },
    { id: 'coding', lbl: 'Coding', icon: 'ti-code' },
    { id: 'sql', lbl: 'SQL', icon: 'ti-database' },
    { id: 'webdev', lbl: 'Web Dev', icon: 'ti-browser' },
  ];
  const shown = byType(allQ, qTab).filter(q => {
    const keyword = (searchQ || '').trim().toLowerCase();
    if (!keyword) return true;
    const searchable = [
      'q' in q ? q.q : q.title,
      q.subj,
      'title' in q ? q.title : '',
      'tags' in q ? q.tags?.join(' ') : '',
      'criteria' in q ? q.criteria?.join(' ') : '',
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return searchable.includes(keyword);
  });

  const confirmDeleteQuestion = async () => {
    if (deleteQuestionId == null) return;
    setDeleting(true);
    setDeleteError('');
    const res = await deleteQuestion(deleteQuestionId);
    setDeleting(false);
    if (!res.success) {
      setDeleteError(res.error || 'Could not delete question.');
      return;
    }
    dispatch({
      type: 'DEL_Q',
      id: deleteQuestionId,
    });
    setDeleteQuestionId(null);
  };

  return (
    <div>
      <Card>
        <CardHead
          title="Question Bank"
          subtitle={`${byType(allQ, 'mcq').length} MCQ · ${byType(allQ, 'coding').length} Coding · ${byType(allQ, 'sql').length} SQL · ${byType(allQ, 'webdev').length} Web Dev`}
          action={
            <div className="flex gap-1.5 flex-wrap items-center">
              <Button variant="primary" size="sm" onClick={() => dispatch({ type: 'SET', payload: { modal: 'add-mcq' } })}>
                <i className="ti ti-plus" aria-hidden="true" /> MCQ
              </Button>
              <Button variant="success" size="sm" onClick={() => dispatch({ type: 'SET', payload: { modal: 'add-coding' } })}>
                <i className="ti ti-plus" aria-hidden="true" /> Coding
              </Button>
              <Button variant="warning" size="sm" onClick={() => dispatch({ type: 'SET', payload: { modal: 'add-sql' } })}>
                <i className="ti ti-plus" aria-hidden="true" /> SQL
              </Button>
              <Button variant="secondary" size="sm" onClick={() => dispatch({ type: 'SET', payload: { modal: 'add-webdev' } })}>
                <i className="ti ti-plus" aria-hidden="true" /> Web Dev
              </Button>
            </div>
          }
        />

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
          <div className="flex gap-1 bg-surface-2 p-1 rounded-lg border border-line flex-wrap w-fit">
            {tabs.map(t => {
              const active = qTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => dispatch({ type: 'SET', payload: { qTab: t.id } })}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 border-none rounded-md cursor-pointer font-sans text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-primary text-white'
                      : 'bg-transparent text-muted hover:bg-surface hover:text-foreground'
                  }`}
                >
                  <i className={`ti ${t.icon} text-xs`} aria-hidden="true" />
                  <span>
                    {t.lbl} ({byType(allQ, t.id).length})
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-2 bg-surface-2 border border-line-strong rounded-lg px-3 py-1.5 w-full sm:w-56 transition-colors focus-within:border-primary focus-within:bg-surface">
              <i className="ti ti-search text-faint text-sm" aria-hidden="true" />
              <input
                className="bg-transparent border-none outline-none text-foreground text-[13px] flex-1 font-sans placeholder:text-faint min-w-0"
                placeholder="Search questions…"
                value={searchQ || ''}
                onChange={e => dispatch({ type: 'SET', payload: { searchQ: e.target.value } })}
              />
            </div>
            <div className="text-xs text-muted whitespace-nowrap">
              Showing {shown.length} of {allQ.length}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto border border-line rounded-lg">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-surface-2">
                <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase w-10">#</th>
                <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase">Title / Question</th>
                <th className="px-3.5 py-2.5 text-center text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Subject</th>
                <th className="px-3.5 py-2.5 text-center text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Difficulty</th>
                <th className="px-3.5 py-2.5 text-center text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Marks</th>
                <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center py-10 px-4 text-muted">
                    <div className="font-semibold text-foreground text-[13px]">No questions found</div>
                    <div className="text-xs text-muted mt-1">Add a new question or adjust your search filter.</div>
                  </td>
                </tr>
              )}
              {shown.map((q, i) => (
                <tr key={q.id} className="hover:bg-surface-2 transition-colors">
                  <td className="text-muted text-xs px-3.5 py-2.5 border-t border-line">{i + 1}</td>
                  <td className="max-w-[360px] px-3.5 py-2.5 text-[13px] border-t border-line text-foreground">
                    <div className="font-medium line-clamp-2">{('q' in q ? q.q : q.title) || '—'}</div>
                  </td>
                  <td className="text-center px-3.5 py-2.5 border-t border-line whitespace-nowrap">
                    <Badge cls="b-blue">{q.subj}</Badge>
                  </td>
                  <td className="text-center px-3.5 py-2.5 border-t border-line whitespace-nowrap">
                    <DiffBadge d={q.diff} />
                  </td>
                  <td className="font-bold px-3.5 py-2.5 text-[13px] border-t border-line text-foreground text-center">
                    {q.marks}
                  </td>
                  <td className="px-3.5 py-2.5 border-t border-line">
                    <div className="flex gap-1.5 flex-nowrap">
                      <Button
                        size="sm"
                        variant="secondary"
                        title="Edit"
                        onClick={() => dispatch({ type: 'SET', payload: { modal: `edit-${q.type}-${q.id}` } })}
                      >
                        <i className="ti ti-edit" aria-hidden="true" />
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => {
                          setDeleteQuestionId(q.id);
                          setDeleteError('');
                        }}
                      >
                        <i className="ti ti-trash" aria-hidden="true" />
                        Delete
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {modal && modal.startsWith('add-') && <QuestionModal dispatch={dispatch} type={modal} />}
      {modal && modal.startsWith('edit-') && <EditQuestionModal dispatch={dispatch} modal={modal} />}

      {deleteQuestionId !== null && (
        <div className="fixed inset-0 bg-[rgba(52,48,57,0.45)] z-500 flex items-center justify-center p-4">
          <div className="bg-surface border border-line-strong rounded-xl p-6 max-h-[88vh] overflow-y-auto shadow-card-xl w-full max-w-sm text-center">
            <div className="w-11 h-11 rounded-full bg-[rgba(185,28,28,0.08)] flex items-center justify-center mx-auto mb-3">
              <i className="ti ti-alert-triangle text-xl text-danger" aria-hidden="true" />
            </div>
            <div className="font-display text-[17px] font-bold text-foreground mb-1.5">
              Delete this question?
            </div>
            <div className="text-[13px] text-muted mb-5">
              This cannot be undone — the question will be permanently removed.
            </div>
            {deleteError && (
              <div className="bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.25)] rounded-lg px-3.5 py-2 mb-4 text-[12.5px] text-danger text-left">
                {deleteError}
              </div>
            )}
            <div className="flex gap-2 justify-center">
              <Button variant="danger" disabled={deleting} onClick={confirmDeleteQuestion}>
                {deleting ? 'Deleting…' : 'Yes, Delete'}
              </Button>
              <Button
                variant="secondary"
                disabled={deleting}
                onClick={() => {
                  setDeleteQuestionId(null);
                  setDeleteError('');
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ModalError({ err }: { err: string }) {
  if (!err) return null;
  return (
    <div className="bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.25)] rounded-lg px-3.5 py-2 my-3 text-[12.5px] text-danger">
      {err}
    </div>
  );
}

const trim = (v: string) => v.trim();
const isBlank = (v: string) => trim(v) === '';
const unique = (arr: string[]) => [...new Set(arr.map(x => x.trim()).filter(Boolean))];

const validateMarks = (marks: number, min: number, max: number) => {
  if (Number.isNaN(marks)) return 'Marks are required.';
  if (marks < min) return `Marks must be at least ${min}.`;
  if (marks > max) return `Marks cannot exceed ${max}.`;
  return '';
};

const validateTitle = (title: string, field = 'Title') => {
  if (isBlank(title)) return `${field} is required.`;
  if (trim(title).length < 3) return `${field} must contain at least 3 characters.`;
  if (trim(title).length > 150) return `${field} cannot exceed 150 characters.`;
  return '';
};

const validateDescription = (text: string, field = 'Description') => {
  if (isBlank(text)) return `${field} is required.`;
  if (trim(text).length < 10) return `${field} must contain at least 10 characters.`;
  if (trim(text).length > 5000) return `${field} cannot exceed 5000 characters.`;
  return '';
};

const validateTopic = (topic: string) => {
  if (isBlank(topic)) return 'Topic is required.';
  if (trim(topic).length < 2) return 'Topic is too short.';
  if (trim(topic).length > 80) return `${topic} cannot exceed 80 characters.`;
  return '';
};

const validateMCQOptions = (opts: string[]) => {
  for (let i = 0; i < opts.length; i++) {
    if (isBlank(opts[i])) return `Option ${String.fromCharCode(65 + i)} is required.`;
    if (trim(opts[i]).length < 1) return `Option ${String.fromCharCode(65 + i)} cannot be empty.`;
    if (trim(opts[i]).length > 50) return `Option ${String.fromCharCode(65 + i)} cannot exceed 50 characters.`;
  }
  const lower = opts.map(x => trim(x).toLowerCase());
  if (new Set(lower).size !== lower.length) return 'Duplicate options are not allowed.';
  return '';
};

const validateTags = (tags: string) => {
  const arr = unique(tags.split(','));
  if (arr.length > 10) return 'Maximum 10 tags allowed.';
  return '';
};

const validateJSON = (value: string) => {
  try {
    const parsed = value.trim() ? JSON.parse(value) : [];
    if (!Array.isArray(parsed)) return 'Expected Output must be a JSON array.';
    for (const row of parsed) {
      if (row === null || typeof row !== 'object' || Array.isArray(row)) {
        return 'Expected Output must be an array of JSON objects.';
      }
    }
    return '';
  } catch {
    return 'Expected Output must contain valid JSON.';
  }
};

const validateSchemaColumns = (value: string) => {
  if (isBlank(value)) return 'At least one column is required.';
  const cols = value.split(',');
  for (const c of cols) {
    const [name, type] = c.split(':');
    if (!name?.trim()) return 'Each column must have a name.';
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name.trim())) return `Invalid column name "${name.trim()}".`;
    if (!type?.trim()) return `Column "${name.trim()}" requires a datatype.`;
  }
  return '';
};

const validateTableName = (table: string) => {
  if (isBlank(table)) return 'Table name is required.';
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(trim(table)))
    return 'Table name must start with a letter or underscore and contain only letters, numbers or underscores.';
  return '';
};

const validateCriteria = (criteria: string) => {
  const lines = criteria
    .split('\n')
    .map(x => x.trim())
    .filter(Boolean);
  if (lines.length === 0) return 'At least one evaluation criterion is required.';
  return '';
};

function QuestionModal({ dispatch, type }: { dispatch: Dispatch; type: string }) {
  const [mcqF, setMcqF] = useState({ subj: '', diff: 'Easy' as Difficulty, q: '', opts: ['', '', '', ''], ans: 0, marks: 2 });
  const [codeF, setCodeF] = useState({ title: '', topic: '', diff: 'Easy' as Difficulty, marks: 10, tags: '', desc: '', ei: '', eo: '', t1i: '', t1e: '', c1: '', c2: '' });
  const [sqlF, setSqlF] = useState({ title: '', topic: '', diff: 'Easy' as Difficulty, marks: 10, desc: '', sample: '', tname: '', tcols: '', seedSql: '', expectedJson: '' });
  const [webF, setWebF] = useState({ title: '', topic: '', diff: 'Easy' as Difficulty, marks: 10, desc: '', starter: '', criteria: '' });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const close = () => dispatch({ type: 'SET', payload: { modal: null } });

  const create = async (q: Partial<Question> & { type: QuestionType }) => {
    setSaving(true);
    setErr('');
    const res = await addQuestion(q);
    setSaving(false);
    if (!res.success) {
      setErr(res.error || 'Could not save question.');
      return;
    }
    dispatch({ type: 'ADD_Q', q: res.question });
    dispatch({ type: 'SET', payload: { modal: null } });
  };

  const saveMCQ = () => {
    if (saving) return;
    setErr('');
    const subj = trim(mcqF.subj);
    const question = trim(mcqF.q);
    let error = validateTitle(subj, 'Subject');
    if (error) return setErr(error);
    error = validateDescription(question, 'Question');
    if (error) return setErr(error);
    error = validateMCQOptions(mcqF.opts);
    if (error) return setErr(error);
    error = validateMarks(mcqF.marks, 1, 10);
    if (error) return setErr(error);
    if (mcqF.ans < 0 || mcqF.ans > 3) return setErr('Please select the correct answer.');
    create({
      type: 'mcq',
      subj,
      diff: mcqF.diff,
      q: question,
      opts: mcqF.opts.map(x => trim(x)),
      ans: mcqF.ans,
      marks: mcqF.marks,
    });
  };

  const saveCoding = () => {
    if (saving) return;
    setErr('');
    let error = validateTitle(codeF.title);
    if (error) return setErr(error);
    error = validateTopic(codeF.topic);
    if (error) return setErr(error);
    error = validateDescription(codeF.desc, 'Problem description');
    if (error) return setErr(error);
    error = validateMarks(codeF.marks, 5, 100);
    if (error) return setErr(error);
    error = validateTags(codeF.tags);
    if (error) return setErr(error);
    if (isBlank(codeF.t1i)) return setErr('Test input is required.');
    if (isBlank(codeF.t1e)) return setErr('Expected output is required.');
    create({
      type: 'coding',
      subj: trim(codeF.topic),
      diff: codeF.diff,
      marks: codeF.marks,
      title: trim(codeF.title),
      desc: trim(codeF.desc),
      tags: unique(codeF.tags.split(',')),
      examples: isBlank(codeF.ei) ? [] : [{ inp: trim(codeF.ei), out: trim(codeF.eo) }],
      constraints: unique([codeF.c1, codeF.c2]),
      tests: [{ inp: trim(codeF.t1i), exp: trim(codeF.t1e) }],
    });
  };

  const saveSQL = () => {
    if (saving) return;
    setErr('');
    let error = validateTitle(sqlF.title);
    if (error) return setErr(error);
    error = validateTopic(sqlF.topic);
    if (error) return setErr(error);
    error = validateDescription(sqlF.desc);
    if (error) return setErr(error);
    error = validateMarks(sqlF.marks, 5, 100);
    if (error) return setErr(error);
    error = validateTableName(sqlF.tname);
    if (error) return setErr(error);
    if (isBlank(sqlF.tname)) return setErr('Table name is required.');
    error = validateSchemaColumns(sqlF.tcols);
    if (error) return setErr(error);
    if (isBlank(sqlF.seedSql)) return setErr('Seed SQL is required.');
    error = validateJSON(sqlF.expectedJson);
    if (error) return setErr(error);
    const expectedOutput = sqlF.expectedJson.trim() ? JSON.parse(sqlF.expectedJson) : [];
    const cols = sqlF.tcols.split(',').map(c => {
      const [name, colType] = c.split(':');
      return { col: trim(name), type: trim(colType) };
    });
    create({
      type: 'sql',
      subj: trim(sqlF.topic),
      diff: sqlF.diff,
      marks: sqlF.marks,
      title: trim(sqlF.title),
      desc: trim(sqlF.desc),
      expectedOutput,
      schema: { [trim(sqlF.tname)]: cols },
      seedDataSql: sqlF.seedSql.trim(),
    });
  };

  const saveWeb = () => {
    if (saving) return;
    setErr('');
    let error = validateTitle(webF.title);
    if (error) return setErr(error);
    error = validateTopic(webF.topic);
    if (error) return setErr(error);
    error = validateDescription(webF.desc);
    if (error) return setErr(error);
    error = validateMarks(webF.marks, 5, 100);
    if (error) return setErr(error);
    if (isBlank(webF.starter)) return setErr('Starter HTML is required.');
    error = validateCriteria(webF.criteria);
    if (error) return setErr(error);
    create({
      type: 'webdev',
      subj: trim(webF.topic),
      diff: webF.diff,
      marks: webF.marks,
      title: trim(webF.title),
      desc: trim(webF.desc),
      starterHtml: webF.starter,
      criteria: webF.criteria
        .split('\n')
        .map(x => trim(x))
        .filter(Boolean),
    });
  };

  const titles: Record<string, string> = {
    'add-mcq': 'Add MCQ Question',
    'add-coding': 'Add Coding Problem',
    'add-sql': 'Add SQL Problem',
    'add-webdev': 'Add Web Dev Problem',
  };

  return (
    <Modal title={titles[type]} onClose={close} width={560}>
      {type === 'add-mcq' && (
        <>
          <Field label="Subject / Topic">
            <Input
              maxLength={80}
              value={mcqF.subj}
              onChange={e => setMcqF({ ...mcqF, subj: e.target.value })}
              placeholder="Math — Algebra"
            />
          </Field>
          <Field label="Question">
            <Textarea
              rows={3}
              maxLength={5000}
              value={mcqF.q}
              onChange={e => setMcqF({ ...mcqF, q: e.target.value })}
              placeholder="Write the question…"
            />
          </Field>
          {mcqF.opts.map((o, i) => (
            <Field key={i} label={`Option ${String.fromCharCode(65 + i)}${mcqF.ans === i ? ' (Correct)' : ''}`}>
              <div className="flex gap-2 items-center">
                <Input
                  maxLength={50}
                  value={o}
                  onChange={e => {
                    const opts = [...mcqF.opts];
                    opts[i] = e.target.value;
                    setMcqF({ ...mcqF, opts });
                  }}
                />
                <Button
                  size="sm"
                  variant={mcqF.ans === i ? 'success' : 'secondary'}
                  type="button"
                  onClick={() => setMcqF({ ...mcqF, ans: i })}
                >
                  <i className="ti ti-check" aria-hidden="true" />
                </Button>
              </div>
            </Field>
          ))}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Difficulty">
              <Select value={mcqF.diff} onChange={e => setMcqF({ ...mcqF, diff: e.target.value as Difficulty })}>
                <option>Easy</option>
                <option>Medium</option>
                <option>Hard</option>
              </Select>
            </Field>
            <Field label="Marks">
              <Input
                className="no-spinner-scroll no-spinner"
                type="number"
                min="1"
                max="10"
                value={mcqF.marks}
                onChange={e => {
                  const value = Number(e.target.value);
                  if (Number.isNaN(value)) return;
                  setMcqF({ ...mcqF, marks: value });
                }}
                onWheel={e => e.currentTarget.blur()}
              />
            </Field>
          </div>
          <Button variant="primary" fullWidth disabled={saving} onClick={saveMCQ}>
            {saving ? 'Saving…' : 'Add MCQ Question'}
          </Button>
        </>
      )}

      {type === 'add-coding' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Title">
              <Input value={codeF.title} onChange={e => setCodeF({ ...codeF, title: e.target.value })} placeholder="Two Sum" />
            </Field>
            <Field label="Topic">
              <Input value={codeF.topic} onChange={e => setCodeF({ ...codeF, topic: e.target.value })} placeholder="Arrays" />
            </Field>
          </div>
          <Field label="Description">
            <Textarea rows={3} value={codeF.desc} onChange={e => setCodeF({ ...codeF, desc: e.target.value })} />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Difficulty">
              <Select value={codeF.diff} onChange={e => setCodeF({ ...codeF, diff: e.target.value as Difficulty })}>
                <option>Easy</option>
                <option>Medium</option>
                <option>Hard</option>
              </Select>
            </Field>
            <Field label="Marks">
              <Input
                className="no-spinner-scroll no-spinner"
                type="number"
                min="5"
                max="100"
                value={codeF.marks}
                onChange={e => {
                  const value = Number(e.target.value);
                  if (Number.isNaN(value)) return;
                  setCodeF({ ...codeF, marks: value });
                }}
                onWheel={e => e.currentTarget.blur()}
              />
            </Field>
          </div>
          <Field label="Tags (comma separated)">
            <Input value={codeF.tags} onChange={e => setCodeF({ ...codeF, tags: e.target.value })} placeholder="Array, Hash Map" />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Example Input">
              <Input value={codeF.ei} onChange={e => setCodeF({ ...codeF, ei: e.target.value })} />
            </Field>
            <Field label="Example Output">
              <Input value={codeF.eo} onChange={e => setCodeF({ ...codeF, eo: e.target.value })} />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Test Input">
              <Input value={codeF.t1i} onChange={e => setCodeF({ ...codeF, t1i: e.target.value })} />
            </Field>
            <Field label="Test Expected">
              <Input value={codeF.t1e} onChange={e => setCodeF({ ...codeF, t1e: e.target.value })} />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Constraint 1">
              <Input value={codeF.c1} onChange={e => setCodeF({ ...codeF, c1: e.target.value })} />
            </Field>
            <Field label="Constraint 2">
              <Input value={codeF.c2} onChange={e => setCodeF({ ...codeF, c2: e.target.value })} />
            </Field>
          </div>
          <Button variant="success" fullWidth disabled={saving} onClick={saveCoding}>
            {saving ? 'Saving…' : 'Add Coding Problem'}
          </Button>
        </>
      )}

      {type === 'add-sql' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Title">
              <Input value={sqlF.title} onChange={e => setSqlF({ ...sqlF, title: e.target.value })} placeholder="Find all employees" />
            </Field>
            <Field label="Topic">
              <Input value={sqlF.topic} onChange={e => setSqlF({ ...sqlF, topic: e.target.value })} placeholder="SELECT" />
            </Field>
          </div>
          <Field label="Description">
            <Textarea rows={3} value={sqlF.desc} onChange={e => setSqlF({ ...sqlF, desc: e.target.value })} />
          </Field>
          <Field label="Sample Answer">
            <Textarea
              className="font-mono text-xs"
              rows={2}
              value={sqlF.sample}
              onChange={e => setSqlF({ ...sqlF, sample: e.target.value })}
              placeholder="SELECT * FROM employees;"
            />
          </Field>
          <Field label="Table Name">
            <Input value={sqlF.tname} onChange={e => setSqlF({ ...sqlF, tname: e.target.value })} placeholder="employees" />
          </Field>
          <Field label="Columns (name:TYPE, comma sep) — shown as schema reference">
            <Input value={sqlF.tcols} onChange={e => setSqlF({ ...sqlF, tcols: e.target.value })} placeholder="id:INT, name:VARCHAR(100)" />
          </Field>
          <Field label="Seed Data SQL (CREATE TABLE + INSERT statements)">
            <Textarea
              className="font-mono text-xs"
              rows={4}
              value={sqlF.seedSql}
              onChange={e => setSqlF({ ...sqlF, seedSql: e.target.value })}
              placeholder={"CREATE TABLE employees (id INT, name VARCHAR(100), dept VARCHAR(50), salary INT);\nINSERT INTO employees VALUES (1, 'Alice', 'Engineering', 90000);"}
            />
          </Field>
          <Field label="Expected Output (JSON array of row objects)">
            <Textarea
              className="font-mono text-xs"
              rows={3}
              value={sqlF.expectedJson}
              onChange={e => setSqlF({ ...sqlF, expectedJson: e.target.value })}
              placeholder={'[{"id":1,"name":"Alice","dept":"Engineering","salary":90000}]'}
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Difficulty">
              <Select value={sqlF.diff} onChange={e => setSqlF({ ...sqlF, diff: e.target.value as Difficulty })}>
                <option>Easy</option>
                <option>Medium</option>
                <option>Hard</option>
              </Select>
            </Field>
            <Field label="Marks">
              <Input
                className="no-spinner-scroll no-spinner"
                type="number"
                min="5"
                value={sqlF.marks}
                onChange={e => {
                  const value = Number(e.target.value);
                  if (Number.isNaN(value)) return;
                  setSqlF({ ...sqlF, marks: value });
                }}
                onWheel={e => e.currentTarget.blur()}
              />
            </Field>
          </div>
          <Button variant="warning" fullWidth disabled={saving} onClick={saveSQL}>
            {saving ? 'Saving…' : 'Add SQL Problem'}
          </Button>
        </>
      )}

      {type === 'add-webdev' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Title">
              <Input value={webF.title} onChange={e => setWebF({ ...webF, title: e.target.value })} placeholder="Responsive Navbar" />
            </Field>
            <Field label="Topic">
              <Input value={webF.topic} onChange={e => setWebF({ ...webF, topic: e.target.value })} placeholder="HTML/CSS" />
            </Field>
          </div>
          <Field label="Description">
            <Textarea rows={3} value={webF.desc} onChange={e => setWebF({ ...webF, desc: e.target.value })} />
          </Field>
          <Field label="Starter HTML">
            <Textarea
              className="font-mono text-xs"
              rows={5}
              value={webF.starter}
              onChange={e => setWebF({ ...webF, starter: e.target.value })}
            />
          </Field>
          <Field label="Criteria (one per line)">
            <Textarea
              rows={4}
              value={webF.criteria}
              onChange={e => setWebF({ ...webF, criteria: e.target.value })}
              placeholder={'Logo on left\nDark background'}
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Difficulty">
              <Select value={webF.diff} onChange={e => setWebF({ ...webF, diff: e.target.value as Difficulty })}>
                <option>Easy</option>
                <option>Medium</option>
                <option>Hard</option>
              </Select>
            </Field>
            <Field label="Marks">
              <Input
                className="no-spinner-scroll no-spinner"
                type="number"
                min="5"
                value={webF.marks}
                onChange={e => {
                  const value = Number(e.target.value);
                  if (Number.isNaN(value)) return;
                  setWebF({ ...webF, marks: value });
                }}
                onWheel={e => e.currentTarget.blur()}
              />
            </Field>
          </div>
          <Button variant="primary" fullWidth disabled={saving} onClick={saveWeb}>
            {saving ? 'Saving…' : 'Add Web Dev Problem'}
          </Button>
        </>
      )}
      <ModalError err={err} />
    </Modal>
  );
}

function EditQuestionModal({ dispatch, modal }: { dispatch: Dispatch; modal: string }) {
  const parts = modal.split('-');
  const qType = parts[1];
  const qId = parts.slice(2).join('-');
  const [orig, setOrig] = useState<Question | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFetchError('');
    fetchQuestionById(Number(qId))
      .then(q => {
        if (!cancelled) {
          setOrig(q);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFetchError('Could not load question details.');
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [qId]);

  if (loading) return null;
  if (fetchError) return <div className="text-danger text-xs p-3">{fetchError}</div>;
  if (!orig) return null;
  const close = () => dispatch({ type: 'SET', payload: { modal: null } });

  const titles: Record<string, string> = {
    mcq: 'Edit MCQ Question',
    coding: 'Edit Coding Problem',
    sql: 'Edit SQL Problem',
    webdev: 'Edit Web Dev Problem',
  };

  return (
    <Modal title={titles[qType] || 'Edit Question'} onClose={close} width={560}>
      {qType === 'mcq' && <EditMCQ orig={orig as MCQQuestion} dispatch={dispatch} />}
      {qType === 'coding' && <EditCoding orig={orig as CodingQuestion} dispatch={dispatch} />}
      {qType === 'sql' && <EditSQL orig={orig as SqlQuestion} dispatch={dispatch} />}
      {qType === 'webdev' && <EditWebDev orig={orig as WebDevQuestion} dispatch={dispatch} />}
    </Modal>
  );
}

function useSaveQuestion(dispatch: Dispatch) {
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const save = async (q: Question) => {
    setSaving(true);
    setErr('');
    const res = await updateQuestion(q);
    setSaving(false);
    if (!res.success) {
      setErr(res.error || 'Could not save changes.');
      return false;
    }
    dispatch({ type: 'EDIT_Q', q: res.question });
    dispatch({ type: 'SET', payload: { modal: null } });
    return true;
  };
  return { save, saving, err, setErr };
}

function EditMCQ({ orig, dispatch }: { orig: MCQQuestion; dispatch: Dispatch }) {
  const [f, setF] = useState({ ...orig, opts: [...(orig.opts || ['', '', '', ''])] });
  const { save, saving, err, setErr } = useSaveQuestion(dispatch);

  const doSave = async () => {
    if (saving) return;
    setErr('');
    const subject = trim(f.subj);
    const question = trim(f.q);
    let error = validateTitle(subject, 'Subject');
    if (error) return setErr(error);
    error = validateDescription(question, 'Question');
    if (error) return setErr(error);
    error = validateMCQOptions(f.opts);
    if (error) return setErr(error);
    error = validateMarks(f.marks, 1, 10);
    if (error) return setErr(error);
    if (f.ans === undefined || f.ans < 0 || f.ans > 3)
      return setErr('Please select the correct answer.');
    await save({
      ...orig,
      ...f,
      subj: subject,
      q: question,
      opts: f.opts.map(x => trim(x)),
      marks: Number(f.marks),
    });
  };

  return (
    <>
      <ModalError err={err} />
      <Field label="Subject / Topic">
        <Input maxLength={80} value={f.subj || ''} onChange={e => setF({ ...f, subj: e.target.value })} />
      </Field>
      <Field label="Question">
        <Textarea maxLength={5000} rows={3} value={f.q || ''} onChange={e => setF({ ...f, q: e.target.value })} />
      </Field>
      {f.opts.map((o, i) => (
        <Field key={i} label={`Option ${String.fromCharCode(65 + i)}${f.ans === i ? ' (Correct)' : ''}`}>
          <div className="flex gap-2 items-center">
            <Input
              maxLength={50}
              value={o}
              onChange={e => {
                const opts = [...f.opts];
                opts[i] = e.target.value;
                setF({ ...f, opts });
              }}
            />
            <Button
              size="sm"
              variant={f.ans === i ? 'success' : 'secondary'}
              type="button"
              onClick={() => setF({ ...f, ans: i })}
            >
              <i className="ti ti-check" aria-hidden="true" />
            </Button>
          </div>
        </Field>
      ))}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Difficulty">
          <Select value={f.diff} onChange={e => setF({ ...f, diff: e.target.value as Difficulty })}>
            <option>Easy</option>
            <option>Medium</option>
            <option>Hard</option>
          </Select>
        </Field>
        <Field label="Marks">
          <Input
            className="no-spinner-scroll no-spinner"
            type="number"
            min="1"
            max="10"
            value={f.marks}
            step="1"
            onChange={e => {
              const value = Number(e.target.value);
              if (Number.isNaN(value)) return;
              setF({ ...f, marks: value });
            }}
            onWheel={e => e.currentTarget.blur()}
          />
        </Field>
      </div>
      <Button variant="primary" fullWidth disabled={saving} onClick={doSave}>
        {saving ? 'Saving…' : 'Save Changes'}
      </Button>
    </>
  );
}

function EditCoding({ orig, dispatch }: { orig: CodingQuestion; dispatch: Dispatch }) {
  const ex = (orig.examples || [])[0] || { inp: '', out: '' };
  const tc = (orig.tests || [])[0] || { inp: '', exp: '' };
  const [f, setF] = useState({
    ...orig,
    ei: ex.inp || '',
    eo: ex.out || '',
    t1i: tc.inp || '',
    t1e: tc.exp || '',
    c1: (orig.constraints || [])[0] || '',
    c2: (orig.constraints || [])[1] || '',
    tags: (orig.tags || []).join(', '),
  });
  const { save, saving, err, setErr } = useSaveQuestion(dispatch);

  const doSave = async () => {
    if (saving) return;
    setErr('');
    let error = validateTitle(f.title);
    if (error) return setErr(error);
    error = validateTopic(f.subj);
    if (error) return setErr(error);
    error = validateDescription(f.desc, 'Problem description');
    if (error) return setErr(error);
    error = validateMarks(Number(f.marks), 5, 100);
    if (error) return setErr(error);
    error = validateTags(f.tags);
    if (error) return setErr(error);
    if (isBlank(f.t1i)) return setErr('Test input is required.');
    if (isBlank(f.t1e)) return setErr('Expected output is required.');
    await save({
      ...orig,
      title: trim(f.title),
      subj: trim(f.subj),
      diff: f.diff,
      marks: Number(f.marks),
      desc: trim(f.desc),
      tags: unique(f.tags.split(',')),
      examples: isBlank(f.ei) ? [] : [{ inp: trim(f.ei), out: trim(f.eo) }],
      constraints: unique([f.c1, f.c2]),
      tests: [{ inp: trim(f.t1i), exp: trim(f.t1e) }],
    });
  };

  return (
    <>
      <ModalError err={err} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Title">
          <Input value={f.title} maxLength={150} onChange={e => setF({ ...f, title: e.target.value })} />
        </Field>
        <Field label="Topic">
          <Input value={f.subj} maxLength={80} onChange={e => setF({ ...f, subj: e.target.value })} />
        </Field>
      </div>
      <Field label="Description">
        <Textarea rows={3} value={f.desc || ''} maxLength={5000} onChange={e => setF({ ...f, desc: e.target.value })} />
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Difficulty">
          <Select value={f.diff} onChange={e => setF({ ...f, diff: e.target.value as Difficulty })}>
            <option>Easy</option>
            <option>Medium</option>
            <option>Hard</option>
          </Select>
        </Field>
        <Field label="Marks">
          <Input
            className="no-spinner-scroll no-spinner"
            type="number"
            min="5"
            value={f.marks}
            step="1"
            onChange={e => {
              const value = Number(e.target.value);
              if (Number.isNaN(value)) return;
              setF({ ...f, marks: value });
            }}
            onWheel={e => e.currentTarget.blur()}
          />
        </Field>
      </div>
      <Field label="Tags (comma separated)">
        <Input value={f.tags || ''} maxLength={1000} onChange={e => setF({ ...f, tags: e.target.value })} />
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Example Input">
          <Input value={f.ei} maxLength={1000} onChange={e => setF({ ...f, ei: e.target.value })} />
        </Field>
        <Field label="Example Output">
          <Input value={f.eo} maxLength={2000} onChange={e => setF({ ...f, eo: e.target.value })} />
        </Field>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Test Input">
          <Input value={f.t1i} maxLength={2000} onChange={e => setF({ ...f, t1i: e.target.value })} />
        </Field>
        <Field label="Test Expected">
          <Input value={f.t1e} maxLength={2000} onChange={e => setF({ ...f, t1e: e.target.value })} />
        </Field>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Constraint 1">
          <Input value={f.c1} maxLength={200} onChange={e => setF({ ...f, c1: e.target.value })} />
        </Field>
        <Field label="Constraint 2">
          <Input value={f.c2} maxLength={200} onChange={e => setF({ ...f, c2: e.target.value })} />
        </Field>
      </div>
      <Button variant="success" fullWidth disabled={saving} onClick={doSave}>
        {saving ? 'Saving…' : 'Save Changes'}
      </Button>
    </>
  );
}

function EditSQL({ orig, dispatch }: { orig: SqlQuestion; dispatch: Dispatch }) {
  const first =
    Object.entries(orig.schema || {}).map(([tname, cols]) => ({
      tname,
      cols: (cols || []).map(c => `${c.col}:${c.type}`).join(', '),
    }))[0] || { tname: '', cols: '' };
  const [f, setF] = useState({
    ...orig,
    tname: first.tname,
    tcols: first.cols,
    seedSql: orig.seedDataSql || '',
    expectedJson: JSON.stringify(orig.expectedOutput || [], null, 2),
  });
  const { save, saving, err, setErr } = useSaveQuestion(dispatch);

  const doSave = async () => {
    if (saving) return;
    setErr('');
    let error = validateTitle(f.title);
    if (error) return setErr(error);
    error = validateTopic(f.subj);
    if (error) return setErr(error);
    error = validateDescription(f.desc);
    if (error) return setErr(error);
    error = validateMarks(Number(f.marks), 5, 100);
    if (error) return setErr(error);
    error = validateTableName(f.tname);
    if (error) return setErr(error);
    if (isBlank(f.tname)) return setErr('Table name is required.');
    error = validateSchemaColumns(f.tcols);
    if (error) return setErr(error);
    if (isBlank(f.seedSql)) return setErr('Seed Data SQL is required.');
    error = validateJSON(f.expectedJson);
    if (error) return setErr(error);
    const expectedOutput = f.expectedJson.trim() === '' ? [] : JSON.parse(f.expectedJson);
    const schemaColumns = f.tcols.split(',').map(c => {
      const [col, colType] = c.split(':');
      return { col: trim(col), type: trim(colType) };
    });
    await save({
      ...orig,
      title: trim(f.title),
      subj: trim(f.subj),
      diff: f.diff,
      marks: Number(f.marks),
      desc: trim(f.desc),
      schema: { [trim(f.tname)]: schemaColumns },
      seedDataSql: f.seedSql.trim(),
      expectedOutput,
    });
  };

  return (
    <>
      <ModalError err={err} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Title">
          <Input value={f.title || ''} maxLength={150} onChange={e => setF({ ...f, title: e.target.value })} />
        </Field>
        <Field label="Topic">
          <Input value={f.subj || ''} maxLength={80} onChange={e => setF({ ...f, subj: e.target.value })} />
        </Field>
      </div>
      <Field label="Description">
        <Textarea rows={3} value={f.desc || ''} maxLength={5000} onChange={e => setF({ ...f, desc: e.target.value })} />
      </Field>
      <Field label="Table Name">
        <Input value={f.tname || ''} maxLength={80} onChange={e => setF({ ...f, tname: e.target.value })} />
      </Field>
      <Field label="Columns (name:TYPE, comma sep) — shown as schema reference">
        <Input value={f.tcols || ''} maxLength={2000} onChange={e => setF({ ...f, tcols: e.target.value })} />
      </Field>
      <Field label="Seed Data SQL (CREATE TABLE + INSERT statements)">
        <Textarea
          className="font-mono text-xs"
          rows={4}
          maxLength={30000}
          spellCheck={false}
          value={f.seedSql || ''}
          onChange={e => setF({ ...f, seedSql: e.target.value })}
        />
      </Field>
      <Field label="Expected Output (JSON array of row objects)">
        <Textarea
          className="font-mono text-xs"
          rows={3}
          value={f.expectedJson || ''}
          maxLength={30000}
          spellCheck={false}
          onChange={e => setF({ ...f, expectedJson: e.target.value })}
        />
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Difficulty">
          <Select value={f.diff} onChange={e => setF({ ...f, diff: e.target.value as Difficulty })}>
            <option>Easy</option>
            <option>Medium</option>
            <option>Hard</option>
          </Select>
        </Field>
        <Field label="Marks">
          <Input
            className="no-spinner-scroll no-spinner"
            type="number"
            min="5"
            value={f.marks}
            step="1"
            onChange={e => {
              const value = Number(e.target.value);
              if (Number.isNaN(value)) return;
              setF({ ...f, marks: value });
            }}
            onWheel={e => e.currentTarget.blur()}
          />
        </Field>
      </div>
      <Button variant="warning" fullWidth disabled={saving} onClick={doSave}>
        {saving ? 'Saving…' : 'Save Changes'}
      </Button>
    </>
  );
}

function EditWebDev({ orig, dispatch }: { orig: WebDevQuestion; dispatch: Dispatch }) {
  const [f, setF] = useState({ ...orig, criteria: (orig.criteria || []).join('\n') });
  const { save, saving, err, setErr } = useSaveQuestion(dispatch);

  const doSave = async () => {
    if (saving) return;
    setErr('');
    let error = validateTitle(f.title);
    if (error) return setErr(error);
    error = validateTopic(f.subj);
    if (error) return setErr(error);
    error = validateDescription(f.desc);
    if (error) return setErr(error);
    error = validateMarks(Number(f.marks), 5, 100);
    if (error) return setErr(error);
    if (isBlank(f.starterHtml)) return setErr('Starter HTML is required.');
    error = validateCriteria(f.criteria);
    if (error) return setErr(error);
    await save({
      ...orig,
      title: trim(f.title),
      subj: trim(f.subj),
      diff: f.diff,
      marks: Number(f.marks),
      desc: trim(f.desc),
      starterHtml: f.starterHtml,
      criteria: f.criteria
        .split('\n')
        .map(c => trim(c))
        .filter(Boolean),
    });
  };

  return (
    <>
      <ModalError err={err} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Title">
          <Input value={f.title || ''} maxLength={150} onChange={e => setF({ ...f, title: e.target.value })} />
        </Field>
        <Field label="Topic">
          <Input value={f.subj || ''} maxLength={80} onChange={e => setF({ ...f, subj: e.target.value })} />
        </Field>
      </div>
      <Field label="Description">
        <Textarea rows={3} value={f.desc || ''} maxLength={5000} onChange={e => setF({ ...f, desc: e.target.value })} />
      </Field>
      <Field label="Starter HTML">
        <Textarea
          className="font-mono text-xs"
          rows={5}
          value={f.starterHtml || ''}
          maxLength={30000}
          spellCheck={false}
          onChange={e => setF({ ...f, starterHtml: e.target.value })}
        />
      </Field>
      <Field label="Criteria (one per line)">
        <Textarea rows={4} value={f.criteria || ''} maxLength={3000} onChange={e => setF({ ...f, criteria: e.target.value })} />
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Difficulty">
          <Select value={f.diff} onChange={e => setF({ ...f, diff: e.target.value as Difficulty })}>
            <option>Easy</option>
            <option>Medium</option>
            <option>Hard</option>
          </Select>
        </Field>
        <Field label="Marks">
          <Input
            className="no-spinner-scroll no-spinner"
            type="number"
            min="5"
            value={f.marks}
            step="1"
            onChange={e => {
              const value = Number(e.target.value);
              if (Number.isNaN(value)) return;
              setF({ ...f, marks: value });
            }}
            onWheel={e => e.currentTarget.blur()}
          />
        </Field>
      </div>
      <Button variant="primary" fullWidth disabled={saving} onClick={doSave}>
        {saving ? 'Saving…' : 'Save Changes'}
      </Button>
    </>
  );
}
