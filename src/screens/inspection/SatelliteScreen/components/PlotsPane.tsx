import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  Camera,
  CircleLayer,
  FillLayer,
  LineLayer,
  MapView,
  ShapeSource,
  SymbolLayer,
} from '@maplibre/maplibre-react-native';
import { MAP_FONT, satelliteStyle } from '../../../../services/map/mapStyles';
import type { MapViewRef } from '@maplibre/maplibre-react-native';
import {
  InspectorInputs,
  Plot,
  SatelliteData,
  SatelliteResult,
} from '../../../../services/satellite/analysis';
import {
  BIODIVERSITY_LEVELS,
  zoneColor,
} from '../../../../services/satellite/era';
import {
  LonLat,
  centroid,
  closeRing,
  outerRings,
  pointInRing,
  zoneInsideArea,
} from '../../../../services/satellite/geometry';
import { num } from '../../../../services/satellite/report';
import { useFitBounds } from '../../../../hooks/useFitBounds';
import { boundsOf } from '../../../../utils/geo';
import { AppButton } from '../../../../components/ui/AppButton';
import { Icon } from '../../../../components/Icon/Icon';
import colors from '../../../../theme/colors';
import { PlotSheet, PlotEditing } from './PlotSheet';
import { Option } from './Pickers';

interface Props {
  data: SatelliteData;
  inputs: InspectorInputs;
  result: SatelliteResult;
  onChange: (inputs: InspectorInputs) => void;
  bottomInset: number;
  readOnly?: boolean;
}

/** Ring covering the whole world, used to darken everything outside the area. */
const WORLD: LonLat[] = [
  [-180, -85],
  [180, -85],
  [180, 85],
  [-180, 85],
  [-180, -85],
];

/**
 * Zones: the inspector splits the area into parts at different stages and
 * picks the class of each one. Zones only exist inside the area polygon
 * registered by the regenerator; whatever is left is the remainder, with a
 * class of its own. The map shows exactly what counts: each zone clipped to
 * the area, the remainder in yellow and every crown in the color of the zone
 * it is counted in.
 */
export function PlotsPane({
  data,
  inputs,
  result,
  onChange,
  bottomInset,
  readOnly,
}: Props) {
  const { t } = useTranslation();
  const [drawing, setDrawing] = useState<LonLat[] | null>(null);
  const [editing, setEditing] = useState<PlotEditing | null>(null);
  const [outside, setOutside] = useState(false);
  const [view, setView] = useState<'analysis' | 'original'>('analysis');
  const mapRef = useRef<MapViewRef>(null);
  const outsideTimer = useRef<ReturnType<typeof setTimeout>>();
  const bounds = useMemo(
    () => boundsOf(data.ring as [number, number][]),
    [data.ring],
  );
  const { cameraRef, onMapLoaded, defaultSettings } = useFitBounds(bounds, 24);
  const analysis = view === 'analysis';
  // Esri is requested only down to the zoom the analysis image came from
  const mapStyle = useMemo(
    () => satelliteStyle(data.highResolution.zoom),
    [data.highResolution.zoom],
  );
  const hasZones = inputs.plots.length > 0;

  useEffect(() => () => clearTimeout(outsideTimer.current), []);

  const zonesShape = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: result.plots.flatMap((p, i) =>
        p.shape && (hasZones || !p.remainder)
          ? [
              {
                ...p.shape,
                properties: {
                  color: zoneColor(i, p.remainder),
                  remainder: p.remainder,
                },
              },
            ]
          : [],
      ),
    }),
    [result.plots, hasZones],
  );
  const labelsShape = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: result.plots.flatMap((p, i) => {
        const ring = p.remainder ? null : outerRings(p.shape)[0];
        return ring
          ? [
              {
                type: 'Feature' as const,
                properties: { label: `Z${i + 1}` },
                geometry: {
                  type: 'Point' as const,
                  coordinates: centroid(ring),
                },
              },
            ]
          : [];
      }),
    }),
    [result.plots],
  );
  const crownsShape = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: data.crowns.list.map((c, i) => {
        const k = result.crownPlot[i];
        return {
          type: 'Feature' as const,
          properties: {
            color: zoneColor(k, result.plots[k]?.remainder ?? true),
          },
          geometry: { type: 'Point' as const, coordinates: c },
        };
      }),
    }),
    [data.crowns.list, result.crownPlot, result.plots],
  );
  const maskShape = useMemo(
    () => ({
      type: 'Feature' as const,
      properties: {},
      geometry: {
        type: 'Polygon' as const,
        coordinates: [WORLD, closeRing(data.ring)],
      },
    }),
    [data.ring],
  );

  const zonesM2 = result.plots
    .filter(p => !p.remainder)
    .reduce((a, p) => a + p.areaM2, 0);
  const remainder = result.plots[result.plots.length - 1];

  async function zoomBy(delta: number) {
    const zoom = await mapRef.current?.getZoom();
    if (zoom === undefined) return;
    cameraRef.current?.setCamera({
      zoomLevel: Math.min(20, Math.max(3, zoom + delta)),
      animationDuration: 250,
    });
  }

  function reframe() {
    if (bounds) cameraRef.current?.fitBounds(bounds.ne, bounds.sw, 24, 300);
  }

  function onMapPress(feature: any) {
    if (!drawing) return;
    const point: LonLat = [
      feature.geometry.coordinates[0],
      feature.geometry.coordinates[1],
    ];
    if (!pointInRing(point, data.ring)) {
      setOutside(true);
      clearTimeout(outsideTimer.current);
      outsideTimer.current = setTimeout(() => setOutside(false), 2500);
      return;
    }
    setOutside(false);
    // functional update: quick taps must not read a stale list
    setDrawing(current => (current ? [...current, point] : current));
  }

  function finishDrawing() {
    if (!drawing || drawing.length < 3) return;
    const ring = zoneInsideArea(drawing, data.ring);
    if (!ring) {
      Alert.alert(t('atention'), t('satelliteMethod.zoneOutside'));
      return;
    }
    const n = inputs.plots.length + 1;
    setEditing({
      plot: {
        id: `${Date.now()}`,
        name: t('satelliteMethod.plotDefaultName', { n }),
        areaClass: 4,
        ring,
      },
      isNew: true,
    });
    setDrawing(null);
  }

  function savePlot(plot: Plot) {
    if (editing?.remainder) {
      onChange({ ...inputs, remainderClass: plot.areaClass });
    } else {
      const exists = inputs.plots.some(p => p.id === plot.id);
      onChange({
        ...inputs,
        plots: exists
          ? inputs.plots.map(p => (p.id === plot.id ? plot : p))
          : [...inputs.plots, plot],
        remainderName: t('satelliteMethod.remainderName'),
      });
    }
    setEditing(null);
  }

  function deletePlot(id: string) {
    const plots = inputs.plots.filter(p => p.id !== id);
    onChange({
      ...inputs,
      plots,
      remainderName: plots.length
        ? t('satelliteMethod.remainderName')
        : t('satelliteMethod.wholeArea'),
    });
    setEditing(null);
  }

  function openRemainder() {
    setEditing({
      plot: {
        id: 'remainder',
        name: '',
        areaClass: inputs.remainderClass,
        ring: [],
      },
      isNew: false,
      remainder: true,
    });
  }

  return (
    <View className="flex-1">
      <ScrollView
        className="flex-1"
        scrollEnabled={!drawing}
        contentContainerStyle={{ paddingBottom: bottomInset + 24 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.map}>
          <MapView
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            mapStyle={mapStyle}
            onDidFinishLoadingMap={onMapLoaded}
            onPress={onMapPress}
            rotateEnabled={false}
            pitchEnabled={false}
          >
            <Camera ref={cameraRef} defaultSettings={defaultSettings} />
            {analysis && (
              <ShapeSource id="mask-source" shape={maskShape}>
                <FillLayer
                  id="mask-fill"
                  style={{ fillColor: '#000000', fillOpacity: 0.5 }}
                />
              </ShapeSource>
            )}
            {analysis && (
              <ShapeSource id="zones-source" shape={zonesShape}>
                <FillLayer
                  id="zones-fill"
                  style={{
                    fillColor: ['get', 'color'],
                    fillOpacity: ['case', ['get', 'remainder'], 0.12, 0.28],
                  }}
                />
                <LineLayer
                  id="zones-line"
                  filter={['!', ['get', 'remainder']]}
                  style={{ lineColor: ['get', 'color'], lineWidth: 2.5 }}
                />
              </ShapeSource>
            )}
            <ShapeSource
              id="area-source"
              shape={{
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: closeRing(data.ring),
                },
              }}
            >
              <LineLayer
                id="area-line"
                style={{ lineColor: '#e09f2e', lineWidth: 3 }}
              />
            </ShapeSource>
            {analysis && (
              <ShapeSource id="crowns-source" shape={crownsShape}>
                <CircleLayer
                  id="crowns-layer"
                  style={{
                    circleRadius: 2.5,
                    circleColor: ['get', 'color'],
                    circleStrokeColor: '#13342a',
                    circleStrokeWidth: 0.5,
                  }}
                />
              </ShapeSource>
            )}
            {analysis && (
              <ShapeSource id="labels-source" shape={labelsShape}>
                <SymbolLayer
                  id="zones-label"
                  style={{
                    textField: ['get', 'label'],
                    textFont: MAP_FONT,
                    textColor: '#FFFFFF',
                    textHaloColor: '#13342a',
                    textHaloWidth: 2,
                    textSize: 15,
                  }}
                />
              </ShapeSource>
            )}
            {drawing && drawing.length > 0 && (
              <ShapeSource
                id="drawing-source"
                shape={{
                  type: 'FeatureCollection',
                  features: [
                    ...(drawing.length > 1
                      ? [
                          {
                            type: 'Feature' as const,
                            properties: {},
                            geometry: {
                              type: 'LineString' as const,
                              coordinates:
                                drawing.length > 2
                                  ? closeRing(drawing)
                                  : drawing,
                            },
                          },
                        ]
                      : []),
                    ...drawing.map(p => ({
                      type: 'Feature' as const,
                      properties: {},
                      geometry: { type: 'Point' as const, coordinates: p },
                    })),
                  ],
                }}
              >
                <LineLayer
                  id="drawing-line"
                  filter={['==', ['geometry-type'], 'LineString']}
                  style={{
                    lineColor: '#FFFFFF',
                    lineWidth: 2.5,
                    lineDasharray: [2, 1],
                  }}
                />
                <CircleLayer
                  id="drawing-points"
                  filter={['==', ['geometry-type'], 'Point']}
                  style={{
                    circleRadius: 6,
                    circleColor: '#FFFFFF',
                    circleStrokeColor: '#13342a',
                    circleStrokeWidth: 2,
                  }}
                />
              </ShapeSource>
            )}
          </MapView>
          <View
            className="absolute left-3 top-3 flex-row rounded-xl overflow-hidden"
            style={{ backgroundColor: 'rgba(23,32,27,0.85)' }}
          >
            {(['analysis', 'original'] as const).map(key => (
              <TouchableOpacity
                key={key}
                onPress={() => setView(key)}
                className="px-3 py-2"
                style={{
                  backgroundColor: view === key ? colors.brand : 'transparent',
                }}
              >
                <Text className="text-xs font-semibold text-white">
                  {t(`satelliteMethod.mapView.${key}`)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <View className="absolute right-3 top-3" style={{ gap: 8 }}>
            <MapButton icon="plus" onPress={() => zoomBy(1)} />
            <MapButton icon="minus" onPress={() => zoomBy(-1)} />
            <MapButton icon="target" onPress={reframe} />
          </View>
          {drawing && (
            <View
              className="absolute bottom-9 left-3 right-3 rounded-2xl px-3 py-2"
              style={{
                backgroundColor: outside
                  ? 'rgba(180,60,40,0.92)'
                  : 'rgba(23,32,27,0.85)',
              }}
            >
              <Text className="text-xs text-white">
                {outside
                  ? t('satelliteMethod.pointOutside')
                  : t('satelliteMethod.drawingHint')}
              </Text>
            </View>
          )}
        </View>

        <View className="px-5">
          {!readOnly &&
            (drawing ? (
              <View className="flex-row mt-3" style={{ gap: 8 }}>
                <AppButton
                  title={t('satelliteMethod.undoPoint')}
                  variant="secondary"
                  compact
                  onPress={() =>
                    setDrawing(current =>
                      current ? current.slice(0, -1) : current,
                    )
                  }
                  style={{ flex: 1 }}
                />
                <AppButton
                  title={t('satelliteMethod.cancelDrawing')}
                  variant="ghost"
                  compact
                  onPress={() => setDrawing(null)}
                  style={{ flex: 1 }}
                />
                <AppButton
                  title={t('satelliteMethod.finishPlot')}
                  compact
                  disabled={drawing.length < 3}
                  onPress={finishDrawing}
                  style={{ flex: 1.3 }}
                />
              </View>
            ) : (
              <AppButton
                title={t('satelliteMethod.newPlot')}
                icon="plus"
                variant="secondary"
                compact
                onPress={() => setDrawing([])}
                className="mt-3"
              />
            ))}

          <View className="flex-row mt-4" style={{ gap: 8 }}>
            <AreaFact
              label={t('satelliteMethod.areaTotal')}
              value={`${num((zonesM2 + remainder.areaM2) / 1e4, 2)} ha`}
            />
            <AreaFact
              label={t('satelliteMethod.plotsTitle')}
              value={`${num(zonesM2 / 1e4, 2)} ha`}
            />
            <AreaFact
              label={t('satelliteMethod.remainderShort')}
              value={`${num(remainder.areaM2 / 1e4, 2)} ha`}
            />
          </View>

          <Text className="text-lg font-bold text-ink mt-6">
            {t('satelliteMethod.plotsTitle')}
          </Text>
          <Text className="text-sm text-muted mt-1 mb-3">
            {t('satelliteMethod.plotsHint')}
          </Text>
          {result.plots.map((p, i) => {
            const isRemainder = p.remainder;
            return (
              <TouchableOpacity
                key={p.id}
                disabled={readOnly}
                onPress={() => {
                  if (isRemainder) return openRemainder();
                  const plot = inputs.plots.find(x => x.id === p.id);
                  if (plot) setEditing({ plot, isNew: false });
                }}
                className="flex-row items-center bg-surface border border-line rounded-2xl px-4 py-3 mb-2"
              >
                <View
                  className="w-9 h-9 rounded-xl items-center justify-center"
                  style={{
                    backgroundColor: hasZones
                      ? zoneColor(i, isRemainder)
                      : colors['brand-soft'],
                  }}
                >
                  <Text className="font-bold" style={{ color: '#13342a' }}>
                    {isRemainder ? 'R' : `Z${i + 1}`}
                  </Text>
                </View>
                <View className="flex-1 ml-3">
                  <Text className="font-semibold text-ink" numberOfLines={1}>
                    {isRemainder
                      ? hasZones
                        ? t('satelliteMethod.remainderTitle')
                        : t('satelliteMethod.wholeArea')
                      : p.name}
                  </Text>
                  <Text className="text-xs text-muted" numberOfLines={1}>
                    {t('satelliteMethod.areaClass')} {p.areaClass} ·{' '}
                    {t(`satelliteMethod.classes.${p.areaClass}`)}
                  </Text>
                  <Text className="text-xs text-muted" numberOfLines={1}>
                    {num(p.areaM2 / 1e4, 2)} ha · {num(p.crowns)}{' '}
                    {t('satelliteMethod.crowns')} × {num(p.factor, 2)} ={' '}
                    {num(p.trees)} {t('satelliteMethod.treesLower')}
                  </Text>
                </View>
                {!readOnly && (
                  <Icon name="chevronRight" size={18} color={colors.muted} />
                )}
              </TouchableOpacity>
            );
          })}
          <Text className="text-xs text-muted mt-1">
            {t(
              hasZones
                ? 'satelliteMethod.remainderHint'
                : 'satelliteMethod.wholeAreaHint',
            )}
          </Text>

          <Text className="text-base font-bold text-ink mt-6">
            {t('satelliteMethod.biodiversityLevel')}
          </Text>
          <Text className="text-sm text-muted mt-0.5 mb-2">
            {t('satelliteMethod.biodiversityHint')}
          </Text>
          {BIODIVERSITY_LEVELS.map(level => (
            <Option
              key={level}
              label={`${level} · ${t(`satelliteMethod.levels.${level}`)}`}
              selected={inputs.biodiversityLevel === level}
              disabled={readOnly}
              onPress={() => onChange({ ...inputs, biodiversityLevel: level })}
            />
          ))}
        </View>
      </ScrollView>

      <PlotSheet
        editing={editing}
        onClose={() => setEditing(null)}
        onSave={savePlot}
        onDelete={deletePlot}
      />
    </View>
  );
}

function MapButton({
  icon,
  onPress,
}: {
  icon: 'plus' | 'minus' | 'target';
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      className="w-9 h-9 rounded-xl items-center justify-center"
      style={{ backgroundColor: 'rgba(23,32,27,0.85)' }}
    >
      <Icon name={icon} size={20} color="#FFFFFF" />
    </TouchableOpacity>
  );
}

function AreaFact({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-1 bg-surface border border-line rounded-2xl px-3 py-2">
      <Text className="text-xs text-muted" numberOfLines={1}>
        {label}
      </Text>
      <Text className="text-sm font-bold text-ink mt-0.5">{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  map: { height: 380, width: '100%' },
});
