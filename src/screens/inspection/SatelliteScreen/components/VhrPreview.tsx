import React, { useMemo } from 'react';
import { Image, View } from 'react-native';
import Svg, { Circle, Polygon } from 'react-native-svg';
import { SatelliteData } from '../../../../services/satellite/analysis';
import { Ring } from '../../../../services/satellite/geometry';
import { Mosaic } from '../../../../services/satellite/highResolution';
import { ImageCrop, cropProjector } from '../../../../services/satellite/images';

interface Props {
  data: SatelliteData;
  crop: ImageCrop;
  showCrowns?: boolean;
}

/** High resolution image of the area with the polygon and the crown apexes. */
export function VhrPreview({ data, crop, showCrowns = true }: Props) {
  const xy = useMemo(() => cropProjector(crop, data.highResolution as unknown as Mosaic), [crop, data]);
  const points = (ring: Ring) => ring.map(p => xy(p).join(',')).join(' ');
  const area = useMemo(() => points(data.ring), [xy]); // eslint-disable-line react-hooks/exhaustive-deps
  const crowns = useMemo(() => (showCrowns ? data.crowns.list.map(xy) : []), [xy, showCrowns, data]);
  const scale = crop.width / 360;

  return (
    <View style={{ width: '100%', aspectRatio: crop.width / crop.height, borderRadius: 18, overflow: 'hidden' }}>
      <Image
        source={{ uri: `data:image/jpeg;base64,${crop.jpeg}` }}
        style={{ position: 'absolute', width: '100%', height: '100%' }}
      />
      <Svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${crop.width} ${crop.height}`}
        preserveAspectRatio="none"
      >
        <Polygon points={area} fill="none" stroke="#e09f2e" strokeWidth={2.5 * scale} />
        {crowns.map(([x, y], i) => (
            <Circle
              key={i}
              cx={x}
              cy={y}
              r={1.5 * scale}
              fill="#ffe066"
              stroke="#13342a"
              strokeWidth={0.4 * scale}
            />
          ))}
      </Svg>
    </View>
  );
}
