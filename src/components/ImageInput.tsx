import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import type { ImageSource } from '../core/imagePrep';
import type { SampleSpec } from '../core/lensTypes';
import { Button, Banner } from './ui';

interface Props {
  onImage: (source: ImageSource, label: string) => Promise<void>;
  sample?: SampleSpec;
  /** Extra built-in presets rendered next to `sample`. */
  extraSamples?: SampleSpec[];
  /** When an image is already loaded only a compact button row is shown. */
  compact: boolean;
  onClear?: () => void;
  busy?: boolean;
}

const firstImageFile = (files: FileList | null | undefined): File | undefined =>
  files ? [...files].find((file) => file.type.startsWith('image/')) ?? files[0] : undefined;

/**
 * Image intake: drag & drop, file picker, phone camera (capture="environment"),
 * clipboard paste (Ctrl+V) and a synthetic sample image.
 */
export function ImageInput({ onImage, sample, extraSamples, compact, onClear, busy }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const samples = sample ? [sample, ...(extraSamples ?? [])] : [];

  const accept = async (source: ImageSource, label: string): Promise<void> => {
    setError(null);
    try {
      await onImage(source, label);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const onFiles = (files: FileList | null | undefined): void => {
    const file = firstImageFile(files);
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError(`"${file.name}" không phải là file ảnh.`);
      return;
    }
    void accept(file, file.name);
  };

  const onChange = (event: ChangeEvent<HTMLInputElement>): void => {
    onFiles(event.target.files);
    event.target.value = ''; // allow picking the same file again
  };

  const onDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setDragOver(false);
    onFiles(event.dataTransfer.files);
  };

  // Ctrl+V anywhere on the page
  const paste = async (): Promise<void> => {
    try {
      if (!navigator.clipboard?.read) throw new Error('unsupported');
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find((t) => t.startsWith('image/'));
        if (!type) continue;
        const blob = await item.getType(type);
        await accept(blob, 'ảnh từ clipboard');
        return;
      }
      setError('Clipboard không có ảnh. Hãy sao chép một bức ảnh rồi dán lại.');
    } catch {
      setError('Trình duyệt không cho đọc clipboard. Hãy dùng tổ hợp Ctrl+V (⌘V trên Mac).');
    }
  };

  if (compact) {
    return (
      <div
        className={`imageinput imageinput--compact${dragOver ? ' is-over' : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
      >
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={onChange} />
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={onChange} />
        <Button size="sm" icon="upload" onClick={() => fileRef.current?.click()}>
          Đổi ảnh
        </Button>
        <Button size="sm" icon="camera" onClick={() => cameraRef.current?.click()}>
          Chụp ảnh
        </Button>
        <Button size="sm" icon="clipboard" onClick={() => void paste()}>
          Dán
        </Button>
        {samples.map((item, index) => (
          <Button
            key={item.label}
            size="sm"
            icon="sparkle"
            title={samples.length > 1 ? item.label : undefined}
            aria-label={samples.length > 1 ? item.label : undefined}
            onClick={() => void accept(item.make(), item.label)}
          >
            {samples.length > 1 ? `Mẫu ${index + 1}` : 'Ảnh mẫu'}
          </Button>
        ))}
        {onClear && (
          <Button size="sm" icon="trash" variant="ghost" onClick={onClear} aria-label="Bỏ ảnh hiện tại">
            Bỏ ảnh
          </Button>
        )}
        {error && <Banner tone="error">{error}</Banner>}
      </div>
    );
  }

  return (
    <div
      className={`imageinput dropzone${dragOver ? ' is-over' : ''}${busy ? ' is-busy' : ''}`}
      onDragOver={(event) => {
        event.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
    >
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={onChange} />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={onChange} />
      <span className="dropzone__icon">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M3 16l5-5 4 4 3-3 6 6" />
          <circle cx="16.5" cy="8.5" r="1.5" />
        </svg>
      </span>
      <h2 className="dropzone__title">Thêm ảnh để bắt đầu</h2>
      <p className="dropzone__hint">Kéo thả ảnh vào đây, chọn file, chụp bằng camera điện thoại hoặc dán từ clipboard (Ctrl+V).</p>
      <div className="dropzone__actions">
        <Button variant="primary" icon="upload" onClick={() => fileRef.current?.click()}>
          Chọn ảnh
        </Button>
        <Button icon="camera" onClick={() => cameraRef.current?.click()}>
          Chụp ảnh
        </Button>
        <Button icon="clipboard" onClick={() => void paste()}>
          Dán ảnh
        </Button>
        {samples.map((item) => (
          <Button key={item.label} icon="sparkle" onClick={() => void accept(item.make(), item.label)}>
            {item.label}
          </Button>
        ))}
      </div>
      <p className="dropzone__note">Ảnh không bao giờ rời khỏi thiết bị — mọi tính toán chạy ngay trong trình duyệt.</p>
      {error && <Banner tone="error">{error}</Banner>}
    </div>
  );
}
