import { useWebcam } from '../../hooks/useWebcam';

export interface WebcamMonitorProps {
  examId: number | null | undefined;
  onViolation?: (kind: 'noFace' | 'multi') => void;
  disabled?: boolean;
}

export default function WebcamMonitor({ examId, onViolation, disabled }: WebcamMonitorProps) {
  const { videoRef, canvasRef, camOk, faceStatus, violations } = useWebcam(
    disabled ? null : examId,
    disabled ? undefined : onViolation,
  );
  if (disabled) return null;

  const stCls =
    faceStatus === 'ok'
      ? 'bg-[rgba(15,118,110,0.08)] border border-[rgba(15,118,110,0.28)] text-accent'
      : faceStatus === 'multiple'
        ? 'bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.25)] text-danger'
        : 'bg-[rgba(180,83,9,0.08)] border border-[rgba(180,83,9,0.25)] text-warning';
  const stMsg =
    faceStatus === 'ok'
      ? 'Face detected'
      : faceStatus === 'no_face'
        ? 'Position your face inside frame'
        : 'Multiple faces detected';

  return (
    <div>
      <div className="bg-[#1E1B1E] rounded-xl border border-line-strong overflow-hidden relative">
        <div className="absolute top-1.5 left-1.5 bg-[rgba(30,27,30,0.82)] rounded-md px-2 py-0.5 text-[9.5px] font-bold flex items-center gap-1.5 z-10 text-white">
          <span className="w-1.5 h-1.5 rounded-full bg-[#2DD4BF] animate-blink" />
          LIVE
        </div>
        {camOk === null && <div className="p-3 text-xs text-[#E8E1E4] text-center">Requesting camera…</div>}
        {camOk === false && (
          <div className="p-3 text-xs text-[#FCA5A5] text-center leading-normal">
            Camera access denied
            <br />
            <span className="text-[#C2B8BD] font-normal">
              Allow Camera in your browser&apos;s address bar, then reload.
            </span>
          </div>
        )}
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className={`w-full aspect-4/3 object-cover block -scale-x-100 ${camOk === true ? 'block' : 'hidden'}`}
        />
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none z-10 -scale-x-100" />
      </div>
      {camOk === true && (
        <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold mt-1.5 ${stCls}`}>
          <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />
          <span>{stMsg}</span>
        </div>
      )}
      {(violations.noFace > 0 || violations.multi > 0) && (
        <div className="bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.22)] rounded-lg px-2.5 py-1.5 mt-1.5 text-[11px] text-danger font-semibold">
          {violations.noFace}× absent · {violations.multi}× multi-face
        </div>
      )}
    </div>
  );
}
