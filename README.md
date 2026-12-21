# STEM Pocket Lab

**AI đo lường trong túi — 100% client-side, ảnh không rời thiết bị.**
**Pocket AI lab — 100% client-side, photos never leave the device.**

Web/PWA chạy `onnxruntime-web` (WASM mặc định, WebGPU tuỳ chọn). Không backend, không tài khoản,
không upload. Mở là dùng; cài được như app (PWA) và dùng offline sau lần tải model đầu tiên.

## Bốn công cụ · 7 model ONNX

| Công cụ | Model | Kích thước | Ghi chú |
|---|---|---|---|
| **Điện trở** (`resistor`) | `resistor_kpts.onnx` | 11,96 MiB | 4 keypoint thân điện trở |
| | `band_reader.onnx` | 6,05 MiB | đọc vạch màu, IEC 60062 |
| **Thước kẹp / Panme** (`vernier`) | `vernierlens_v1.onnx` | 4,44 MiB | 0,02 / 0,05 / 0,01 mm |
| **Đồng hồ / Mực nước** (`meter`) | `gauge_keypoints.onnx` | 12,10 MiB | mặt quạt / tròn / thẳng |
| | `meniscus_net.onnx` | 4,11 MiB | meniscus + mask chất lỏng |
| **Nắn phẳng tài liệu** (`docrectify`) **Beta** | `doc_dewarp.onnx` | 4,61 MiB | lưới uv 64×64 |
| | `doc_clean.onnx` | 2,37 MiB | gain khử bóng đổ |

Tổng: **7 model, 45,64 MiB** trong `public/models/`. Kích thước khai báo trong code khớp từng byte
với file thật (`npm run check:assets` xác nhận).

> **DocRectify v2 là Beta.** Tập stress có `cleanPsnr = NaN` (xem
> `public/models/docrectify_v2/a6_phone_stress_eval.json`), nhãn Beta hiện trên thẻ lens và trên
> toggle "Làm sạch nền". Không chặn luồng chính.

Model: **Apache-2.0** (ghi trong `*_meta.json`). Không có GPL/AGPL/CC-BY-NC trong repo.

## Kiến trúc

```text
src/
  core/        ortSession (singleton + generation), ortLoader, binaryStore (Cache API),
               imagePrep, infer, mathUtils, geometry, resample, reframe, paths, prefs,
               history, exportUtils, diagnostics, lensTypes
  lenses/      registry.ts (plugin registry) + resistor, vernier, meter, docrectify
               kèm resistorConfig.ts (mọi giả định) và resistorDecode.ts (giải mã IEC 60062)
  hooks/       useLensRunner (chạy lens, token chống race), useTheme, useRuntime,
               useHashRoute, usePasteListener, useServiceWorker, useInstallPrompt, usePrefState
  components/  LensPage, Stage, OverlayCanvas, CompareSlider, ZoomPan, ImageInput,
               ResultPanel, ParamPanel, panels/*, SelfTestPage, SettingsDrawer, ...
  overlay/     overlayDraw, overlayLabels
  sample/      ảnh mẫu tổng hợp cho từng lens (không cần ảnh thật)
  selftest/    runSelfTest.ts — chạy thật mọi mode trên ảnh mẫu
  styles/      tokens.css + các file CSS thuần (không thư viện UI)
```

Thêm lens mới: tạo `src/lenses/<lens>.ts` export một `Lens`, thả model vào
`public/models/<lens>/`, thêm 1 dòng vào `LENSES` trong `src/lenses/registry.ts`.

## Lệnh

| Lệnh | Việc |
|---|---|
| `npm install` | cài deps + `postinstall` chép WASM vào `public/ort/` |
| `npm run dev` | Vite dev server (cổng 5173) |
| `npm run build` | `check-line-limit` → `tsc --noEmit` → `vite build` |
| `npm run preview` | xem bản build (cổng 4173) |
| `npm test` | unit test Node 22 (`node:test`), không cần build |
| `npm run check:lines` | mọi file source < 250 dòng |
| `npm run check:assets` | kiểm tra `public/` (7 model, ort, icon, og.png) — chỉ đọc |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run verify` | `check:lines` → `check:assets` → `typecheck` → `test` → `build` (chạy trong CI) |
| `npm run sync:ort` | chép lại WASM từ `node_modules/onnxruntime-web` |

### Test

Test chạy thẳng file `.ts` bằng type-stripping có sẵn của Node 22.23 (`tests/_loader.mjs` thêm hook
resolve đuôi `.ts` và shim `import.meta.env`). **Không thêm npm package nào.** Bộ test phủ
`mathUtils`, `geometry`, `resistorDecode`/`resistorConfig`, `docrectifyWarp`, `resample`, `reframe`,
`prefs`, `paths`, `ortSession` (mock loader/session, không tải WASM), `benchmark`/`benchmarkReport`
và `samples` (mock canvas 2D).

### Ảnh mẫu

Mỗi mode có một ảnh mẫu tổng hợp (`mode.sample`) và có thể thêm preset phụ (`mode.extraSamples`):
điện trở 4,7 kΩ, nhiệt kế 0–100 °C, ống đong 0–25 mL, trang cong có bóng đổ. Preset phụ chỉ hiện
trên UI (nút "Mẫu 1" / "Mẫu 2"); `runSelfTest` luôn dùng `mode.sample` gốc để lịch sử benchmark
so sánh được. Mỗi preset mang `params` riêng nên chọn lại preset sẽ đặt lại tham số cho đúng ảnh.

## Chẩn đoán model

Mở `#/selftest` (link "Chẩn đoán model" ở chân trang chủ). Trang này chạy suy luận thật cho từng
mode trên ảnh mẫu tổng hợp, kiểm tra đầu ra hữu hạn, đếm session còn sống (`getSessionCount()`) và
gom lỗi console/request. Kết quả cũng ghi vào `window.__SPL_SELFTEST__` và `window.__SPL_BENCHMARK__`.
Trang chỉ kiểm chứng **khả năng chạy** mô hình trên trình duyệt, không đánh giá độ chính xác nhận dạng.

## Xử lý sự cố

| Triệu chứng | Nguyên nhân / cách xử lý |
|---|---|
| "Không tải được model …" | thiếu file trong `public/models/` hoặc mất mạng — chạy `npm run check:assets` |
| "trình duyệt không nạp được runtime WASM" | thiếu `public/ort/` — chạy `npm run sync:ort` |
| Model tải lại mỗi lần mở | tắt "Lưu model & runtime để dùng offline" trong Cài đặt, hoặc trình duyệt chặn Cache API |
| WebGPU lỗi | tự fallback sang WASM và ghi lại lựa chọn; đổi tay trong Cài đặt → Backend |
| Ảnh không đọc được | định dạng lạ hoặc file hỏng — dùng PNG/JPEG |
| Kết quả sai | bật "Lớp debug" để xem keypoint/crop; với điện trở sửa tay từng vạch trong bảng tham số |

## Ghi chú

- `_downloads/` chỉ là file tải thô, không được build copy vào `dist/`.
- `public/ort/` được `.gitignore` (sinh ra từ `npm install`).
- Ảnh được thu nhỏ còn tối đa 1280 px cạnh dài trước khi xử lý.
- `public/og.png` (1200×630) là ảnh xem trước mạng xã hội; `npm run check:assets` kiểm tra kích thước.
- `public/404.html` + `public/robots.txt` phục vụ static host; CI ở `.github/workflows/ci.yml`.
