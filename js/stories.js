// Impacts that really happened, told in a few steps. show: aim | drop | end | crater | street (at: [lat, lon])
export const STORIES = [
  { id: 'chelyabinsk', name: 'Chelyabinsk', when: '2013', loc: 'chelyabinsk', rock: { object: 'chelyabinsk', diameter: 19, speed: 19, angle: 20, material: 'stone' }, steps: [
    { show: 'aim', text: '15 February 2013, 9:20 in the morning. A rock about 19 metres across is heading for Russia’s Ural Mountains at 19 km/s. Nobody has seen it coming.' },
    { show: 'drop', text: 'It breaks up some 30 km above the ground with the energy of about 30 Hiroshima bombs. For a moment it is brighter than the Sun.' },
    { show: 'street', at: [55.16, 61.4], text: 'You are in Chelyabinsk. People hurry to their windows to look at the trail. The blast is still more than two minutes away.' },
    { show: 'end', text: 'About 1,500 people needed a doctor, most of them cut by flying glass. Over 7,000 buildings were damaged. Nobody died. If you ever see a flash like this, stay away from the windows.' }] },
  { id: 'tunguska', name: 'Tunguska', when: '1908', loc: 'tunguska', rock: { object: 'tunguska', diameter: 60, speed: 17, angle: 35, material: 'stone' }, steps: [
    { show: 'aim', text: '30 June 1908, just after 7 in the morning. A stony asteroid 50 to 60 metres across comes in over the Siberian forest.' },
    { show: 'drop', text: 'It explodes 5 to 10 km up, with up to a thousand times the energy of the Hiroshima bomb. No crater is ever found.' },
    { show: 'street', at: [60.343, 102.28], text: 'This is Vanavara, 65 km away, with today’s houses. In 1908 it is a trading post. A man on his porch feels as if his shirt is on fire, then the blast throws him to the ground.' },
    { show: 'end', text: 'Some 80 million trees lay flat across 2,150 square kilometres. The first scientists arrived 19 years later and found the trunks still pointing away from the centre.' }] },
  { id: 'meteor-crater', name: 'Meteor Crater', when: '50,000 years ago', loc: 'meteor-crater', rock: { object: 'canyon-diablo', diameter: 50, speed: 16, angle: 45, material: 'iron' }, steps: [
    { show: 'aim', text: 'About 50,000 years ago, in what is now Arizona. Mammoths and giant ground sloths live here. A lump of iron some 50 metres across is falling towards them.' },
    { show: 'drop', text: 'Stone this size would burst in the air. Iron is strong enough to reach the ground.' },
    { show: 'crater', text: 'It leaves a hole 1.2 km wide that is still about 170 metres deep. The desert has kept it so well that Apollo astronauts trained here for the Moon.' },
    { show: 'end', text: 'For decades geologists argued about whether a volcano had made it. In 1960 Eugene Shoemaker and colleagues found minerals here that only form under the shock of an impact.' }] },
  { id: 'chicxulub', name: 'Chicxulub', when: '66 million years ago', loc: 'chicxulub', rock: { object: 'dinosaur-killer', diameter: 12000, speed: 20, angle: 60, material: 'stone' }, steps: [
    { show: 'aim', text: '66 million years ago, on the coast of what is now Mexico. An asteroid 10 to 15 km across fills the sky. It is taller than Everest.' },
    { show: 'drop', text: 'It releases more energy than billions of Hiroshima bombs. The crater, almost 200 km wide, forms within minutes.' },
    { show: 'end', text: 'Debris falling back heats the sky around the world, then dust and soot darken it for years. Three quarters of all species die out, including every dinosaur except the birds.' }] },
];
