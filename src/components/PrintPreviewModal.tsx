import React, { useState } from 'react';
import { Printer, FileDown, FileSpreadsheet } from 'lucide-react';
import { Modal, useToast } from './ui';
import { native } from '../api';

export function PrintPreviewModal({
  title,
  html,
  fileName,
  landscape = false,
  onClose,
  onExportExcel
}: {
  title: string;
  html: string;
  fileName: string;
  landscape?: boolean;
  onClose: () => void;
  onExportExcel?: () => Promise<void>;
}) {
  const { notify } = useToast();
  const [busy, setBusy] = useState(false);

  const handlePrint = async () => {
    setBusy(true);
    try {
      await native().printHtml(html, { landscape });
    } catch (e: any) {
      notify(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePdf = async () => {
    setBusy(true);
    try {
      const res = await native().savePdf(html, { fileName, landscape });
      if (res?.success) notify(`Đã xuất file PDF: ${res.filePath}`);
    } catch (e: any) {
      notify(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleExcel = async () => {
    if (!onExportExcel) return;
    setBusy(true);
    try {
      await onExportExcel();
      notify('Đã xuất file Excel đối chiếu');
    } catch (e: any) {
      notify(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={title}
      onClose={onClose}
      width="max-w-5xl"
      fullHeight
      footer={
        <>
          {onExportExcel && (
            <button disabled={busy} className="btn-success" onClick={handleExcel}>
              <FileSpreadsheet size={16} /> Xuất Excel (.xlsx)
            </button>
          )}
          <button disabled={busy} className="btn-outline" onClick={handlePdf}>
            <FileDown size={16} /> Xuất file PDF (Gửi khách / đối chiếu)
          </button>
          <button disabled={busy} className="btn-primary" onClick={handlePrint}>
            <Printer size={16} /> In ngay ra máy in
          </button>
        </>
      }
    >
      <div className="h-full w-full bg-slate-200 p-3">
        <iframe title="print-preview" srcDoc={html} className="h-full w-full rounded border bg-white shadow" />
      </div>
    </Modal>
  );
}
