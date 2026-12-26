/**
 * Máy chủ Express toàn diện cho ứng dụng Chuẩn Hóa Diễn Giải Hóa Đơn Excel.
 *
 * Vai trò chính:
 * 1. Đóng vai trò lớp proxy bảo mật phía máy chủ cho @google/genai (Interactions API),
 *    không bao giờ để lộ GEMINI_API_KEY xuống trình duyệt.
 * 2. Cung cấp 2 endpoint API:
 *    - POST /api/analyze-image: Đọc ảnh chụp bảng kê Excel bằng Gemini Vision (gemini-helium),
 *      bám sát đường kẻ ô để giữ đúng 100% số dòng, cảnh báo ô chữ mờ và chuẩn hóa diễn giải.
 *    - POST /api/summarize: Nén nghĩa tiếng Việt tối giản cho các nhóm hóa đơn đã tách ranh giới.
 * 3. Gắn Vite middleware ở môi trường dev và phục vụ thư mục dist/ ở môi trường production trên cổng 3000.
 */

import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  DEFAULT_GROUPING_OPTIONS,
  buildNormalizedRows,
  groupInvoices,
  sanitizeSummaryText,
  summarizeGroupDeterministic,
} from './src/utils/invoiceEngine.ts';
import type {
  AppliedRuleCode,
  GroupingOptions,
  InvoiceGroup,
  InvoiceSummaryResult,
  RawExcelRow,
} from './src/utils/invoiceTypes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const GEMINI_MODEL = 'gemini-helium';

/** Khởi tạo client Gemini dùng chung phía máy chủ với User-Agent theo chuẩn AI Studio */
function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('MISSING_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

/** Chuyển mã lỗi từ Gemini API sang thông báo tiếng Việt dễ hiểu cho kế toán */
function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw === 'MISSING_API_KEY') {
    return {
      status: 503,
      message:
        'Chưa cấu hình khóa GEMINI_API_KEY trên máy chủ. Vui lòng kiểm tra mục Settings > Secrets hoặc dùng nút "Chuẩn hóa nhanh (Quy tắc)" cho bảng dán từ Excel.',
    };
  }
  if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(raw)) {
    return {
      status: 403,
      message:
        'Khóa GEMINI_API_KEY không hợp lệ hoặc không đủ quyền. Vui lòng kiểm tra lại khóa trong mục Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(raw)) {
    return {
      status: 429,
      message:
        'Hệ thống AI đang vượt giới hạn tần suất (429). Vui lòng đợi vài giây rồi thử lại.',
    };
  }
  return {
    status: 500,
    message: `Không thể xử lý yêu cầu bằng Gemini AI: ${raw.slice(0, 180)}`,
  };
}

/** Xây dựng đoạn hướng dẫn quy tắc 4 nhóm hàng theo lựa chọn người dùng */
function buildFourGroupInstruction(
  strategy: GroupingOptions['fourGroupStrategy'],
): string {
  switch (strategy) {
    case 'hybrid_category':
      return 'Nếu hóa đơn có đúng 4 nhóm vật tư pha trộn kim khí và sơn (ví dụ que hàn, sơn, đá cắt, vít), ưu tiên viết cụm kết hợp như "Vật tư kim khí, sơn"; từ 5 nhóm cùng ngành trở lên gom về danh mục tổng quát.';
    case 'short_list':
      return 'Nếu hóa đơn có từ 2 đến 4 nhóm vật tư thì liệt kê tên rút gọn ngắn gọn ngăn cách bằng dấu phẩy; từ 5 nhóm trở lên gom về danh mục tổng quát.';
    case 'general_category':
    default:
      return 'Nếu hóa đơn có từ 4 nhóm vật tư trở lên trong cùng hệ ngành hàng (ví dụ: que hàn, sơn màu, đá cắt, vít bắn tôn -> "Vật tư phụ, kim khí"; bệt, chậu, chân chậu, xả, vòi, gương -> "Thiết bị vệ sinh"; bút, giấy A4, kẹp bướm, bìa còng, băng keo -> "Văn phòng phẩm"), BẮT BUỘC gom về danh mục tổng quát ngắn gọn.';
  }
}

/** Khung System Instruction chuẩn kế toán Việt Nam cho tác vụ nén diễn giải */
function buildAccountingSystemInstruction(options: GroupingOptions): string {
  return [
    'Bạn là Chuyên viên Kế toán Tổng hợp chuyên chuẩn hóa cột Diễn giải cho sổ chi tiết mua vào trên Microsoft Excel.',
    'TUÂN THỦ TUYỆT ĐỐI CÁC QUY TẮC SAU:',
    '1. Văn phong tối giản kế toán Việt Nam: chỉ viết hoa chữ cái đầu câu (trừ từ viết tắt chuyên ngành như PVC, LED, A4, CNTT).',
    '2. TUYỆT ĐỐI KHÔNG thêm tiền tố "Mua ", "Chi phí mua ", "Thanh toán ", "Tiền mua ", "Hóa đơn " ở đầu câu diễn giải hàng hóa (viết "Xi măng", KHÔNG viết "Mua xi măng").',
    '3. KHÔNG kèm mã vật tư, thông số kỹ thuật dài dòng, đơn vị tính, số lượng, tên thương hiệu và KHÔNG có dấu chấm (.) ở cuối câu.',
    '4. Độ dài gọn trong khoảng 2 đến 8 từ (dưới 60 ký tự).',
    '5. 4 quy tắc nén diễn giải:',
    '   - Quy tắc 1 (rule_1_same_type): Cùng 1 loại hàng (nhiều hãng/quy cách tương đồng) -> rút gọn tên gốc ngắn nhất. VD: 2 dòng xi măng bao PCB30 -> "Xi măng".',
    '   - Quy tắc 2 (rule_2_variants): Cùng 1 loại hàng nhưng khác nhiều kích cỡ/chủng loại -> "[Tên hàng] các loại". VD: Thép D20, Thép D18, Thép D14 -> "Thép các loại".',
    '   - Quy tắc 3 (rule_3_list_2_3): Từ 2 đến 3 nhóm hàng khác nhau -> liệt kê tên rút gọn ngăn cách bằng dấu phẩy. VD: Bệt 2 khối, nắp thường -> "Bệt, nắp".',
    `   - Quy tắc 4 (rule_4_general_category): ${buildFourGroupInstruction(options.fourGroupStrategy)}`,
    '   - Ngoại lệ khác hệ ngành (4-5+ món không thể gom 1 danh mục chung): gom tối đa 2 cụm danh mục lớn ngăn cách bằng dấu phẩy (VD: "Vật tư xây dựng, văn phòng phẩm").',
    '   - Dịch vụ / cước vận chuyển (service_nature): giữ đúng bản chất dịch vụ (VD: "Cước vận chuyển", "Chi phí thuê máy", "Sửa chữa thiết bị").',
    '   - Lọc nhiễu: bỏ qua hoàn toàn các dòng chiết khấu thương mại, giảm giá hàng bán, ghi chú, hàng khuyến mãi không thu tiền. Nếu toàn bộ hóa đơn chỉ là chiết khấu/điều chỉnh giảm, trả về bản chất ngắn gọn như "Chiết khấu thương mại" (discount_fallback).',
  ].join('\n');
}

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

async function startServer() {
  const app = express();

  // Cho phép payload ảnh chụp màn hình Excel dung lượng lớn (tối đa 20MB)
  app.use(express.json({ limit: '20mb' }));

  /**
   * API 1: Đọc ảnh chụp bảng kê Excel bằng Gemini Vision (gemini-helium)
   * Trích xuất chính xác từng dòng theo đường kẻ ô -> chạy bộ máy gom nhóm hóa đơn xác định
   * -> ghép câu diễn giải đã hậu kiểm văn phong tối giản.
   */
  app.post('/api/analyze-image', async (req, res) => {
    try {
      const { imageBase64, mimeType, options } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        options?: Partial<GroupingOptions>;
      };

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({
          error: 'Thiếu dữ liệu ảnh chụp bảng Excel (imageBase64).',
        });
        return;
      }

      const safeMime =
        typeof mimeType === 'string' && ALLOWED_MIME_TYPES.has(mimeType.toLowerCase())
          ? mimeType.toLowerCase() === 'image/jpg'
            ? 'image/jpeg'
            : mimeType.toLowerCase()
          : 'image/png';

      // Tách phần đầu data URL nếu client gửi kèm "data:image/png;base64,..."
      const pureBase64 = imageBase64.includes(',')
        ? imageBase64.split(',')[1]
        : imageBase64;

      const mergedOptions: GroupingOptions = {
        autoGroupRepeatedInvoiceKey:
          options?.autoGroupRepeatedInvoiceKey ??
          DEFAULT_GROUPING_OPTIONS.autoGroupRepeatedInvoiceKey,
        fourGroupStrategy:
          options?.fourGroupStrategy ??
          DEFAULT_GROUPING_OPTIONS.fourGroupStrategy,
      };

      const ai = createGeminiClient();

      const visionPrompt = [
        'Hãy đọc CHÍNH XÁC từng dòng dữ liệu (KHÔNG tính dòng tiêu đề cột) trong ảnh chụp bảng kê hóa đơn Excel này.',
        'Yêu cầu sống còn:',
        '- Bám sát đường kẻ hàng (row gridlines) của Excel: mỗi 1 hàng kẻ ngang trong Excel là ĐÚNG 1 phần tử trong mảng `rows`. Nếu 1 ô dài bị xuống dòng (Wrap Text) bên trong cùng 1 ô kẻ, phải nối thành 1 chuỗi duy nhất cho đúng 1 dòng đó.',
        '- Giữ nguyên ô trống `""` tại các cột `invoiceDate`, `invoiceNumber`, `partnerTaxCode` ở các dòng phụ y hệt như trên ảnh (KHÔNG tự ý điền xuống).',
        '- Không bỏ sót dòng nào, không gộp dòng, không sắp xếp lại thứ tự.',
        '- Nếu có chữ bị mờ, mất góc hoặc bị che khuất: tuyệt đối KHÔNG tự bịa nội dung; hãy ghi mô tả lỗi vào trường `blurWarning` của đúng dòng đó (VD: "Chữ mờ ở cột Tên hàng hóa"). Nếu rõ ràng thì để `blurWarning` là chuỗi rỗng "".',
        '- Đồng thời tạo mảng `invoiceSummaries`: với mỗi dòng đầu tiên của một hóa đơn, đề xuất 1 câu `summary` tối giản đúng 4 quy tắc kế toán và ghi rõ `firstRowIndex` (1-based) cùng `appliedRule`.',
      ].join('\n');

      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        system_instruction: buildAccountingSystemInstruction(mergedOptions),
        input: [
          {
            type: 'image',
            mime_type: safeMime,
            data: pureBase64,
          },
          {
            type: 'text',
            text: visionPrompt,
          },
        ],
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              hasInvoiceBoundaryColumn: {
                type: 'boolean',
                description:
                  'true nếu ảnh có ít nhất 1 cột định danh hóa đơn như Số hóa đơn, Ngày lập hoặc MST đối tác; false nếu chỉ có duy nhất cột Tên hàng hóa.',
              },
              rows: {
                type: 'array',
                description:
                  'Danh sách toàn bộ dòng dữ liệu theo đúng thứ tự từ trên xuống dưới (không gồm dòng tiêu đề).',
                items: {
                  type: 'object',
                  properties: {
                    rowIndex: { type: 'integer' },
                    invoiceDate: { type: 'string' },
                    invoiceNumber: { type: 'string' },
                    partnerTaxCode: { type: 'string' },
                    itemCode: { type: 'string' },
                    itemName: { type: 'string' },
                    blurWarning: { type: 'string' },
                  },
                  required: [
                    'rowIndex',
                    'invoiceDate',
                    'invoiceNumber',
                    'partnerTaxCode',
                    'itemCode',
                    'itemName',
                    'blurWarning',
                  ],
                },
              },
              invoiceSummaries: {
                type: 'array',
                description:
                  'Câu diễn giải chuẩn hóa tương ứng cho từng dòng đầu tiên của hóa đơn.',
                items: {
                  type: 'object',
                  properties: {
                    firstRowIndex: { type: 'integer' },
                    summary: { type: 'string' },
                    appliedRule: {
                      type: 'string',
                      enum: [
                        'rule_1_same_type',
                        'rule_2_variants',
                        'rule_3_list_2_3',
                        'rule_4_general_category',
                        'service_nature',
                        'discount_fallback',
                        'ai_refined',
                      ],
                    },
                  },
                  required: ['firstRowIndex', 'summary', 'appliedRule'],
                },
              },
            },
            required: ['hasInvoiceBoundaryColumn', 'rows', 'invoiceSummaries'],
          },
        },
        store: false,
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({
          error: 'Gemini không trả về dữ liệu bảng từ ảnh. Vui lòng thử lại với ảnh rõ nét hơn.',
        });
        return;
      }

      const parsed = JSON.parse(rawJson) as {
        hasInvoiceBoundaryColumn: boolean;
        rows: RawExcelRow[];
        invoiceSummaries: Array<{
          firstRowIndex: number;
          summary: string;
          appliedRule: AppliedRuleCode;
        }>;
      };

      if (!parsed.rows || parsed.rows.length === 0) {
        res.status(422).json({
          error: 'Không đọc được dòng dữ liệu hàng hóa nào từ ảnh vừa tải lên.',
        });
        return;
      }

      // Chuẩn hóa lại số thứ tự 1..N liên tục, đảm bảo không lệch chỉ số
      const cleanRows: RawExcelRow[] = parsed.rows.map((r, idx) => ({
        rowIndex: idx + 1,
        invoiceDate: (r.invoiceDate ?? '').trim(),
        invoiceNumber: (r.invoiceNumber ?? '').trim(),
        partnerTaxCode: (r.partnerTaxCode ?? '').trim(),
        itemCode: (r.itemCode ?? '').trim(),
        itemName: (r.itemName ?? '').replace(/\s+/g, ' ').trim(),
        blurWarning: (r.blurWarning ?? '').trim() || undefined,
      }));

      const hasBoundary =
        parsed.hasInvoiceBoundaryColumn &&
        cleanRows.some(
          (r) =>
            r.invoiceNumber !== '' ||
            r.invoiceDate !== '' ||
            r.partnerTaxCode !== '',
        );

      if (!hasBoundary) {
        res.status(422).json({
          errorCode: 'MISSING_INVOICE_BOUNDARY',
          error:
            'Ảnh chụp chỉ có cột Tên hàng hóa và thiếu cột nhận diện ranh giới hóa đơn (Số hóa đơn / Ngày lập / MST). Vui lòng chụp lại kèm cột Số hóa đơn để tránh gộp sai hóa đơn.',
          rows: cleanRows,
        });
        return;
      }

      // Chạy bộ máy phân nhóm hóa đơn xác định để bảo toàn 100% logic tách/gom hóa đơn đã chốt
      const groups = groupInvoices(cleanRows, mergedOptions);

      // Ánh xạ câu diễn giải AI vào đúng groupId theo firstRowIndex (và hậu kiểm văn phong tối giản)
      const aiByFirstRow = new Map(
        (parsed.invoiceSummaries ?? []).map((s) => [s.firstRowIndex, s]),
      );

      const summariesByGroupId: Record<string, InvoiceSummaryResult> = {};
      for (const group of groups) {
        const aiMatch = aiByFirstRow.get(group.firstRowIndex);
        if (aiMatch && aiMatch.summary.trim() !== '') {
          summariesByGroupId[group.groupId] = {
            groupId: group.groupId,
            summary: sanitizeSummaryText(aiMatch.summary),
            appliedRule: aiMatch.appliedRule || 'ai_refined',
          };
        } else {
          // Nếu ảnh có hóa đơn chưa được AI gắn khớp firstRowIndex -> bổ sung bằng bộ quy tắc chuẩn
          summariesByGroupId[group.groupId] = summarizeGroupDeterministic(
            group,
            mergedOptions,
          );
        }
      }

      const normalizedRows = buildNormalizedRows(
        cleanRows,
        groups,
        summariesByGroupId,
      );

      res.json({
        rawRows: cleanRows,
        groups,
        summariesByGroupId,
        normalizedRows,
        modelUsed: GEMINI_MODEL,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  /**
   * API 2: Nén nghĩa tạo câu Diễn giải bằng Gemini (gemini-helium)
   * cho danh sách nhóm hóa đơn đã được phân tách xác định từ dữ liệu copy-paste Excel.
   *
   * Ưu điểm kiến trúc lai:
   * - Client/Engine đã khóa cứng tổng số dòng và ranh giới từng hóa đơn -> KHÔNG BAO GIỜ bị lệch dòng.
   * - Gemini chỉ tập trung làm tốt nhất việc hiểu ngữ nghĩa vật tư/dịch vụ tiếng Việt để rút gọn chuẩn kế toán.
   */
  app.post('/api/summarize', async (req, res) => {
    try {
      const { groups, options } = req.body as {
        groups?: InvoiceGroup[];
        options?: Partial<GroupingOptions>;
      };

      if (!Array.isArray(groups) || groups.length === 0) {
        res.status(400).json({
          error: 'Danh sách nhóm hóa đơn cần chuẩn hóa đang trống.',
        });
        return;
      }

      const mergedOptions: GroupingOptions = {
        autoGroupRepeatedInvoiceKey:
          options?.autoGroupRepeatedInvoiceKey ??
          DEFAULT_GROUPING_OPTIONS.autoGroupRepeatedInvoiceKey,
        fourGroupStrategy:
          options?.fourGroupStrategy ??
          DEFAULT_GROUPING_OPTIONS.fourGroupStrategy,
      };

      const ai = createGeminiClient();

      // Đóng gói gọn nhẹ từng nhóm hóa đơn gửi cho Gemini để tối ưu tốc độ và độ chính xác
      const compactPayload = groups.map((g) => ({
        groupId: g.groupId,
        invoiceNumber: g.invoiceNumber,
        cleanItems: g.cleanItems.map((item) => ({
          itemCode: item.itemCode,
          itemName: item.itemName,
        })),
        filteredNoiseItems: g.filteredNoiseRows.map((n) => n.itemName),
      }));

      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        system_instruction: buildAccountingSystemInstruction(mergedOptions),
        input: [
          'Hãy tạo đúng 1 câu `Diễn giải` chuẩn kế toán cho mỗi nhóm hóa đơn trong JSON sau.',
          'Giữ chính xác mã `groupId` tương ứng cho từng hóa đơn.',
          JSON.stringify(compactPayload, null, 2),
        ].join('\n\n'),
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summaries: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    groupId: { type: 'string' },
                    summary: { type: 'string' },
                    appliedRule: {
                      type: 'string',
                      enum: [
                        'rule_1_same_type',
                        'rule_2_variants',
                        'rule_3_list_2_3',
                        'rule_4_general_category',
                        'service_nature',
                        'discount_fallback',
                        'ai_refined',
                      ],
                    },
                  },
                  required: ['groupId', 'summary', 'appliedRule'],
                },
              },
            },
            required: ['summaries'],
          },
        },
        store: false,
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({
          error: 'Gemini không trả về kết quả nén diễn giải. Vui lòng thử lại.',
        });
        return;
      }

      const parsed = JSON.parse(rawJson) as {
        summaries: Array<{
          groupId: string;
          summary: string;
          appliedRule: AppliedRuleCode;
        }>;
      };

      const summariesByGroupId: Record<string, InvoiceSummaryResult> = {};
      for (const item of parsed.summaries ?? []) {
        if (item.groupId && item.summary) {
          summariesByGroupId[item.groupId] = {
            groupId: item.groupId,
            summary: sanitizeSummaryText(item.summary),
            appliedRule: item.appliedRule || 'ai_refined',
          };
        }
      }

      // Đảm bảo mọi groupId đều có kết quả sạch nếu model bỏ sót trường hợp lẻ
      for (const group of groups) {
        if (!summariesByGroupId[group.groupId]) {
          summariesByGroupId[group.groupId] = summarizeGroupDeterministic(
            group,
            mergedOptions,
          );
        }
      }

      res.json({
        summariesByGroupId,
        modelUsed: GEMINI_MODEL,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Phục vụ ứng dụng frontend (Vite middleware trong dev, thư mục dist trong production)
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Chưa build thư mục dist/.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Lỗi khởi động máy chủ:', err);
  process.exit(1);
});
