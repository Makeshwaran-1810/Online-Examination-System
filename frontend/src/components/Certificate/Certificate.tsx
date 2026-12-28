import React from 'react';

export interface CertificateProps {
  userName: string;
  examTitle: string;
  pct: number;
  grade: string;
  certId?: string | null;
  onPrint?: () => void;
  onBack?: () => void;
}

export default function Certificate({ userName, examTitle, pct, grade, certId, onPrint, onBack }: CertificateProps) {
  const date = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4 sm:p-7.5 flex-col">
      <div className="bg-white text-[#343039] border-2 border-[#701F3B] rounded-xl p-6 sm:p-12 max-w-[680px] w-full text-center relative shadow-card-lg">
        <div className="text-[11px] font-bold tracking-[2.5px] uppercase text-[#701F3B] mb-1.5">Certificate of Achievement</div>
        <div className="font-display text-2xl font-extrabold text-[#343039] mb-1">AssessIQ</div>
        <div className="text-[11.5px] text-[#77717A] mb-5">Intelligent Coding Assessment and Skill Evaluation Platform</div>
        <div className="text-[13px] text-[#77717A] mb-4">This is to certify that</div>
        <div className="font-display text-[24px] sm:text-[30px] font-extrabold text-[#701F3B] my-3 py-2.5 border-y border-[#E8E1E4]">{userName}</div>
        <div className="text-sm text-[#343039] my-2.5">has successfully completed</div>
        <div className="text-base font-bold text-[#343039] my-1.5">"{examTitle}"</div>
        <div className="font-display text-[34px] sm:text-[42px] font-extrabold text-[#0F766E] my-1.5">{pct}%</div>
        <div className="inline-block bg-[#701F3B] text-white rounded-md px-4 py-1 text-[13px] font-bold my-1.5">Grade: {grade}</div>
        <div className="text-xs text-[#77717A] my-2">Date: {date}</div>
        {certId && <div className="text-[10.5px] text-[#77717A] font-mono mt-1">Certificate ID: {certId}</div>}
        <div className="mt-6 flex justify-between text-[11px] text-[#77717A] border-t border-[#E8E1E4] pt-3">
          <div><div className="font-display text-sm font-bold text-[#343039]">AssessIQ</div><div>Assess. Analyze. Improve.</div></div>
          <div className="text-right"><div className="font-display text-sm font-bold text-[#343039]">{date}</div><div>Date Issued</div></div>
        </div>
      </div>
      <div className="flex flex-wrap justify-center gap-2 max-w-[680px] mt-4.5 mx-auto no-print">
        <button className="inline-flex items-center gap-1.5 font-sans font-semibold px-4 py-2 text-[13px] rounded-lg cursor-pointer bg-surface text-foreground border border-line-strong hover:bg-surface-2 hover:border-primary" onClick={onPrint}>Print</button>
        <button className="inline-flex items-center gap-1.5 font-sans font-semibold px-4 py-2 text-[13px] rounded-lg cursor-pointer bg-primary text-white border border-primary hover:bg-secondary" onClick={onPrint}>Download PDF</button>
        <button className="inline-flex items-center gap-1.5 font-sans font-semibold px-4 py-2 text-[13px] rounded-lg cursor-pointer bg-surface text-foreground border border-line-strong hover:bg-surface-2 hover:border-primary" onClick={onBack}>← Dashboard</button>
      </div>
    </div>
  );
}
