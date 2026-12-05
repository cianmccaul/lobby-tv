/**
 * The built-in picture library: 10 landscape photos, all CC0 (public domain dedication), cropped to 1920×1080.
 * Nothing branded, nobody identifiable. Credits here are shown on /credits and listed in CREDITS.md.
 */
export type Photo = { id: string; title: string; by: string; source: string; licence: "CC0 1.0" };

const commons = (file: string) => `https://commons.wikimedia.org/wiki/File:${file}`;

export const PHOTOS: Photo[] = [
  { id: "sunset-shore", title: "Sunset shore", by: "Joshua Fuller (via Unsplash)", source: commons("Leigh-on-Sea_beach_sunset_(Unsplash).jpg"), licence: "CC0 1.0" },
  { id: "forest-lake", title: "Forest lake", by: "Volker Schnäbele (via Unsplash)", source: commons("Turquoise_mountain_lake_(Unsplash).jpg"), licence: "CC0 1.0" },
  { id: "pink-tide", title: "Pink tide", by: "Romain Guy", source: commons("Marshall_Beach_Sunset_(6753666737).jpg"), licence: "CC0 1.0" },
  { id: "mountain-mirror", title: "Mountain mirror", by: "Bonnie Moreland", source: commons("Lake_Mountain_Landscape.jpg"), licence: "CC0 1.0" },
  { id: "rocky-cove", title: "Rocky cove", by: "Romain Guy", source: commons("Rockaway_Beach_Sunset.jpg"), licence: "CC0 1.0" },
  { id: "cliff-chapel", title: "Cliff chapel", by: "Sandro Bisotti", source: commons("Seascape_-_PortoVenere_(Italy).jpg"), licence: "CC0 1.0" },
  { id: "alpine-lake", title: "Alpine lake", by: "DimiTalen", source: commons("Lago_del_Predil,_Tarvisio,_2013.jpg"), licence: "CC0 1.0" },
  { id: "still-lake", title: "Still lake", by: "Dr. Ekkard Daume", source: commons("Am_Weißbrunnsee.JPG"), licence: "CC0 1.0" },
  { id: "green-valley", title: "Green valley", by: "JHenryW", source: commons("Cardada_Cimetta.jpg"), licence: "CC0 1.0" },
  { id: "night-sky", title: "Night sky", by: "Andrew Coelho (via Unsplash)", source: commons("Milky_Way_Lake_Mountains_(Unsplash).jpg"), licence: "CC0 1.0" },
];

const BY_ID = new Map(PHOTOS.map((p) => [p.id, p]));
export const photoById = (id: string): Photo | undefined => BY_ID.get(id);
export const photoSrc = (id: string) => `/photos/${id}.jpg`;
export const photoThumb = (id: string) => `/photos/thumbs/${id}.jpg`;
