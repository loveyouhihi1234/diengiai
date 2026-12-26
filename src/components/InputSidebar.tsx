/**
 * Cột điều khiển nạp dữ liệu bên trái (280px trên desktop, ngăn kéo trên mobile).
 * Hỗ trợ 2 nguồn đầu vào chính:
 * 1. Tải / dán ảnh chụp bảng Excel (kèm ảnh mẫu 20 dòng đính kèm) -> gọi Gemini Vision.
 * 2. Dán trực tiếp bảng từ Excel (TSV) hoặc Markdown -> kiểm tra ranh giới + xử lý AI/quy tắc.
 */

import React, { useRef } from 'react';
import {
  FileSpreadsheet,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  RotateCcw,
  Sparkles,
  Upload,
  Zap,
} from 'lucide-react';
import type { GroupingOptions } from '../utils/invoiceTypes';
import { SAMPLE_20_ROW_TSV, SAMPLE_EDGE_CASE_TSV } from '../utils/sampleData';

export type InputMode = 'image' | 'text';

interface InputSidebarProps {
  inputMode: InputMode;
  onChangeInputMode: (mode: InputMode) => void;
  imagePreviewUrl: string | null;
  imageFileName: string;
  isUsingSampleImage: boolean;
  onSelectImageFile: (file: File) => void;
  onLoadSample20Rows: () => void;
  onAnalyzeImageWithAi: () => void;
  onOpenImageModal: () => void;
  pastedText: string;
  onChangePastedText: (text: string) => void;
  onAnalyzeTextWithAi: () => void;
  onRunQuickDeterministicText: () => void;
  options: GroupingOptions;
  onChangeOptions: (next: GroupingOptions) => void;
  isLoading: boolean;
  loadingLabel: string;
}

export const InputSidebar: React.FC<InputSidebarProps> = ({
  inputMode,
  onChangeInputMode,
  imagePreviewUrl,
  imageFileName,
  isUsingSampleImage,
  onSelectImageFile,
  onLoadSample20Rows,
  onAnalyzeImageWithAi,
  onOpenImageModal,
  pastedText,
  onChangePastedText,
  onAnalyzeTextWithAi,
  onRunQuickDeterministicText,
  options,
  onChangeOptions,
  isLoading,
  loadingLabel,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onSelectImageFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      onSelectImageFile(file);
    }
  };

  return (
    <aside
      aria-label="Khu vực nạp dữ liệu hóa đơn"
      className="flex h-full flex-col bg-slate-50/70 border-r border-slate-200"
    >
      <div className="p-4 space-y-5 overflow-y-auto flex-1">
        {/* Bộ chọn chế độ đầu vào */}
        <div>
          <p className="text-xs font-medium text-slate-500 mb-2">
            Nguồn dữ liệu đầu vào
          </p>
          <div
            role="tablist"
            aria-label="Chọn nguồn dữ liệu"
            className="grid grid-cols-2 gap-1 p-1 bg-slate-200/70 rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={inputMode === 'image'}
              onClick={() => onChangeInputMode('image')}
              className={`flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                inputMode === 'image'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5 shrink-0" />
              <span>Ảnh Excel</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={inputMode === 'text'}
              onClick={() => onChangeInputMode('text')}
              className={`flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                inputMode === 'text'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
              <span>Dán Excel</span>
            </button>
          </div>
        </div>

        {/* Chế độ 1: Ảnh chụp bảng Excel */}
        {inputMode === 'image' && (
          <div className="space-y-3">
            <label
              htmlFor="excel-image-upload"
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDrop}
              className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-3 py-5 text-center cursor-pointer hover:border-teal-600 hover:bg-teal-50/30 transition-colors"
            >
              <Upload className="w-5 h-5 text-slate-500" />
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-slate-800">
                  Chọn hoặc kéo thả ảnh chụp Excel
                </p>
                <p className="text-[11px] text-slate-500">
                  Hỗ trợ PNG, JPG, WEBP hoặc nhấn Ctrl+V để dán ảnh
                </p>
              </div>
              <input
                ref={fileInputRef}
                id="excel-image-upload"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            {imagePreviewUrl && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                  <span className="truncate font-medium" title={imageFileName}>
                    {imageFileName}
                  </span>
                  <button
                    type="button"
                    onClick={onOpenImageModal}
                    aria-label="Phóng to ảnh bảng Excel để đối chiếu"
                    className="inline-flex items-center gap-1 text-teal-700 hover:text-teal-800 font-medium whitespace-nowrap shrink-0"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>Phóng to</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onOpenImageModal}
                  aria-label="Mở ảnh chụp bảng Excel kích thước đầy đủ"
                  className="block w-full overflow-hidden rounded-lg border border-slate-200 bg-white hover:border-slate-300 transition-colors"
                >
                  <img
                    src={imagePreviewUrl}
                    alt="Ảnh chụp bảng kê hóa đơn Excel cần chuẩn hóa diễn giải"
                    referrerPolicy="no-referrer"
                    className="w-full h-36 object-cover object-top"
                  />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onAnalyzeImageWithAi}
              disabled={isLoading || !imagePreviewUrl}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>{loadingLabel || 'Đang đọc ảnh...'}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>Đọc ảnh & tạo Diễn giải bằng AI</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onLoadSample20Rows}
              disabled={isLoading}
              className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isUsingSampleImage
                  ? 'Nạp lại kết quả mẫu 20 dòng'
                  : 'Dùng ảnh mẫu 20 dòng đính kèm'}
              </span>
            </button>
          </div>
        )}

        {/* Chế độ 2: Dán bảng trực tiếp từ Excel / Markdown */}
        {inputMode === 'text' && (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <label
                htmlFor="excel-tsv-textarea"
                className="block text-xs font-medium text-slate-700"
              >
                Dán vùng ô từ Excel (TSV) hoặc Markdown
              </label>
              <textarea
                id="excel-tsv-textarea"
                rows={8}
                value={pastedText}
                onChange={(e) => onChangePastedText(e.target.value)}
                placeholder={
                  'Ngày lập\tSố hóa đơn\tMST\tMA VT\tTên hàng hóa, dịch vụ\n03/10/2026\t68\t3190\tXM03\tXi măng bao PCB30...'
                }
                className="w-full rounded-lg border border-slate-200 bg-white p-2.5 font-mono text-[11px] leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 resize-y"
              />
            </div>

            {/* Các nút điền nhanh dữ liệu kiểm thử */}
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-slate-500">Điền mẫu:</span>
              <button
                type="button"
                onClick={() => onChangePastedText(SAMPLE_20_ROW_TSV)}
                className="text-teal-700 hover:text-teal-900 underline underline-offset-2 font-medium"
              >
                Bảng mẫu 20 dòng
              </button>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <button
                type="button"
                onClick={() => onChangePastedText(SAMPLE_EDGE_CASE_TSV)}
                className="text-teal-700 hover:text-teal-900 underline underline-offset-2 font-medium"
              >
                Mẫu chiết khấu & lặp HĐ
              </button>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={onAnalyzeTextWithAi}
                disabled={isLoading || pastedText.trim().length === 0}
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>{loadingLabel || 'Đang nén diễn giải...'}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>Chuẩn hóa bảng bằng AI</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onRunQuickDeterministicText}
                disabled={isLoading || pastedText.trim().length === 0}
                className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                <Zap className="w-3.5 h-3.5 shrink-0 text-teal-700" />
                <span>Chuẩn hóa tức thì (Quy tắc)</span>
              </button>
            </div>
          </div>
        )}

        {/* Thiết lập quy tắc nghiệp vụ đã chốt */}
        <div className="pt-4 border-t border-slate-200 space-y-3">
          <p className="text-xs font-semibold text-slate-800">
            Cấu hình nghiệp vụ kế toán
          </p>

          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={options.autoGroupRepeatedInvoiceKey}
              onChange={(e) =>
                onChangeOptions({
                  ...options,
                  autoGroupRepeatedInvoiceKey: e.target.checked,
                })
              }
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            <span className="text-xs text-slate-700 leading-snug">
              Tự gom các dòng liền kề trùng Ngày lập, Số hóa đơn & MST
            </span>
          </label>

          <div className="space-y-1">
            <label
              htmlFor="four-group-strategy"
              className="block text-xs text-slate-600"
            >
              Hóa đơn từ 4 nhóm vật tư (như HĐ 184)
            </label>
            <select
              id="four-group-strategy"
              value={options.fourGroupStrategy}
              onChange={(e) =>
                onChangeOptions({
                  ...options,
                  fourGroupStrategy: e.target
                    .value as GroupingOptions['fourGroupStrategy'],
                })
              }
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
            >
              <option value="general_category">
                Gom danh mục chung (VD: Kim khí)
              </option>
              <option value="hybrid_category">
                Gom kết hợp (VD: Kim khí, sơn)
              </option>
              <option value="short_list">
                Liệt kê ngắn (từ 4 nhóm trở xuống)
              </option>
            </select>
          </div>
        </div>
      </div>
    </aside>
  );
};
