import {useEffect, useState} from 'react';
import {cancelRender, continueRender, delayRender, staticFile} from 'remotion';

/**
 * 加载 public 下的字体文件并在渲染前阻塞截图。
 * 未配置 fontFile 时直接返回 true，走系统字体。
 */
export function useFontFile(family: string, fontFile?: string): boolean {
  const [loaded, setLoaded] = useState(!fontFile);

  useEffect(() => {
    if (!fontFile || !family) {
      setLoaded(true);
      return;
    }

    let cancelled = false;
    let continued = false;
    const handle = delayRender(`加载字体 ${fontFile}`);
    const release = () => {
      if (continued) return;
      continued = true;
      continueRender(handle);
    };

    const face = new FontFace(family, `url(${staticFile(fontFile)})`);
    face
      .load()
      .then((resolved) => {
        if (cancelled) return;
        document.fonts.add(resolved);
        setLoaded(true);
        release();
      })
      .catch((err: unknown) => {
        release();
        cancelRender(err instanceof Error ? err : new Error(String(err)));
      });

    return () => {
      cancelled = true;
      release();
    };
  }, [family, fontFile]);

  return loaded;
}
