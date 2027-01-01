import { AdventureActivity } from '../types';
import { IMAGES } from './catalog';

const GENERAL_ADVENTURE_DISCLAIMER =
  'Adventure activities carry inherent physical risks and are strictly weather-dependent. Participants must follow certified operator briefings, disclose medical conditions in advance, and hold personal travel insurance covering adventure sports.';

export const DEFAULT_ADVENTURE_ACTIVITIES: AdventureActivity[] = [
  {
    id: 'act-paragliding',
    slug: 'paragliding',
    name: 'Paragliding',
    location: 'Sarangkot & Toripani, Pokhara',
    duration: '20 – 30 minutes flight (approx. 2 hours total with transfer)',
    shortDescription:
      'Tandem thermal glide descending from Sarangkot ridge overlooking Phewa Lake and the Annapurna massif.',
    overview:
      'Experience quiet soaring flight above Pokhara valley paired with a certified tandem pilot. Takeoffs from Sarangkot offer morning and midday thermal currents with panoramic reflections of Machapuchare (Fishtail) and Phewa Lake below.',
    eligibility:
      'Minimum age typically 8–10 years with guardian consent; maximum passenger weight limit applies (verified by operator prior to flight). No prior flying experience needed.',
    safetyRequirements:
      'Weather, wind-speed, and visibility checks are performed continuously. Flights are delayed or rescheduled automatically if thermal or cloud conditions fall outside safe limits.',
    safetyDisclaimer: GENERAL_ADVENTURE_DISCLAIMER,
    seasonalAvailability: 'Best Sep–May (daily morning/midday slots); paused during heavy monsoon rain.',
    equipmentInfo:
      'Certified tandem glider, passenger harness, helmet, and reserve parachute are provided by the operator. Wear closed shoes and a light windbreaker.',
    highlights: [
      'Panoramic Annapurna and Phewa Lake aerial perspectives',
      'Accompanied by licensed tandem pilot',
      'Optional smooth thermal soaring or gentle landing approach',
    ],
    indicativePriceNpr: 0,
    priceCurrency: 'NPR',
    priceVerified: false,
    availabilityStatus: 'on_request',
    availabilityVerified: false,
    imageUrl: IMAGES.pokhara,
    galleryImages: [IMAGES.pokhara, IMAGES.mardi],
    featured: true,
    published: true,
    archived: false,
  },
  {
    id: 'act-white-water-rafting',
    slug: 'white-water-rafting',
    name: 'White Water Rafting',
    location: 'Trishuli River (Charaudi) · Optional Seti / Bhote Koshi',
    duration: '3 – 4 hours river session (full-day transfer option)',
    shortDescription:
      'Guided Class II–III white-water rapids running through scenic terraced gorges between Kathmandu and Pokhara.',
    overview:
      'An exhilarating yet approachable river journey navigating alternating calm pools and splashy rapids. Trishuli River fits seamlessly as an en-route transfer adventure between Kathmandu, Pokhara, and Chitwan.',
    eligibility:
      'Suitable for beginners and families (typical minimum age 10–12 depending on river flow level). Participants should be comfortable in moving water.',
    safetyRequirements:
      'Mandatory pre-launch safety briefing covering paddle commands and swim position. Experienced safety kayakers accompany higher-flow departures.',
    safetyDisclaimer: GENERAL_ADVENTURE_DISCLAIMER,
    seasonalAvailability: 'Year-round (best Sep–Dec & Mar–May); monsoon flows increase rapid intensity.',
    equipmentInfo:
      'CE-rated buoyancy aid (life jacket), helmet, paddle, dry bags for essentials, and optional wetsuit in colder winter months.',
    highlights: [
      'Class II–III rapids framed by steep valley hills',
      'Riverside lunch stop on sandy riverbanks',
      'Ideal connector between Kathmandu and Pokhara',
    ],
    indicativePriceNpr: 0,
    priceCurrency: 'NPR',
    priceVerified: false,
    availabilityStatus: 'on_request',
    availabilityVerified: false,
    imageUrl: IMAGES.annapurna,
    galleryImages: [IMAGES.annapurna, IMAGES.pokhara],
    featured: true,
    published: true,
    archived: false,
  },
  {
    id: 'act-bungee-jumping',
    slug: 'bungee-jumping',
    name: 'Bungee Jumping',
    location: 'Kushma (Parbat) & The Last Resort (Bhote Koshi)',
    duration: 'Half day to full day including transfers',
    shortDescription:
      'Dramatic canyon-bridge bungee leaps suspended high above rushing Himalayan river gorges.',
    overview:
      'Nepal hosts two iconic deep-gorge bungee locations—the steel suspension bridge spanning the Bhote Koshi river near the northern border, and the soaring Kali Gandaki gorge near Kushma west of Pokhara.',
    eligibility:
      'Strict minimum age (typically 18+, or younger with formal operator waiver), weight range limits (roughly 40–100 kg), and health screening excluding heart, spine, or pregnancy risks.',
    safetyRequirements:
      'Conducted exclusively with certified jump masters using regularly inspected bungee cords and double-check harnesses. Alcohol/substances strictly prohibited.',
    safetyDisclaimer: GENERAL_ADVENTURE_DISCLAIMER,
    seasonalAvailability: 'Operates most of the year outside extreme storm/high-wind pauses.',
    equipmentInfo:
      'Full-body safety harness, ankle cuffs, certified elastic cord, and bridge recovery rigging supplied on-site. Wear secure athletic clothes and closed shoes.',
    highlights: [
      'High-elevation Himalayan river canyon drop',
      'Supervised by trained international-standard jump crews',
      'Optional canyon swing combo at select sites',
    ],
    indicativePriceNpr: 0,
    priceCurrency: 'NPR',
    priceVerified: false,
    availabilityStatus: 'on_request',
    availabilityVerified: false,
    imageUrl: IMAGES.manaslu,
    galleryImages: [IMAGES.manaslu, IMAGES.pokhara],
    featured: false,
    published: true,
    archived: false,
  },
  {
    id: 'act-zipline',
    slug: 'zipline',
    name: 'Zipline',
    location: 'Sarangkot to Hemja, Pokhara · Dhulikhel',
    duration: '1.5 – 2 hours including ridge transfer',
    shortDescription:
      'High-speed gravity zip descent dropping steeply down Himalayan valley slopes toward river plains.',
    overview:
      'Launch from a panoramic mountain ridge and accelerate down steel cables facing snow-dusted peaks and terraced hillsides. Both Pokhara and Dhulikhel sites offer smooth morning vistas.',
    eligibility:
      'Weight limits typically apply (around 35–125 kg depending on wind conditions). Minimum age usually 10–12 years with guardian permission.',
    safetyRequirements:
      'Dual braking systems, operator wind-speed verification, and harness inspection before every dispatch.',
    safetyDisclaimer: GENERAL_ADVENTURE_DISCLAIMER,
    seasonalAvailability: 'Best Sep–May; temporarily paused during lightning, heavy rain, or strong gusts.',
    equipmentInfo:
      'Seated zipline harness, helmet, trolley pulley system, and protective gloves provided by operator.',
    highlights: [
      'Sweeping panoramic mountain views while descending',
      'Fast, thrilling ride requiring zero technical skill',
      'Easy half-day add-on from Pokhara or Kathmandu',
    ],
    indicativePriceNpr: 0,
    priceCurrency: 'NPR',
    priceVerified: false,
    availabilityStatus: 'on_request',
    availabilityVerified: false,
    imageUrl: IMAGES.pokhara,
    galleryImages: [IMAGES.pokhara, IMAGES.mardi],
    featured: false,
    published: true,
    archived: false,
  },
  {
    id: 'act-mountain-biking',
    slug: 'mountain-biking',
    name: 'Mountain Biking',
    location: 'Kathmandu Valley Rim · Pokhara Lakeside · Lower Mustang',
    duration: 'Half day, full day, or multi-day supported rides',
    shortDescription:
      'Flowing single-track, rural jeep trails, and high-altitude canyon descents framed by Himalayan ridges.',
    overview:
      'Explore Nepal on two wheels—from quiet morning dirt tracks weaving around Nagarkot and Shivapuri to undulating Pokhara lakeside trails and epic downhill routes in Lower Mustang.',
    eligibility:
      'Participants must be confident cyclists. Routes are matched to beginner, intermediate, or advanced technical skill levels.',
    safetyRequirements:
      'Helmets are mandatory on all departures. Guided rides carry trail repair kits, first-aid supplies, and hydration support.',
    safetyDisclaimer: GENERAL_ADVENTURE_DISCLAIMER,
    seasonalAvailability: 'Best Oct–May (Lower Mustang also suitable in summer).',
    equipmentInfo:
      'Hardtail or full-suspension mountain bike, helmet, gloves, and basic repair kit provided on guided excursions.',
    highlights: [
      'Guided routes tailored from gentle valley loops to rugged single-track',
      'Authentic rural village stops away from main highways',
      'Optional backup vehicle support on multi-day tours',
    ],
    indicativePriceNpr: 0,
    priceCurrency: 'NPR',
    priceVerified: false,
    availabilityStatus: 'on_request',
    availabilityVerified: false,
    imageUrl: IMAGES.mustang,
    galleryImages: [IMAGES.mustang, IMAGES.kathmandu],
    featured: false,
    published: true,
    archived: false,
  },
  {
    id: 'act-canyoning',
    slug: 'canyoning',
    name: 'Canyoning',
    location: 'Jalberi (Chitwan–Pokhara corridor) · Lwang / Sundarijal',
    duration: 'Half day to full day',
    shortDescription:
      'Rappel down cascading jungle waterfalls, slide over smooth rock chutes, and wade clear canyon pools.',
    overview:
      'Combine light scrambling, abseiling, and refreshing river-pool swimming inside lush hidden Himalayan canyons guided by trained swift-water and rope specialists.',
    eligibility:
      'Basic comfort in water and moderate agility recommended. Minimum age generally 12–14 years depending on waterfall height.',
    safetyRequirements:
      'Checked strictly against recent rainfall and flash-flood risk before entering any gorge. Mandatory helmet and harness protocols.',
    safetyDisclaimer: GENERAL_ADVENTURE_DISCLAIMER,
    seasonalAvailability: 'Best Oct–Dec & Feb–May; suspended whenever water levels surge dangerously.',
    equipmentInfo:
      'Wetsuit, climbing harness, descender, locking carabiners, helmet, and dry bag supplied. Bring grippy closed water shoes.',
    highlights: [
      'Multi-pitch waterfall rappels in lush forest gorges',
      'Guided instruction suitable for first-time abseilers',
      'Refreshing warm-weather adventure option',
    ],
    indicativePriceNpr: 0,
    priceCurrency: 'NPR',
    priceVerified: false,
    availabilityStatus: 'on_request',
    availabilityVerified: false,
    imageUrl: IMAGES.langtang,
    galleryImages: [IMAGES.langtang, IMAGES.annapurna],
    featured: false,
    published: true,
    archived: false,
  },
  {
    id: 'act-rock-climbing',
    slug: 'rock-climbing',
    name: 'Rock Climbing',
    location: 'Nagarjun Crag & Hattiban (Kathmandu) · Pokhara',
    duration: 'Half day (3 – 5 hours)',
    shortDescription:
      'Natural limestone top-rope and lead climbing routes set in quiet forested hillsides near Kathmandu.',
    overview:
      'Enjoy natural outdoor rock climbing just a short drive from the city. Instructors set up graded single-pitch routes suited both to complete beginners trying top-rope for the first time and experienced climbers seeking warm-up pitches.',
    eligibility:
      'Open to beginners and experienced climbers (typical minimum age 10+ with guardian consent).',
    safetyRequirements:
      'UIAA-certified ropes, belay devices, and helmets used strictly under qualified instructor supervision.',
    safetyDisclaimer: GENERAL_ADVENTURE_DISCLAIMER,
    seasonalAvailability: 'Year-round on dry days (best Oct–Apr).',
    equipmentInfo:
      'Climbing shoes, harness, chalk bag, helmet, ropes, and belay hardware available on rental/guided bookings.',
    highlights: [
      'Graded limestone routes from beginner slabs to technical overhangs',
      'Convenient half-day escape from Kathmandu',
      'Patient belay instruction and technique coaching',
    ],
    indicativePriceNpr: 0,
    priceCurrency: 'NPR',
    priceVerified: false,
    availabilityStatus: 'on_request',
    availabilityVerified: false,
    imageUrl: IMAGES.mardi,
    galleryImages: [IMAGES.mardi, IMAGES.kathmandu],
    featured: false,
    published: true,
    archived: false,
  },
  {
    id: 'act-hiking',
    slug: 'hiking',
    name: 'Hiking',
    location: 'Nagarkot · Dhampus · Sarangkot · Shivapuri · Champadevi',
    duration: 'Half day to full day (3 – 7 hours)',
    shortDescription:
      'Guided day walks connecting hilltop viewpoints, terraced farm trails, and serene Buddhist sanctuaries.',
    overview:
      'Ideal for travelers wanting authentic Himalayan trail scenery without multi-day lodge packs. Choose gentle ridge hikes around Pokhara (Dhampus, Peace Pagoda) or forested rim walks above Kathmandu Valley.',
    eligibility:
      'Accessible to most walkers, families, and solo travelers—routes are graded from gentle 2-hour strolls to brisk full-day ridge ascents.',
    safetyRequirements:
      'Guides carry basic first-aid supplies and track weather shifts. Wear proper grip shoes and bring rain protection during spring/summer.',
    safetyDisclaimer:
      'Stay hydrated, pace comfortably on downhill stairs, and carry personal medications on all day hikes.',
    seasonalAvailability: 'Year-round (clearest peak vistas Oct–May).',
    equipmentInfo:
      'Personal daypack, sturdy walking shoes, sun protection, water bottle, and optional trekking poles.',
    highlights: [
      'No multi-day luggage or high-altitude sleeping required',
      'Authentic village tea stops and panoramic ridge views',
      'Custom pacing for families, couples, and photographers',
    ],
    indicativePriceNpr: 0,
    priceCurrency: 'NPR',
    priceVerified: false,
    availabilityStatus: 'on_request',
    availabilityVerified: false,
    imageUrl: IMAGES.mardi,
    galleryImages: [IMAGES.mardi, IMAGES.pokhara],
    featured: false,
    published: true,
    archived: false,
  },
  {
    id: 'act-helicopter-tours',
    slug: 'helicopter-tours',
    name: 'Helicopter Tours',
    location: 'Everest Base Camp · Annapurna Base Camp · Langtang · Muktinath',
    duration: '2 – 4 hours charter (weather permitting)',
    shortDescription:
      'Private or shared aerial charters reaching high Himalayan glacial basins in a single morning.',
    overview:
      'For travelers short on time or seeking effortless access to iconic amphitheaters, private and shared helicopter charters fly directly from Kathmandu or Pokhara toward Kala Patthar/Everest view ridges, Annapurna Sanctuary, or Muktinath.',
    eligibility:
      'Total passenger payload weight is strictly regulated by aviation safety charts. Brief ground stops above 4,000 m are limited to prevent altitude distress.',
    safetyRequirements:
      'Operated strictly by licensed civil aviation carriers. Departures depend entirely on clear morning mountain visibility and pilot authorization.',
    safetyDisclaimer:
      'High-altitude flights carry weather cancellation risks and strict ground-time limits. Carry warm down layers and UV eyewear even for brief landings.',
    seasonalAvailability: 'Best Oct–Dec & Mar–May; early morning launches prioritized.',
    equipmentInfo:
      'Bring warm windproof jacket, sunglasses, and fully charged camera. Oxygen bottles are carried on high-altitude charters as required.',
    highlights: [
      'Unrivaled close-up Himalayan peak perspectives in one morning',
      'Private or small-group sharing charter inquiries',
      'Suitable for travelers preferring no multi-day trekking',
    ],
    indicativePriceNpr: 0,
    priceCurrency: 'NPR',
    priceVerified: false,
    availabilityStatus: 'on_request',
    availabilityVerified: false,
    imageUrl: IMAGES.everest,
    galleryImages: [IMAGES.everest, IMAGES.annapurna],
    featured: true,
    published: true,
    archived: false,
  },
  {
    id: 'act-scenic-mountain-flights',
    slug: 'scenic-mountain-flights',
    name: 'Scenic Mountain Flights',
    location: 'Departing Tribhuvan International Airport, Kathmandu',
    duration: 'Approx. 50 – 60 minutes airborne',
    shortDescription:
      'Early-morning fixed-wing sightseeing flight tracing the snowline east from Langtang past Mount Everest.',
    overview:
      'A classic accessible way to behold Nepal’s highest summits—including Langtang, Cho Oyu, Makalu, Lhotse, and Mount Everest—from guaranteed window seating inside a pressurized cabin.',
    eligibility:
      'Open to virtually all ages and mobility levels; valid passport or government photo ID required at domestic airport check-in.',
    safetyRequirements:
      'Flights operate under visual mountain weather rules. If morning clouds obscure peaks, airlines reschedule or offer refund options according to carrier policy.',
    safetyDisclaimer:
      'Cloud cover and winter valley fog frequently cause morning delays or rescheduling; avoid booking on the same morning as an international departure.',
    seasonalAvailability: 'Operates year-round (clearest horizons Oct–May).',
    equipmentInfo:
      'Carry photo ID, camera, and light morning jacket for airport waiting halls.',
    highlights: [
      'Guaranteed window seat on morning Himalaya sightseeing route',
      'View Everest and neighboring 8,000-meter giants comfortably',
      'Seamless early-morning hotel transfer option',
    ],
    indicativePriceNpr: 0,
    priceCurrency: 'NPR',
    priceVerified: false,
    availabilityStatus: 'on_request',
    availabilityVerified: false,
    imageUrl: IMAGES.everest,
    galleryImages: [IMAGES.everest, IMAGES.langtang],
    featured: false,
    published: true,
    archived: false,
  },
  {
    id: 'act-jungle-safari',
    slug: 'jungle-safari',
    name: 'Jungle Safari',
    location: 'Chitwan National Park & Bardia National Park',
    duration: 'Half day excursion or 2 – 4 day lodge stay',
    shortDescription:
      'Ethical naturalist-led jeep safaris, dugout canoe drifts, and birdwatching across Nepal’s Terai grasslands.',
    overview:
      'Track greater one-horned rhinoceroses, gharial crocodiles, spotted deer, wild elephants, and hundreds of bird species through riverine forests and tall elephant-grass floodplains.',
    eligibility:
      'Suitable for families, photographers, and wildlife enthusiasts of most ages. Walking safaris require quiet group discipline and closed muted clothing.',
    safetyRequirements:
      'All park entries are accompanied by licensed naturalist guides. Maintain respectful distance from wild animals and obey guide voice/hand instructions instantly.',
    safetyDisclaimer:
      'Wildlife sightings are never guaranteed in natural reserves. Never feed, approach, or flash-photograph wild animals.',
    seasonalAvailability: 'Best Oct–Apr (Feb–Apr offers lowest grass for clearer visibility).',
    equipmentInfo:
      'Bring binoculars, neutral earth-toned clothing, sun hat, insect repellent, and sturdy walking shoes.',
    highlights: [
      'Open-top jeep safaris and dawn wooden canoe excursions',
      'Trained local naturalist guides and conservation permits',
      'Pair easily with Tharu community heritage walks',
    ],
    indicativePriceNpr: 0,
    priceCurrency: 'NPR',
    priceVerified: false,
    availabilityStatus: 'on_request',
    availabilityVerified: false,
    imageUrl: IMAGES.chitwan,
    galleryImages: [IMAGES.chitwan, IMAGES.lumbini],
    featured: true,
    published: true,
    archived: false,
  },
];
