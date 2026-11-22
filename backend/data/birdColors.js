/**
 * Bird Species Color Mapping
 * 
 * Maps bird species (by scientific name) to their characteristic colors.
 * Used to generate mesh gradient album artwork for Chorus soundscapes.
 * 
 * Each species has 1-2 dominant colors that represent their appearance.
 * Colors are chosen to be visually distinctive and aesthetically pleasing.
 */

const birdColors = {
  // Thrushes & Chats
  "Erithacus rubecula": ["#E25822", "#8B6914"],           // Robin: orange breast, brown
  "Turdus merula": ["#1C1C1C", "#F5A623"],               // Blackbird: black, orange beak
  "Turdus philomelos": ["#8B6914", "#D4A574"],           // Song Thrush: brown, spotted cream
  "Turdus viscivorus": ["#A0826D", "#E8DCC4"],           // Mistle Thrush: grey-brown, cream
  "Turdus pilaris": ["#6B7B8C", "#C4A35A"],              // Fieldfare: grey, rusty flanks
  "Turdus iliacus": ["#8B4513", "#C84C4C"],              // Redwing: brown, red flanks
  "Phoenicurus ochruros": ["#3D3D3D", "#C84C4C"],        // Black Redstart: dark grey, rust
  "Phoenicurus phoenicurus": ["#4A6B8A", "#E25822"],     // Common Redstart: grey, orange
  "Saxicola rubicola": ["#2C2C2C", "#E25822"],           // Stonechat: black head, orange breast
  "Oenanthe oenanthe": ["#6B7B8C", "#F5DEB3"],           // Wheatear: grey, buff
  
  // Tits
  "Parus major": ["#2D5A27", "#F4E04D"],                 // Great Tit: green, yellow
  "Cyanistes caeruleus": ["#3B8DBD", "#F4E04D"],         // Blue Tit: blue, yellow
  "Periparus ater": ["#1C1C1C", "#FFFFFF"],              // Coal Tit: black, white
  "Lophophanes cristatus": ["#8B6914", "#1C1C1C"],       // Crested Tit: brown, black crest
  "Poecile palustris": ["#5D4E37", "#D4C4B0"],           // Marsh Tit: brown cap, buff
  "Poecile montanus": ["#5D4E37", "#C4B8A8"],            // Willow Tit: brown, grey-buff
  "Aegithalos caudatus": ["#F8F0E8", "#E8B4B8"],         // Long-tailed Tit: white, pink
  
  // Finches
  "Carduelis carduelis": ["#C8102E", "#FFD700"],         // Goldfinch: red face, gold wing
  "Chloris chloris": ["#7CB342", "#F4E04D"],             // Greenfinch: green, yellow
  "Fringilla coelebs": ["#C84C4C", "#4A6B8A"],           // Chaffinch: pink breast, blue-grey
  "Fringilla montifringilla": ["#E25822", "#1C1C1C"],    // Brambling: orange, black
  "Spinus spinus": ["#9ACD32", "#1C1C1C"],               // Siskin: yellow-green, black
  "Linaria cannabina": ["#C84C4C", "#8B6914"],           // Linnet: red breast, brown
  "Linaria flavirostris": ["#8B6914", "#F4E04D"],        // Twite: brown, yellow beak
  "Acanthis flammea": ["#C84C4C", "#8B6914"],            // Lesser Redpoll: red cap, brown
  "Acanthis cabaret": ["#C84C4C", "#A0826D"],            // Common Redpoll: red, streaky brown
  "Pyrrhula pyrrhula": ["#E84855", "#4A6B8A"],           // Bullfinch: pink-red, grey
  "Coccothraustes coccothraustes": ["#D2691E", "#4A6B8A"], // Hawfinch: orange-brown, grey
  "Carduelis citrinella": ["#F4E04D", "#7CB342"],        // Citril Finch: yellow, green
  
  // Sparrows & Buntings
  "Passer domesticus": ["#8B6914", "#5D4E37"],           // House Sparrow: brown, grey-brown
  "Passer montanus": ["#8B6914", "#5D4E37"],             // Tree Sparrow: chestnut, brown
  "Emberiza citrinella": ["#F4E04D", "#8B6914"],         // Yellowhammer: yellow, brown
  "Emberiza schoeniclus": ["#1C1C1C", "#8B6914"],        // Reed Bunting: black head, brown
  "Emberiza calandra": ["#A0826D", "#D4C4B0"],           // Corn Bunting: streaky brown, buff
  
  // Corvids
  "Pica pica": ["#1C1C1C", "#FFFFFF"],                   // Magpie: black, white
  "Garrulus glandarius": ["#E8B4B8", "#3B8DBD"],         // Jay: pink-brown, blue wing
  "Corvus monedula": ["#4A4A4A", "#8B8B8B"],             // Jackdaw: dark grey, pale eye
  "Corvus frugilegus": ["#1C1C1C", "#4A4A4A"],           // Rook: black, grey beak base
  "Corvus corone": ["#1C1C1C", "#2C2C2C"],               // Carrion Crow: black
  "Corvus cornix": ["#1C1C1C", "#8B8B8B"],               // Hooded Crow: black, grey
  "Corvus corax": ["#1C1C1C", "#3D3D3D"],                // Raven: black, glossy
  
  // Woodpeckers
  "Dendrocopos major": ["#C8102E", "#1C1C1C"],           // Great Spotted Woodpecker: red, black
  "Dendrocopos minor": ["#C8102E", "#FFFFFF"],           // Lesser Spotted Woodpecker: red, white
  "Picus viridis": ["#7CB342", "#C8102E"],               // Green Woodpecker: green, red cap
  "Dryocopus martius": ["#1C1C1C", "#C8102E"],           // Black Woodpecker: black, red crown
  
  // Pigeons & Doves
  "Columba palumbus": ["#6B7B8C", "#E8DCC4"],            // Wood Pigeon: grey, white neck patch
  "Columba livia": ["#6B7B8C", "#7CB342"],               // Feral Pigeon: grey, iridescent
  "Columba oenas": ["#6B7B8C", "#A0826D"],               // Stock Dove: grey, pink breast
  "Streptopelia decaocto": ["#D4C4B0", "#E8DCC4"],       // Collared Dove: beige, cream
  "Streptopelia turtur": ["#D2691E", "#E8B4B8"],         // Turtle Dove: orange-brown, pink
  
  // Wrens & Warblers
  "Troglodytes troglodytes": ["#8B6914", "#5D4E37"],     // Wren: warm brown
  "Phylloscopus collybita": ["#8B8B5A", "#F5F5DC"],      // Chiffchaff: olive, pale
  "Phylloscopus trochilus": ["#9ACD32", "#F4E04D"],      // Willow Warbler: green-yellow
  "Sylvia atricapilla": ["#1C1C1C", "#6B7B8C"],          // Blackcap: black cap, grey
  "Sylvia borin": ["#A0826D", "#D4C4B0"],                // Garden Warbler: brown, buff
  "Sylvia communis": ["#A0826D", "#E8DCC4"],             // Whitethroat: brown, white throat
  "Sylvia curruca": ["#6B7B8C", "#FFFFFF"],              // Lesser Whitethroat: grey, white
  "Acrocephalus scirpaceus": ["#8B6914", "#D4C4B0"],     // Reed Warbler: brown, buff
  "Acrocephalus schoenobaenus": ["#8B6914", "#F5DEB3"],  // Sedge Warbler: streaky brown
  "Locustella naevia": ["#8B6914", "#5D4E37"],           // Grasshopper Warbler: olive-brown
  "Regulus regulus": ["#FFD700", "#7CB342"],             // Goldcrest: gold crest, green
  "Regulus ignicapilla": ["#FF6B35", "#7CB342"],         // Firecrest: orange crest, green
  
  // Flycatchers & Wagtails
  "Muscicapa striata": ["#8B8B8B", "#D4C4B0"],           // Spotted Flycatcher: grey, streaky
  "Ficedula hypoleuca": ["#1C1C1C", "#FFFFFF"],          // Pied Flycatcher: black, white
  "Motacilla alba": ["#1C1C1C", "#FFFFFF"],              // Pied Wagtail: black, white
  "Motacilla cinerea": ["#6B7B8C", "#F4E04D"],           // Grey Wagtail: grey, yellow
  "Motacilla flava": ["#F4E04D", "#7CB342"],             // Yellow Wagtail: yellow, olive
  "Anthus pratensis": ["#8B6914", "#D4C4B0"],            // Meadow Pipit: brown, streaky
  "Anthus trivialis": ["#A0826D", "#D4C4B0"],            // Tree Pipit: brown, buff
  
  // Nuthatch, Treecreeper, Dunnock
  "Sitta europaea": ["#4A6B8A", "#D2691E"],              // Nuthatch: blue-grey, orange
  "Certhia familiaris": ["#8B6914", "#F5F5DC"],          // Treecreeper: brown, white
  "Prunella modularis": ["#6B7B8C", "#8B6914"],          // Dunnock: grey, brown
  
  // Swallows & Swifts
  "Hirundo rustica": ["#1C1C1C", "#C8102E"],             // Barn Swallow: dark blue, red throat
  "Delichon urbicum": ["#1C1C1C", "#FFFFFF"],            // House Martin: black, white
  "Riparia riparia": ["#8B6914", "#FFFFFF"],             // Sand Martin: brown, white
  "Apus apus": ["#3D3D3D", "#5D4E37"],                   // Common Swift: dark brown
  
  // Kingfisher & Bee-eater
  "Alcedo atthis": ["#00CED1", "#FF6B35"],               // Kingfisher: turquoise, orange
  "Merops apiaster": ["#F4E04D", "#00CED1"],             // Bee-eater: yellow, turquoise
  
  // Starling
  "Sturnus vulgaris": ["#2C2C2C", "#7CB342"],            // Starling: dark, iridescent green
  
  // Owls
  "Strix aluco": ["#8B6914", "#5D4E37"],                 // Tawny Owl: brown, bark-like
  "Tyto alba": ["#F5F5DC", "#D4A574"],                   // Barn Owl: white, golden
  "Athene noctua": ["#8B6914", "#F4E04D"],               // Little Owl: brown, yellow eyes
  "Asio otus": ["#D2691E", "#F5A623"],                   // Long-eared Owl: orange-brown
  
  // Gamebirds
  "Phasianus colchicus": ["#8B4513", "#2D5A27"],         // Pheasant: copper, green head
  "Perdix perdix": ["#D2691E", "#8B6914"],               // Grey Partridge: orange face, brown
  "Alectoris rufa": ["#C8102E", "#8B6914"],              // Red-legged Partridge: red legs
  
  // Herons & Egrets
  "Ardea cinerea": ["#6B7B8C", "#1C1C1C"],               // Grey Heron: grey, black crest
  "Egretta garzetta": ["#FFFFFF", "#F4E04D"],            // Little Egret: white, yellow feet
  
  // Waterfowl
  "Anas platyrhynchos": ["#2D5A27", "#8B6914"],          // Mallard: green head, brown
  "Aythya fuligula": ["#1C1C1C", "#FFFFFF"],             // Tufted Duck: black, white flanks
  "Cygnus olor": ["#FFFFFF", "#FF6B35"],                 // Mute Swan: white, orange beak
  "Anser anser": ["#8B8B8B", "#FF6B35"],                 // Greylag Goose: grey, orange beak
  "Branta canadensis": ["#1C1C1C", "#D4C4B0"],           // Canada Goose: black, tan
  "Fulica atra": ["#1C1C1C", "#FFFFFF"],                 // Coot: black, white shield
  "Gallinula chloropus": ["#2C2C2C", "#C8102E"],         // Moorhen: dark, red shield
  
  // Raptors
  "Buteo buteo": ["#8B6914", "#D4C4B0"],                 // Buzzard: brown, pale breast
  "Accipiter nisus": ["#6B7B8C", "#D2691E"],             // Sparrowhawk: grey, orange barring
  "Falco tinnunculus": ["#D2691E", "#6B7B8C"],           // Kestrel: rusty, grey
  "Milvus milvus": ["#C84C4C", "#8B6914"],               // Red Kite: rusty red, brown
  
  // Gulls
  "Larus argentatus": ["#8B8B8B", "#FFFFFF"],            // Herring Gull: grey, white
  "Larus ridibundus": ["#5D4E37", "#FFFFFF"],            // Black-headed Gull: brown hood, white
  "Larus canus": ["#6B7B8C", "#FFFFFF"],                 // Common Gull: grey, white
  "Larus fuscus": ["#3D3D3D", "#FFFFFF"],                // Lesser Black-backed Gull: dark grey
  
  // Cuckoo
  "Cuculus canorus": ["#6B7B8C", "#D4C4B0"],             // Cuckoo: grey, barred
  
  // Misc
  "Phalacrocorax carbo": ["#1C1C1C", "#FFFFFF"],         // Cormorant: black, white patch
  "Cinclus cinclus": ["#3D3D3D", "#FFFFFF"],             // Dipper: dark, white breast
  "Upupa epops": ["#E8B4B8", "#1C1C1C"],                 // Hoopoe: pink-buff, black & white
};

/**
 * Get colors for a species by scientific name
 * @param {string} scientificName - The scientific name of the bird
 * @returns {string[]} Array of 1-2 hex color codes, or default colors if not found
 */
function getColorsForSpecies(scientificName) {
  return birdColors[scientificName] || ["#6B7B8C", "#8B6914"]; // Default: grey and brown
}

/**
 * Get colors for multiple species (for mesh gradient)
 * @param {Array<{scientificName: string, count: number}>} speciesList - List of species with counts
 * @param {number} limit - Maximum number of colors to return (default 5)
 * @returns {string[]} Array of hex color codes
 */
function getColorsForTopSpecies(speciesList, limit = 5) {
  const colors = [];
  const sortedSpecies = [...speciesList].sort((a, b) => b.count - a.count);
  
  for (const species of sortedSpecies.slice(0, limit)) {
    const speciesColors = getColorsForSpecies(species.scientificName);
    // Take the primary color (first one) for each species
    if (speciesColors[0] && !colors.includes(speciesColors[0])) {
      colors.push(speciesColors[0]);
    }
    // If we still need more colors, add secondary colors
    if (colors.length < limit && speciesColors[1] && !colors.includes(speciesColors[1])) {
      colors.push(speciesColors[1]);
    }
    if (colors.length >= limit) break;
  }
  
  // Pad with default colors if we don't have enough
  const defaultColors = ["#6B7B8C", "#8B6914", "#5D4E37", "#D4C4B0", "#7CB342"];
  while (colors.length < limit) {
    const defaultColor = defaultColors[colors.length % defaultColors.length];
    if (!colors.includes(defaultColor)) {
      colors.push(defaultColor);
    } else {
      colors.push(defaultColors[0]); // Fallback
      break;
    }
  }
  
  return colors.slice(0, limit);
}

export {
  birdColors,
  getColorsForSpecies,
  getColorsForTopSpecies
};

