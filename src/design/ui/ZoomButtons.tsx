// The zoom controls laid over the corner of a drawing.
import { t, type Locale } from '../../i18n';
import type { useZoom } from './useZoom';

export function ZoomButtons({ locale, zoom }: { locale: Locale; zoom: ReturnType<typeof useZoom> }) {
  const button = (label: 'view.zoomIn' | 'view.zoomOut', text: string, act: () => void) => (
    <button type="button" className="btn px-3 py-1" aria-label={t(locale, label)} title={t(locale, label)} onClick={act}>
      {text}
    </button>
  );
  return (
    <div className="absolute right-2 bottom-2 flex gap-1 print:hidden" title={t(locale, 'view.zoomHint')}>
      {button('view.zoomOut', '−', zoom.zoomOut)}
      {button('view.zoomIn', '+', zoom.zoomIn)}
      <button type="button" className="btn px-3 py-1" disabled={!zoom.zoomed} onClick={zoom.fit}>
        {t(locale, 'view.fit')}
      </button>
    </div>
  );
}
