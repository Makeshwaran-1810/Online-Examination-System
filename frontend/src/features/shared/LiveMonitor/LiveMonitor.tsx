import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { Badge } from '../../../components/Badge/Badge';
import { Card, CardHead } from '../../../components/ui';
import { connectWs, subscribeWs } from '../../../services/wsClient';

type EventType = 'TAB_SWITCH' | 'FULLSCREEN_EXIT' | 'FACE_ALERT' | string;

interface LiveEvent {
  id: string;
  type: EventType;
  studentId: number;
  studentName?: string;
  violationCount?: number;
  faceStatus?: 'no_face' | 'multi_face' | string;
  timestamp: number;
}

const EVENT_LABEL: Record<string, { icon: string; label: string; color: string }> = {
  TAB_SWITCH: { icon: 'ti-switch-horizontal', label: 'Tab switch', color: 'var(--warn)' },
  FULLSCREEN_EXIT: { icon: 'ti-minimize', label: 'Left fullscreen', color: 'var(--danger)' },
  FACE_ALERT: { icon: 'ti-eye-off', label: 'Face check', color: 'var(--danger)' },
};

/**
 * Watch tab-switch / fullscreen-exit / face-check events for one exam as they
 * happen, over /topic/exam/{examId}.
 */
export default function LiveMonitor() {
  const { state } = useAuth();
  const { exams } = state;
  const [selectedExamId, setSelectedExamId] = useState<number | null>(null);
  const [events, setEvents] = useState<LiveEvent[]>([]);
  const [connected, setConnected] = useState(false);
  const [connError, setConnError] = useState('');
  const feedEndRef = useRef<HTMLDivElement>(null);

  const activeExams = exams.filter(e => e.status === 'active');

  useEffect(() => {
    if (!selectedExamId) return;
    setEvents([]);
    setConnected(false);
    setConnError('');
    let unsub = () => {};
    const disconnect = connectWs({
      onConnect: () => {
        setConnected(true);
        unsub = subscribeWs(`/topic/exam/${selectedExamId}`, msg => {
          const m = msg as Omit<LiveEvent, 'id'>;
          setEvents(evs => [...evs, { ...m, id: `${m.timestamp}-${Math.random()}` }].slice(-200));
        });
      },
      onError: msg => setConnError(msg || 'Could not connect to the live-monitoring server.'),
    });
    return () => {
      unsub();
      disconnect();
    };
  }, [selectedExamId]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [events.length]);

  const violationCounts: Record<number, number> = {};
  events.forEach(e => {
    if (e.type === 'TAB_SWITCH' || e.type === 'FULLSCREEN_EXIT') {
      violationCounts[e.studentId] = Math.max(violationCounts[e.studentId] || 0, e.violationCount || 0);
    }
  });

  return (
    <div>
      <Card>
        <CardHead
          title="Live Proctoring Monitor"
          subtitle="Watch tab switches, fullscreen exits, and face-check alerts as students take an exam."
          action={
            selectedExamId ? (
              <Badge cls={connected ? 'b-green' : 'b-yellow'}>
                {connected ? 'Connected' : 'Connecting…'}
              </Badge>
            ) : undefined
          }
          className="pb-4 border-b border-line"
        />

        {activeExams.length === 0 ? (
          <div className="text-center py-8 text-[13px] text-muted">
            No exams are currently active.
          </div>
        ) : (
          <div className="flex gap-2 flex-wrap pt-1">
            {activeExams.map(e => {
              const active = selectedExamId === e.id;
              return (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => setSelectedExamId(e.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg cursor-pointer font-sans text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-primary text-white border-primary'
                      : 'bg-surface-2 text-foreground border-line hover:border-primary hover:bg-primary-light hover:text-primary'
                  }`}
                >
                  <span>{e.title}</span>
                  {e.webcamEnabled !== false && (
                    <i className="ti ti-camera text-xs opacity-80" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </Card>

      {selectedExamId && (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-4">
          <Card className="mb-0 overflow-hidden p-0">
            <div className="px-5 py-3 border-b border-line font-display font-bold text-[14px] text-secondary flex items-center justify-between">
              <span>Live Event Feed</span>
              <span className="text-[11px] font-normal text-muted">{events.length} event{events.length !== 1 ? 's' : ''}</span>
            </div>
            <div className="h-96 sm:h-110 overflow-y-auto px-5 py-3">
              {connError && (
                <div className="bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.25)] rounded-lg px-3.5 py-2.5 text-[12.5px] text-danger my-2">
                  {connError}
                </div>
              )}
              {events.length === 0 && !connError && (
                <div className="text-center px-5 py-16 text-[13px] text-muted">
                  Waiting for activity — events appear here when a student switches tabs, exits fullscreen, or triggers a face alert.
                </div>
              )}
              {events.map(ev => {
                const meta = EVENT_LABEL[ev.type] || {
                  icon: 'ti-point-filled',
                  label: ev.type,
                  color: 'var(--tx2)',
                };
                return (
                  <div
                    key={ev.id}
                    className="flex gap-2.5 items-start py-2 border-b border-line last:border-b-0 text-[12.5px]"
                  >
                    <i
                      className={`ti ${meta.icon} text-[15px] mt-0.5 shrink-0`}
                      style={{ color: meta.color }}
                      aria-hidden="true"
                    />
                    <div className="flex-1 min-w-0">
                      <span className="font-semibold text-foreground">
                        {ev.studentName || `Student #${ev.studentId}`}
                      </span>
                      <span style={{ color: meta.color }}> — {meta.label}</span>
                      {ev.violationCount != null && (
                        <span className="text-muted"> (warning {ev.violationCount})</span>
                      )}
                      {ev.faceStatus && (
                        <span className="text-muted">
                          {' '}
                          — {ev.faceStatus === 'no_face' ? 'no face detected' : 'multiple faces detected'}
                        </span>
                      )}
                    </div>
                    <span className="text-muted text-[11px] font-mono shrink-0">
                      {new Date(ev.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                );
              })}
              <div ref={feedEndRef} />
            </div>
          </Card>

          <Card className="mb-0">
            <CardHead title="Warning Counts" className="mb-3 pb-2.5 border-b border-line" />
            {Object.keys(violationCounts).length === 0 ? (
              <div className="text-xs text-muted py-2">No violations reported yet.</div>
            ) : (
              Object.entries(violationCounts).map(([studentId, count], idx, arr) => {
                const student = events.find(e => String(e.studentId) === studentId);
                return (
                  <div
                    key={studentId}
                    className={`flex justify-between items-center gap-2 py-2 text-[12.5px] ${
                      idx === arr.length - 1 ? '' : 'border-b border-line'
                    }`}
                  >
                    <span className="text-foreground font-medium truncate">
                      {student?.studentName || `Student #${studentId}`}
                    </span>
                    <Badge cls={count >= 3 ? 'b-red' : 'b-yellow'}>{count}</Badge>
                  </div>
                );
              })
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
