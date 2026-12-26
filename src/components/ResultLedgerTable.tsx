/**
 * Bảng đối chiếu chi tiết 1-1 giữa dữ liệu gốc và cột Diễn giải đã chuẩn hóa.
 *
 * Đặc điểm thiết kế (theo chuẩn SaaS & Financial Ledger):
 * - Mật độ dòng cao (38–42px), số liệu căn cột bằng font-mono tabular-nums.
 * - Đường viền ngăn rõ từng ranh giới hóa đơn, màu nền luân phiên nhẹ giúp mắt quét nhanh.
 * - Chỉ hiển thị ô Diễn giải và nút chỉnh sửa tại dòng đầu tiên của hóa đơn;
 *   toàn bộ các dòng phụ để TRỐNG HOÀN TOÀN (không dấu "-", không "N/A").
 */

import React, { useState } from 'react';
import { AlertTriangle, Check, Pencil, X } from 'lucide-react';
import { getAppliedRuleLabel } from '../utils/invoiceEngine';
import type { NormalizedRow } from '../utils/invoiceTypes';

interface ResultLedgerTableProps {
  rows: NormalizedRow[];
  isLoading: boolean;
  onUpdateSummary: (groupId: string, newSummary: string) => void;
}

export const ResultLedgerTable: React.FC<ResultLedgerTableProps> = ({
  rows,
  isLoading,
  onUpdateSummary,
}) => {
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [draftValue, setDraftValue] = useState('');

  const startEdit = (groupId: string, currentSummary: string) => {
    setEditingGroupId(groupId);
    setDraftValue(currentSummary);
  };

  const commitEdit = (groupId: string) => {
    const trimmed = draftValue.trim();
    if (trimmed) {
      onUpdateSummary(groupId, trimmed);
    }
    setEditingGroupId(null);
  };

  const cancelEdit = () => {
    setEditingGroupId(null);
    setDraftValue('');
  };

  // Trạng thái đang tải (Skeleton khớp chính xác chiều cao dòng bảng 40px)
  if (isLoading) {
    return (
      <div
        aria-busy="true"
        aria-label="Đang phân tích và chuẩn hóa bảng hóa đơn"
        className="overflow-x-auto border border-slate-200 rounded-lg bg-white"
      >
        <table className="w-full border-collapse text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="py-2.5 px-3 w-14 font-semibold text-right">STT</th>
              <th className="py-2.5 px-3 w-28 font-semibold">Ngày lập</th>
              <th className="py-2.5 px-3 w-24 font-semibold">Số HĐ</th>
              <th className="py-2.5 px-3 w-28 font-semibold">MST</th>
              <th className="py-2.5 px-3 w-24 font-semibold">Mã VT</th>
              <th className="py-2.5 px-3 font-semibold">Tên hàng hóa, dịch vụ</th>
              <th className="py-2.5 px-3 w-64 font-semibold">Diễn giải</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 8 }).map((_, idx) => (
              <tr key={idx} className="h-10 border-b border-slate-100">
                <td className="px-3">
                  <div className="h-3.5 w-6 ml-auto rounded bg-slate-200 animate-pulse" />
                </td>
                <td className="px-3">
                  <div className="h-3.5 w-20 rounded bg-slate-200 animate-pulse" />
                </td>
                <td className="px-3">
                  <div className="h-3.5 w-12 rounded bg-slate-200 animate-pulse" />
                </td>
                <td className="px-3">
                  <div className="h-3.5 w-16 rounded bg-slate-200 animate-pulse" />
                </td>
                <td className="px-3">
                  <div className="h-3.5 w-14 rounded bg-slate-200 animate-pulse" />
                </td>
                <td className="px-3">
                  <div className="h-3.5 w-3/4 rounded bg-slate-200 animate-pulse" />
                </td>
                <td className="px-3">
                  <div className="h-3.5 w-32 rounded bg-teal-100 animate-pulse" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div
      data-testid="ledger-table-container"
      className="overflow-x-auto border border-slate-200 rounded-lg bg-white"
    >
      <table className="w-full md:min-w-[820px] border-collapse text-left text-[13px]">
        <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 sticky top-0 z-10">
          <tr>
            <th
              scope="col"
              className="py-2.5 px-2.5 md:px-3 w-10 md:w-14 font-semibold text-right whitespace-nowrap"
            >
              STT
            </th>
            <th
              scope="col"
              className="hidden md:table-cell py-2.5 px-3 w-28 font-semibold whitespace-nowrap"
            >
              Ngày lập
            </th>
            <th
              scope="col"
              className="py-2.5 px-2 md:px-3 w-16 md:w-24 font-semibold whitespace-nowrap"
            >
              Số HĐ
            </th>
            <th
              scope="col"
              className="hidden md:table-cell py-2.5 px-3 w-28 font-semibold whitespace-nowrap"
            >
              MST đối tác
            </th>
            <th
              scope="col"
              className="hidden md:table-cell py-2.5 px-3 w-24 font-semibold whitespace-nowrap"
            >
              Mã VT
            </th>
            <th scope="col" className="py-2.5 px-2.5 md:px-3 font-semibold">
              Tên hàng hóa, dịch vụ
            </th>
            <th
              scope="col"
              className="py-2.5 px-2.5 md:px-3 w-36 sm:w-52 md:w-72 font-semibold whitespace-nowrap bg-teal-50/60 text-teal-950 border-l border-slate-200"
            >
              Diễn giải
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => {
            const isAltGroup = row.invoiceOrder % 2 === 0;
            const isNewBoundary = row.isInvoiceFirstRow && idx > 0;
            const isEditing =
              row.isInvoiceFirstRow && editingGroupId === row.groupId;

            return (
              <tr
                key={row.rowIndex}
                data-testid={`ledger-row-${row.rowIndex}`}
                className={`transition-colors ${
                  isNewBoundary
                    ? 'border-t-2 border-slate-300'
                    : 'border-t border-slate-100'
                } ${
                  isAltGroup
                    ? 'bg-slate-50/55 hover:bg-slate-100/70'
                    : 'bg-white hover:bg-slate-50'
                }`}
              >
                {/* STT dòng gốc */}
                <td className="py-2 px-2.5 md:px-3 text-right font-mono text-xs tabular-nums text-slate-500 align-top">
                  {row.rowIndex}
                </td>

                {/* Ngày lập (desktop) */}
                <td className="hidden md:table-cell py-2 px-3 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap align-top">
                  {row.invoiceDate}
                </td>

                {/* Số hóa đơn */}
                <td
                  className={`py-2 px-2 md:px-3 font-mono text-xs tabular-nums whitespace-nowrap align-top ${
                    row.isInvoiceFirstRow
                      ? 'font-semibold text-slate-900'
                      : 'text-slate-400'
                  }`}
                >
                  <div>{row.invoiceNumber}</div>
                  {row.isInvoiceFirstRow && row.invoiceDate && (
                    <div className="md:hidden text-[10px] font-normal text-slate-400 mt-0.5">
                      {row.invoiceDate}
                    </div>
                  )}
                </td>

                {/* MST đối tác (desktop) */}
                <td className="hidden md:table-cell py-2 px-3 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap align-top">
                  {row.partnerTaxCode}
                </td>

                {/* Mã vật tư (desktop) */}
                <td className="hidden md:table-cell py-2 px-3 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap align-top">
                  {row.itemCode}
                </td>

                {/* Tên hàng hóa, dịch vụ + cảnh báo nhiễu/chữ mờ (không dùng pill) */}
                <td className="py-2 px-2.5 md:px-3 text-slate-800 align-top text-xs md:text-[13px]">
                  <div
                    className={
                      row.isNoiseRow
                        ? 'line-through text-slate-400'
                        : 'text-slate-800'
                    }
                  >
                    {row.itemName}
                  </div>
                  {row.isNoiseRow && (
                    <div className="mt-0.5 flex items-center gap-1 text-[11px] text-amber-700">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      <span>Đã lọc nhiễu: {row.noiseReason}</span>
                    </div>
                  )}
                  {row.blurWarning && (
                    <div className="mt-0.5 flex items-center gap-1 text-[11px] text-amber-700 font-medium">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      <span>
                        Cần kiểm tra lại: {row.blurWarning} tại dòng{' '}
                        {row.rowIndex}
                      </span>
                    </div>
                  )}
                </td>

                {/* Cột Diễn giải: CHỈ điền tại dòng đầu hóa đơn; dòng phụ để TRỐNG HOÀN TOÀN */}
                <td className="py-2 px-2.5 md:px-3 border-l border-slate-200 align-top bg-teal-50/20 text-xs md:text-[13px]">
                  {row.isInvoiceFirstRow ? (
                    isEditing ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={draftValue}
                          aria-label={`Chỉnh sửa diễn giải hóa đơn số ${row.invoiceNumber || row.invoiceOrder}`}
                          onChange={(e) => setDraftValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitEdit(row.groupId);
                            if (e.key === 'Escape') cancelEdit();
                          }}
                          autoFocus
                          className="w-full rounded border border-teal-600 bg-white px-2 py-1 text-[13px] font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                        />
                        <button
                          type="button"
                          onClick={() => commitEdit(row.groupId)}
                          aria-label={`Lưu diễn giải dòng ${row.rowIndex}`}
                          className="p-1 rounded bg-teal-700 text-white hover:bg-teal-800 shrink-0"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={cancelEdit}
                          aria-label="Hủy chỉnh sửa diễn giải"
                          className="p-1 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="group flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-teal-950 leading-snug">
                            {row.summary}
                          </div>
                          {row.appliedRule && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {getAppliedRuleLabel(row.appliedRule)}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => startEdit(row.groupId, row.summary)}
                          aria-label={`Sửa diễn giải dòng ${row.rowIndex} hóa đơn ${row.invoiceNumber || row.invoiceOrder}`}
                          className="p-1 rounded text-slate-400 hover:text-teal-700 hover:bg-teal-50 opacity-70 group-hover:opacity-100 transition-opacity shrink-0"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )
                  ) : (
                    // Dòng phụ của hóa đơn: ô trống hoàn toàn theo đúng KPI
                    ''
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
