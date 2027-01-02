import { CoordinateProps } from './regenerator';

export interface StartInspectionProps {
  regenerator: {
    id?: number;
    address: string;
    name: string;
  };
  coordinates: CoordinateProps[];
  areaSize: number;
  collectionMethod: 'sampling' | 'satellite';
}
