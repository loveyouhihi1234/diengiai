/**
 * Định nghĩa các kiểu dữ liệu cốt lõi cho bộ máy chuẩn hóa Diễn giải hóa đơn Excel.
 * Tách riêng file kiểu dữ liệu giúp dùng chung an toàn giữa trình duyệt (React),
 * máy chủ Express và bộ kiểm thử tự động (node:test).
 */

/**
 * Một dòng dữ liệu thô đọc được từ bảng kê Excel (copy-paste TSV/Markdown hoặc OCR ảnh).
 * Quy tắc quan trọng: Thứ tự và tổng số phần tử của mảng RawExcelRow phải được giữ nguyên 100%.
 */
export interface RawExcelRow {
  /** Số thứ tự dòng gốc (bắt đầu từ 1, không tính dòng tiêu đề) */
  rowIndex: number;
  /** Ngày lập hóa đơn (để trống "" nếu dòng phụ không ghi) */
  invoiceDate: string;
  /** Số hóa đơn (để trống "" nếu dòng phụ không ghi) */
  invoiceNumber: string;
  /** Mã số thuế đối tác (để trống "" nếu dòng phụ không ghi) */
  partnerTaxCode: string;
  /** Mã vật tư / mã hàng nếu có (ví dụ: XM03, THEP02, DA47) */
  itemCode: string;
  /** Tên hàng hóa, dịch vụ nguyên bản của dòng */
  itemName: string;
  /** Cảnh báo chữ mờ/khó đọc nếu dữ liệu trích từ ảnh chụp */
  blurWarning?: string;
}

/**
 * Mã quy tắc nén diễn giải đã áp dụng cho một hóa đơn để người dùng dễ đối chiếu minh bạch.
 */
export type AppliedRuleCode =
  | 'rule_1_same_type'        // Quy tắc 1: Cùng 1 loại hàng (nhiều hãng/quy cách tương đồng)
  | 'rule_2_variants'         // Quy tắc 2: Cùng 1 loại hàng, khác nhiều kích cỡ/chủng loại -> "[Tên] các loại"
  | 'rule_3_list_2_3'         // Quy tắc 3: Từ 2 đến 3 nhóm hàng -> liệt kê ngăn cách bằng dấu phẩy
  | 'rule_4_general_category' // Quy tắc 4: Từ 4 nhóm hàng trở lên -> gom về danh mục tổng quát
  | 'service_nature'          // Ngoại lệ: Hóa đơn dịch vụ / vận chuyển / thuê máy
  | 'discount_fallback'       // Dự phòng: Hóa đơn toàn bộ là chiết khấu / điều chỉnh giảm
  | 'ai_refined'              // Đã chuẩn hóa ngữ nghĩa bằng Gemini AI
  | 'manual_edit';            // Kế toán đã tự chỉnh sửa trực tiếp

/**
 * Nhóm các dòng hàng hóa/dịch vụ thuộc cùng 1 hóa đơn sau Bước 2 (Phân nhóm hóa đơn).
 */
export interface InvoiceGroup {
  /** Mã định danh duy nhất của nhóm hóa đơn trong bảng hiện tại (VD: "inv-1") */
  groupId: string;
  /** Thứ tự hóa đơn (bắt đầu từ 1) */
  invoiceOrder: number;
  /** Chỉ số dòng đầu tiên của hóa đơn (1-based) — đây là dòng DUY NHẤT được điền cột Diễn giải */
  firstRowIndex: number;
  /** Danh sách toàn bộ rowIndex (1-based) thuộc hóa đơn này */
  rowIndices: number[];
  /** Thông tin hóa đơn đại diện tại dòng đầu */
  invoiceDate: string;
  invoiceNumber: string;
  partnerTaxCode: string;
  /** Các dòng hàng hóa/dịch vụ chính sau khi đã lọc bỏ chiết khấu/nhiễu */
  cleanItems: RawExcelRow[];
  /** Các dòng nhiễu đã bị loại khỏi câu diễn giải (chiết khấu, giảm giá, ghi chú, KM) */
  filteredNoiseRows: Array<{
    rowIndex: number;
    itemName: string;
    reason: string;
  }>;
  /** Danh sách cảnh báo chữ mờ thuộc hóa đơn này (nếu có) */
  blurWarnings: Array<{
    rowIndex: number;
    message: string;
  }>;
}

/**
 * Một dòng hoàn chỉnh sau khi chuẩn hóa, đảm bảo khớp 1-1 với RawExcelRow.
 */
export interface NormalizedRow extends RawExcelRow {
  /** Mã nhóm hóa đơn mà dòng này thuộc về */
  groupId: string;
  /** Thứ tự nhóm hóa đơn (1-based) để tô màu nền phân tách nhẹ từng hóa đơn */
  invoiceOrder: number;
  /** Có phải dòng đầu tiên của hóa đơn không (chỉ dòng này mới có giá trị Diễn giải) */
  isInvoiceFirstRow: boolean;
  /** Có bị đánh dấu là dòng nhiễu (chiết khấu, giảm giá, ghi chú, KM) không */
  isNoiseRow: boolean;
  /** Lý do lọc nhiễu (nếu isNoiseRow === true) */
  noiseReason?: string;
  /**
   * Nội dung cột Diễn giải:
   * - Nếu isInvoiceFirstRow === true: Chứa câu diễn giải ngắn gọn chuẩn kế toán.
   * - Nếu isInvoiceFirstRow === false: BẮT BUỘC là chuỗi rỗng "" tuyệt đối.
   */
  summary: string;
  /** Quy tắc đã dùng để sinh câu diễn giải (chỉ có trên dòng đầu hóa đơn) */
  appliedRule?: AppliedRuleCode;
}

/**
 * Cấu hình xử lý hóa đơn đã được người dùng xác nhận trong bước phản biện.
 */
export interface GroupingOptions {
  /**
   * Tự động gom các dòng liền kề trùng (Ngày lập + Số hóa đơn + MST đối tác)
   * bên cạnh logic fill-down khi dòng phụ để trống.
   * Mặc định: true (theo phương án đã chốt).
   */
  autoGroupRepeatedInvoiceKey: boolean;
  /**
   * Ưu tiên gom về danh mục tổng quát cho hóa đơn từ 4 nhóm vật tư trở lên
   * (ví dụ HĐ 184 -> "Vật tư phụ, kim khí").
   * Mặc định: "general_category" (theo phương án đã chốt).
   */
  fourGroupStrategy: 'general_category' | 'hybrid_category' | 'short_list';
}

/**
 * Kết quả phân tích dữ liệu văn bản dán từ Excel (TSV hoặc Markdown).
 */
export interface ParseExcelResult {
  ok: boolean;
  rows: RawExcelRow[];
  /** Có phát hiện dòng tiêu đề hay không */
  hasHeaderRow: boolean;
  /** Thông báo lỗi dừng xử lý nếu thiếu cột định danh ranh giới hóa đơn hoặc dữ liệu rỗng */
  error?: string;
  /** Mã lỗi để giao diện hiển thị hướng dẫn khắc phục chính xác */
  errorCode?: 'EMPTY_INPUT' | 'MISSING_INVOICE_BOUNDARY' | 'NO_DATA_ROWS';
  /** Danh sách tên cột nhận diện được */
  detectedColumns: string[];
}

/**
 * Kết quả tóm tắt 1 nhóm hóa đơn trả về từ bộ máy quy tắc hoặc API Gemini.
 */
export interface InvoiceSummaryResult {
  groupId: string;
  summary: string;
  appliedRule: AppliedRuleCode;
}
