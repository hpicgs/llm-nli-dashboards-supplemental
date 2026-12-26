import { createPresenceOverlay } from '@ethivia/vacp-overlay';
import { elementPresenceTarget, observePresenceLayout } from '@ethivia/vacp-sdk/presence';

export function attachPresence({ runtime, provider, charts }) {
  const presence = createPresenceOverlay(runtime, { appearance: {
    labels: {
      human: 'Sie', agent: 'Assistent', dismiss: 'Schließen', conclusion: 'Ergebnis',
      looking: () => 'Ich prüfe das Dashboard.',
      leaving: () => 'Die Ansicht bleibt unverändert.',
      refreshing: () => 'Die Ansicht wird geladen.',
      updating: () => 'Ich aktualisiere die Ansicht.',
      updated: () => 'Ansicht aktualisiert.',
    },
  } });
  presence.attach(provider, {
    subscribe: invalidate => observePresenceLayout(document.querySelector('main'), invalidate),
    resolve({ ref, detail }) {
      const chart = charts.find(c => [c.root, c.handle, c.legend, c.hover].includes(ref));
      if (!chart) return null;
      const card = document.querySelector('[data-indicator-id="' + CSS.escape(chart.card.indicator.id) + '"]');
      if (!card) return null;
      let target;
      if (ref === chart.legend && Number.isInteger(detail?.seriesIndex)) {
        target = card.querySelector('.highcharts-legend-item.highcharts-series-' + detail.seriesIndex);
      }
      if (ref === chart.hover) target = card.querySelector('.highcharts-crosshair, .chart-tooltip');
      if (ref === chart.root && detail?.open != null) target = card.querySelector('.icon-button');
      return elementPresenceTarget(target || card, target ? 'exact' : 'region');
    },
  });
  return () => presence.dispose();
}
