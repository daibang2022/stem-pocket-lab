import { useEffect, useRef, useState } from 'react';
import type { ImageSource } from '../core/imagePrep';

/** Global Ctrl+V / ⌘V listener: pastes an image from the clipboard. Returns an error message if decoding failed. */
export function usePasteListener(onImage: (source: ImageSource, label: string) => Promise<void>, active: boolean): string | null {
  const [error, setError] = useState<string | null>(null);
  const handler = useRef(onImage);
  handler.current = onImage;

  useEffect(() => {
    if (!active) return;
    const onPaste = (event: ClipboardEvent): void => {
      const items = event.clipboardData?.items;
      if (!items) return;
      const file = [...items].find((item) => item.type.startsWith('image/'))?.getAsFile();
      if (!file) return;
      event.preventDefault();
      setError(null);
      handler.current(file, 'ảnh từ clipboard').catch((err) => setError(err instanceof Error ? err.message : String(err)));
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [active]);

  return error;
}
