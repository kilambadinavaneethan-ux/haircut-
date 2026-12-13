# Map & Geolocation Setup

## Provider Strategy

QuickCut uses **free OpenFreeMap vector/raster tiles** via WebView HTML/JS builders in `@quickcut/shared` (`buildFreeMapHtml`, `buildFreeMapCommandScript`) with zero paid Google Maps SDK keys or per-tile billing dependencies.

## Implemented Modes Across Apps

1. **Customer App (`apps/customer`)**:
   - GPS resolution (`resolveDeviceCoordinates`) with resilient fallback: balanced accuracy -> low accuracy -> cached last-known position -> manual location presets (Chennai, Coimbatore, Madurai, Trichy, Salem, Tirunelveli) and manual map/search fallback.
   - Geographically scoped nearby shop queries (`nearbyRadiusKm`) returning estimated travel distance + estimated wait (`Travel + Wait` total time) plus Open/Closed status, offers, and directions handoff.
2. **Staff App (`apps/staff`)**:
   - Workplace shop location and directions shortcut from the Profile workspace.
3. **Owner Web & Mobile (`apps/owner`, `apps/owner/mobile`)**:
   - Interactive picker mode (`buildFreeMapHtml` picker) allowing owners to pin/drag exact `latitude` and `longitude` coordinates and update shop `city` / `district` metadata.
4. **Admin Web & Mobile (`apps/admin`, `apps/admin/mobile`)**:
   - Network-wide map view color-coded by status (`pending`, `approved`, `suspended`) with district, city, status, and keyword search filters.

## Operational Considerations

- Respect OpenFreeMap community fair-use attribution displayed in map HTML templates.
- Graceful degradation when GPS is disabled, permission is denied, or network is offline (`stale` / cached shop coordinates preserved without zeroing out queues).
