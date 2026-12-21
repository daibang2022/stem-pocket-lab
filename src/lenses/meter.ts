import type { Lens } from '../core/lensTypes';
import { gaugeMode } from './meterGauge';
import { meniscusMode } from './meterMeniscus';

/**
 * MeterLens v2 — two sub-modes, each with its own ONNX file. Only the mode
 * the user opens is downloaded (12.10 MiB for the gauge, 4.11 MiB for meniscus).
 */
export const meterLens: Lens = {
  id: 'meter',
  name: 'Đồng hồ / Mực nước',
  tagline: 'Đọc kim đồng hồ đo & thể tích qua meniscus',
  description: 'Đồng hồ đo: xác định tâm, đầu kim và các vạch để quy đổi góc kim ra giá trị. Mực nước: tìm meniscus và nội suy giữa hai vạch chia.',
  version: 'v2',
  accent: '#0ea5e9',
  icon: 'gauge',
  modes: [gaugeMode, meniscusMode],
};
