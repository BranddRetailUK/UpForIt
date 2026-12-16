import { isIP } from "node:net";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import { Reader, type CityResponse } from "maxmind";

let database: Promise<Reader<CityResponse>> | undefined;
async function loadDatabase() {
  const file = join(process.cwd(), "node_modules/dbip-city-lite/dbip-city-lite.mmdb.gz");
  return new Reader<CityResponse>(await promisify(gunzip)(await readFile(file), {chunkSize: 1024*1024}));
}
type Place = { city: string; country_code: string; latitude: number; longitude: number };

export function describeTown(place: Place | null) {
  if (!place?.city?.trim() || !place.country_code) return null;
  const {latitude, longitude} = place;
  if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) ||
      !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  // Bletchley reference point from gazetteer.org.uk/place/Bletchley%2C_Buckinghamshire_4318
  const rad = Math.PI / 180, lat = 51.994602, lon = -0.746072;
  const a = Math.sin((latitude-lat)*rad/2)**2 + Math.cos(lat*rad)*Math.cos(latitude*rad)*Math.sin((longitude-lon)*rad/2)**2;
  return { town: (place.city.trim()+", "+place.country_code).slice(0,160),
    km: 12742 * Math.asin(Math.sqrt(Math.min(1,a))) };
}

export async function adTown(address: string) {
  const ip = address.replace(/^::ffff:(?=\d+\.)/i,"");
  const version = isIP(ip);
  if (!version) return null;
  try {
    database ??= loadDatabase();
    const record = (await database).get(ip);
    const city = record?.city?.names?.en, country_code = record?.country?.iso_code;
    const location = record?.location;
    if (!city || !country_code || !location) return null;
    return describeTown({city, country_code, latitude: location.latitude, longitude: location.longitude});
  } catch {
    database = undefined;
    console.warn("Ad town database unavailable", version);
    return null;
  }
}
