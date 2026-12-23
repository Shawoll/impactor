// levels: which imagery patches exist (0 = 32 km, 1 = 320 km, 2 = 3200 km across).
// facing: camera bearing in radians when sizing up the rock (default 0.62, looking north-west).
// To add a place, add it here and in tools/build_assets.py, then run the tool.
export const LOCATIONS = [
  { id: 'new-york', name: 'New York', place: 'Midtown Manhattan', lat: 40.7549, lon: -73.984, city: true, levels: [0, 1, 2] },
  { id: 'tokyo', name: 'Tokyo', place: 'Tokyo Station', lat: 35.6812, lon: 139.7671, city: true, levels: [0, 1, 2] },
  { id: 'bratislava', name: 'Bratislava', place: 'Old Town, on the Danube', lat: 48.1435, lon: 17.108, city: true, levels: [0, 1, 2] },
  { id: 'rio', name: 'Rio de Janeiro', place: 'Botafogo Bay', lat: -22.949, lon: -43.184, city: true, levels: [0, 1, 2], facing: 2.5 },
  { id: 'cairo', name: 'Cairo', place: 'Tahrir Square', lat: 30.0444, lon: 31.2357, city: true, levels: [0, 1, 2] },
  { id: 'tunguska', name: 'Tunguska', place: 'Siberian forest, struck in 1908', lat: 60.886, lon: 101.894, levels: [0, 1, 2] },
  { id: 'chicxulub', name: 'Chicxulub', place: 'Yucatán coast, where the dinosaurs’ asteroid hit', lat: 21.3, lon: -89.6, levels: [0, 1, 2] },
  { id: 'chelyabinsk', name: 'Chelyabinsk', place: 'Fields south of the city, struck in 2013', lat: 54.85, lon: 61.41, levels: [0, 1, 2], story: true },
  { id: 'meteor-crater', name: 'Meteor Crater', place: 'Arizona desert, with today’s crater filled in', lat: 35.0275, lon: -111.0228, levels: [0, 1, 2], story: true },
  { id: 'atlantic', name: 'North Atlantic', place: 'Open ocean between New York and Lisbon', lat: 38, lon: -45, levels: [2] },
];
