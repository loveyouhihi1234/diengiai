/**
 * Trang tóm tắt quy chuẩn nghiệp vụ kế toán đang áp dụng trong ứng dụng.
 * Trình bày mạch lạc bằng khoảng trắng và đường phân cách mảnh, không dùng thẻ lồng thẻ.
 */

import React from 'react';

export const RulesReferenceView: React.FC = () => {
  return (
    <div className="max-w-3xl space-y-8 py-2">
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          01. Bốn quy tắc nén câu Diễn giải
        </h2>
        <div className="divide-y divide-slate-200 border-t border-b border-slate-200 text-sm">
          <div className="py-3 grid sm:grid-cols-[200px_1fr] gap-2">
            <div className="font-semibold text-slate-800">
              Quy tắc 1 · Cùng 1 loại hàng
            </div>
            <div className="text-slate-600">
              Nhiều thương hiệu hoặc quy cách tương đồng rút gọn còn tên gốc
              ngắn nhất. Ví dụ: 2 dòng xi măng bao PCB30 khác thương hiệu thành{' '}
              <span className="font-semibold text-slate-900">Xi măng</span>.
            </div>
          </div>

          <div className="py-3 grid sm:grid-cols-[200px_1fr] gap-2">
            <div className="font-semibold text-slate-800">
              Quy tắc 2 · Nhiều kích cỡ
            </div>
            <div className="text-slate-600">
              Cùng 1 loại hàng nhưng khác kích cỡ/chủng loại dùng công thức{' '}
              <span className="font-mono text-xs text-slate-800">
                [Tên hàng] các loại
              </span>
              . Ví dụ: Thép D20, Thép D18, Thép D14 thành{' '}
              <span className="font-semibold text-slate-900">
                Thép các loại
              </span>
              .
            </div>
          </div>

          <div className="py-3 grid sm:grid-cols-[200px_1fr] gap-2">
            <div className="font-semibold text-slate-800">
              Quy tắc 3 · Từ 2–3 nhóm
            </div>
            <div className="text-slate-600">
              Liệt kê tên rút gọn ngắn nhất, ngăn cách bằng dấu phẩy. Ví dụ: Bệt
              2 khối và Nắp thường thành{' '}
              <span className="font-semibold text-slate-900">Bệt, nắp</span>.
            </div>
          </div>

          <div className="py-3 grid sm:grid-cols-[200px_1fr] gap-2">
            <div className="font-semibold text-slate-800">
              Quy tắc 4 · Từ 4 nhóm trở lên
            </div>
            <div className="text-slate-600">
              Tự động gom về tên danh mục tổng quát theo hệ ngành hàng: Thiết bị
              vệ sinh, Vật tư phụ, kim khí, Văn phòng phẩm, Vật tư điện nước.
              Nếu khác hoàn toàn hệ ngành, gom tối đa 2 cụm danh mục lớn.
            </div>
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          02. Kỷ luật tách hóa đơn & bảo toàn dòng Excel
        </h2>
        <ul className="space-y-2 text-sm text-slate-600 list-disc pl-5">
          <li>
            Khớp tuyệt đối 100% tổng số dòng và thứ tự dòng gốc: không gộp dòng,
            không tự sắp xếp lại.
          </li>
          <li>
            Hỗ trợ cả bảng kê để trống ô Số hóa đơn ở dòng phụ (Fill-Down ngầm)
            lẫn bảng đã điền lặp lại cùng bộ Ngày lập + Số hóa đơn + MST đối
            tác.
          </li>
          <li>
            Trùng Ngày lập và MST đối tác nhưng khác Số hóa đơn luôn được tách
            thành 2 hóa đơn độc lập (như HĐ 68 và HĐ 69 ngày 03/10/2026).
          </li>
          <li>
            Tự động loại bỏ dòng chiết khấu thương mại, giảm giá hàng bán, ghi
            chú và hàng khuyến mãi không thu tiền khỏi nội dung diễn giải; giữ
            bản chất nếu hóa đơn chỉ có dòng chiết khấu/điều chỉnh riêng.
          </li>
          <li>
            Bắt buộc dừng và cảnh báo nếu dữ liệu dán vào chỉ có cột Tên hàng
            hóa mà thiếu cột ranh giới hóa đơn.
          </li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          03. Chuẩn văn phong tối giản kế toán
        </h2>
        <ul className="space-y-2 text-sm text-slate-600 list-disc pl-5">
          <li>
            Chỉ viết hoa chữ cái đầu tiên của câu diễn giải (trừ từ viết tắt
            chuyên ngành như LED, PVC, A4, CNTT).
          </li>
          <li>
            Không thêm tiền tố thừa như &ldquo;Mua&rdquo;, &ldquo;Chi phí
            mua&rdquo;, &ldquo;Thanh toán&rdquo; trước hàng hóa và không đặt dấu
            chấm ở cuối câu.
          </li>
          <li>
            Độ dài tiêu chuẩn từ 2 đến 8 từ (dưới 60 ký tự), không kèm mã vật
            tư, đơn vị tính hay số lượng.
          </li>
        </ul>
      </section>
    </div>
  );
};
