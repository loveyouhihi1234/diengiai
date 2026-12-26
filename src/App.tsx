/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Ứng dụng Chính: Trợ Lý Tổng Hợp & Chuẩn Hóa Diễn Giải Hóa Đơn Excel.
 *
 * Luồng hoạt động hoàn chỉnh:
 * 1. Khởi tạo sẵn bảng kê mẫu 20 dòng (5 hóa đơn: 68, 69, 379, 395, 184) từ ảnh gốc đính kèm
 *    để kế toán kiểm chứng ngay độ chính xác khi mở trang.
 * 2. Hỗ trợ tải/dán ảnh chụp Excel (gọi POST /api/analyze-image dùng Gemini Vision gemini-helium)
 *    và dán bảng TSV/Markdown từ Excel (gọi POST /api/summarize hoặc chuẩn hóa quy tắc tức thì).
 * 3. Tự động lưu cấu hình nghiệp vụ và phiên làm việc gần nhất vào localStorage.
 * 4. Đồng bộ tức thì mọi chỉnh sửa câu Diễn giải sang cả 3 góc nhìn:
 *    Bảng đối chiếu 1-1, Khối thuần cột Diễn giải (1 chạm copy sang Excel), và Bảng Markdown.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  PanelLeft,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { InputSidebar, type InputMode } from './components/InputSidebar';
import { ResultLedgerTable } from './components/ResultLedgerTable';
import { PureColumnView } from './components/PureColumnView';
import { MarkdownExportView } from './components/MarkdownExportView';
import { RulesReferenceView } from './components/RulesReferenceView';
import { ImagePreviewModal } from './components/ImagePreviewModal';
import {
  DEFAULT_GROUPING_OPTIONS,
  buildNormalizedRows,
  groupInvoices,
  parseExcelTableText,
  runDeterministicPipeline,
  sanitizeSummaryText,
  summarizeGroupDeterministic,
} from './utils/invoiceEngine';
import {
  SAMPLE_20_ROW_DATASET,
  SAMPLE_20_ROW_TSV,
  SAMPLE_IMAGE_URL,
} from './utils/sampleData';
import { copyPureSummaryForExcel, downloadExcelCsv } from './utils/clipboard';
import type {
  GroupingOptions,
  InvoiceSummaryResult,
  RawExcelRow,
} from './utils/invoiceTypes';

type ActiveTab = 'ledger' | 'pure' | 'markdown' | 'rules';
type RowFilter = 'all' | 'first_only' | 'noise_only' | 'blur_only';

const STORAGE_KEY_OPTIONS = 'excel_invoice_options_v1';
const STORAGE_KEY_SESSION = 'excel_invoice_session_v1';

interface StoredSession {
  rawRows: RawExcelRow[];
  summariesByGroupId: Record<string, InvoiceSummaryResult>;
  sourceLabel: string;
  isUsingSampleImage: boolean;
}

/** Đọc cấu hình nghiệp vụ từ localStorage an toàn */
function loadSavedOptions(): GroupingOptions {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_OPTIONS);
    if (!raw) return DEFAULT_GROUPING_OPTIONS;
    const parsed = JSON.parse(raw) as Partial<GroupingOptions>;
    return {
      autoGroupRepeatedInvoiceKey:
        typeof parsed.autoGroupRepeatedInvoiceKey === 'boolean'
          ? parsed.autoGroupRepeatedInvoiceKey
          : DEFAULT_GROUPING_OPTIONS.autoGroupRepeatedInvoiceKey,
      fourGroupStrategy:
        parsed.fourGroupStrategy === 'general_category' ||
        parsed.fourGroupStrategy === 'hybrid_category' ||
        parsed.fourGroupStrategy === 'short_list'
          ? parsed.fourGroupStrategy
          : DEFAULT_GROUPING_OPTIONS.fourGroupStrategy,
    };
  } catch {
    return DEFAULT_GROUPING_OPTIONS;
  }
}

/** Đọc phiên làm việc gần nhất từ localStorage (nếu chưa có thì nạp mẫu 20 dòng gốc) */
function loadInitialSession(options: GroupingOptions): StoredSession {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SESSION);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredSession>;
      if (Array.isArray(parsed.rawRows) && parsed.summariesByGroupId) {
        return {
          rawRows: parsed.rawRows,
          summariesByGroupId: parsed.summariesByGroupId,
          sourceLabel: parsed.sourceLabel || 'Dữ liệu đã lưu',
          isUsingSampleImage: Boolean(parsed.isUsingSampleImage),
        };
      }
    }
  } catch {
    // Bỏ qua nếu dữ liệu lưu cũ không hợp lệ
  }

  const initial = runDeterministicPipeline(SAMPLE_20_ROW_DATASET, options);
  return {
    rawRows: SAMPLE_20_ROW_DATASET,
    summariesByGroupId: initial.summariesByGroupId,
    sourceLabel: 'Ảnh bảng Excel mẫu (20 dòng · 5 hóa đơn)',
    isUsingSampleImage: true,
  };
}

/** Chuyển đối tượng Blob/File ảnh sang chuỗi base64 thuần để gửi lên máy chủ */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Không thể đọc dữ liệu ảnh.'));
      }
    };
    reader.onerror = () => reject(new Error('Lỗi đọc file ảnh từ thiết bị.'));
    reader.readAsDataURL(blob);
  });
}

export default function App() {
  const [options, setOptions] = useState<GroupingOptions>(() =>
    loadSavedOptions(),
  );

  const initialSession = useMemo(() => loadInitialSession(options), []);

  const [rawRows, setRawRows] = useState<RawExcelRow[]>(initialSession.rawRows);
  const [summariesByGroupId, setSummariesByGroupId] = useState<
    Record<string, InvoiceSummaryResult>
  >(initialSession.summariesByGroupId);
  const [sourceLabel, setSourceLabel] = useState<string>(
    initialSession.sourceLabel,
  );
  const [isUsingSampleImage, setIsUsingSampleImage] = useState<boolean>(
    initialSession.isUsingSampleImage,
  );

  // Trạng thái nhập liệu bên trái
  const [inputMode, setInputMode] = useState<InputMode>('image');
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(
    SAMPLE_IMAGE_URL,
  );
  const [imageFileName, setImageFileName] = useState<string>(
    'bang-ke-hoa-don-mau-20-dong.png',
  );
  const [uploadedImageDataUrl, setUploadedImageDataUrl] = useState<
    string | null
  >(null);
  const [uploadedImageMime, setUploadedImageMime] =
    useState<string>('image/png');
  const [pastedText, setPastedText] = useState<string>(SAMPLE_20_ROW_TSV);

  // Trạng thái giao diện chính
  const [activeTab, setActiveTab] = useState<ActiveTab>('ledger');
  const [rowFilter, setRowFilter] = useState<RowFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [loadingLabel, setLoadingLabel] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedExcel, setCopiedExcel] = useState<boolean>(false);
  const [isImageModalOpen, setIsImageModalOpen] = useState<boolean>(false);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState<boolean>(false);

  // Lưu cấu hình nghiệp vụ xuống localStorage mỗi khi thay đổi
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_OPTIONS, JSON.stringify(options));
    } catch {
      // Bỏ qua lỗi quota trình duyệt
    }
  }, [options]);

  // Lưu phiên dữ liệu hiện tại xuống localStorage để không mất dữ liệu khi tải lại trang
  useEffect(() => {
    try {
      const payload: StoredSession = {
        rawRows,
        summariesByGroupId,
        sourceLabel,
        isUsingSampleImage,
      };
      localStorage.setItem(STORAGE_KEY_SESSION, JSON.stringify(payload));
    } catch {
      // Bỏ qua lỗi quota trình duyệt
    }
  }, [rawRows, summariesByGroupId, sourceLabel, isUsingSampleImage]);

  // Phân nhóm hóa đơn xác định từ rawRows + options hiện hành
  const groups = useMemo(
    () => groupInvoices(rawRows, options),
    [rawRows, options],
  );

  // Dựng bảng đầu ra 1-1 bảo toàn 100% số dòng gốc
  const normalizedRows = useMemo(() => {
    const resolvedSummaries: Record<string, InvoiceSummaryResult> = {};
    for (const group of groups) {
      resolvedSummaries[group.groupId] =
        summariesByGroupId[group.groupId] ??
        summarizeGroupDeterministic(group, options);
    }
    return buildNormalizedRows(rawRows, groups, resolvedSummaries);
  }, [rawRows, groups, summariesByGroupId, options]);

  // Tính toán các chỉ số đối chiếu KPI thực tế
  const stats = useMemo(() => {
    const totalRows = normalizedRows.length;
    const invoiceCount = groups.length;
    const emptyRows = totalRows - invoiceCount;
    const noiseCount = normalizedRows.filter((r) => r.isNoiseRow).length;
    const blurCount = normalizedRows.filter(
      (r) => r.blurWarning && r.blurWarning.trim() !== '',
    ).length;
    return {
      totalRows,
      rawCount: rawRows.length,
      isExactRowMatch: totalRows === rawRows.length,
      invoiceCount,
      emptyRows,
      noiseCount,
      blurCount,
    };
  }, [normalizedRows, groups, rawRows]);

  // Lọc danh sách hiển thị trên bảng đối chiếu theo từ khóa và bộ lọc trạng thái
  const visibleRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return normalizedRows.filter((row) => {
      if (rowFilter === 'first_only' && !row.isInvoiceFirstRow) return false;
      if (rowFilter === 'noise_only' && !row.isNoiseRow) return false;
      if (rowFilter === 'blur_only' && !row.blurWarning) return false;

      if (!query) return true;
      return (
        row.invoiceNumber.toLowerCase().includes(query) ||
        row.partnerTaxCode.toLowerCase().includes(query) ||
        row.itemCode.toLowerCase().includes(query) ||
        row.itemName.toLowerCase().includes(query) ||
        row.summary.toLowerCase().includes(query)
      );
    });
  }, [normalizedRows, rowFilter, searchQuery]);

  // Xử lý chọn file ảnh hoặc dán ảnh chụp màn hình Excel (Ctrl+V)
  const handleSelectImageFile = useCallback(async (file: File) => {
    setErrorMessage(null);
    try {
      const dataUrl = await blobToBase64(file);
      setImagePreviewUrl(dataUrl);
      setUploadedImageDataUrl(dataUrl);
      setUploadedImageMime(file.type || 'image/png');
      setImageFileName(file.name || 'anh-chup-excel.png');
      setIsUsingSampleImage(false);
      setInputMode('image');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Không thể đọc ảnh vừa chọn.',
      );
    }
  }, []);

  // Lắng nghe thao tác Ctrl+V ảnh chụp màn hình Excel ở bất kỳ đâu trên trang
  useEffect(() => {
    const handleGlobalPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void handleSelectImageFile(file);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [handleSelectImageFile]);

  // Cập nhật cấu hình nghiệp vụ và tự động tính lại các hóa đơn chưa chỉnh tay
  const handleChangeOptions = (nextOptions: GroupingOptions) => {
    setOptions(nextOptions);
    if (rawRows.length > 0) {
      const recalculated = runDeterministicPipeline(rawRows, nextOptions);
      setSummariesByGroupId((prev) => {
        const merged: Record<string, InvoiceSummaryResult> = {};
        for (const group of recalculated.groups) {
          const existing = prev[group.groupId];
          // Giữ lại các ô kế toán đã tự sửa thủ công; tính lại các ô sinh tự động
          if (existing && existing.appliedRule === 'manual_edit') {
            merged[group.groupId] = existing;
          } else {
            merged[group.groupId] = recalculated.summariesByGroupId[group.groupId];
          }
        }
        return merged;
      });
    }
  };

  // Nạp lại bộ dữ liệu chuẩn 20 dòng từ ảnh mẫu đính kèm
  const handleLoadSample20Rows = () => {
    setErrorMessage(null);
    const result = runDeterministicPipeline(SAMPLE_20_ROW_DATASET, options);
    setRawRows(SAMPLE_20_ROW_DATASET);
    setSummariesByGroupId(result.summariesByGroupId);
    setImagePreviewUrl(SAMPLE_IMAGE_URL);
    setUploadedImageDataUrl(null);
    setUploadedImageMime('image/png');
    setImageFileName('bang-ke-hoa-don-mau-20-dong.png');
    setIsUsingSampleImage(true);
    setSourceLabel('Ảnh bảng Excel mẫu (20 dòng · 5 hóa đơn)');
    setRowFilter('all');
    setSearchQuery('');
    setActiveTab('ledger');
    setIsMobileDrawerOpen(false);
  };

  // Gọi API máy chủ (/api/analyze-image) đọc ảnh bảng Excel bằng Gemini Vision
  const handleAnalyzeImageWithAi = async () => {
    if (!imagePreviewUrl) return;
    setErrorMessage(null);
    setIsLoading(true);
    setLoadingLabel('Gemini Vision đang đọc ảnh...');
    setIsMobileDrawerOpen(false);

    try {
      let base64Payload = uploadedImageDataUrl;
      let mimeType = uploadedImageMime;

      // Nếu đang dùng ảnh mẫu đính kèm, tải ảnh cục bộ sang base64 để gửi lên Gemini Vision thật
      if (!base64Payload) {
        const imgResp = await fetch(imagePreviewUrl);
        if (!imgResp.ok) {
          throw new Error('Không thể tải ảnh mẫu để gửi sang máy chủ phân tích.');
        }
        const blob = await imgResp.blob();
        mimeType = blob.type || 'image/png';
        base64Payload = await blobToBase64(blob);
      }

      const response = await fetch('/api/analyze-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64Payload,
          mimeType,
          options,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(
          data.error || 'Không thể đọc ảnh bảng Excel từ máy chủ AI.',
        );
      }

      setRawRows(data.rawRows);
      setSummariesByGroupId(data.summariesByGroupId);
      setSourceLabel(
        `Gemini Vision · ${imageFileName} (${data.rawRows.length} dòng)`,
      );
      setRowFilter('all');
      setSearchQuery('');
      setActiveTab('ledger');
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Đã xảy ra lỗi không xác định khi đọc ảnh.',
      );
    } finally {
      setIsLoading(false);
      setLoadingLabel('');
    }
  };

  // Xử lý nhanh dữ liệu dán từ Excel bằng bộ máy quy tắc kế toán (không tốn thời gian chờ mạng)
  const handleRunQuickDeterministicText = () => {
    setErrorMessage(null);
    const parsed = parseExcelTableText(pastedText);
    if (!parsed.ok) {
      setErrorMessage(parsed.error || 'Dữ liệu dán từ Excel chưa hợp lệ.');
      return;
    }

    const result = runDeterministicPipeline(parsed.rows, options);
    setRawRows(parsed.rows);
    setSummariesByGroupId(result.summariesByGroupId);
    setSourceLabel(`Dán từ Excel · Quy tắc kế toán (${parsed.rows.length} dòng)`);
    setRowFilter('all');
    setSearchQuery('');
    setActiveTab('ledger');
    setIsMobileDrawerOpen(false);
  };

  // Xử lý dữ liệu dán từ Excel: phân tích TSV xác định + gọi Gemini (/api/summarize) nén nghĩa
  const handleAnalyzeTextWithAi = async () => {
    setErrorMessage(null);
    const parsed = parseExcelTableText(pastedText);
    if (!parsed.ok) {
      setErrorMessage(parsed.error || 'Dữ liệu dán từ Excel chưa hợp lệ.');
      return;
    }

    const detectedGroups = groupInvoices(parsed.rows, options);
    setIsLoading(true);
    setLoadingLabel(`AI đang nén ${detectedGroups.length} hóa đơn...`);
    setIsMobileDrawerOpen(false);

    try {
      const response = await fetch('/api/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          groups: detectedGroups,
          options,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(
          data.error || 'Không thể nén diễn giải qua máy chủ AI.',
        );
      }

      setRawRows(parsed.rows);
      setSummariesByGroupId(data.summariesByGroupId);
      setSourceLabel(`Dán từ Excel · Gemini AI (${parsed.rows.length} dòng)`);
      setRowFilter('all');
      setSearchQuery('');
      setActiveTab('ledger');
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Lỗi khi gọi máy chủ nén diễn giải AI.',
      );
    } finally {
      setIsLoading(false);
      setLoadingLabel('');
    }
  };

  // Chỉnh sửa trực tiếp câu Diễn giải của 1 hóa đơn trên bảng đối chiếu
  const handleUpdateSummary = (groupId: string, newSummary: string) => {
    const clean = sanitizeSummaryText(newSummary);
    setSummariesByGroupId((prev) => ({
      ...prev,
      [groupId]: {
        groupId,
        summary: clean || newSummary.trim(),
        appliedRule: 'manual_edit',
      },
    }));
  };

  // Sao chép 1 chạm cột Diễn giải chuẩn Excel (HTML 1 cột + Plain Text CRLF)
  const handleCopyForExcel = async () => {
    if (normalizedRows.length === 0) return;
    const ok = await copyPureSummaryForExcel(normalizedRows);
    if (ok) {
      setCopiedExcel(true);
      setTimeout(() => setCopiedExcel(false), 2200);
    } else {
      setErrorMessage(
        'Trình duyệt chặn ghi tự động vào clipboard. Bạn hãy mở tab "Cột Diễn giải" để bôi đen sao chép thủ công.',
      );
    }
  };

  // Xóa bảng hiện tại để chuyển sang trạng thái trống sạch
  const handleClearTable = () => {
    setRawRows([]);
    setSummariesByGroupId({});
    setSourceLabel('Chưa có dữ liệu');
    setErrorMessage(null);
    setRowFilter('all');
    setSearchQuery('');
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900">
      {/* Thanh đầu trang 1 dòng chuẩn 3 vùng (Top Bar Contract) */}
      <header className="sticky top-0 z-30 h-14 flex items-center justify-between gap-3 lg:gap-8 px-4 lg:px-6 bg-white border-b border-slate-200">
        {/* Vùng 1: Tên ứng dụng duy nhất trên 1 dòng */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1 md:flex-initial">
          <button
            type="button"
            onClick={() => setIsMobileDrawerOpen((v) => !v)}
            aria-label="Mở bảng nạp dữ liệu"
            aria-expanded={isMobileDrawerOpen}
            className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 shrink-0"
          >
            <PanelLeft className="w-5 h-5" />
          </button>
          <span className="text-sm sm:text-[15px] font-bold tracking-tight text-slate-900 whitespace-nowrap truncate">
            Diễn Giải Hóa Đơn Excel
          </span>
        </div>

        {/* Vùng 2: 4 liên kết điều hướng dạng chữ sạch (không dùng nút viên thuốc) */}
        <nav
          aria-label="Chuyển đổi góc nhìn kết quả"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {(
            [
              { id: 'ledger', label: 'Bảng đối chiếu' },
              { id: 'pure', label: 'Cột Diễn giải' },
              { id: 'markdown', label: 'Bảng Markdown' },
              { id: 'rules', label: 'Quy tắc kế toán' },
            ] as Array<{ id: ActiveTab; label: string }>
          ).map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative py-4 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-teal-800 after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-teal-700'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Vùng 3: 1 nút hành động chính duy nhất */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={handleCopyForExcel}
            disabled={normalizedRows.length === 0 || isLoading}
            className="inline-flex items-center gap-1.5 sm:gap-2 rounded-lg bg-teal-700 px-3 sm:px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
          >
            {copiedExcel ? (
              <>
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">
                  Đã sao chép {normalizedRows.length} dòng
                </span>
                <span className="sm:hidden">Đã chép ({normalizedRows.length})</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Sao chép cột Diễn giải</span>
                <span className="sm:hidden">Sao chép</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Thanh chuyển tab gọn cho màn hình nhỏ (mobile < md) */}
      <nav
        aria-label="Góc nhìn trên di động"
        className="flex md:hidden items-center gap-1 overflow-x-auto px-3 py-1.5 border-b border-slate-200 bg-slate-50"
      >
        {(
          [
            { id: 'ledger', label: 'Bảng đối chiếu' },
            { id: 'pure', label: 'Cột Diễn giải' },
            { id: 'markdown', label: 'Markdown' },
            { id: 'rules', label: 'Quy tắc' },
          ] as Array<{ id: ActiveTab; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveTab(item.id)}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              activeTab === item.id
                ? 'bg-white text-teal-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {/* Không gian làm việc 2 cột: Cột nạp dữ liệu (280px) + Vùng sổ kết quả */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Ngăn kéo nạp dữ liệu trên mobile */}
        {isMobileDrawerOpen && (
          <div
            className="fixed inset-0 z-40 lg:hidden flex"
            role="dialog"
            aria-modal="true"
            aria-label="Bảng nạp dữ liệu hóa đơn"
          >
            <div className="w-[300px] max-w-[85vw] h-full bg-white shadow-xl flex flex-col">
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
                <span className="text-xs font-semibold text-slate-900">
                  Nạp dữ liệu hóa đơn
                </span>
                <button
                  type="button"
                  onClick={() => setIsMobileDrawerOpen(false)}
                  aria-label="Đóng bảng nạp dữ liệu"
                  className="p-1 rounded text-slate-500 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0">
                <InputSidebar
                  inputMode={inputMode}
                  onChangeInputMode={setInputMode}
                  imagePreviewUrl={imagePreviewUrl}
                  imageFileName={imageFileName}
                  isUsingSampleImage={isUsingSampleImage}
                  onSelectImageFile={handleSelectImageFile}
                  onLoadSample20Rows={handleLoadSample20Rows}
                  onAnalyzeImageWithAi={handleAnalyzeImageWithAi}
                  onOpenImageModal={() => setIsImageModalOpen(true)}
                  pastedText={pastedText}
                  onChangePastedText={setPastedText}
                  onAnalyzeTextWithAi={handleAnalyzeTextWithAi}
                  onRunQuickDeterministicText={handleRunQuickDeterministicText}
                  options={options}
                  onChangeOptions={handleChangeOptions}
                  isLoading={isLoading}
                  loadingLabel={loadingLabel}
                />
              </div>
            </div>
            <button
              type="button"
              aria-label="Đóng nền tối"
              onClick={() => setIsMobileDrawerOpen(false)}
              className="flex-1 bg-slate-950/50"
            />
          </div>
        )}

        {/* Thanh bên cố định trên desktop (280px) */}
        <div className="hidden lg:block w-[280px] shrink-0">
          <div className="sticky top-14 h-[calc(100vh-3.5rem)]">
            <InputSidebar
              inputMode={inputMode}
              onChangeInputMode={setInputMode}
              imagePreviewUrl={imagePreviewUrl}
              imageFileName={imageFileName}
              isUsingSampleImage={isUsingSampleImage}
              onSelectImageFile={handleSelectImageFile}
              onLoadSample20Rows={handleLoadSample20Rows}
              onAnalyzeImageWithAi={handleAnalyzeImageWithAi}
              onOpenImageModal={() => setIsImageModalOpen(true)}
              pastedText={pastedText}
              onChangePastedText={setPastedText}
              onAnalyzeTextWithAi={handleAnalyzeTextWithAi}
              onRunQuickDeterministicText={handleRunQuickDeterministicText}
              options={options}
              onChangeOptions={handleChangeOptions}
              isLoading={isLoading}
              loadingLabel={loadingLabel}
            />
          </div>
        </div>

        {/* Vùng nội dung chính */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 space-y-5">
          {/* Thông báo lỗi hoặc dừng do thiếu cột định danh hóa đơn */}
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50/70 px-4 py-3 text-xs text-red-900"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div className="space-y-0.5 leading-relaxed">
                  <p className="font-semibold">Không thể tiếp tục xử lý</p>
                  <p>{errorMessage}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                aria-label="Đóng thông báo lỗi"
                className="p-1 rounded text-red-600 hover:bg-red-100 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Cảnh báo tổng hợp nếu ảnh OCR có ô chữ mờ cần kiểm tra */}
          {stats.blurCount > 0 && activeTab !== 'rules' && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-950"
            >
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Phát hiện <strong>{stats.blurCount} dòng</strong> có chữ mờ hoặc
                khuất trên ảnh chụp. Vui lòng rà soát lại các dòng đánh dấu cảnh
                báo trước khi dán vào sổ kế toán.
              </p>
            </div>
          )}

          {/* Nội dung theo góc nhìn đang chọn */}
          {activeTab === 'rules' ? (
            <RulesReferenceView />
          ) : normalizedRows.length === 0 && !isLoading ? (
            /* Trạng thái trống (Empty State) đầy đủ hướng dẫn và nút khôi phục nhanh */
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/50 px-6 py-16 text-center space-y-4">
              <div className="space-y-1.5 max-w-md">
                <h1 className="text-base font-semibold text-slate-900">
                  Chưa có bảng kê hóa đơn nào đang mở
                </h1>
                <p className="text-sm text-slate-600">
                  Hãy tải hoặc nhấn <span className="font-mono">Ctrl+V</span>{' '}
                  dán ảnh chụp bảng Excel, dán trực tiếp vùng ô từ Excel ở thanh
                  bên trái, hoặc nạp ngay bộ dữ liệu mẫu 20 dòng để kiểm thử.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleLoadSample20Rows}
                  className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Nạp bảng mẫu 20 dòng</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInputMode('text');
                    setIsMobileDrawerOpen(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap"
                >
                  <span>Dán dữ liệu từ Excel</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Thanh tiêu đề kết quả & chỉ số đối chiếu KPI dạng chữ sạch (không dùng pill) */}
              <div className="flex flex-wrap items-end justify-between gap-4 pb-3 border-b border-slate-200">
                <div className="space-y-1 min-w-0">
                  <h1 className="text-base font-bold text-slate-900 truncate">
                    {sourceLabel}
                  </h1>
                  <div
                    data-testid="kpi-metadata-bar"
                    className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 font-mono tabular-nums"
                  >
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Khớp {stats.totalRows}/{stats.rawCount} dòng
                      </span>
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span>{stats.invoiceCount} hóa đơn</span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span>{stats.emptyRows} dòng phụ trống</span>
                    {stats.noiseCount > 0 && (
                      <>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="text-amber-700">
                          {stats.noiseCount} dòng nhiễu đã lọc
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {imagePreviewUrl && (
                    <button
                      type="button"
                      onClick={() => setIsImageModalOpen(true)}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap"
                    >
                      Đối chiếu ảnh gốc
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleClearTable}
                    aria-label="Xóa bảng kết quả hiện tại"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 hover:border-red-200 hover:bg-red-50/50 transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Xóa bảng</span>
                  </button>
                </div>
              </div>

              {/* Góc nhìn 1: Bảng đối chiếu 1-1 */}
              {activeTab === 'ledger' && (
                <div className="space-y-3">
                  {/* Thanh tìm kiếm và lọc trạng thái dòng */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="relative flex-1 min-w-[220px] max-w-sm">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        aria-label="Tìm theo số hóa đơn, tên vật tư hoặc diễn giải"
                        placeholder="Tìm số HĐ, mã VT, tên hàng, diễn giải..."
                        className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                      />
                    </div>

                    <div
                      role="group"
                      aria-label="Lọc nhanh dòng bảng"
                      className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto"
                    >
                      {(
                        [
                          { id: 'all', label: `Tất cả (${stats.totalRows})` },
                          {
                            id: 'first_only',
                            label: `Dòng đầu HĐ (${stats.invoiceCount})`,
                          },
                          {
                            id: 'noise_only',
                            label: `Lọc nhiễu (${stats.noiseCount})`,
                          },
                          ...(stats.blurCount > 0
                            ? [
                                {
                                  id: 'blur_only' as RowFilter,
                                  label: `Chữ mờ (${stats.blurCount})`,
                                },
                              ]
                            : []),
                        ] as Array<{ id: RowFilter; label: string }>
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setRowFilter(f.id)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                            rowFilter === f.id
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {visibleRows.length === 0 && !isLoading ? (
                    <div className="rounded-lg border border-slate-200 bg-slate-50/50 py-10 text-center space-y-2">
                      <p className="text-sm font-medium text-slate-700">
                        Không có dòng nào khớp bộ lọc hiện tại.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setRowFilter('all');
                          setSearchQuery('');
                        }}
                        className="text-xs font-semibold text-teal-700 hover:text-teal-900 underline underline-offset-2"
                      >
                        Hiển thị lại toàn bộ {stats.totalRows} dòng
                      </button>
                    </div>
                  ) : (
                    <ResultLedgerTable
                      rows={visibleRows}
                      isLoading={isLoading}
                      onUpdateSummary={handleUpdateSummary}
                    />
                  )}
                </div>
              )}

              {/* Góc nhìn 2: Khối thuần cột Diễn giải */}
              {activeTab === 'pure' && (
                <PureColumnView
                  rows={normalizedRows}
                  copiedState={copiedExcel}
                  onCopyForExcel={handleCopyForExcel}
                  onDownloadCsv={() => downloadExcelCsv(normalizedRows)}
                />
              )}

              {/* Góc nhìn 3: Báo cáo Markdown đầy đủ */}
              {activeTab === 'markdown' && (
                <MarkdownExportView rows={normalizedRows} />
              )}
            </>
          )}
        </main>
      </div>

      {/* Hộp thoại phóng to ảnh gốc đối chiếu */}
      <ImagePreviewModal
        isOpen={isImageModalOpen}
        imageUrl={imagePreviewUrl}
        fileName={imageFileName}
        onClose={() => setIsImageModalOpen(false)}
      />
    </div>
  );
}
