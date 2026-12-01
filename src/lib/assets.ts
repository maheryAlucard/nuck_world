export function assetUrl(path: string): string {
  const base = import.meta.env.BASE_URL || './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}assets/${path.replace(/^\/+/, '')}`;
}

export const ASSETS = {
  textures: {
    earthDay: assetUrl('textures/earth_day_2048.jpg'),
    earthNight: assetUrl('textures/earth_night_2048.png'),
    earthNormal: assetUrl('textures/earth_normal_2048.jpg'),
    earthTopology: assetUrl('textures/earth_topology.png'),
    earthSpecular: assetUrl('textures/earth_specular_2048.jpg'),
    earthClouds: assetUrl('textures/earth_clouds_1024.png'),
    starmap: assetUrl('textures/starmap_4k.jpg'),
  },
  maps: {
    countries: assetUrl('maps/ne_110m_countries.geojson'),
    cities: assetUrl('maps/ne_110m_populated_places.geojson'),
  },
  models: {
    asteroidBennu: assetUrl('models/asteroid_bennu.glb'),
    asteroidItokawa: assetUrl('models/asteroid_itokawa.glb'),
  },
  vfx: {
    explosionAtlas: assetUrl('vfx/explosion_atlas.png'),
    smokeAtlas: assetUrl('vfx/smoke_atlas.png'),
    scorch: assetUrl('vfx/scorch.png'),
    shockwave: assetUrl('vfx/shockwave.png'),
    smokePuff: assetUrl('vfx/smoke_puff.png'),
    flare: assetUrl('vfx/flare.png'),
    spark: assetUrl('vfx/spark.png'),
    spore: assetUrl('vfx/spore.png'),
  },
} as const;

export const SUN_DIRECTION = [6, 3.5, 5] as const;
