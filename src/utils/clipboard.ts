/**
 * Tiện ích sao chép chuẩn Excel (bảo toàn 100% dòng trống kể cả các dòng trống cuối bảng)
 * và xuất file CSV có BOM UTF-8 để mở trực tiếp trên Microsoft Excel không bị lỗi font tiếng Việt.
 */

import {
  exportPureSummaryColumnHtml,
  exportPureSummaryColumnTsv,
} from './invoiceEngine';
import type { NormalizedRow } from './invoiceTypes';

/**
 * Sao chép chuỗi văn bản thuần bằng Clipboard API kèm phương án dự phòng trong môi trường iframe.
 */
export async function copyPlainText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Chuyển sang cơ chế dự phòng bên dưới nếu quyền Clipboard bị hạn chế trong iframe
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

/**
 * Sao chép cột Diễn giải thuần sang clipboard ở cả 2 định dạng (HTML 1 cột + Plain Text CRLF).
 * Khi dán (Ctrl+V) vào Microsoft Excel hoặc Google Sheets, định dạng HTML table giúp giữ nguyên
 * chính xác 100% số dòng trống ở giữa và ở cuối bảng, tuyệt đối không bị nuốt dòng trống.
 */
export async function copyPureSummaryForExcel(
  rows: NormalizedRow[],
): Promise<boolean> {
  const plain = exportPureSummaryColumnTsv(rows);
  const html = exportPureSummaryColumnHtml(rows);

  try {
    if (
      navigator.clipboard &&
      typeof navigator.clipboard.write === 'function' &&
      typeof ClipboardItem !== 'undefined'
    ) {
      const item = new ClipboardItem({
        'text/plain': new Blob([plain], { type: 'text/plain' }),
        'text/html': new Blob([html], { type: 'text/html' }),
      });
      await navigator.clipboard.write([item]);
      return true;
    }
  } catch {
    // Nếu trình duyệt/iframe chỉ cho phép copy text thuần thì rơi về copyPlainText
  }

  return copyPlainText(plain);
}

/**
 * Tải xuống bảng đối chiếu kèm cột Diễn giải dưới dạng file CSV chuẩn UTF-8 BOM cho Excel.
 */
export function downloadExcelCsv(rows: NormalizedRow[]): void {
  const escapeCsv = (val: string) => {
    const needsQuotes = /[",\r\n]/.test(val);
    const escaped = val.replace(/"/g, '""');
    return needsQuotes ? `"${escaped}"` : escaped;
  };

  const header = [
    'STT dòng',
    'Ngày lập',
    'Số hóa đơn',
    'MST đối tác',
    'Mã VT',
    'Tên hàng hóa, dịch vụ',
    'Diễn giải',
  ];

  const lines = [
    header.map(escapeCsv).join(','),
    ...rows.map((r) =>
      [
        String(r.rowIndex),
        r.invoiceDate,
        r.invoiceNumber,
        r.partnerTaxCode,
        r.itemCode,
        r.itemName,
        r.isInvoiceFirstRow ? r.summary : '',
      ]
        .map(escapeCsv)
        .join(','),
    ),
  ];

  // Thêm ký tự BOM (\uFEFF) để Microsoft Excel tự nhận đúng bảng mã tiếng Việt UTF-8
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `dien-giai-hoa-don-${rows.length}-dong.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
