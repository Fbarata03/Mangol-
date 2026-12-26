/**
 * National geographic frame. Every city is anchored to its real latitude/longitude
 * (public-domain coordinates, approximate) so that cities added later sit in the right
 * place relative to each other. Local city maps use metres: x = east, z = south.
 */
export interface GeoPoint { lat: number; lon: number }

/** Reference centre of Angola (≈ the point the project map was framed on). */
export const ANGOLA_CENTRE: GeoPoint = { lat: -11.2027, lon: 17.8739 };

const R = 6371000;
/** Equirectangular projection to metres around an origin. Accurate enough at city scale. */
export function geoToLocal(p: GeoPoint, origin: GeoPoint): { x: number; z: number } {
  const x = ((p.lon - origin.lon) * Math.PI / 180) * R * Math.cos((origin.lat * Math.PI) / 180);
  const z = -((p.lat - origin.lat) * Math.PI / 180) * R;
  return { x, z };
}
export function localToGeo(x: number, z: number, origin: GeoPoint): GeoPoint {
  return {
    lat: origin.lat - (z / R) * (180 / Math.PI),
    lon: origin.lon + (x / (R * Math.cos((origin.lat * Math.PI) / 180))) * (180 / Math.PI),
  };
}

export type CityStatus = 'playable' | 'planned';
export interface CityEntry { id: string; name: string; province: string; geo: GeoPoint; status: CityStatus }

/** Provincial capitals (21 provinces after the 2024 administrative reform). Coordinates approximate. */
export const CITIES: CityEntry[] = [
  { id: 'luanda', name: 'Luanda', province: 'Luanda', geo: { lat: -8.8147, lon: 13.2302 }, status: 'playable' },
  { id: 'catete', name: 'Catete', province: 'Icolo e Bengo', geo: { lat: -9.11, lon: 13.70 }, status: 'planned' },
  { id: 'caxito', name: 'Caxito', province: 'Bengo', geo: { lat: -8.578, lon: 13.664 }, status: 'planned' },
  { id: 'benguela', name: 'Benguela', province: 'Benguela', geo: { lat: -12.578, lon: 13.405 }, status: 'planned' },
  { id: 'huambo', name: 'Huambo', province: 'Huambo', geo: { lat: -12.776, lon: 15.739 }, status: 'planned' },
  { id: 'lubango', name: 'Lubango', province: 'Huíla', geo: { lat: -14.917, lon: 13.493 }, status: 'planned' },
  { id: 'mocamedes', name: 'Moçâmedes', province: 'Namibe', geo: { lat: -15.196, lon: 12.152 }, status: 'planned' },
  { id: 'malanje', name: 'Malanje', province: 'Malanje', geo: { lat: -9.540, lon: 16.341 }, status: 'planned' },
  { id: 'cabinda', name: 'Cabinda', province: 'Cabinda', geo: { lat: -5.550, lon: 12.200 }, status: 'planned' },
  { id: 'uige', name: 'Uíge', province: 'Uíge', geo: { lat: -7.609, lon: 15.061 }, status: 'planned' },
  { id: 'cuito', name: 'Cuíto', province: 'Bié', geo: { lat: -12.380, lon: 16.934 }, status: 'planned' },
  { id: 'sumbe', name: 'Sumbe', province: 'Cuanza Sul', geo: { lat: -11.206, lon: 13.844 }, status: 'planned' },
  { id: 'ndalatando', name: "N'dalatando", province: 'Cuanza Norte', geo: { lat: -9.298, lon: 14.911 }, status: 'planned' },
  { id: 'menongue', name: 'Menongue', province: 'Cubango', geo: { lat: -14.658, lon: 17.691 }, status: 'planned' },
  { id: 'mavinga', name: 'Mavinga', province: 'Cuando', geo: { lat: -15.79, lon: 20.36 }, status: 'planned' },
  { id: 'saurimo', name: 'Saurimo', province: 'Lunda Sul', geo: { lat: -9.660, lon: 20.392 }, status: 'planned' },
  { id: 'dundo', name: 'Dundo', province: 'Lunda Norte', geo: { lat: -7.380, lon: 20.834 }, status: 'planned' },
  { id: 'luena', name: 'Luena', province: 'Moxico', geo: { lat: -11.783, lon: 19.916 }, status: 'planned' },
  { id: 'cazombo', name: 'Cazombo', province: 'Moxico Leste', geo: { lat: -11.88, lon: 22.91 }, status: 'planned' },
  { id: 'ondjiva', name: 'Ondjiva', province: 'Cunene', geo: { lat: -17.067, lon: 15.733 }, status: 'planned' },
  { id: 'mbanzakongo', name: "M'banza Kongo", province: 'Zaire', geo: { lat: -6.267, lon: 14.243 }, status: 'planned' },
];
