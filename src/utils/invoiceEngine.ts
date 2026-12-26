/**
 * Bộ máy xử lý nghiệp vụ kế toán thuần túy (Pure TypeScript Engine)
 * cho tác vụ: Tổng hợp & Chuẩn hóa Diễn giải Hóa đơn Excel.
 *
 * Nguyên tắc thiết kế cốt lõi:
 * 1. Tách hoàn toàn logic phân tích bảng, gom nhóm hóa đơn, lọc nhiễu và kiểm tra chéo
 *    khỏi giao diện React để dễ kiểm thử đơn vị (node:test) và đạt độ chính xác 100% số dòng.
 * 2. Tuyệt đối bảo toàn tổng số dòng và thứ tự dòng gốc (không gộp dòng, không tự sắp xếp).
 * 3. Ô Diễn giải chỉ điền tại dòng đầu tiên của mỗi hóa đơn; toàn bộ dòng phụ để rỗng "".
 */

import type {
  AppliedRuleCode,
  GroupingOptions,
  InvoiceGroup,
  InvoiceSummaryResult,
  NormalizedRow,
  ParseExcelResult,
  RawExcelRow,
} from './invoiceTypes';

/** Cấu hình mặc định bám sát phương án đã thống nhất cùng người dùng */
export const DEFAULT_GROUPING_OPTIONS: GroupingOptions = {
  autoGroupRepeatedInvoiceKey: true,
  fourGroupStrategy: 'general_category',
};

/**
 * Chuẩn hóa chuỗi tiếng Việt về dạng chữ thường không thừa khoảng trắng để so sánh từ khóa.
 */
export function normalizeForCompare(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Bộ phân tích TSV chuẩn RFC-4180 dành riêng cho dữ liệu copy-paste từ Excel / Google Sheets.
 *
 * Lý do không dùng `rawText.split('\n')`:
 * Trong Excel, các ô có bấm Alt+Enter (Wrap Text) sẽ được bao trong dấu ngoặc kép `"..."`
 * chứa ký tự xuống dòng nội bộ. Nếu tách bằng `\n` thông thường sẽ cắt 1 ô thành 2 dòng
 * và làm lệch toàn bộ cột Diễn giải phía dưới.
 */
export function parseTsvRfc4180(rawText: string): string[][] {
  // Chuẩn hóa ký tự xuống dòng CRLF -> LF, giữ nguyên các dòng trống nội bộ nếu có
  const text = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const nextCh = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && nextCh === '"') {
        // Ký tự ngoặc kép thoát ("") bên trong ô Excel -> giữ lại 1 dấu "
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else {
      if (ch === '"' && currentCell.length === 0) {
        inQuotes = true;
      } else if (ch === '\t') {
        currentRow.push(currentCell);
        currentCell = '';
      } else if (ch === '\n') {
        currentRow.push(currentCell);
        rows.push(currentRow);
        currentRow = [];
        currentCell = '';
      } else {
        currentCell += ch;
      }
    }
  }

  // Ghi nốt ô/dòng cuối cùng nếu không kết thúc bằng dấu xuống dòng rỗng thừa
  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    rows.push(currentRow);
  }

  // Loại bỏ duy nhất các dòng hoàn toàn trống ở đầu/cuối chuỗi do thao tác bôi đen thừa
  while (rows.length > 0 && rows[0].every((cell) => cell.trim() === '')) {
    rows.shift();
  }
  while (
    rows.length > 0 &&
    rows[rows.length - 1].every((cell) => cell.trim() === '')
  ) {
    rows.pop();
  }

  return rows;
}

/**
 * Kiểm tra xem văn bản người dùng dán vào có phải định dạng bảng Markdown (`| ... |`) không.
 */
function isMarkdownTableText(rawText: string): boolean {
  const nonEmptyLines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (nonEmptyLines.length < 2) return false;
  const pipeLines = nonEmptyLines.filter(
    (line) => line.includes('|') && line.split('|').length >= 3,
  );
  return pipeLines.length >= Math.max(2, Math.floor(nonEmptyLines.length * 0.7));
}

/**
 * Phân tích bảng Markdown thành ma trận ô chuẩn. Tự động bỏ qua dòng phân cách `| --- | --- |`.
 */
export function parseMarkdownTable(rawText: string): string[][] {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const matrix: string[][] = [];
  for (const line of lines) {
    // Bỏ qua dòng gạch ngang phân cách tiêu đề của Markdown
    if (/^\|?[\s:-]+(\|[\s:-]+)+\|?$/.test(line)) {
      continue;
    }
    let trimmed = line;
    if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
    if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
    const cells = trimmed.split('|').map((cell) => cell.trim());
    matrix.push(cells);
  }
  return matrix;
}

/**
 * Nhận diện chỉ số các cột nghiệp vụ dựa trên dòng tiêu đề (nếu có).
 */
interface ColumnMap {
  invoiceDateIdx: number;
  invoiceNumberIdx: number;
  partnerTaxCodeIdx: number;
  itemCodeIdx: number;
  itemNameIdx: number;
}

function detectHeaderColumns(firstRow: string[]): {
  isHeader: boolean;
  map: ColumnMap;
  detectedNames: string[];
} {
  const normalized = firstRow.map((cell) => normalizeForCompare(cell));

  const map: ColumnMap = {
    invoiceDateIdx: -1,
    invoiceNumberIdx: -1,
    partnerTaxCodeIdx: -1,
    itemCodeIdx: -1,
    itemNameIdx: -1,
  };

  let headerMatches = 0;

  normalized.forEach((cell, idx) => {
    if (
      map.invoiceDateIdx === -1 &&
      /(ngay lap|ngay hd|ngay hoa don|ngay ct|ngay chung tu|^ngay$)/.test(
        stripVietnameseTones(cell),
      )
    ) {
      map.invoiceDateIdx = idx;
      headerMatches++;
      return;
    }

    if (
      map.invoiceNumberIdx === -1 &&
      /(so hoa don|so hd|so chung tu|so ct|invoice)/.test(
        stripVietnameseTones(cell),
      )
    ) {
      map.invoiceNumberIdx = idx;
      headerMatches++;
      return;
    }

    if (
      map.partnerTaxCodeIdx === -1 &&
      /(mst|ma so thue|doi tac|nha cung cap|ncc)/.test(
        stripVietnameseTones(cell),
      )
    ) {
      map.partnerTaxCodeIdx = idx;
      headerMatches++;
      return;
    }

    if (
      map.itemCodeIdx === -1 &&
      /(ma vt|ma vat tu|ma hang|ma hh|sku|code)/.test(
        stripVietnameseTones(cell),
      )
    ) {
      map.itemCodeIdx = idx;
      headerMatches++;
      return;
    }

    if (
      map.itemNameIdx === -1 &&
      /(ten hang|hang hoa|dich vu|ten vat tu|mo ta|noi dung|san pham)/.test(
        stripVietnameseTones(cell),
      )
    ) {
      map.itemNameIdx = idx;
      headerMatches++;
    }
  });

  const isHeader = headerMatches >= 2 || (headerMatches === 1 && firstRow.length <= 2);

  return {
    isHeader,
    map,
    detectedNames: firstRow.map((c) => c.trim()).filter(Boolean),
  };
}

/**
 * Loại bỏ dấu tiếng Việt để so khớp mẫu tiêu đề và từ khóa bền vững hơn.
 */
export function stripVietnameseTones(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

/**
 * Bước 1: Đọc, quét cấu trúc bảng và kiểm tra ranh giới hóa đơn từ dữ liệu copy-paste.
 *
 * Bảo vệ ngoại lệ quan trọng (Mục 5 Siêu Prompt):
 * Nếu dữ liệu dán vào chỉ có 1 cột duy nhất (chỉ có Tên hàng hóa, không có cột Số hóa đơn/Ngày/MST),
 * hệ thống BẮT BUỘC dừng lại và thông báo yêu cầu người dùng bổ sung cột nhận diện ranh giới hóa đơn.
 */
export function parseExcelTableText(rawText: string): ParseExcelResult {
  if (!rawText || rawText.trim().length === 0) {
    return {
      ok: false,
      rows: [],
      hasHeaderRow: false,
      errorCode: 'EMPTY_INPUT',
      error: 'Vui lòng dán vùng dữ liệu bảng kê hóa đơn từ Excel hoặc bảng Markdown.',
      detectedColumns: [],
    };
  }

  const matrix = isMarkdownTableText(rawText)
    ? parseMarkdownTable(rawText)
    : parseTsvRfc4180(rawText);

  if (matrix.length === 0) {
    return {
      ok: false,
      rows: [],
      hasHeaderRow: false,
      errorCode: 'NO_DATA_ROWS',
      error: 'Không tìm thấy dòng dữ liệu nào trong vùng văn bản vừa dán.',
      detectedColumns: [],
    };
  }

  // Tìm số cột lớn nhất trên toàn bảng
  const maxCols = Math.max(...matrix.map((row) => row.length));

  // Kiểm tra trường hợp chỉ dán 1 cột duy nhất (thiếu cột định danh hóa đơn)
  if (maxCols < 2) {
    return {
      ok: false,
      rows: [],
      hasHeaderRow: false,
      errorCode: 'MISSING_INVOICE_BOUNDARY',
      error:
        'Vùng dữ liệu hiện chỉ có 1 cột (chỉ có Tên hàng hóa) và thiếu cột định danh ranh giới hóa đơn (Số hóa đơn / Ngày lập / MST). Vui lòng copy kèm ít nhất cột Số hóa đơn từ Excel để tránh gộp nhầm hóa đơn.',
      detectedColumns: matrix[0] ?? [],
    };
  }

  const headerCheck = detectHeaderColumns(matrix[0]);
  const dataMatrix = headerCheck.isHeader ? matrix.slice(1) : matrix;

  if (dataMatrix.length === 0) {
    return {
      ok: false,
      rows: [],
      hasHeaderRow: headerCheck.isHeader,
      errorCode: 'NO_DATA_ROWS',
      error: 'Bảng chỉ có dòng tiêu đề, chưa có dòng hàng hóa/dịch vụ nào bên dưới.',
      detectedColumns: headerCheck.detectedNames,
    };
  }

  // Xây dựng ánh xạ cột tự động nếu không có tiêu đề hoặc tiêu đề đặt tên lạ
  const colMap: ColumnMap = { ...headerCheck.map };

  if (!headerCheck.isHeader) {
    if (maxCols >= 5) {
      // Cấu trúc chuẩn phổ biến của kế toán: Ngày lập | Số hóa đơn | MST | Mã VT | Tên hàng hóa
      colMap.invoiceDateIdx = 0;
      colMap.invoiceNumberIdx = 1;
      colMap.partnerTaxCodeIdx = 2;
      colMap.itemCodeIdx = 3;
      colMap.itemNameIdx = 4;
    } else if (maxCols === 4) {
      // Ngày lập | Số hóa đơn | MST hoặc Mã VT | Tên hàng hóa
      colMap.invoiceDateIdx = 0;
      colMap.invoiceNumberIdx = 1;
      colMap.partnerTaxCodeIdx = 2;
      colMap.itemNameIdx = 3;
    } else if (maxCols === 3) {
      // Số hóa đơn | Mã VT hoặc Ngày | Tên hàng hóa
      const firstLooksLikeDate = /^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/.test(
        (dataMatrix[0][0] ?? '').trim(),
      );
      if (firstLooksLikeDate) {
        colMap.invoiceDateIdx = 0;
        colMap.invoiceNumberIdx = 1;
        colMap.itemNameIdx = 2;
      } else {
        colMap.invoiceNumberIdx = 0;
        colMap.itemCodeIdx = 1;
        colMap.itemNameIdx = 2;
      }
    } else {
      // 2 cột: Số hóa đơn | Tên hàng hóa, dịch vụ
      colMap.invoiceNumberIdx = 0;
      colMap.itemNameIdx = 1;
    }
  } else {
    // Nếu có dòng tiêu đề nhưng thiếu một số tên cột quen thuộc, tự suy luận an toàn
    if (colMap.itemNameIdx === -1) {
      colMap.itemNameIdx = maxCols - 1;
    }
    if (
      colMap.invoiceNumberIdx === -1 &&
      colMap.invoiceDateIdx === -1 &&
      colMap.partnerTaxCodeIdx === -1
    ) {
      return {
        ok: false,
        rows: [],
        hasHeaderRow: true,
        errorCode: 'MISSING_INVOICE_BOUNDARY',
        error:
          'Không nhận diện được cột định danh hóa đơn (Số hóa đơn, Ngày lập hoặc MST đối tác). Vui lòng kiểm tra lại dòng tiêu đề hoặc copy kèm cột Số hóa đơn.',
        detectedColumns: headerCheck.detectedNames,
      };
    }
  }

  // Chuyển đổi thành mảng RawExcelRow giữ nguyên 100% số dòng và thứ tự gốc
  const rows: RawExcelRow[] = dataMatrix.map((cells, index) => {
    const getCell = (colIdx: number): string =>
      colIdx >= 0 && colIdx < cells.length
        ? cells[colIdx].replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim()
        : '';

    return {
      rowIndex: index + 1,
      invoiceDate: getCell(colMap.invoiceDateIdx),
      invoiceNumber: getCell(colMap.invoiceNumberIdx),
      partnerTaxCode: getCell(colMap.partnerTaxCodeIdx),
      itemCode: getCell(colMap.itemCodeIdx),
      itemName: getCell(colMap.itemNameIdx),
    };
  });

  // Kiểm tra thực tế có ít nhất 1 dòng mang giá trị nhận diện hóa đơn không
  const hasAnyBoundaryValue = rows.some(
    (r) =>
      r.invoiceNumber !== '' || r.invoiceDate !== '' || r.partnerTaxCode !== '',
  );

  if (!hasAnyBoundaryValue) {
    return {
      ok: false,
      rows: [],
      hasHeaderRow: headerCheck.isHeader,
      errorCode: 'MISSING_INVOICE_BOUNDARY',
      error:
        'Toàn bộ cột định danh hóa đơn (Số hóa đơn / Ngày lập / MST) đều đang trống. Không thể xác định ranh giới từng hóa đơn — vui lòng bổ sung cột Số hóa đơn trước khi xử lý.',
      detectedColumns: headerCheck.detectedNames,
    };
  }

  return {
    ok: true,
    rows,
    hasHeaderRow: headerCheck.isHeader,
    detectedColumns: headerCheck.isHeader
      ? headerCheck.detectedNames
      : ['Ngày lập', 'Số hóa đơn', 'MST đối tác', 'Mã VT', 'Tên hàng hóa, dịch vụ'].slice(
          0,
          maxCols,
        ),
  };
}

/**
 * Kiểm tra xem 1 dòng hàng hóa có phải dòng nhiễu cần loại khỏi nội dung diễn giải không.
 * Lọc: chiết khấu thương mại, giảm giá hàng bán, ghi chú, hàng khuyến mãi không thu tiền, dòng cộng tổng.
 */
export function checkNoiseRow(itemName: string): {
  isNoise: boolean;
  reason?: string;
} {
  const clean = stripVietnameseTones(normalizeForCompare(itemName));
  if (!clean) {
    return { isNoise: true, reason: 'Dòng tên hàng trống' };
  }

  if (/\b(chiet khau|ck thuong mai|cktm|ck thanh toan)\b/.test(clean)) {
    return { isNoise: true, reason: 'Chiết khấu thương mại' };
  }

  if (/\b(giam gia|dieu chinh giam|ho tro gia|chiet giam)\b/.test(clean)) {
    return { isNoise: true, reason: 'Giảm giá / điều chỉnh giảm' };
  }

  if (
    /\b(khuyen mai|khuyen mai khong thu tien|hang tang|khong thu tien|mien phi|tang kem)\b/.test(
      clean,
    )
  ) {
    return { isNoise: true, reason: 'Hàng khuyến mãi / tặng kèm' };
  }

  if (
    /^(ghi chu|luu y|note|kem theo|theo hop dong|theo don hang|cong tien hang|tong cong|thue gtgt|vat)/.test(
      clean,
    )
  ) {
    return { isNoise: true, reason: 'Ghi chú / dòng tiêu đề phụ' };
  }

  return { isNoise: false };
}

/**
 * Bước 2: Phân nhóm hóa đơn (Logic Fill-Down ngầm + Tự gom dòng lặp khóa đã chốt).
 *
 * Quy tắc chặt chẽ:
 * - Dòng phụ có (Ngày lập, Số hóa đơn, MST) đều trống -> thuộc hóa đơn gần nhất phía trên.
 * - Trùng Ngày lập và MST nhưng KHÁC Số hóa đơn -> BẮT BUỘC tách thành 2 hóa đơn độc lập.
 * - Khi `autoGroupRepeatedInvoiceKey === true`: các dòng liền kề lặp lại đúng cùng bộ
 *   (Ngày lập + Số hóa đơn + MST) sẽ tự động gom chung vào 1 hóa đơn.
 * - Luôn đặt `firstRowIndex` là đúng dòng đầu tiên của hóa đơn, ngay cả khi dòng đó là ghi chú/nhiễu.
 */
export function groupInvoices(
  rows: RawExcelRow[],
  options: GroupingOptions = DEFAULT_GROUPING_OPTIONS,
): InvoiceGroup[] {
  const groups: InvoiceGroup[] = [];
  let currentGroup: InvoiceGroup | null = null;

  for (const row of rows) {
    const invDate = row.invoiceDate.trim();
    const invNum = row.invoiceNumber.trim();
    const taxCode = row.partnerTaxCode.trim();

    const hasExplicitId = invDate !== '' || invNum !== '' || taxCode !== '';

    let startsNewInvoice = false;

    if (!currentGroup) {
      startsNewInvoice = true;
    } else if (!hasExplicitId) {
      // Các cột định danh hóa đơn đều trống -> fill-down ngầm thuộc hóa đơn phía trên
      startsNewInvoice = false;
    } else {
      // Dòng có xuất hiện thông tin định danh hóa đơn
      const sameInvoiceNumber =
        invNum !== '' &&
        currentGroup.invoiceNumber !== '' &&
        normalizeForCompare(invNum) ===
          normalizeForCompare(currentGroup.invoiceNumber);

      const dateCompatible =
        invDate === '' ||
        currentGroup.invoiceDate === '' ||
        normalizeForCompare(invDate) ===
          normalizeForCompare(currentGroup.invoiceDate);

      const taxCompatible =
        taxCode === '' ||
        currentGroup.partnerTaxCode === '' ||
        normalizeForCompare(taxCode) ===
          normalizeForCompare(currentGroup.partnerTaxCode);

      if (
        options.autoGroupRepeatedInvoiceKey &&
        sameInvoiceNumber &&
        dateCompatible &&
        taxCompatible
      ) {
        // Trường hợp dữ liệu gốc lặp lại cùng (Ngày lập + Số hóa đơn + MST) -> tự gom chung
        startsNewInvoice = false;
      } else {
        // Bất kỳ thay đổi nào về Số hóa đơn (kể cả trùng Ngày + MST) đều tách hóa đơn mới
        startsNewInvoice = true;
      }
    }

    if (startsNewInvoice) {
      const order = groups.length + 1;
      currentGroup = {
        groupId: `inv-${order}`,
        invoiceOrder: order,
        firstRowIndex: row.rowIndex,
        rowIndices: [],
        invoiceDate: invDate,
        invoiceNumber: invNum,
        partnerTaxCode: taxCode,
        cleanItems: [],
        filteredNoiseRows: [],
        blurWarnings: [],
      };
      groups.push(currentGroup);
    }

    // Ghi nhận dòng hiện tại vào hóa đơn đang mở
    currentGroup!.rowIndices.push(row.rowIndex);

    if (row.blurWarning && row.blurWarning.trim() !== '') {
      currentGroup!.blurWarnings.push({
        rowIndex: row.rowIndex,
        message: row.blurWarning.trim(),
      });
    }

    const noise = checkNoiseRow(row.itemName);
    if (noise.isNoise) {
      currentGroup!.filteredNoiseRows.push({
        rowIndex: row.rowIndex,
        itemName: row.itemName,
        reason: noise.reason ?? 'Dòng nhiễu',
      });
    } else {
      currentGroup!.cleanItems.push(row);
    }
  }

  return groups;
}

/** Danh sách từ viết tắt chuyên ngành được giữ nguyên chữ hoa khi chuẩn hóa câu diễn giải */
const PRESERVED_ACRONYMS = new Set([
  'PVC',
  'HDPE',
  'PPR',
  'LED',
  'UPS',
  'PCCC',
  'CNTT',
  'CNC',
  'A4',
  'A3',
  'A5',
  'IT',
  'AC',
  'DC',
  'USB',
  'LAN',
  'WIFI',
  'CCTV',
]);

/**
 * Hậu kiểm văn phong tối giản tuyệt đối (Mục 6 Siêu Prompt):
 * - Loại bỏ tiền tố thừa ("Mua ", "Chi phí mua ", "Thanh toán ", ...)
 * - Không dùng dấu chấm ở cuối câu.
 * - Chỉ viết hoa chữ cái đầu tiên (giữ các từ viết tắt chuyên ngành nếu có).
 * - Khống chế độ dài gọn gàng (dưới 60 ký tự).
 */
export function sanitizeSummaryText(rawSummary: string): string {
  let text = rawSummary.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!text) return '';

  // Gỡ bỏ các tiền tố bị cấm ở đầu câu diễn giải hàng hóa
  const forbiddenPrefixRegex =
    /^(chi phí mua|thanh toán tiền mua|thanh toán tiền|thanh toán|tiền mua|nhập mua|hóa đơn mua|mua mới|mua)\s+/i;
  let prev = '';
  while (text !== prev) {
    prev = text;
    text = text.replace(forbiddenPrefixRegex, '').trim();
  }

  // Gỡ bỏ dấu câu thừa ở cuối câu (đặc biệt là dấu chấm ".")
  text = text.replace(/[.。;,:!?\s]+$/g, '').trim();

  if (!text) return '';

  // Chỉ viết hoa chữ cái đầu tiên của toàn câu, bảo toàn từ viết tắt chuyên ngành
  const words = text.split(' ').map((word, idx) => {
    const cleanWord = word.replace(/^[,()]+|[,()]+$/g, '');
    if (PRESERVED_ACRONYMS.has(cleanWord.toUpperCase())) {
      return word.toUpperCase();
    }
    const lower = word.toLowerCase();
    if (idx === 0) {
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    }
    return lower;
  });

  let result = words.join(' ').replace(/\s+,/g, ',');

  // Cắt gọn nếu vượt quá 60 ký tự mà không cắt ngang từ
  if (result.length > 60) {
    const sliced = result.slice(0, 60);
    const lastSpace = sliced.lastIndexOf(' ');
    result = (lastSpace > 25 ? sliced.slice(0, lastSpace) : sliced).replace(
      /[,\s]+$/g,
      '',
    );
  }

  return result;
}

/**
 * Danh mục chuẩn hóa tên gốc vật tư và hệ ngành hàng cho bộ máy quy tắc cục bộ.
 * Giúp ứng dụng hoạt động tức thì, chính xác trên các nhóm vật tư xây dựng,
 * thiết bị vệ sinh, kim khí, điện nước, văn phòng phẩm và dịch vụ phổ biến tại Việt Nam.
 */
interface MaterialTaxonomyRule {
  pattern: RegExp;
  coreName: string;
  domain:
    | 'sanitary'
    | 'hardware'
    | 'paint'
    | 'construction'
    | 'stationery'
    | 'electrical_plumbing'
    | 'it_office'
    | 'service';
}

const MATERIAL_TAXONOMY: MaterialTaxonomyRule[] = [
  // Nhóm dịch vụ / cước phí (ưu tiên kiểm tra trước)
  {
    pattern: /\b(cuoc van chuyen|phi van chuyen|van chuyen hang|van chuyen|giao hang)\b/,
    coreName: 'Cước vận chuyển',
    domain: 'service',
  },
  {
    pattern: /\b(thue may|thue xe|thue thiet bi|ca may|thue can cau|thue may xuc)\b/,
    coreName: 'Chi phí thuê máy',
    domain: 'service',
  },
  {
    pattern: /\b(sua chua|bao duong|bao tri)\b/,
    coreName: 'Sửa chữa thiết bị',
    domain: 'service',
  },
  {
    pattern: /\b(lap dat|thi cong|nhan cong)\b/,
    coreName: 'Chi phí lắp đặt',
    domain: 'service',
  },
  {
    pattern: /\b(boc xep|nang ha)\b/,
    coreName: 'Chi phí bốc xếp',
    domain: 'service',
  },

  // Nhóm thiết bị vệ sinh
  { pattern: /\b(bet|bon cau|ban cau)\b/, coreName: 'bệt', domain: 'sanitary' },
  { pattern: /\b(nap thuong|nap em|nap bet|nap bon cau|nap)\b/, coreName: 'nắp', domain: 'sanitary' },
  { pattern: /\b(chan chau)\b/, coreName: 'chân chậu', domain: 'sanitary' },
  { pattern: /\b(xa lavabo|xi phong|siphon|bo xa)\b/, coreName: 'xả lavabo', domain: 'sanitary' },
  { pattern: /\b(voi lavabo|voi rua|voi sen|sen tam|voi xit|voi)\b/, coreName: 'vòi lavabo', domain: 'sanitary' },
  { pattern: /\b(chau rua|chau lavabo|lavabo|chau)\b/, coreName: 'chậu', domain: 'sanitary' },
  { pattern: /\b(guong)\b/, coreName: 'gương', domain: 'sanitary' },
  { pattern: /\b(bon tam|tieu nam|tieu nu)\b/, coreName: 'thiết bị vệ sinh', domain: 'sanitary' },

  // Nhóm văn phòng phẩm (đặt trước nhóm vật tư chung để "băng keo" không bị khớp nhầm thành "keo")
  { pattern: /\b(bang keo|bang dinh)\b/, coreName: 'băng keo', domain: 'stationery' },
  { pattern: /\b(giay a4|giay a3|giay in|giay photo)\b/, coreName: 'giấy in', domain: 'stationery' },
  { pattern: /\b(but bi|but long|but da|but chi|but)\b/, coreName: 'bút', domain: 'stationery' },
  { pattern: /\b(kep buom|ghim bam|kim bam|bam kim)\b/, coreName: 'kẹp ghim', domain: 'stationery' },
  { pattern: /\b(bia cong|bia la|file ho so|so tay|tap)\b/, coreName: 'bìa hồ sơ', domain: 'stationery' },
  { pattern: /\b(muc in|hop muc|toner)\b/, coreName: 'mực in', domain: 'stationery' },

  // Nhóm vật tư phụ, kim khí, sơn (đặt trước vật liệu thô để "vít bắn tôn" không bị khớp nhầm thành "tôn", "que hàn sắt" không khớp thành "thép")
  { pattern: /\b(vit ban ton|oc vit|bu long|tac ke|dinh vit|vit)\b/, coreName: 'vít', domain: 'hardware' },
  { pattern: /\b(que han|day han)\b/, coreName: 'que hàn', domain: 'hardware' },
  { pattern: /\b(da cat|luoi cat)\b/, coreName: 'đá cắt', domain: 'hardware' },
  { pattern: /\b(da mai)\b/, coreName: 'đá mài', domain: 'hardware' },
  { pattern: /\b(son mau|son lot|son phu|son dau|son chong ri|son nuoc|son)\b/, coreName: 'sơn', domain: 'paint' },
  { pattern: /\b(keo dan|keo silicon|silicone|keo bot|keo)\b/, coreName: 'keo', domain: 'hardware' },
  { pattern: /\b(mui khoan|luoi cua|ban le|o khoa|ban chai|giay nham|bang tan)\b/, coreName: 'phụ kiện kim khí', domain: 'hardware' },

  // Nhóm vật liệu xây dựng thô
  { pattern: /\b(xi mang)\b/, coreName: 'xi măng', domain: 'construction' },
  { pattern: /\b(thep|sat thep|sat cay|sat cuon|thep hinh|thep hop)\b/, coreName: 'thép', domain: 'construction' },
  { pattern: /\b(cat xay|cat san lap|cat be tong|cat)\b/, coreName: 'cát', domain: 'construction' },
  { pattern: /\b(gach op|gach lat|gach ong|gach the|gach)\b/, coreName: 'gạch', domain: 'construction' },
  { pattern: /\b(be tong tuoi|be tong)\b/, coreName: 'bê tông', domain: 'construction' },
  { pattern: /\b(ton lop|ton lanh|ton mau|ton)\b/, coreName: 'tôn', domain: 'construction' },
  { pattern: /\b(da 1x2|da 4x6|da mi|da hoc|da xay dung)\b/, coreName: 'đá xây dựng', domain: 'construction' },

  // Nhóm điện nước
  { pattern: /\b(day dien|cap dien)\b/, coreName: 'dây điện', domain: 'electrical_plumbing' },
  { pattern: /\b(ong pvc|ong ppr|ong hdpe|ong nuoc|ong nhua)\b/, coreName: 'ống nước', domain: 'electrical_plumbing' },
  { pattern: /\b(den led|bong den|den chieu sang)\b/, coreName: 'đèn LED', domain: 'electrical_plumbing' },
  { pattern: /\b(cong tac|o cam|aptomat|cb|tu dien)\b/, coreName: 'thiết bị điện', domain: 'electrical_plumbing' },
  { pattern: /\b(van khoa|cut noi|te noi|mang song|co noi)\b/, coreName: 'phụ kiện ống nước', domain: 'electrical_plumbing' },

  // Nhóm CNTT
  { pattern: /\b(may tinh|laptop|pc|man hinh)\b/, coreName: 'máy tính', domain: 'it_office' },
  { pattern: /\b(ban phim|chuot|cap mang|router|switch|o cung)\b/, coreName: 'phụ kiện CNTT', domain: 'it_office' },
];

const DOMAIN_LABELS: Record<MaterialTaxonomyRule['domain'], string> = {
  sanitary: 'Thiết bị vệ sinh',
  hardware: 'Vật tư phụ, kim khí',
  paint: 'Vật tư phụ, kim khí',
  construction: 'Vật tư xây dựng',
  stationery: 'Văn phòng phẩm',
  electrical_plumbing: 'Vật tư điện nước',
  it_office: 'Thiết bị CNTT',
  service: 'Chi phí dịch vụ',
};

/**
 * Trích xuất tên gốc ngắn gọn và phát hiện dấu hiệu kích cỡ/quy cách khác nhau (VD: D20, D18, D14).
 */
function analyzeItemSemantics(row: RawExcelRow): {
  coreName: string;
  domain: MaterialTaxonomyRule['domain'] | 'other';
  variantToken: string | null;
} {
  const raw = row.itemName.trim();
  const asciiLower = stripVietnameseTones(normalizeForCompare(raw));

  // Tìm kích cỡ/chủng loại đặc trưng (D20, D18, Ø12, 355x3.0, phi 21, A4, 5ly...)
  const sizeMatch = asciiLower.match(
    /\b(d\d+(?:\.\d+)?|phi\s*\d+|dn\s*\d+|\d+\s*[x*]\s*\d+(?:[.,]\d+)?(?:[x*]\d+(?:[.,]\d+)?)?|a[345])\b/i,
  );

  for (const rule of MATERIAL_TAXONOMY) {
    if (rule.pattern.test(asciiLower)) {
      return {
        coreName: rule.coreName,
        domain: rule.domain,
        variantToken: sizeMatch ? sizeMatch[1].replace(/\s+/g, '') : null,
      };
    }
  }

  // Fallback: rút gọn tên hàng hóa không nằm trong từ điển (bỏ mã hiệu kỹ thuật dài ở cuối)
  const fallbackWords = raw
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b[A-Z0-9]{2,}[-/][A-Z0-9-/]+\b/g, ' ')
    .replace(/\b\d+(?:[.,*xX]\d+)+\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter((w) => w.length > 0)
    .slice(0, 3)
    .join(' ');

  return {
    coreName: fallbackWords || raw.slice(0, 25),
    domain: 'other',
    variantToken: sizeMatch ? sizeMatch[1].replace(/\s+/g, '') : null,
  };
}

/**
 * Bước 3 (Bộ máy quy tắc cục bộ): Nén nghĩa tạo câu Diễn giải chuẩn kế toán cho 1 hóa đơn.
 * Áp dụng nghiêm ngặt 4 quy tắc nén + xử lý dịch vụ + dự phòng hóa đơn chỉ có chiết khấu.
 */
export function summarizeGroupDeterministic(
  group: InvoiceGroup,
  options: GroupingOptions = DEFAULT_GROUPING_OPTIONS,
): InvoiceSummaryResult {
  // Ngoại lệ dự phòng: Hóa đơn chỉ gồm các dòng chiết khấu/giảm giá/khuyến mãi
  if (group.cleanItems.length === 0) {
    const firstNoise = group.filteredNoiseRows[0];
    if (!firstNoise) {
      return {
        groupId: group.groupId,
        summary: 'Hàng hóa, dịch vụ',
        appliedRule: 'discount_fallback',
      };
    }
    const ascii = stripVietnameseTones(normalizeForCompare(firstNoise.itemName));
    let fallback = 'Chiết khấu thương mại';
    if (ascii.includes('giam gia') || ascii.includes('dieu chinh giam')) {
      fallback = 'Điều chỉnh giảm giá';
    } else if (ascii.includes('khuyen mai') || ascii.includes('hang tang')) {
      fallback = 'Hàng khuyến mãi';
    }
    return {
      groupId: group.groupId,
      summary: sanitizeSummaryText(fallback),
      appliedRule: 'discount_fallback',
    };
  }

  const analyzed = group.cleanItems.map((item) => ({
    row: item,
    ...analyzeItemSemantics(item),
  }));

  // Kiểm tra hóa đơn thuần dịch vụ (vận chuyển, thuê máy, sửa chữa...)
  const allServices = analyzed.every((a) => a.domain === 'service');
  if (allServices) {
    const uniqueServices = Array.from(new Set(analyzed.map((a) => a.coreName)));
    return {
      groupId: group.groupId,
      summary: sanitizeSummaryText(uniqueServices.slice(0, 2).join(', ')),
      appliedRule: 'service_nature',
    };
  }

  // Gom các dòng trùng tên gốc thành các nhóm hàng riêng biệt (giữ thứ tự xuất hiện đầu tiên)
  const coreFamilyOrder: string[] = [];
  const coreFamilyMap = new Map<
    string,
    {
      coreName: string;
      domain: MaterialTaxonomyRule['domain'] | 'other';
      variants: Set<string>;
      count: number;
    }
  >();

  for (const item of analyzed) {
    const key = normalizeForCompare(item.coreName);
    let bucket = coreFamilyMap.get(key);
    if (!bucket) {
      bucket = {
        coreName: item.coreName,
        domain: item.domain,
        variants: new Set<string>(),
        count: 0,
      };
      coreFamilyMap.set(key, bucket);
      coreFamilyOrder.push(key);
    }
    bucket.count++;
    if (item.variantToken) {
      bucket.variants.add(item.variantToken);
    }
  }

  const uniqueFamilies = coreFamilyOrder.map((k) => coreFamilyMap.get(k)!);

  // QUY TẮC 1 & 2: Chỉ có đúng 1 loại hàng gốc
  if (uniqueFamilies.length === 1) {
    const single = uniqueFamilies[0];
    // Nếu có từ 2 kích cỡ/quy cách khác nhau trở lên (VD: Thép D20, D18, D14) -> Quy tắc 2
    if (single.variants.size >= 2) {
      return {
        groupId: group.groupId,
        summary: sanitizeSummaryText(`${single.coreName} các loại`),
        appliedRule: 'rule_2_variants',
      };
    }
    // Cùng 1 loại hàng, nhiều hãng/quy cách tương đồng (VD: 2 dòng Xi măng bao PCB30) -> Quy tắc 1
    return {
      groupId: group.groupId,
      summary: sanitizeSummaryText(single.coreName),
      appliedRule: 'rule_1_same_type',
    };
  }

  // QUY TẮC 3: Từ 2 đến 3 nhóm hàng khác nhau -> liệt kê tên rút gọn ngăn cách bằng dấu phẩy
  if (uniqueFamilies.length <= 3) {
    const joined = uniqueFamilies.map((f) => f.coreName).join(', ');
    return {
      groupId: group.groupId,
      summary: sanitizeSummaryText(joined),
      appliedRule: 'rule_3_list_2_3',
    };
  }

  // QUY TẮC 4: Từ 4 nhóm hàng trở lên
  if (
    options.fourGroupStrategy === 'short_list' &&
    uniqueFamilies.length === 4
  ) {
    const joined = uniqueFamilies.map((f) => f.coreName).join(', ');
    return {
      groupId: group.groupId,
      summary: sanitizeSummaryText(joined),
      appliedRule: 'rule_3_list_2_3',
    };
  }

  // Kiểm tra trường hợp kết hợp Kim khí + Sơn nếu người dùng chuyển chế độ hybrid
  const rawDomains = new Set(uniqueFamilies.map((f) => f.domain));
  if (
    options.fourGroupStrategy === 'hybrid_category' &&
    rawDomains.has('hardware') &&
    rawDomains.has('paint') &&
    rawDomains.size === 2
  ) {
    return {
      groupId: group.groupId,
      summary: sanitizeSummaryText('Vật tư kim khí, sơn'),
      appliedRule: 'rule_4_general_category',
    };
  }

  // Gom các nhóm hàng về danh mục tổng quát (loại trùng tên danh mục, tối đa 2 cụm lớn)
  const categoryOrder: string[] = [];
  for (const family of uniqueFamilies) {
    if (family.domain === 'other') continue;
    const label = DOMAIN_LABELS[family.domain];
    if (!categoryOrder.includes(label)) {
      categoryOrder.push(label);
    }
  }

  if (categoryOrder.length === 1) {
    return {
      groupId: group.groupId,
      summary: sanitizeSummaryText(categoryOrder[0]),
      appliedRule: 'rule_4_general_category',
    };
  }

  if (categoryOrder.length >= 2) {
    return {
      groupId: group.groupId,
      summary: sanitizeSummaryText(categoryOrder.slice(0, 2).join(', ')),
      appliedRule: 'rule_4_general_category',
    };
  }

  // Nếu không rơi vào từ điển ngành hàng nào -> rút gọn tối đa 3 nhóm tiêu biểu + "vật tư khác"
  return {
    groupId: group.groupId,
    summary: sanitizeSummaryText(
      `${uniqueFamilies
        .slice(0, 2)
        .map((f) => f.coreName)
        .join(', ')}, vật tư khác`,
    ),
    appliedRule: 'rule_4_general_category',
  };
}

/**
 * Bước 4: Ghép câu Diễn giải vào đúng dòng đầu tiên của từng hóa đơn,
 * đảm bảo bất biến:
 *   - normalizedRows.length === rawRows.length (khớp 100% số dòng)
 *   - Mọi dòng phụ có summary === "" (rỗng tuyệt đối, không dấu "-", không "N/A")
 */
export function buildNormalizedRows(
  rawRows: RawExcelRow[],
  groups: InvoiceGroup[],
  summariesByGroupId: Record<string, InvoiceSummaryResult>,
): NormalizedRow[] {
  // Tạo bảng tra nhanh rowIndex -> metadata nhóm hóa đơn
  const rowMeta = new Map<
    number,
    {
      group: InvoiceGroup;
      isFirst: boolean;
      noiseReason?: string;
    }
  >();

  for (const group of groups) {
    const noiseMap = new Map(
      group.filteredNoiseRows.map((n) => [n.rowIndex, n.reason]),
    );
    for (const rIdx of group.rowIndices) {
      rowMeta.set(rIdx, {
        group,
        isFirst: rIdx === group.firstRowIndex,
        noiseReason: noiseMap.get(rIdx),
      });
    }
  }

  return rawRows.map((row) => {
    const meta = rowMeta.get(row.rowIndex);
    if (!meta) {
      return {
        ...row,
        groupId: 'inv-0',
        invoiceOrder: 0,
        isInvoiceFirstRow: false,
        isNoiseRow: false,
        summary: '',
      };
    }

    const summaryRecord = summariesByGroupId[meta.group.groupId];
    const cleanSummary =
      meta.isFirst && summaryRecord
        ? sanitizeSummaryText(summaryRecord.summary)
        : '';

    return {
      ...row,
      groupId: meta.group.groupId,
      invoiceOrder: meta.group.invoiceOrder,
      isInvoiceFirstRow: meta.isFirst,
      isNoiseRow: Boolean(meta.noiseReason),
      noiseReason: meta.noiseReason,
      // QUY TẮC BẤT BIẾN: Toàn bộ dòng phụ của hóa đơn phải để chuỗi rỗng "" tuyệt đối
      summary: meta.isFirst ? cleanSummary : '',
      appliedRule: meta.isFirst ? summaryRecord?.appliedRule : undefined,
    };
  });
}

/**
 * Chạy toàn bộ quy trình 4 bước bằng bộ máy quy tắc xác định cục bộ.
 */
export function runDeterministicPipeline(
  rawRows: RawExcelRow[],
  options: GroupingOptions = DEFAULT_GROUPING_OPTIONS,
): {
  groups: InvoiceGroup[];
  summariesByGroupId: Record<string, InvoiceSummaryResult>;
  normalizedRows: NormalizedRow[];
} {
  const groups = groupInvoices(rawRows, options);
  const summariesByGroupId: Record<string, InvoiceSummaryResult> = {};
  for (const group of groups) {
    summariesByGroupId[group.groupId] = summarizeGroupDeterministic(
      group,
      options,
    );
  }
  const normalizedRows = buildNormalizedRows(
    rawRows,
    groups,
    summariesByGroupId,
  );
  return { groups, summariesByGroupId, normalizedRows };
}

/**
 * Xuất chuỗi thuần cột Diễn giải (TSV / plain text) để dán trực tiếp sang Excel.
 * Bảo toàn 100% số dòng, kể cả các dòng trống ở giữa và các dòng trống liên tiếp ở cuối bảng.
 */
export function exportPureSummaryColumnTsv(
  normalizedRows: NormalizedRow[],
): string {
  return normalizedRows
    .map((row) => (row.isInvoiceFirstRow ? row.summary : ''))
    .join('\r\n');
}

/**
 * Xuất HTML Table 1 cột phục vụ ClipboardItem ('text/html') cho Microsoft Excel / Google Sheets.
 * Excel khi nhận dữ liệu clipboard dạng HTML table sẽ giữ chính xác 100% số dòng trống cuối bảng
 * mà không bao giờ bị nuốt dòng trống.
 */
export function exportPureSummaryColumnHtml(
  normalizedRows: NormalizedRow[],
): string {
  const escapeHtml = (str: string) =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const trs = normalizedRows
    .map((row) => {
      const val = row.isInvoiceFirstRow ? escapeHtml(row.summary) : '';
      return `<tr><td>${val}</td></tr>`;
    })
    .join('');

  return `<table><tbody>${trs}</tbody></table>`;
}

/**
 * Xuất 01 bảng Markdown hoàn chỉnh + ghi chú kiểm tra chữ mờ (nếu có) + 01 khối thuần cột Diễn giải
 * đúng 100% quy cách Mục 3 trong Siêu Prompt.
 */
export function exportMarkdownReport(normalizedRows: NormalizedRow[]): string {
  const escapePipe = (val: string) => val.replace(/\|/g, '\\|');

  const lines: string[] = [
    '| STT dòng | Số hóa đơn | Tên hàng hóa, dịch vụ | Diễn giải |',
    '| ---: | --- | --- | --- |',
  ];

  for (const row of normalizedRows) {
    const invDisplay = row.isInvoiceFirstRow
      ? escapePipe(row.invoiceNumber)
      : escapePipe(row.invoiceNumber);
    const summaryCell = row.isInvoiceFirstRow ? escapePipe(row.summary) : '';
    lines.push(
      `| ${row.rowIndex} | ${invDisplay} | ${escapePipe(row.itemName)} | ${summaryCell} |`,
    );
  }

  // Thu thập cảnh báo chữ mờ (nếu có từ OCR ảnh)
  const blurNotes = normalizedRows
    .filter((r) => r.blurWarning && r.blurWarning.trim() !== '')
    .map(
      (r) => `- [Cần kiểm tra lại: ${r.blurWarning} tại dòng ${r.rowIndex}]`,
    );

  if (blurNotes.length > 0) {
    lines.push('', '### Lưu ý kiểm tra lại dữ liệu mờ', ...blurNotes);
  }

  // Khối thuần cột Diễn giải giữ nguyên từng dòng trống tương ứng
  lines.push(
    '',
    '### Khối thuần cột Diễn giải (Copy dán trực tiếp sang Excel)',
    '```text',
    ...normalizedRows.map((row) => (row.isInvoiceFirstRow ? row.summary : '')),
    '```',
  );

  return lines.join('\n');
}

/**
 * Nhãn tiếng Việt dễ hiểu cho từng quy tắc đã áp dụng.
 */
export function getAppliedRuleLabel(rule?: AppliedRuleCode): string {
  switch (rule) {
    case 'rule_1_same_type':
      return 'QT1 · Cùng 1 loại hàng';
    case 'rule_2_variants':
      return 'QT2 · Nhiều quy cách';
    case 'rule_3_list_2_3':
      return 'QT3 · Liệt kê 2–3 nhóm';
    case 'rule_4_general_category':
      return 'QT4 · Gom danh mục chung';
    case 'service_nature':
      return 'Dịch vụ / Cước phí';
    case 'discount_fallback':
      return 'Dự phòng · Chiết khấu/ĐC';
    case 'ai_refined':
      return 'Chuẩn hóa bằng AI';
    case 'manual_edit':
      return 'Chỉnh sửa thủ công';
    default:
      return '';
  }
}
