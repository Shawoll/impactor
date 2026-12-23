// Real asteroids and comets. Sizes, densities, spins and odds: NASA JPL Small-Body Database and Sentry, read December 2026.
// Speeds are at the top of the atmosphere, worked out from the orbit. Where the orbit never meets ours, a typical speed is used and `orbit` says so.
const GREY = [[0.12, 0.105, 0.092], [0.225, 0.195, 0.165]], TAN = [[0.15, 0.115, 0.085], [0.28, 0.215, 0.155]], COAL = [[0.052, 0.054, 0.06], [0.1, 0.102, 0.11]], SOOT = [[0.046, 0.043, 0.042], [0.09, 0.082, 0.076]], RUST = [[0.15, 0.075, 0.05], [0.27, 0.14, 0.09]];

export const OBJECTS = [
  { id: 'chelyabinsk', name: 'Chelyabinsk', kind: 'Stony asteroid', diameter: 19, speed: 19, angle: 20, density: 3300, material: 'stone', shape: 'rough', like: 'rough', tint: GREY,
    text: 'It burst over Russia in 2013 and broke windows in six cities. The largest piece was later pulled out of a frozen lake.', facts: [['Largest piece found', 'About 600 kg']] },
  { id: 'canyon-diablo', name: 'Canyon Diablo', kind: 'Iron asteroid', diameter: 50, speed: 16, angle: 45, density: 7800, material: 'iron', shape: 'metal', like: 'rough', tint: [[0.066, 0.058, 0.05], [0.165, 0.147, 0.128]],
    text: 'The lump of metal that dug Meteor Crater in Arizona some 50,000 years ago. Pieces of it still lie around the rim.', facts: [['Made of', 'Iron with some nickel']] },
  { id: 'tunguska', name: 'Tunguska', kind: 'Probably stony', diameter: 60, speed: 17, angle: 35, density: 3000, material: 'stone', shape: 'tunguska', like: 'rough', tint: GREY,
    text: 'It flattened a Siberian forest in 1908 without leaving a crater. Nobody ever saw the rock itself, so its shape here is a guess.', facts: [['Asteroid Day', '30 June, the day it fell']] },
  { id: '2024-yr4', name: '2024 YR4', kind: 'Stony asteroid', diameter: 60, speed: 17, angle: 45, density: 2600, material: 'stone', shape: 'flat', like: 'rough', tint: GREY,
    text: 'In February 2025 it had a 3.1% chance of hitting Earth in 2032, the highest odds ever given to a rock this size. Within days, better measurements ruled it out.', facts: [['Could it hit us?', 'Not in 2032, and it will miss the Moon too']] },
  { id: 'oumuamua', name: 'ʻOumuamua', kind: 'Visitor from another star', diameter: 100, speed: 65, angle: 45, density: 1500, material: 'comet', shape: 'disc', like: 'long', tint: RUST,
    text: 'The first object ever seen passing through from another star system, in 2017. Its brightness flickered so much that it must be very flat or very long.', facts: [['One turn', 'About 8 hours'], ['Could it hit us?', 'No, it is leaving for good'], ['Guesswork', 'Its size, shape and weight']] },
  { id: 'dimorphos', name: 'Dimorphos', kind: 'Moon of the asteroid Didymos', diameter: 150, speed: 12, angle: 45, density: 1450, material: 'rubble', shape: 'dimorphos', like: 'round', tint: GREY,
    text: 'The first asteroid that people moved on purpose. In 2022 NASA’s DART probe hit it head-on and cut 33 minutes off its orbit.', facts: [['Made of', 'Boulders held together by weak gravity']] },
  { id: 'itokawa', name: 'Itokawa', kind: 'Stony rubble pile', diameter: 330, speed: 13, angle: 45, density: 1900, material: 'rubble', shape: 'itokawa', like: 'twin', tint: TAN,
    text: 'A 535 m peanut covered in boulders. Japan’s Hayabusa landed on it in 2005 and brought home the first dust ever collected from an asteroid.', facts: [['One turn', '12 hours']] },
  { id: 'apophis', name: 'Apophis', kind: 'Stony asteroid', diameter: 340, speed: 13, angle: 45, density: 2600, material: 'stone', shape: 'apophis', like: 'twin', tint: TAN,
    text: 'On 13 April 2029 it passes about 32,000 km above us, closer than TV satellites. From parts of Europe, Africa and Asia you can see it without a telescope.', facts: [['One turn', '31 hours'], ['Could it hit us?', 'Not for at least 100 years']] },
  { id: 'bennu', name: 'Bennu', kind: 'Carbon-rich rubble pile', diameter: 490, speed: 13, angle: 45, density: 1190, material: 'rubble', shape: 'bennu', like: 'round', tint: COAL,
    text: 'As dark as coal and so loose that a NASA probe sank into it like a ball pit. The sample came home in 2023, with building blocks of life in it.', facts: [['One turn', '4.3 hours'], ['Could it hit us?', '1 in 1,750 before the year 2290']] },
  { id: 'ryugu', name: 'Ryugu', kind: 'Carbon-rich rubble pile', diameter: 900, speed: 12, angle: 45, density: 1190, material: 'rubble', shape: 'ryugu', like: 'round', tint: COAL,
    text: 'Shaped like a spinning top. Japan’s Hayabusa2 shot a copper ball into it to reach fresh rock, and returned the sample in 2020.', facts: [['One turn', '7.6 hours']] },
  { id: '1950-da', name: '1950 DA', kind: 'Near-Earth asteroid', diameter: 1300, speed: 18, angle: 45, density: 1700, material: 'rubble', shape: 'da1950', like: 'round', tint: SOOT,
    text: 'It tops NASA’s list of long-term risks, but there are more than 850 years left to deal with it. It spins almost too fast to hold together.', facts: [['One turn', '2.1 hours'], ['Could it hit us?', '1 in 3,000, in the year 2880']] },
  { id: 'toutatis', name: 'Toutatis', kind: 'Stony asteroid', diameter: 2500, speed: 15, angle: 45, density: 2500, material: 'stone', shape: 'toutatis', like: 'twin', tint: TAN,
    text: 'Two rocks stuck together like a bowling pin, tumbling with no fixed north pole. China’s Chang’e 2 flew past just 3 km away in 2012.', facts: [['One turn', 'About a week, wobbling']] },
  { id: '67p', name: 'Comet 67P', kind: 'Churyumov–Gerasimenko', diameter: 3400, speed: 15, angle: 45, density: 533, material: 'comet', shape: 'duck', like: 'twin', tint: SOOT,
    text: 'The rubber duck of the solar system. Europe’s Rosetta flew with it for two years, and its lander Philae bounced twice before it came to rest.', facts: [['Would it float?', 'Yes, it is half as dense as water'], ['Could it hit us?', 'No, it stays outside Earth’s orbit']] },
  { id: 'halley', name: 'Halley’s Comet', kind: 'Comet', diameter: 11000, speed: 67, angle: 45, density: 600, material: 'comet', shape: 'halley', like: 'long', tint: SOOT,
    text: 'People have recorded it for over 2,000 years. It circles the Sun the opposite way to us, so a collision would be nearly head-on and very fast.', facts: [['Next visit', 'Summer 2061'], ['Could it hit us?', 'Not on its present orbit']] },
  { id: 'dinosaur-killer', name: 'Dinosaur killer', kind: 'Carbon-rich asteroid', diameter: 12000, speed: 20, angle: 60, density: 3000, material: 'stone', shape: 'killer', like: 'rough', tint: COAL,
    text: 'It ended the age of the dinosaurs 66 million years ago. We know it from a buried crater in Mexico and a thin layer of iridium all over the world.', facts: [['Guesswork', 'Size 10 to 15 km, shape unknown']] },
  { id: 'eros', name: 'Eros', kind: 'Stony asteroid', diameter: 16800, speed: 15, angle: 45, density: 2670, material: 'stone', shape: 'eros', like: 'long', tint: TAN,
    text: 'A 34 km banana, found in 1898. In 2001 NASA’s NEAR Shoemaker touched down on it, the first landing on an asteroid.', facts: [['One turn', '5.3 hours'], ['Could it hit us?', 'Not on its present orbit']] },
];
export const objectOf = id => OBJECTS.find(o => o.id === id) ?? null;
