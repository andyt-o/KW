// Self-contained MapLibre style (version 8) for NODE_ENV=test; served by PlanService so Playwright renders the map without tile providers.
interface TestFeature {
  type: "Feature";
  properties: { kind: "land" | "water" | "route" };
  geometry: { type: "Polygon"; coordinates: number[][][] } | { type: "LineString"; coordinates: number[][] };
}

export interface TestMapStyle {
  version: 8;
  name: string;
  sources: {
    offline: { type: "geojson"; data: { type: "FeatureCollection"; features: TestFeature[] } };
  };
  layers: Record<string, unknown>[];
}

const FEATURES: TestFeature[] = [
  {
    type: "Feature",
    properties: { kind: "water" },
    geometry: {
      type: "Polygon",
      coordinates: [
        [
          [105.0, 9.5],
          [107.0, 9.5],
          [107.0, 11.5],
          [105.0, 11.5],
          [105.0, 9.5],
        ],
      ],
    },
  },
  {
    type: "Feature",
    properties: { kind: "land" },
    geometry: {
      type: "Polygon",
      coordinates: [
        [
          [105.4, 10.0],
          [106.2, 10.0],
          [106.2, 11.0],
          [105.4, 11.0],
          [105.4, 10.0],
        ],
      ],
    },
  },
  {
    type: "Feature",
    properties: { kind: "land" },
    geometry: {
      type: "Polygon",
      coordinates: [
        [
          [106.3, 10.2],
          [107.2, 10.2],
          [107.2, 10.9],
          [106.3, 10.9],
          [106.3, 10.2],
        ],
      ],
    },
  },
  {
    type: "Feature",
    properties: { kind: "route" },
    geometry: {
      type: "LineString",
      coordinates: [
        [105.2, 9.8],
        [106.8, 11.2],
      ],
    },
  },
];

export function buildTestMapStyle(): TestMapStyle {
  return {
    version: 8,
    name: "WayTogether offline test",
    sources: {
      offline: { type: "geojson", data: { type: "FeatureCollection", features: FEATURES } },
    },
    layers: [
      { id: "background", type: "background", paint: { "background-color": "#dfe9ee" } },
      {
        id: "water",
        type: "fill",
        source: "offline",
        filter: ["==", ["get", "kind"], "water"],
        paint: { "fill-color": "#9cc9e6" },
      },
      {
        id: "land",
        type: "fill",
        source: "offline",
        filter: ["==", ["get", "kind"], "land"],
        paint: { "fill-color": "#efe9d8", "fill-outline-color": "#b9ae92" },
      },
      {
        id: "route",
        type: "line",
        source: "offline",
        filter: ["==", ["get", "kind"], "route"],
        paint: { "line-color": "#d1495b", "line-width": 3 },
      },
    ],
  };
}
