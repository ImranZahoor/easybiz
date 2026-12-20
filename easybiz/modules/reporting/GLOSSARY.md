# Reporting

The `reporting` module: a cross-module analytics layer. It reads from other modules' data/events to build dashboards and reports; it owns no source data (same principle as the EMR read-model).

## Language

**Report**:
A defined, parameterised view over one or more modules' data, rendered on demand or scheduled.
_Avoid_: Export (a delivery format), extract

**Dashboard**:
A curated set of live metrics/visuals for a role or area.
_Avoid_: Panel, screen

**KPI**:
A tracked performance measure with a target, surfaced on dashboards and compliance reports.
_Avoid_: Metric (broader), indicator
