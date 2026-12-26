/**
 * Bộ kiểm thử đơn vị (Unit Tests) cho bộ máy xử lý Diễn giải hóa đơn Excel.
 * Chạy bằng: npx --yes tsx --test src/utils/invoiceEngine.test.ts
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GROUPING_OPTIONS,
  exportMarkdownReport,
  exportPureSummaryColumnTsv,
  groupInvoices,
  parseExcelTableText,
  runDeterministicPipeline,
  sanitizeSummaryText,
} from './invoiceEngine';
import {
  SAMPLE_20_ROW_DATASET,
  SAMPLE_20_ROW_TSV,
  SAMPLE_EDGE_CASE_TSV,
} from './sampleData';

test('Bộ mẫu 20 dòng từ ảnh gốc: khớp 100% số dòng, tách đúng 5 hóa đơn và áp dụng chuẩn 4 quy tắc', () => {
  const { groups, normalizedRows } = runDeterministicPipeline(
    SAMPLE_20_ROW_DATASET,
    DEFAULT_GROUPING_OPTIONS,
  );

  // KPI 1: Khớp chính xác 20 dòng gốc
  assert.equal(normalizedRows.length, 20);
  // Tách đúng 5 hóa đơn (HĐ 68 và 69 trùng Ngày 03/10/2026 + MST 3190 nhưng khác Số HĐ -> bắt buộc tách)
  assert.equal(groups.length, 5);

  // Kiểm tra chính xác câu Diễn giải tại 5 dòng đầu hóa đơn
  assert.equal(normalizedRows[0].summary, 'Xi măng'); // Dòng 1 - HĐ 68 (QT1)
  assert.equal(normalizedRows[2].summary, 'Thép các loại'); // Dòng 3 - HĐ 69 (QT2)
  assert.equal(normalizedRows[5].summary, 'Bệt, nắp'); // Dòng 6 - HĐ 379 (QT3)
  assert.equal(normalizedRows[7].summary, 'Thiết bị vệ sinh'); // Dòng 8 - HĐ 395 (QT4)
  assert.equal(normalizedRows[13].summary, 'Vật tư phụ, kim khí'); // Dòng 14 - HĐ 184 (QT4 đã chốt)

  // Kiểm tra tuyệt đối: toàn bộ 15 dòng phụ phải là chuỗi rỗng "" hoàn toàn
  const firstRowIndices = new Set([1, 3, 6, 8, 14]);
  for (const row of normalizedRows) {
    if (!firstRowIndices.has(row.rowIndex)) {
      assert.equal(
        row.summary,
        '',
        `Dòng phụ ${row.rowIndex} bắt buộc phải để trống hoàn toàn`,
      );
      assert.equal(row.isInvoiceFirstRow, false);
    } else {
      assert.equal(row.isInvoiceFirstRow, true);
    }
  }
});

test('Xuất cột Diễn giải thuần TSV bảo toàn 100% dòng trống kể cả 6 dòng trống cuối bảng', () => {
  const { normalizedRows } = runDeterministicPipeline(SAMPLE_20_ROW_DATASET);
  const pureTsv = exportPureSummaryColumnTsv(normalizedRows);
  const lines = pureTsv.split('\r\n');

  // Phải có đúng 20 dòng khi tách theo CRLF
  assert.equal(lines.length, 20);
  assert.equal(lines[0], 'Xi măng');
  assert.equal(lines[1], '');
  assert.equal(lines[13], 'Vật tư phụ, kim khí');
  // 6 dòng trống cuối bảng (dòng 15..20 -> index 14..19) không bị cắt mất
  for (let i = 14; i < 20; i++) {
    assert.equal(lines[i], '');
  }
});

test('Parser RFC-4180 đọc chuẩn TSV có ô xuống dòng nội bộ (Alt+Enter) và tự gom dòng lặp Số hóa đơn', () => {
  const parsed = parseExcelTableText(SAMPLE_EDGE_CASE_TSV);
  assert.equal(parsed.ok, true);
  // 10 dòng dữ liệu thực (ô "Xi măng bao PCB40\nHạ Long đa dụng" không bị tách thành 2 dòng!)
  assert.equal(parsed.rows.length, 10);

  const { groups, normalizedRows } = runDeterministicPipeline(parsed.rows, {
    autoGroupRepeatedInvoiceKey: true,
    fourGroupStrategy: 'general_category',
  });

  // 3 hóa đơn: HĐ 501 (6 dòng lặp Số HĐ), HĐ 502 (3 dòng, dòng 1 là ghi chú), HĐ 503 (dịch vụ)
  assert.equal(groups.length, 3);
  assert.equal(normalizedRows.length, 10);

  // HĐ 501: 5 nhóm VPP + 1 dòng Chiết khấu thương mại bị lọc nhiễu -> "Văn phòng phẩm"
  assert.equal(normalizedRows[0].summary, 'Văn phòng phẩm');
  assert.equal(normalizedRows[5].isNoiseRow, true);
  assert.equal(normalizedRows[5].summary, '');

  // HĐ 502: Dòng đầu (dòng 7) là "Ghi chú: ...", hàng thật nằm ở dòng 8 -> Diễn giải vẫn đặt ở dòng 7!
  assert.equal(normalizedRows[6].isInvoiceFirstRow, true);
  assert.equal(normalizedRows[6].summary, 'Xi măng');
  assert.equal(normalizedRows[7].summary, '');
  assert.equal(normalizedRows[8].isNoiseRow, true); // Hàng khuyến mãi không thu tiền

  // HĐ 503: Giữ đúng bản chất dịch vụ vận chuyển
  assert.equal(normalizedRows[9].summary, 'Cước vận chuyển');
});

test('Chặn xử lý và cảnh báo rõ nếu người dùng chỉ dán 1 cột Tên hàng hóa thiếu ranh giới hóa đơn', () => {
  const singleColumnOnly = [
    'Tên hàng hóa, dịch vụ',
    'Xi măng bao PCB30',
    'Thép D20',
  ].join('\n');

  const parsed = parseExcelTableText(singleColumnOnly);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.errorCode, 'MISSING_INVOICE_BOUNDARY');
});

test('Parser đọc chuẩn bảng Markdown và bảng TSV 20 dòng', () => {
  const parsedTsv = parseExcelTableText(SAMPLE_20_ROW_TSV);
  assert.equal(parsedTsv.ok, true);
  assert.equal(parsedTsv.rows.length, 20);

  const { normalizedRows } = runDeterministicPipeline(parsedTsv.rows);
  const md = exportMarkdownReport(normalizedRows);
  assert.match(md, /\| 1 \| 68 \| Xi măng bao PCB30 Thịnh Thành đa dụng \| Xi măng \|/);
  assert.match(md, /\| 14 \| 184 \| Que hàn sắt KT421 D2\.5 \| Vật tư phụ, kim khí \|/);
  assert.match(md, /\| 20 \|  \| Vít bắn tôn \|  \|/);
});

test('Hậu kiểm văn phong tối giản loại bỏ tiền tố Mua/Thanh toán và dấu chấm cuối câu', () => {
  assert.equal(sanitizeSummaryText('Mua xi măng bao.'), 'Xi măng bao');
  assert.equal(sanitizeSummaryText('Chi phí mua Vật tư phụ, kim khí.'), 'Vật tư phụ, kim khí');
  assert.equal(sanitizeSummaryText('Thanh toán cước vận chuyển.'), 'Cước vận chuyển');
  assert.equal(sanitizeSummaryText('Đèn LED và giấy A4.'), 'Đèn LED và giấy A4');
});

test('Ngoại lệ dự phòng: Hóa đơn chỉ gồm dòng chiết khấu thương mại không bị để trống Diễn giải', () => {
  const discountOnlyRows = [
    {
      rowIndex: 1,
      invoiceDate: '25/10/2026',
      invoiceNumber: '999',
      partnerTaxCode: '0101234567',
      itemCode: 'CK',
      itemName: 'Chiết khấu thương mại quý 3',
    },
  ];
  const groups = groupInvoices(discountOnlyRows);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].cleanItems.length, 0);

  const { normalizedRows } = runDeterministicPipeline(discountOnlyRows);
  assert.equal(normalizedRows[0].summary, 'Chiết khấu thương mại');
});
