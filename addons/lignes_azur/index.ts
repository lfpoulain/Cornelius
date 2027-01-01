import {
  type AddonDefinition,
  type AddonPresentation,
  type ModuleSnapshot,
} from '#cornelius/addons';
import configSchema from './config.schema.json' with { type: 'json' };
import dataSchema from './data.schema.json' with { type: 'json' };
import stopsIndex from './stops-index.json' with { type: 'json' };
import scheduleData from './vence-schedule.json' with { type: 'json' };
import { decodeGtfsRtTripUpdates, type GtfsRtTripUpdate } from './gtfs-rt.js';

type LignesAzurConfig = {
  stopGroup: string;
  stopLabel: string;
  routeFilter: string | null;
};

type Departure = {
  id: string;
  line: string;
  headsign: string;
  expectedAt: string;
  realtime: boolean;
};

type ScheduleStatus = {
  lastCheckedAt: string;
  lastModified: string | null;
  updateAvailable: boolean;
};

type LignesAzurData = {
  stopLabel: string;
  departures: Departure[];
  alerts?: string[];
  scheduleStatus?: ScheduleStatus;
};

type StopEntry = {
  id: string;
  label: string;
  lat: number | null;
  lon: number | null;
  stopIds: string[];
  routes: string[];
};

type RouteInfo = {
  short: string;
  long: string;
};

const GTFS_RT_URL =
  'https://www.data.gouv.fr/api/1/datasets/r/af3f0734-ef07-468e-b8c9-aed97e4c8a32';
const GTFS_STATIC_URL = 'https://chouette.enroute.mobi/api/v1/datas/OpendataRLA/gtfs.zip';
const SCHEDULE_CHECK_INTERVAL_MS = 7 * 24 * 3600_000;
const REFERENCE_GTFS_LAST_MODIFIED = 'Sat, 26 Dec 2026 23:10:41 GMT';
const REFERENCE_GTFS_ETAG = 'W/"1d1261611b98848fbb03e63f5d61c688"';

let cachedScheduleStatus: ScheduleStatus | null = null;
let cachedScheduleCheckAt = 0;

async function checkGtfsScheduleUpdate(
  context: {
    http: {
      fetch(req: {
        url: string;
        method?: 'GET' | 'POST';
        timeoutMs?: number;
        maxBytes?: number;
        cacheMs?: number;
        signal: AbortSignal;
      }): Promise<{ status: number; headers: Record<string, string | string[] | undefined> }>;
    };
    signal: AbortSignal;
    now(): number;
  },
  force = false,
): Promise<ScheduleStatus | undefined> {
  const now = context.now();
  if (!force && cachedScheduleStatus && now - cachedScheduleCheckAt < SCHEDULE_CHECK_INTERVAL_MS) {
    return cachedScheduleStatus;
  }
  try {
    const res = await context.http.fetch({
      url: GTFS_STATIC_URL,
      method: 'GET',
      timeoutMs: 4000,
      maxBytes: 64,
      cacheMs: force ? 0 : SCHEDULE_CHECK_INTERVAL_MS,
      signal: context.signal,
    });
    if (res.status >= 200 && res.status < 400) {
      const lmRaw = res.headers['last-modified'];
      const etagRaw = res.headers['etag'];
      const lastModified = (Array.isArray(lmRaw) ? lmRaw[0] : lmRaw)?.trim() || null;
      const etag = (Array.isArray(etagRaw) ? etagRaw[0] : etagRaw)?.trim() || null;
      const changed =
        (lastModified !== null && lastModified !== REFERENCE_GTFS_LAST_MODIFIED) ||
        (etag !== null && etag !== REFERENCE_GTFS_ETAG);
      cachedScheduleStatus = {
        lastCheckedAt: new Date(now).toISOString(),
        lastModified,
        updateAvailable: changed,
      };
      cachedScheduleCheckAt = now;
      return cachedScheduleStatus;
    }
  } catch {
    // Ignore si le serveur open data est temporairement injoignable.
  }
  return cachedScheduleStatus ?? undefined;
}

const ROUTES = stopsIndex.routes as Record<string, RouteInfo>;
const STOPS = stopsIndex.stops as StopEntry[];
const STOP_BY_ID = new Map<string, StopEntry>(STOPS.map((s) => [s.id, s]));

const LEGACY_ALIASES: Record<string, { label: string; stopIds: string[]; routes: string[] }> = {
  vence_ara_all: {
    label: "Vence - L'Ara (tous arrêts)",
    stopIds: ['3059', '3239', '34672', '3186', '3146'],
    routes: ['09', '47', 'Exp3', 'NVN1'],
  },
  vence_ara: {
    label: "L'Ara",
    stopIds: ['3059', '3239', '34672'],
    routes: ['09', 'Exp3', 'NVN1'],
  },
  vence_halte_ara: {
    label: "Halte Routière de l'Ara",
    stopIds: ['3186', '3146'],
    routes: ['09', '47', 'Exp3', 'NVN1'],
  },
};

const VENCE_HEADSIGN_BY_TRIP = new Map<string, string>(
  scheduleData.departures.map((d) => [d.tripId, d.headsign || d.stopName]),
);

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

function resolveStopGroup(id: string | undefined | null): {
  id: string;
  label: string;
  stopIds: Set<string>;
  routes: string[];
} {
  const key = (id ?? '').trim() || 'vence_ara_all';
  const legacy = LEGACY_ALIASES[key];
  if (legacy) {
    return { id: key, label: legacy.label, stopIds: new Set(legacy.stopIds), routes: legacy.routes };
  }
  const found = STOP_BY_ID.get(key);
  if (found) {
    return {
      id: found.id,
      label: found.label,
      stopIds: new Set(found.stopIds),
      routes: found.routes,
    };
  }
  // Support direct raw stop_id fallback
  if (/^\d+$/.test(key)) {
    const byChild = STOPS.find((s) => s.stopIds.includes(key));
    if (byChild) {
      return {
        id: byChild.id,
        label: byChild.label,
        stopIds: new Set([key]),
        routes: byChild.routes,
      };
    }
    return { id: key, label: `Arrêt ${key}`, stopIds: new Set([key]), routes: [] };
  }
  const fallback = LEGACY_ALIASES.vence_ara_all!;
  return {
    id: 'vence_ara_all',
    label: fallback.label,
    stopIds: new Set(fallback.stopIds),
    routes: fallback.routes,
  };
}

function parseCoords(query: string): { lat: number; lon: number } | null {
  const m = /^\s*(-?\d{1,2}(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:[.,]\d+)?)\s*$/.exec(query);
  if (!m) return null;
  const lat = Number(m[1]!.replace(',', '.'));
  const lon = Number(m[2]!.replace(',', '.'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < 42 || lat > 45 || lon < 5 || lon > 9) return null;
  return { lat, lon };
}

function distanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function routeDisplay(routeId: string | undefined): { short: string; long: string } {
  const id = (routeId ?? '').trim();
  const info = ROUTES[id];
  if (info) return info;
  return { short: id || '?', long: '' };
}

function parisParts(ms: number) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(ms).map((p) => [p.type, p.value]));
  const ymd = `${parts.year}${parts.month}${parts.day}`;
  const weekdays: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return {
    ymd,
    dow: weekdays[parts.weekday ?? 'Mon'] ?? 1,
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
  };
}

function parisServiceTimeToMs(year: number, month: number, day: number, hhmmss: string): number {
  const [hStr, mStr, sStr] = hhmmss.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  const s = Number(sStr ?? 0);
  const baseUtc = Date.UTC(year, month - 1, day, 0, 0, 0) + (h * 3600 + m * 60 + s) * 1000;
  const probe = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris',
    timeZoneName: 'shortOffset',
  }).formatToParts(baseUtc);
  const tz = probe.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+1';
  const offsetH = Number(/GMT([+-]\d+)/.exec(tz)?.[1] ?? 1);
  return baseUtc - offsetH * 3600_000;
}

function serviceActive(serviceId: string, ymd: string, dow: number): boolean {
  const exc = (scheduleData.exceptions as Record<string, Record<string, number>>)[serviceId]?.[ymd];
  if (exc === 1) return true;
  if (exc === 2) return false;
  const cal = (
    scheduleData.calendars as Record<string, { days: boolean[]; start: string; end: string }>
  )[serviceId];
  if (!cal) return false;
  return ymd >= cal.start && ymd <= cal.end && Boolean(cal.days[dow]);
}

function formatClock(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
  }).format(Date.parse(iso));
}

function present(
  snapshot: ModuleSnapshot<LignesAzurData>,
  context: { now(): number; timeZone: string },
): AddonPresentation {
  const data = snapshot.data;
  const label = data?.stopLabel ?? "Lignes d'Azur";
  if (!data || data.departures.length === 0) {
    const emptyText = `Aucun prochain départ prévu à ${label}.`;
    return {
      title: `Lignes d'Azur · ${label}`,
      primaryValue: 'Aucun passage',
      subtitle: 'Prochains départs temps réel',
      description: emptyText,
      items: [],
      summary: emptyText,
    };
  }
  const now = context.now();
  const items = data.departures.slice(0, 6).map((d) => {
    const mins = Math.max(0, Math.round((Date.parse(d.expectedAt) - now) / 60_000));
    const when =
      mins === 0 ? 'à l’approche' : mins < 60 ? `${mins} min` : formatClock(d.expectedAt, context.timeZone);
    return {
      label: `Ligne ${d.line}${d.headsign ? ` → ${d.headsign}` : ''}`.slice(0, 64),
      value: `${when} (${formatClock(d.expectedAt, context.timeZone)})${d.realtime ? ' · temps réel' : ''}`,
    };
  });
  const first = data.departures[0]!;
  const firstMins = Math.max(0, Math.round((Date.parse(first.expectedAt) - now) / 60_000));
  const dest = first.headsign ? ` vers ${first.headsign}` : '';
  const alertText = data.alerts?.length ? ` Alerte : ${data.alerts.join(' ; ')}.` : '';
  const schedText = data.scheduleStatus?.updateAvailable
    ? ` Mise à jour des horaires GTFS disponible (${data.scheduleStatus.lastModified ?? 'nouvelle version'}).`
    : '';
  const summary =
    firstMins === 0
      ? `Le prochain passage ligne ${first.line}${dest} arrive à l’approche à ${label}.${alertText}${schedText}`
      : `Le prochain passage ligne ${first.line}${dest} part de ${label} dans ${firstMins} minutes à ${formatClock(first.expectedAt, context.timeZone)}.${alertText}${schedText}`;
  const descriptionParts = items.map((i) => `${i.label} : ${i.value}`);
  if (data.alerts?.length) descriptionParts.push(`Alertes : ${data.alerts.join(' ; ')}`);
  if (data.scheduleStatus?.updateAvailable)
    descriptionParts.push(
      `Horaires GTFS mis à jour (${data.scheduleStatus.lastModified ?? 'nouvelle version'})`,
    );
  return {
    title: `Lignes d'Azur · ${label}`,
    primaryValue:
      firstMins === 0
        ? `Ligne ${first.line} à l’approche`
        : `Ligne ${first.line} dans ${firstMins} min`,
    subtitle: data.alerts?.length
      ? `${data.departures.length} départs · ${data.alerts.length} alerte${data.alerts.length > 1 ? 's' : ''}`
      : `${data.departures.length} prochains départs`,
    description: descriptionParts.join(' ; '),
    items,
    summary,
  };
}

const addon: AddonDefinition<LignesAzurConfig, LignesAzurData> = {
  id: 'lignes_azur',
  apiVersion: 1,
  version: '2.1.0',
  sourceLabel: "Lignes d'Azur (Nice Côte d'Azur)",
  display: {
    name: "Bus et tram Lignes d'Azur",
    description:
      "Prochains passages temps réel Lignes d'Azur (Métropole Nice Côte d'Azur, sans clé API). Recherche d'arrêt par nom ou coordonnées GPS (lat,lon).",
    icon: 'bus',
    keywords: ['bus', 'tram', 'nice', 'vence', 'cagnes', 'lignes', 'azur', 'transport'],
    example: { label: "Bus Vence L'Ara", ref: 'vence-ara' },
    spoken: {
      head: 'les prochains bus ou trams',
      repeats: ['bus', 'tram', 'nice', 'lignes', 'azur'],
    },
  },
  configVersion: 1,
  configSchema,
  configDefaults: {
    stopGroup: 'vence_ara_all',
    stopLabel: "Vence - L'Ara (tous arrêts)",
    routeFilter: null,
  },
  dataSchema,
  dataVersion: 1,
  freshMs: 60_000,
  tools: [
    {
      name: 'read',
      description:
        "Lit les prochains départs de bus ou tram Lignes d'Azur (Métropole Nice Côte d'Azur) pour l'arrêt configuré et affiche la carte.",
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['instanceRef'],
        properties: {
          instanceRef: { type: ['string', 'null'] },
        },
      },
    },
    {
      name: 'check_schedule',
      description:
        "Vérifie immédiatement si les horaires officiels GTFS Lignes d'Azur ont changé depuis la dernière version embarquée.",
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['instanceRef'],
        properties: {
          instanceRef: { type: ['string', 'null'] },
        },
      },
    },
  ],
  search: {
    fields: [
      {
        kind: 'place',
        label: 'Arrêt',
        target: 'stopGroup',
        labelTarget: 'stopLabel',
        placeholder: "Nom d'arrêt (ex. Masséna, Gare Thiers, L'Ara) ou GPS (43.72,7.11)",
      },
      {
        kind: 'route',
        label: 'Ligne',
        target: 'routeFilter',
        dependsOn: 'stopGroup',
        placeholder: 'Toutes les lignes ou choisir une ligne',
        clearLabel: 'Toutes les lignes',
      },
    ],
    async find(input) {
      if (input.kind === 'place') {
        const raw = (input.query ?? '').trim();
        const coords = parseCoords(raw);
        if (coords) {
          return STOPS.filter((s) => s.lat !== null && s.lon !== null)
            .map((s) => ({
              stop: s,
              dist: distanceMeters(coords.lat, coords.lon, s.lat!, s.lon!),
            }))
            .sort((a, b) => a.dist - b.dist)
            .slice(0, 15)
            .map(({ stop, dist }) => {
              const dLabel = dist < 1000 ? `${Math.round(dist)} m` : `${(dist / 1000).toFixed(1)} km`;
              const rLabel = stop.routes.length ? `Lignes : ${stop.routes.slice(0, 8).join(', ')}` : '';
              return {
                id: stop.id,
                label: stop.label,
                detail: [dLabel, rLabel].filter(Boolean).join(' · '),
              };
            });
        }
        const q = normalize(raw);
        const results: { id: string; label: string; detail?: string }[] = [];
        if (!q || normalize("Vence - L'Ara (tous arrêts)").includes(q)) {
          results.push({
            id: 'vence_ara_all',
            label: "Vence - L'Ara (tous arrêts)",
            detail: 'Lignes : 09, 47, Exp3, NVN1',
          });
        }
        const matched = q
          ? STOPS.filter(
              (s) =>
                normalize(s.label).includes(q) ||
                s.routes.some((r) => normalize(r) === q),
            )
          : STOPS;
        // Prioritize exact prefix matches when searching by name.
        if (q) {
          matched.sort((a, b) => {
            const ap = normalize(a.label).startsWith(q) ? 0 : 1;
            const bp = normalize(b.label).startsWith(q) ? 0 : 1;
            return ap - bp || a.label.localeCompare(b.label, 'fr');
          });
        }
        for (const s of matched.slice(0, 24)) {
          results.push({
            id: s.id,
            label: s.label,
            detail: s.routes.length ? `Lignes : ${s.routes.slice(0, 10).join(', ')}` : undefined,
          });
        }
        return results;
      }
      if (input.kind === 'route') {
        const group = resolveStopGroup(String(input.values?.stopGroup ?? ''));
        const q = normalize(input.query ?? '');
        return group.routes
          .map((rid) => {
            const info = routeDisplay(rid);
            return {
              id: rid,
              label: info.long ? `Ligne ${info.short} · ${info.long}` : `Ligne ${info.short}`,
            };
          })
          .filter((o) => !q || normalize(o.label).includes(q) || normalize(o.id).includes(q));
      }
      return [];
    },
  },
  async collect(context) {
    const group = resolveStopGroup(context.config.stopGroup);
    const routeFilter = context.config.routeFilter?.trim() || null;
    const now = context.now();
    const { ymd, dow, year, month, day } = parisParts(now);

    const rtByTrip = new Map<string, GtfsRtTripUpdate>();
    const rtDepartures: Departure[] = [];
    const seen = new Set<string>();
    const alertsSet = new Set<string>();

    try {
      const res = await context.http.fetch({
        url: GTFS_RT_URL,
        timeoutMs: 5000,
        maxBytes: 2 * 1024 * 1024,
        cacheMs: 30_000,
        signal: context.signal,
      });
      if (res.status === 200 && res.bytes) {
        for (const u of decodeGtfsRtTripUpdates(res.bytes())) {
          if (u.tripId) rtByTrip.set(u.tripId, u);
          if (routeFilter && u.routeId !== routeFilter) continue;
          for (const s of u.stops) {
            if (!group.stopIds.has(s.stopId)) continue;
            if (s.departureDelay !== undefined && s.departureDelay >= 300) {
              const mins = Math.round(s.departureDelay / 60);
              const rInfo = routeDisplay(u.routeId);
              alertsSet.add(`Retard ligne ${rInfo.short} : +${mins} min`.slice(0, 160));
            }
            if (!s.departureTime) continue;
            const expectedMs = s.departureTime * 1000;
            if (expectedMs < now - 60_000 || expectedMs > now + 6 * 3600_000) continue;
            const id = `${u.tripId}:${s.stopId}`.slice(0, 128);
            if (seen.has(id)) continue;
            seen.add(id);
            const rInfo = routeDisplay(u.routeId);
            const headsign =
              VENCE_HEADSIGN_BY_TRIP.get(u.tripId) || rInfo.long || group.label;
            rtDepartures.push({
              id,
              line: rInfo.short,
              headsign,
              expectedAt: new Date(expectedMs).toISOString(),
              realtime: true,
            });
          }
        }
      }
    } catch {
      // Repli sur horaires théoriques si le flux temps réel est indisponible.
    }

    const upcoming: Departure[] = [...rtDepartures];

    // Complète avec les horaires théoriques embarqués pour les arrêts de Vence L'Ara.
    for (const dep of scheduleData.departures) {
      if (!group.stopIds.has(dep.stopId)) continue;
      if (routeFilter && dep.line !== routeFilter) continue;
      if (!serviceActive(dep.serviceId, ymd, dow)) continue;
      const id = `${dep.tripId}:${dep.stopId}`.slice(0, 128);
      if (seen.has(id)) continue;

      let expectedMs = parisServiceTimeToMs(year, month, day, dep.time);
      let realtime = false;
      const rt = rtByTrip.get(dep.tripId);
      if (rt) {
        const stopUpdate = rt.stops.find((s) => s.stopId === dep.stopId) ?? rt.stops[0];
        if (stopUpdate?.departureTime) {
          expectedMs = stopUpdate.departureTime * 1000;
          realtime = true;
        } else if (stopUpdate?.departureDelay !== undefined) {
          expectedMs += stopUpdate.departureDelay * 1000;
          realtime = true;
        }
      }
      if (expectedMs < now - 60_000 || expectedMs > now + 6 * 3600_000) continue;

      seen.add(id);
      upcoming.push({
        id,
        line: dep.line,
        headsign: dep.headsign || dep.stopName,
        expectedAt: new Date(expectedMs).toISOString(),
        realtime,
      });
    }

    upcoming.sort((a, b) => Date.parse(a.expectedAt) - Date.parse(b.expectedAt));
    const departures = upcoming.slice(0, 8);
    const alerts = [...alertsSet].slice(0, 5);
    const scheduleStatus = await checkGtfsScheduleUpdate(context, false);
    return {
      data: {
        stopLabel: context.config.stopLabel || group.label,
        departures,
        ...(alerts.length ? { alerts } : {}),
        ...(scheduleStatus ? { scheduleStatus } : {}),
      },
      empty: departures.length === 0,
      source: { provider: 'lignes-azur-gtfs-rt', sourceId: group.id },
    };
  },
  ambient: {
    present(snapshot, context) {
      const card = present(snapshot, context);
      const minute = (Math.floor(context.now() / 60_000) + 1) * 60_000;
      const items = card.items.slice(0, 3);
      const alerts = snapshot.data?.alerts ?? [];
      if (alerts.length > 0) {
        items.push({ label: 'Info trafic', value: alerts[0]! });
      } else if (snapshot.data?.scheduleStatus?.updateAvailable) {
        items.push({
          label: 'Horaires GTFS',
          value: 'Mise à jour disponible',
        });
      }
      return {
        layout: 'list',
        title: card.title,
        value: items.length ? null : card.primaryValue,
        subtitle: alerts.length ? 'Perturbation signalée' : card.subtitle,
        items,
        ...(items.length ? { refreshAt: new Date(minute).toISOString() } : {}),
      };
    },
  },
  present,
};

export default addon;
