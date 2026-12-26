// Calibration for two dual-axis charts whose aligned y-axis ticks the original (Highcharts, alignTicks) computes
// with a rule that could not be reconstructed from the configuration. Tick values were read from the original
// pages captured on 2026-10-13 (dashboards/reference). Keyed by CSV download id (same chart on several dashboards).
// All other charts compute their ticks from the configuration (src/charts/ticks.js).
export const TICK_OVERRIDES = {
  // ifo Exporterwartungen und RWI/ISL-Containerumschlag-Index (Außenhandel)
  'csv/b19380d6-a64d-42c7-9f21-28d010985fc3.csv': { 0: [-90, -60, -30, 0, 30], 1: [80, 100, 120, 140, 160] },
  // Gold- und Kupferpreis (Preise)
  'csv/2b87c03b-dabd-4aa4-b6f3-8d15cf06d35a.csv': { 0: [1200, 2400, 3600, 4800, 6000], 1: [0, 4000, 8000, 12000, 16000] },
};
