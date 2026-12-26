/**
 * Khối hiển thị thuần cột Diễn giải (1 cột duy nhất, bảo toàn chính xác từng dòng trống).
 * Số dòng ở lề trái có thuộc tính select-none để người dùng có thể bôi đen copy thủ công
 * hoặc bấm nút Sao chép 1 chạm mà không bao giờ dính cột khác sang Excel.
 */

import React from 'react';
import { Check, Copy, Download } from 'lucide-react';
import type { NormalizedRow } from '../utils/invoiceTypes';

interface PureColumnViewProps {
  rows: NormalizedRow[];
  copiedState: boolean;
  onCopyForExcel: () => void;
  onDownloadCsv: () => void;
}

export const PureColumnView: React.FC<PureColumnViewProps> = ({
  rows,
  copiedState,
  onCopyForExcel,
  onDownloadCsv,
}) => {
  const filledCount = rows.filter((r) => r.isInvoiceFirstRow).length;
  const emptyCount = rows.length - filledCount;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Khối thuần cột Diễn giải (dán trực tiếp sang Excel)
          </h2>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            Tổng {rows.length} dòng · {filledCount} ô có diễn giải ·{' '}
            {emptyCount} ô trống giữ nguyên vị trí
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onDownloadCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Tải CSV (Excel)</span>
          </button>

          <button
            type="button"
            onClick={onCopyForExcel}
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700 bg-teal-50/60 px-3.5 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-100/70 transition-colors whitespace-nowrap"
          >
            {copiedState ? (
              <>
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>Đã sao chép {rows.length} dòng</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 shrink-0" />
                <span>Sao chép cột này</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Khối hiển thị 1 cột giữ nguyên từng dòng trống kể cả các dòng trống cuối bảng */}
      <div
        data-testid="pure-column-list"
        className="border border-slate-200 rounded-lg bg-white overflow-hidden"
      >
        <div className="grid grid-cols-[56px_1fr] bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
          <div className="py-2 px-3 text-right select-none border-r border-slate-200">
            Dòng
          </div>
          <div className="py-2 px-4">Diễn giải</div>
        </div>
        <div className="divide-y divide-slate-100">
          {rows.map((row) => (
            <div
              key={row.rowIndex}
              className="grid grid-cols-[56px_1fr] min-h-[36px] text-[13px]"
            >
              <div className="py-1.5 px-3 text-right font-mono text-xs tabular-nums text-slate-400 select-none bg-slate-50/60 border-r border-slate-200">
                {row.rowIndex}
              </div>
              <div
                className={`py-1.5 px-4 ${
                  row.isInvoiceFirstRow
                    ? 'font-semibold text-slate-900 bg-teal-50/20'
                    : 'text-transparent select-text'
                }`}
              >
                {row.isInvoiceFirstRow ? row.summary : ''}
              </div>
            </div>
          ))}
        </div>
      </div>

      <p className="text-xs text-slate-500">
        Mẹo dán nhanh: bấm <strong>Sao chép cột Diễn giải</strong>, chọn ô đầu
        tiên của cột Diễn giải tương ứng với dòng 1 bên Excel rồi nhấn{' '}
        <kbd className="font-mono text-[11px] px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50 text-slate-700">
          Ctrl + V
        </kbd>
        . Các dòng trống (kể cả {emptyCount} ô trống xen kẽ và cuối bảng) được
        bảo toàn tuyệt đối.
      </p>
    </div>
  );
};
