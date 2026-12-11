import React, { useMemo, useRef, useState } from 'react';
import { Compass, MapPin, Minus, Plus, RotateCcw } from 'lucide-react';
import type {
  BiblicalPlaceRecord,
  CuratedStudyMapConfig,
  MapRegionOverlayId,
} from '../data/types';

interface StudyAtlasMapProps {
  config: CuratedStudyMapConfig;
  chapterPlaces?: BiblicalPlaceRecord[];
  versePlaceIds?: Set<string>;
  onSelectScripture?: (ref: string) => void;
}

interface MapPinItem {
  id: string;
  name: string;
  lat: number;
  lon: number;
  modernName?: string;
  confidence?: string;
  role?: string;
  refs: string[];
  isVerseMatch: boolean;
  isMajor: boolean;
}

// Accurate simplified coastlines & waterways of the Eastern Mediterranean & Ancient Near East
// Coordinates in [lon, lat]
const LAND_POLYGONS: { name: string; points: [number, number][] }[] = [
  // Levant, Sinai, Arabia, Mesopotamia, Anatolia, Greece, Italy landmass backdrop
  {
    name: 'eurasia-africa-east',
    points: [
      [8.0, 46.5],
      [12.5, 45.6],
      [14.2, 44.8],
      [16.5, 43.2],
      [19.4, 41.2],
      [20.2, 39.2],
      [21.4, 38.3],
      [22.5, 36.5],
      [24.0, 37.7],
      [23.3, 39.2],
      [22.9, 40.6],
      [24.9, 40.9],
      [26.2, 40.5],
      [27.2, 41.2],
      [29.0, 41.2],
      [31.5, 41.6],
      [35.2, 42.0],
      [41.5, 41.5],
      [48.5, 40.5],
      [56.5, 38.0],
      [56.5, 23.0],
      [51.5, 24.5],
      [48.2, 29.9], // Persian Gulf head
      [49.8, 27.0],
      [51.5, 24.0],
      [38.5, 23.0],
      [35.0, 29.52], // Gulf of Aqaba head
      [34.4, 28.0], // Sinai tip
      [33.5, 28.9],
      [32.55, 29.97], // Gulf of Suez head
      [32.3, 31.25], // Port Said / Nile Delta east
      [31.2, 31.5], // Delta north
      [29.9, 31.2], // Alexandria
      [25.2, 31.6],
      [19.5, 31.0],
      [11.0, 33.2],
      [8.0, 37.0],
      [8.0, 23.0],
      [56.5, 23.0],
      [56.5, 46.5],
    ],
  },
];

// Clean water bodies drawn over the warm parchment landmass so coastlines look crisp at any zoom
const MEDITERRANEAN_SEA: [number, number][] = [
  [8.0, 44.5],
  [10.2, 44.0],
  [11.8, 42.1],
  [13.6, 41.2],
  [15.8, 38.0],
  [16.8, 40.4],
  [18.4, 40.1],
  [15.9, 41.9],
  [13.8, 43.6],
  [12.4, 45.4],
  [13.7, 45.6],
  [15.4, 43.9],
  [18.1, 42.6],
  [19.4, 40.5],
  [20.8, 38.9],
  [21.5, 37.6],
  [22.4, 36.4],
  [23.5, 37.0],
  [24.0, 37.7],
  [23.1, 38.4],
  [23.4, 39.2],
  [22.6, 40.4],
  [23.9, 40.2],
  [24.4, 40.9],
  [25.9, 40.8],
  [26.2, 40.1],
  [27.0, 39.5],
  [26.7, 38.9],
  [27.1, 38.4],
  [27.2, 37.9],
  [27.5, 37.0],
  [28.9, 36.6],
  [30.6, 36.8],
  [32.5, 36.1],
  [34.6, 36.8],
  [36.0, 36.8],
  [35.9, 36.1],
  [35.75, 35.5],
  [35.9, 34.8],
  [35.5, 33.9], // Beirut
  [35.2, 33.27], // Tyre
  [35.09, 32.92], // Acco
  [34.97, 32.82], // Mt Carmel
  [34.89, 32.5], // Caesarea
  [34.75, 32.05], // Joppa
  [34.56, 31.67], // Ashkelon
  [34.44, 31.5], // Gaza
  [34.22, 31.3], // Raphia
  [33.8, 31.14], // Brook of Egypt
  [32.5, 31.18],
  [31.8, 31.5],
  [30.9, 31.55],
  [29.9, 31.2],
  [27.2, 31.4],
  [24.0, 32.1],
  [19.5, 31.2],
  [15.1, 32.3],
  [11.0, 33.2],
  [10.2, 36.8],
  [8.0, 37.2],
];

const ISLAND_POLYGONS: [number, number][][] = [
  // Cyprus
  [
    [32.3, 35.05],
    [33.3, 35.35],
    [34.55, 35.68],
    [33.95, 34.98],
    [33.0, 34.65],
    [32.4, 34.78],
  ],
  // Crete
  [
    [23.55, 35.5],
    [24.8, 35.42],
    [26.25, 35.28],
    [26.15, 35.02],
    [24.6, 34.98],
    [23.55, 35.22],
  ],
  // Sicily
  [
    [12.45, 38.0],
    [15.65, 38.25],
    [15.1, 36.7],
    [13.4, 37.35],
  ],
  // Malta
  [
    [14.22, 35.98],
    [14.56, 35.88],
    [14.42, 35.8],
    [14.28, 35.88],
  ],
  // Rhodes
  [
    [27.7, 36.15],
    [28.22, 36.44],
    [28.05, 35.95],
  ],
  // Patmos
  [
    [26.5, 37.36],
    [26.6, 37.34],
    [26.56, 37.28],
    [26.5, 37.3],
  ],
];

const RED_SEA_POLY: [number, number][] = [
  [32.55, 29.97],
  [33.6, 28.6],
  [34.25, 27.75],
  [34.6, 28.4],
  [35.0, 29.52],
  [35.15, 29.45],
  [34.8, 28.1],
  [35.5, 26.8],
  [38.0, 23.0],
  [35.2, 23.0],
  [33.5, 27.2],
  [32.35, 29.5],
];

const PERSIAN_GULF_POLY: [number, number][] = [
  [48.1, 29.95],
  [50.2, 29.5],
  [52.8, 27.0],
  [56.2, 26.5],
  [56.2, 24.0],
  [51.2, 24.5],
  [49.5, 27.5],
  [47.95, 29.4],
];

const SEA_OF_GALILEE: [number, number][] = [
  [35.56, 32.88],
  [35.63, 32.89],
  [35.65, 32.82],
  [35.63, 32.73],
  [35.57, 32.71],
  [35.54, 32.78],
  [35.53, 32.84],
];

const DEAD_SEA: [number, number][] = [
  [35.47, 31.76],
  [35.58, 31.75],
  [35.57, 31.48],
  [35.5, 31.32],
  [35.53, 31.14],
  [35.42, 31.05],
  [35.37, 31.25],
  [35.41, 31.52],
];

const RIVERS: { name: string; points: [number, number][] }[] = [
  {
    name: 'Jordan River',
    points: [
      [35.64, 33.24],
      [35.62, 33.05],
      [35.6, 32.89],
      [35.58, 32.71],
      [35.56, 32.45],
      [35.55, 32.15],
      [35.53, 31.76],
    ],
  },
  {
    name: 'Nile River',
    points: [
      [31.2, 25.5],
      [31.15, 27.5],
      [31.23, 30.05],
      [31.8, 31.45],
    ],
  },
  {
    name: 'Nile West Branch',
    points: [
      [31.23, 30.05],
      [30.4, 31.4],
    ],
  },
  {
    name: 'Euphrates River',
    points: [
      [38.8, 38.2],
      [38.05, 36.85],
      [39.0, 35.9],
      [40.7, 34.8],
      [42.8, 33.9],
      [44.42, 32.54],
      [46.1, 31.05],
      [47.9, 30.0],
    ],
  },
  {
    name: 'Tigris River',
    points: [
      [40.2, 37.9],
      [43.15, 36.35],
      [43.65, 34.6],
      [44.4, 33.3],
      [46.2, 32.1],
      [47.9, 30.0],
    ],
  },
];

interface RegionOverlayShape {
  label: string;
  labelCoord: [number, number];
  fill: string;
  stroke: string;
  points: [number, number][];
}

const REGION_OVERLAYS: Partial<Record<MapRegionOverlayId, RegionOverlayShape[]>> = {
  'herod-tetrarchies': [
    {
      label: 'GALILEE',
      labelCoord: [35.3, 32.83],
      fill: 'rgba(182, 207, 166, 0.55)',
      stroke: '#6D8C62',
      points: [
        [35.09, 32.95],
        [35.56, 33.05],
        [35.57, 32.68],
        [35.22, 32.56],
        [35.02, 32.72],
      ],
    },
    {
      label: 'PHILIP',
      labelCoord: [35.82, 33.05],
      fill: 'rgba(235, 215, 160, 0.58)',
      stroke: '#B59449',
      points: [
        [35.56, 33.32],
        [36.05, 33.25],
        [36.02, 32.78],
        [35.63, 32.74],
      ],
    },
    {
      label: 'SAMARIA',
      labelCoord: [35.2, 32.25],
      fill: 'rgba(166, 198, 154, 0.52)',
      stroke: '#5C7E55',
      points: [
        [34.89, 32.52],
        [35.55, 32.48],
        [35.53, 32.04],
        [34.82, 32.08],
      ],
    },
    {
      label: 'JUDEA & IDUMEA',
      labelCoord: [35.05, 31.52],
      fill: 'rgba(155, 190, 146, 0.56)',
      stroke: '#4E7249',
      points: [
        [34.82, 32.08],
        [35.53, 32.04],
        [35.42, 31.12],
        [34.48, 31.18],
        [34.48, 31.65],
      ],
    },
    {
      label: 'PEREA',
      labelCoord: [35.72, 31.95],
      fill: 'rgba(186, 206, 174, 0.48)',
      stroke: '#728D6A',
      points: [
        [35.56, 32.45],
        [35.88, 32.35],
        [35.85, 31.42],
        [35.56, 31.45],
      ],
    },
    {
      label: 'DECAPOLIS',
      labelCoord: [35.88, 32.52],
      fill: 'rgba(216, 207, 188, 0.58)',
      stroke: '#9B8F75',
      points: [
        [35.63, 32.74],
        [36.08, 32.72],
        [36.08, 32.15],
        [35.8, 32.25],
        [35.57, 32.55],
      ],
    },
  ],
  'judea-samaria': [
    {
      label: 'GALILEE',
      labelCoord: [35.33, 32.82],
      fill: 'rgba(182, 207, 166, 0.55)',
      stroke: '#6D8C62',
      points: [
        [35.09, 32.96],
        [35.57, 33.02],
        [35.57, 32.64],
        [35.12, 32.58],
      ],
    },
    {
      label: 'SAMARIA',
      labelCoord: [35.22, 32.26],
      fill: 'rgba(232, 219, 182, 0.56)',
      stroke: '#AD9456',
      points: [
        [34.92, 32.5],
        [35.54, 32.48],
        [35.52, 32.02],
        [34.84, 32.05],
      ],
    },
    {
      label: 'JUDEA',
      labelCoord: [35.12, 31.68],
      fill: 'rgba(166, 198, 154, 0.55)',
      stroke: '#4E7249',
      points: [
        [34.84, 32.05],
        [35.52, 32.02],
        [35.42, 31.42],
        [34.72, 31.45],
      ],
    },
  ],
  'divided-kingdom': [
    {
      label: 'ISRAEL (NORTH)',
      labelCoord: [35.32, 32.52],
      fill: 'rgba(176, 202, 164, 0.55)',
      stroke: '#5E8054',
      points: [
        [34.95, 32.85],
        [35.72, 33.24],
        [35.85, 32.1],
        [35.02, 31.92],
      ],
    },
    {
      label: 'JUDAH (SOUTH)',
      labelCoord: [35.12, 31.52],
      fill: 'rgba(235, 212, 165, 0.58)',
      stroke: '#A8741F',
      points: [
        [34.78, 31.92],
        [35.5, 31.88],
        [35.4, 31.1],
        [34.65, 31.18],
      ],
    },
    {
      label: 'EDOM',
      labelCoord: [35.48, 30.52],
      fill: 'rgba(222, 186, 168, 0.56)',
      stroke: '#9E5A46',
      points: [
        [35.2, 31.02],
        [35.85, 30.95],
        [35.75, 30.18],
        [35.1, 30.22],
      ],
    },
  ],
  'near-east-persia': [
    {
      label: 'YEHUD',
      labelCoord: [35.2, 31.5],
      fill: 'rgba(168, 200, 158, 0.65)',
      stroke: '#22584B',
      points: [
        [34.7, 32.0],
        [35.6, 32.0],
        [35.55, 31.3],
        [34.65, 31.3],
      ],
    },
    {
      label: 'BABYLONIA',
      labelCoord: [44.6, 32.1],
      fill: 'rgba(232, 214, 174, 0.45)',
      stroke: '#A8741F',
      points: [
        [42.8, 33.5],
        [46.8, 33.2],
        [47.6, 30.4],
        [43.4, 31.0],
      ],
    },
    {
      label: 'PERSIA & ELAM',
      labelCoord: [50.4, 31.5],
      fill: 'rgba(224, 205, 178, 0.45)',
      stroke: '#946B3C',
      points: [
        [47.5, 34.5],
        [53.8, 33.8],
        [53.6, 28.8],
        [47.6, 30.2],
      ],
    },
  ],
};

function kmPerDegreeLon(lat: number): number {
  return 111.32 * Math.cos((lat * Math.PI) / 180);
}

export const StudyAtlasMap: React.FC<StudyAtlasMapProps> = ({
  config,
  chapterPlaces = [],
  versePlaceIds,
  onSelectScripture,
}) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  const svgW = 860;
  const svgH = 560;
  const { minLat, maxLat, minLon, maxLon } = config.bounds;
  const midLat = (minLat + maxLat) / 2;
  const cosLat = Math.max(0.45, Math.cos((midLat * Math.PI) / 180));

  const project = useMemo(() => {
    const lonSpan = Math.max(0.25, maxLon - minLon);
    const latSpan = Math.max(0.25, maxLat - minLat);
    const bottomPad = 48;
    const usableH = svgH - bottomPad;
    const scaleX = svgW / (lonSpan * cosLat);
    const scaleY = usableH / latSpan;
    const scale = Math.min(scaleX, scaleY);
    const usedW = lonSpan * cosLat * scale;
    const usedH = latSpan * scale;
    const offsetX = (svgW - usedW) / 2;
    const offsetY = (usableH - usedH) / 2;

    return (lon: number, lat: number): [number, number] => {
      const x = offsetX + (lon - minLon) * cosLat * scale;
      const y = offsetY + (maxLat - lat) * scale;
      return [Number(x.toFixed(1)), Number(y.toFixed(1))];
    };
  }, [minLat, maxLat, minLon, maxLon, cosLat]);

  const toPath = (pts: [number, number][], close = true): string => {
    if (pts.length === 0) return '';
    return (
      pts
        .map(([lon, lat], i) => {
          const [x, y] = project(lon, lat);
          return `${i === 0 ? 'M' : 'L'}${x},${y}`;
        })
        .join(' ') + (close ? ' Z' : '')
    );
  };

  // Merge curated pins + geocoded OpenBible chapter places inside view bounds (deduped cleanly)
  const pins = useMemo<MapPinItem[]>(() => {
    const out: MapPinItem[] = [];
    const seenNames = new Set<string>();

    const GENERIC_REGION_NAMES = new Set([
      'east',
      'west',
      'north',
      'south',
      'judea',
      'judah',
      'galilee',
      'samaria',
      'perea',
      'idumea',
      'israel',
      'egypt',
      'syria',
    ]);
    const hasRegionOverlays = Boolean(config.regionOverlayId);

    // 1. Add verse/chapter geocoded places first so verse highlights always shine
    for (const p of chapterPlaces) {
      if (
        p.lat < minLat - 0.15 ||
        p.lat > maxLat + 0.15 ||
        p.lon < minLon - 0.15 ||
        p.lon > maxLon + 0.15
      ) {
        continue;
      }
      const key = p.name.toLowerCase();
      if (
        hasRegionOverlays &&
        (p.type === 'region' || p.type === 'people group' || GENERIC_REGION_NAMES.has(key))
      ) {
        continue;
      }
      if (seenNames.has(key)) continue;
      seenNames.add(key);
      const isVerseMatch = Boolean(versePlaceIds?.has(p.id));
      out.push({
        id: p.id,
        name: p.name,
        lat: p.lat,
        lon: p.lon,
        modernName: p.modernName,
        confidence: p.confidence,
        role: p.comment || `${p.type} · ${p.verseCount} Bible occurrences`,
        refs: p.sampleRefs,
        isVerseMatch,
        isMajor: isVerseMatch || p.verseCount >= 18,
      });
    }

    // 2. Add curated map pins (enriching or adding flagship landmarks)
    for (const cp of config.customPins || []) {
      const key = cp.name.toLowerCase().replace(/\s*\(.*?\)/g, '').trim();
      const existing = out.find((item) => item.name.toLowerCase() === key);
      if (existing) {
        if (cp.role) existing.role = cp.role;
        if (cp.refs && cp.refs.length > 0) {
          existing.refs = [...new Set([...cp.refs, ...existing.refs])].slice(0, 8);
        }
        if (cp.major) existing.isMajor = true;
      } else {
        out.push({
          id: cp.id,
          name: cp.name,
          lat: cp.lat,
          lon: cp.lon,
          role: cp.role,
          refs: cp.refs || [],
          isVerseMatch: false,
          isMajor: Boolean(cp.major),
        });
      }
    }

    return out.slice(0, 26);
  }, [
    chapterPlaces,
    config.customPins,
    config.regionOverlayId,
    maxLat,
    maxLon,
    minLat,
    minLon,
    versePlaceIds,
  ]);

  const [selectedPinId, setSelectedPinId] = useState<string | null>(() => {
    const firstVerse = pins.find((p) => p.isVerseMatch);
    return firstVerse?.id || pins[0]?.id || null;
  });

  const selectedPin = pins.find((p) => p.id === selectedPinId) || pins[0] || null;

  // Dynamic scale bar calculation
  const scaleBar = useMemo(() => {
    const [x1] = project(minLon, midLat);
    const [x2] = project(minLon + 1, midLat);
    const pxPerKm = Math.abs(x2 - x1) * zoom / kmPerDegreeLon(midLat);
    const candidatesKm = [10, 20, 40, 50, 100, 200, 400, 600];
    let chosenKm = 40;
    for (const km of candidatesKm) {
      const w = km * pxPerKm;
      if (w >= 65 && w <= 170) {
        chosenKm = km;
        break;
      }
    }
    const widthPx = Math.max(48, Math.min(180, Math.round(chosenKm * pxPerKm)));
    const miles = Math.round(chosenKm * 0.621371);
    return { km: chosenKm, miles, widthPx };
  }, [minLon, midLat, project, zoom]);

  const overlays = config.regionOverlayId ? REGION_OVERLAYS[config.regionOverlayId] || [] : [];

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((e.target as HTMLElement).closest('[data-map-pin="true"]')) return;
    setDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({ x: dragStartRef.current.px + dx, y: dragStartRef.current.py + dy });
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragStartRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 0.85;
    setZoom((z) => Math.min(4, Math.max(1, Number((z * factor).toFixed(2)))));
  };

  const handleSvgKeyDown = (e: React.KeyboardEvent<SVGSVGElement>) => {
    if ((e.target as HTMLElement).closest('[data-map-pin="true"]')) return;
    const step = e.shiftKey ? 80 : 32;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setPan((p) => ({ x: p.x + step, y: p.y }));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setPan((p) => ({ x: p.x - step, y: p.y }));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setPan((p) => ({ x: p.x, y: p.y + step }));
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setPan((p) => ({ x: p.x, y: p.y - step }));
    }
  };

  return (
    <div className="atlas-shell">
      <div className="atlas-toolbar no-print">
        <span className="eyebrow" style={{ color: 'var(--gold)' }}>
          {config.era}
        </span>
        <div className="chip-row" style={{ gap: 6 }}>
          <button
            type="button"
            className="icon-btn"
            aria-label="Zoom out map"
            onClick={() => setZoom((z) => Math.max(1, Number((z / 1.25).toFixed(2))))}
          >
            <Minus size={14} />
          </button>
          <span className="mono" style={{ fontSize: 11.5, minWidth: 40, textAlign: 'center' }}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className="icon-btn"
            aria-label="Zoom in map"
            onClick={() => setZoom((z) => Math.min(4, Number((z * 1.25).toFixed(2))))}
          >
            <Plus size={14} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Reset map view"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
          >
            <RotateCcw size={14} />
          </button>
        </div>
      </div>

      <div className="atlas-viewport" data-testid="study-atlas-map">
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className={`atlas-svg ${dragging ? 'is-dragging' : ''}`}
          role="region"
          tabIndex={0}
          aria-label={`Interactive Biblical Study Map: ${config.era}. Use Arrow keys to pan, Ctrl+scroll or buttons to zoom.`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          onWheel={handleWheel}
          onKeyDown={handleSvgKeyDown}
        >
          <title>{`Interactive Biblical Study Map: ${config.era}`}</title>
          <defs>
            <linearGradient id="atlas-land-grad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F2EBDC" />
              <stop offset="100%" stopColor="#E6DCC6" />
            </linearGradient>
            <linearGradient id="atlas-sea-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#CEE1EC" />
              <stop offset="100%" stopColor="#BED5E3" />
            </linearGradient>
          </defs>

          {/* Warm Parchment Land Base */}
          <rect width={svgW} height={svgH} fill="url(#atlas-land-grad)" />

          <g
            transform={`translate(${svgW / 2 + pan.x}, ${svgH / 2 + pan.y}) scale(${zoom}) translate(${-svgW / 2}, ${-svgH / 2})`}
          >
            {/* Subtle Latitude/Longitude Graticule */}
            {Array.from({ length: 12 }, (_, i) => {
              const lat = Math.floor(minLat) + i * 2;
              if (lat > maxLat + 2) return null;
              const [, y] = project(minLon, lat);
              return (
                <line
                  key={`lat-${lat}`}
                  x1={-400}
                  x2={svgW + 400}
                  y1={y}
                  y2={y}
                  stroke="rgba(120, 110, 90, 0.14)"
                  strokeWidth={0.8 / zoom}
                  strokeDasharray="4 4"
                />
              );
            })}

            {/* Landmass fallback */}
            {LAND_POLYGONS.map((lp) => (
              <path key={lp.name} d={toPath(lp.points)} fill="url(#atlas-land-grad)" />
            ))}

            {/* Major Seas */}
            <path
              d={toPath(MEDITERRANEAN_SEA)}
              fill="url(#atlas-sea-grad)"
              stroke="#8BAEC2"
              strokeWidth={1.1 / zoom}
            />
            <path
              d={toPath(RED_SEA_POLY)}
              fill="url(#atlas-sea-grad)"
              stroke="#8BAEC2"
              strokeWidth={1 / zoom}
            />
            <path
              d={toPath(PERSIAN_GULF_POLY)}
              fill="url(#atlas-sea-grad)"
              stroke="#8BAEC2"
              strokeWidth={1 / zoom}
            />

            {/* Islands */}
            {ISLAND_POLYGONS.map((isl, idx) => (
              <path
                key={`isl-${idx}`}
                d={toPath(isl)}
                fill="#EFE8D7"
                stroke="#8BAEC2"
                strokeWidth={0.9 / zoom}
              />
            ))}

            {/* Historical Territory Overlays */}
            {overlays.map((ov) => {
              const [lx, ly] = project(ov.labelCoord[0], ov.labelCoord[1]);
              return (
                <g key={ov.label}>
                  <path
                    d={toPath(ov.points)}
                    fill={ov.fill}
                    stroke={ov.stroke}
                    strokeWidth={1.2 / zoom}
                  />
                  <text
                    x={lx}
                    y={ly}
                    textAnchor="middle"
                    fill="#3E4B42"
                    fontSize={11.5 / Math.sqrt(zoom)}
                    fontWeight={700}
                    letterSpacing="1.6"
                    style={{ fontFamily: 'var(--sans)', pointerEvents: 'none', opacity: 0.78 }}
                  >
                    {ov.label}
                  </text>
                </g>
              );
            })}

            {/* Inland Seas & Rivers */}
            {RIVERS.map((rv) => (
              <path
                key={rv.name}
                d={toPath(rv.points, false)}
                fill="none"
                stroke="#6E9FB8"
                strokeWidth={1.5 / zoom}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
            <path
              d={toPath(SEA_OF_GALILEE)}
              fill="#B9D5E6"
              stroke="#6E9FB8"
              strokeWidth={0.9 / zoom}
            />
            <path
              d={toPath(DEAD_SEA)}
              fill="#B9D5E6"
              stroke="#6E9FB8"
              strokeWidth={0.9 / zoom}
            />

            {/* Historical Routes */}
            {(config.routes || []).map((route, rIdx) => (
              <path
                key={`route-${rIdx}`}
                d={toPath(route.points, false)}
                fill="none"
                stroke={route.color}
                strokeWidth={2.4 / zoom}
                strokeDasharray={route.dashed ? `${6 / zoom} ${4 / zoom}` : undefined}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}

            {/* Water Labels */}
            {(() => {
              const [mx, my] = project(
                Math.min(34.2, (minLon + maxLon) / 2 - (maxLon - minLon) * 0.22),
                Math.max(31.8, Math.min(35.8, midLat)),
              );
              return (
                <text
                  x={mx}
                  y={my}
                  textAnchor="middle"
                  fill="#4B748C"
                  fontSize={12.5 / Math.sqrt(zoom)}
                  fontStyle="italic"
                  style={{ fontFamily: 'var(--serif)', pointerEvents: 'none', opacity: 0.85 }}
                >
                  Mediterranean Sea
                </text>
              );
            })()}

            {/* Interactive City & Site Pins with Label Collision Avoidance */}
            {(() => {
              const placedBoxes: { x1: number; y1: number; x2: number; y2: number }[] = [];
              const invZoom = 1 / Math.sqrt(zoom);

              return pins.map((pin) => {
                const [x, y] = project(pin.lon, pin.lat);
                const isSelected = selectedPin?.id === pin.id;
                const fill = pin.isVerseMatch
                  ? '#A8741F'
                  : isSelected
                    ? '#1A463B'
                    : '#22584B';
                const radius = (pin.isVerseMatch ? 6.8 : pin.isMajor ? 5.6 : 4.4) * invZoom;
                const fontSize = (pin.isMajor || isSelected ? 13 : 11.5) * invZoom;
                const estW = Math.max(40, pin.name.length * fontSize * 0.62);
                const estH = fontSize * 1.25;

                // Try right, left, below-right, above-right to avoid overlapping earlier labels
                const candidates: {
                  dx: number;
                  dy: number;
                  anchor: 'start' | 'end' | 'middle';
                  box: { x1: number; y1: number; x2: number; y2: number };
                }[] = [
                  {
                    dx: radius + 4.5 * invZoom,
                    dy: 4 * invZoom,
                    anchor: 'start',
                    box: { x1: x + radius + 3, y1: y - estH * 0.6, x2: x + radius + 3 + estW, y2: y + estH * 0.5 },
                  },
                  {
                    dx: -(radius + 4.5 * invZoom),
                    dy: 4 * invZoom,
                    anchor: 'end',
                    box: { x1: x - radius - 3 - estW, y1: y - estH * 0.6, x2: x - radius - 3, y2: y + estH * 0.5 },
                  },
                  {
                    dx: 0,
                    dy: radius + estH * 0.95,
                    anchor: 'middle',
                    box: { x1: x - estW * 0.5, y1: y + radius + 2, x2: x + estW * 0.5, y2: y + radius + 2 + estH },
                  },
                  {
                    dx: 0,
                    dy: -(radius + 5 * invZoom),
                    anchor: 'middle',
                    box: { x1: x - estW * 0.5, y1: y - radius - 4 - estH, x2: x + estW * 0.5, y2: y - radius - 4 },
                  },
                ];

                const overlaps = (b: { x1: number; y1: number; x2: number; y2: number }) =>
                  placedBoxes.some(
                    (o) => !(b.x2 < o.x1 || b.x1 > o.x2 || b.y2 < o.y1 || b.y1 > o.y2),
                  );

                const chosen = candidates.find((c) => !overlaps(c.box)) || candidates[0];
                placedBoxes.push(chosen.box);

                return (
                  <g
                    key={pin.id}
                    data-map-pin="true"
                    className="atlas-pin"
                    transform={`translate(${x}, ${y})`}
                    onClick={() => setSelectedPinId(pin.id)}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    aria-label={`Map site: ${pin.name}`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedPinId(pin.id);
                      }
                    }}
                  >
                    {(isSelected || pin.isVerseMatch) && (
                      <circle
                        r={radius + 4.5 * invZoom}
                        fill={pin.isVerseMatch ? 'rgba(168, 116, 31, 0.24)' : 'rgba(34, 88, 75, 0.2)'}
                      />
                    )}
                    <circle
                      r={radius}
                      fill={fill}
                      stroke="#FFFFFF"
                      strokeWidth={1.6 * invZoom}
                    />
                    <text
                      x={chosen.dx}
                      y={chosen.dy}
                      textAnchor={chosen.anchor}
                      fontSize={fontSize}
                      fontWeight={pin.isVerseMatch || isSelected ? 700 : 600}
                      fill="#17201C"
                      stroke="rgba(248, 246, 240, 0.94)"
                      strokeWidth={3 * invZoom}
                      paintOrder="stroke"
                      style={{ fontFamily: 'var(--sans)' }}
                    >
                      {pin.name}
                    </text>
                  </g>
                );
              });
            })()}
          </g>
        </svg>

        {/* Cartographic Scale Bar & Compass Rose Overlay */}
        <div className="atlas-scale-box">
          <div className="atlas-scale-line" style={{ width: scaleBar.widthPx }} />
          <span className="mono">
            {scaleBar.miles} mi · {scaleBar.km} km
          </span>
        </div>

        <div className="atlas-compass" aria-hidden="true">
          <Compass size={16} />
          <span className="mono">N</span>
        </div>
      </div>

      {/* Legend Bar */}
      {config.legend && config.legend.length > 0 && (
        <div className="atlas-legend">
          {config.legend.map((item) => (
            <span key={item.label} className="atlas-legend-item">
              <span className="atlas-legend-swatch" style={{ background: item.color }} />
              {item.label}
            </span>
          ))}
        </div>
      )}

      {/* Clickable Site Chip List */}
      {pins.length > 0 && (
        <div className="chip-row no-print" style={{ gap: 6 }} role="group" aria-label="Map sites">
          {pins.map((pin) => {
            const isSelected = selectedPin?.id === pin.id;
            return (
              <button
                key={pin.id}
                type="button"
                className={`chip ${isSelected ? 'active' : pin.isVerseMatch ? 'gold' : ''}`}
                aria-pressed={isSelected}
                style={{ padding: '4px 10px', fontSize: 12 }}
                onClick={() => setSelectedPinId(pin.id)}
              >
                {pin.name}
              </button>
            );
          })}
        </div>
      )}

      {/* Interactive Selected Site Inspector */}
      {selectedPin && (
        <div className="atlas-pin-card">
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <MapPin
                size={15}
                color={selectedPin.isVerseMatch ? 'var(--gold)' : 'var(--primary)'}
              />
              <strong style={{ fontSize: 15.5 }}>{selectedPin.name}</strong>
              {selectedPin.modernName && (
                <span className="mono" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                  (Modern: {selectedPin.modernName})
                </span>
              )}
            </div>
            <div className="chip-row" style={{ gap: 6 }}>
              {selectedPin.isVerseMatch && (
                <span className="pill-badge pill-badge--gold">In selected verse</span>
              )}
              {selectedPin.confidence && (
                <span className="pill-badge">{selectedPin.confidence}</span>
              )}
              <span className="mono" style={{ fontSize: 11, color: 'var(--faint)' }}>
                {selectedPin.lat.toFixed(2)}°N, {selectedPin.lon.toFixed(2)}°E
              </span>
            </div>
          </div>

          {selectedPin.role && (
            <p style={{ fontSize: 13.5, color: 'var(--muted)', marginTop: 6 }}>
              {selectedPin.role}
            </p>
          )}

          {selectedPin.refs.length > 0 && (
            <div className="chip-row" style={{ marginTop: 8, gap: 6 }}>
              <span className="eyebrow" style={{ marginRight: 4 }}>
                Key Verses:
              </span>
              {selectedPin.refs.slice(0, 6).map((ref) => (
                <button
                  key={ref}
                  type="button"
                  className="chip"
                  style={{ padding: '3px 9px', fontSize: 11.5 }}
                  onClick={() => onSelectScripture?.(ref)}
                >
                  {ref}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
