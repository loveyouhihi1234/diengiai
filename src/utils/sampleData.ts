/**
 * Dữ liệu mẫu thực tế trích xuất chính xác 100% từ bảng kê Excel 20 dòng (5 hóa đơn)
 * trong ảnh chụp màn hình đính kèm của người dùng (/assets/aistudio/image_03fe37b2.png),
 * cùng bộ dữ liệu kiểm thử ngoại lệ (lặp Số hóa đơn, ô xuống dòng Alt+Enter, chiết khấu thương mại).
 */

import type { RawExcelRow } from './invoiceTypes';

/** Đường dẫn ảnh chụp bảng Excel mẫu do người dùng đính kèm */
export const SAMPLE_IMAGE_URL = '/assets/aistudio/image_03fe37b2.png';

/** 20 dòng dữ liệu chuẩn xác 1-1 từ ảnh bảng kê Excel của người dùng */
export const SAMPLE_20_ROW_DATASET: RawExcelRow[] = [
  {
    rowIndex: 1,
    invoiceDate: '03/10/2026',
    invoiceNumber: '68',
    partnerTaxCode: '3190',
    itemCode: 'XM03',
    itemName: 'Xi măng bao PCB30 Thịnh Thành đa dụng',
  },
  {
    rowIndex: 2,
    invoiceDate: '',
    invoiceNumber: '',
    partnerTaxCode: '',
    itemCode: 'XM03',
    itemName: 'Xi măng bao PCB 30 Thịnh Vượng',
  },
  {
    rowIndex: 3,
    invoiceDate: '03/10/2026',
    invoiceNumber: '69',
    partnerTaxCode: '3190',
    itemCode: 'THEP02',
    itemName: 'Thép D20',
  },
  {
    rowIndex: 4,
    invoiceDate: '',
    invoiceNumber: '',
    partnerTaxCode: '',
    itemCode: 'THEP02',
    itemName: 'Thép D18',
  },
  {
    rowIndex: 5,
    invoiceDate: '',
    invoiceNumber: '',
    partnerTaxCode: '',
    itemCode: 'THEP02',
    itemName: 'Thép D14',
  },
  {
    rowIndex: 6,
    invoiceDate: '07/10/2026',
    invoiceNumber: '379',
    partnerTaxCode: '6718',
    itemCode: 'BET10',
    itemName: 'Bệt 2 khối C108VA/BW1',
  },
  {
    rowIndex: 7,
    invoiceDate: '',
    invoiceNumber: '',
    partnerTaxCode: '',
    itemCode: 'NAP02',
    itemName: 'Nắp thường CF-37AKV/BW1',
  },
  {
    rowIndex: 8,
    invoiceDate: '16/10/2026',
    invoiceNumber: '395',
    partnerTaxCode: '6718',
    itemCode: 'BET18',
    itemName: 'Bệt V819 trắng (NN Titan, PK R24, N687) + Xịt VG826',
  },
  {
    rowIndex: 9,
    invoiceDate: '',
    invoiceNumber: '',
    partnerTaxCode: '',
    itemCode: 'CHAU09',
    itemName: 'Chậu VTL3 trắng',
  },
  {
    rowIndex: 10,
    invoiceDate: '',
    invoiceNumber: '',
    partnerTaxCode: '',
    itemCode: 'CC07',
    itemName: 'Chân chậu VI5 trắng',
  },
  {
    rowIndex: 11,
    invoiceDate: '',
    invoiceNumber: '',
    partnerTaxCode: '',
    itemCode: 'WF04',
    itemName: 'WF053 DN Xả Lavabo ( xi phông )',
  },
  {
    rowIndex: 12,
    invoiceDate: '',
    invoiceNumber: '',
    partnerTaxCode: '',
    itemCode: 'WF01',
    itemName: 'WF 001C (NL) vòi lavabo nóng lạnh 1 lỗ',
  },
  {
    rowIndex: 13,
    invoiceDate: '',
    invoiceNumber: '',
    partnerTaxCode: '',
    itemCode: 'GU02',
    itemName: 'Gương 5 ly mạ bạc 2 lớp K1 CLG5070',
  },
  {
    rowIndex: 14,
    invoiceDate: '21/10/2026',
    invoiceNumber: '184',
    partnerTaxCode: '6648',
    itemCode: 'QH',
    itemName: 'Que hàn sắt KT421 D2.5',
  },
  {
    rowIndex: 15,
    invoiceDate: '',
    invoiceNumber: '',
    partnerTaxCode: '',
    itemCode: 'QH',
    itemName: 'Que hàn KT 421-2.5',
  },
  {
    rowIndex: 16,
    invoiceDate: '',
    invoiceNumber: '',
    partnerTaxCode: '',
    itemCode: 'SON19',
    itemName: 'Sơn màu',
  },
  {
    rowIndex: 17,
    invoiceDate: '',
    invoiceNumber: '',
    partnerTaxCode: '',
    itemCode: 'DA47',
    itemName: 'Đá cắt kích thước 355*2,8*25.4',
  },
  {
    rowIndex: 18,
    invoiceDate: '',
    invoiceNumber: '',
    partnerTaxCode: '',
    itemCode: 'DA47',
    itemName: 'Đá Cắt Đỏ Seri S Fushin 355 (5 v/v - 30 v/h)',
  },
  {
    rowIndex: 19,
    invoiceDate: '',
    invoiceNumber: '',
    partnerTaxCode: '',
    itemCode: 'DA47',
    itemName: 'Đá cắt 355 x 3.0 x 25.4',
  },
  {
    rowIndex: 20,
    invoiceDate: '',
    invoiceNumber: '',
    partnerTaxCode: '',
    itemCode: 'VIT',
    itemName: 'Vít bắn tôn',
  },
];

/** Dạng văn bản TSV chuẩn Excel tương ứng của bộ mẫu 20 dòng */
export const SAMPLE_20_ROW_TSV = [
  'Ngày lập\tSố hóa đơn\tMST đối tác\tMA VT\tTên hàng hóa, dịch vụ',
  ...SAMPLE_20_ROW_DATASET.map(
    (r) =>
      `${r.invoiceDate}\t${r.invoiceNumber}\t${r.partnerTaxCode}\t${r.itemCode}\t${r.itemName}`,
  ),
].join('\n');

/**
 * Bộ mẫu kiểm thử các tình huống ngoại lệ khó trong kế toán thực tế:
 * - Lặp lại (Ngày lập + Số hóa đơn + MST) ở các dòng phụ
 * - Dòng chiết khấu thương mại & hàng khuyến mãi không thu tiền cần lọc nhiễu
 * - Dòng đầu hóa đơn là ghi chú tiêu đề phụ
 * - Hóa đơn dịch vụ cước vận chuyển
 * - Ô Excel có xuống dòng bên trong (Alt+Enter bọc trong ngoặc kép)
 */
export const SAMPLE_EDGE_CASE_TSV = [
  'Ngày lập\tSố hóa đơn\tMST đối tác\tMA VT\tTên hàng hóa, dịch vụ',
  '22/10/2026\t501\t0102938475\tVPP01\tGiấy A4 Double A 80gsm',
  '22/10/2026\t501\t0102938475\tVPP02\tBút bi Thiên Long TL-027',
  '22/10/2026\t501\t0102938475\tVPP03\tKẹp bướm 32mm hộp 12 cái',
  '22/10/2026\t501\t0102938475\tVPP04\tBìa còng 7cm A4',
  '22/10/2026\t501\t0102938475\tVPP05\tBăng keo trong 48mm',
  '22/10/2026\t501\t0102938475\tCK\tChiết khấu thương mại 5%',
  '23/10/2026\t502\t0102938475\tGC\tGhi chú: Giao hàng công trình A',
  '\t\t\tXM01\t"Xi măng bao PCB40\nHạ Long đa dụng"',
  '\t\t\tKM\tHàng khuyến mãi không thu tiền',
  '24/10/2026\t503\t0309988776\tDV01\tCước vận chuyển vật tư tuyến Hà Nội - Hải Phòng',
].join('\n');
