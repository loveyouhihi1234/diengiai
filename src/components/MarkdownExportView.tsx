/**
 * Khung xem trước và sao chép toàn bộ báo cáo định dạng Markdown theo đúng Mục 3 Siêu Prompt:
 * - 01 Bảng Markdown đối chiếu (STT dòng | Số hóa đơn | Tên hàng hóa, dịch vụ | Diễn giải)
 * - Lưu ý chữ mờ (nếu có)
 * - 01 Khối thuần cột Diễn giải giữ nguyên các dòng trống tương ứng
 */

import React, { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { exportMarkdownReport } from '../utils/invoiceEngine';
import { copyPlainText } from '../utils/clipboard';
import type { NormalizedRow } from '../utils/invoiceTypes';

interface MarkdownExportViewProps {
  rows: NormalizedRow[];
}

export const MarkdownExportView: React.FC<MarkdownExportViewProps> = ({
  rows,
}) => {
  const [copied, setCopied] = useState(false);
  const markdownText = useMemo(() => exportMarkdownReport(rows), [rows]);

  const handleCopyMarkdown = async () => {
    const ok = await copyPlainText(markdownText);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Báo cáo bảng Markdown đối chiếu & khối thuần Diễn giải
          </h2>
          <p className="text-xs text-slate-500">
            Xuất chuẩn 4 cột đối chiếu kèm khối thuần 1 cột ở bên dưới, khớp
            chính xác {rows.length} dòng gốc
          </p>
        </div>

        <button
          type="button"
          onClick={handleCopyMarkdown}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>Đã sao chép Markdown</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span>Sao chép Markdown</span>
            </>
          )}
        </button>
      </div>

      <pre
        data-testid="markdown-output-pre"
        className="w-full overflow-x-auto rounded-lg border border-slate-200 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100"
      >
        {markdownText}
      </pre>
    </div>
  );
};
