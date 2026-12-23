export const DAY_MS = 86400000;

export const TITHI = [
  'Pratipada', 'Dvitiya', 'Tritiya', 'Chaturthi', 'Panchami',
  'Shashthi', 'Saptami', 'Ashtami', 'Navami', 'Dashami',
  'Ekadashi', 'Dvadashi', 'Trayodashi', 'Chaturdashi', 'Purnima',
];

export const NAKSHATRA = [
  'Ashwini', 'Bharani', 'Krittika', 'Rohini', 'Mrigashira',
  'Ardra', 'Punarvasu', 'Pushya', 'Ashlesha', 'Magha',
  'Purva Phalguni', 'Uttara Phalguni', 'Hasta', 'Chitra', 'Swati',
  'Vishakha', 'Anuradha', 'Jyeshtha', 'Mula', 'Purva Ashadha',
  'Uttara Ashadha', 'Shravana', 'Dhanishta', 'Shatabhisha',
  'Purva Bhadrapada', 'Uttara Bhadrapada', 'Revati',
];

export const YOGA = [
  'Vishkambha', 'Priti', 'Ayushman', 'Saubhagya', 'Shobhana',
  'Atiganda', 'Sukarma', 'Dhriti', 'Shula', 'Ganda',
  'Vriddhi', 'Dhruva', 'Vyaghata', 'Harshana', 'Vajra',
  'Siddhi', 'Vyatipata', 'Variyana', 'Parigha', 'Shiva',
  'Siddha', 'Sadhya', 'Shubha', 'Shukla', 'Brahma',
  'Indra', 'Vaidhriti',
];

export const MOVABLE_KARANA = [
  'Bava', 'Balava', 'Kaulava', 'Taitila', 'Garaja', 'Vanija', 'Vishti (Bhadra)',
];

export const ALL_KARANAS = [
  'Kimstughna', ...MOVABLE_KARANA, 'Shakuni', 'Chatushpada', 'Naga',
];

export const MASA = [
  'Chaitra', 'Vaishakha', 'Jyeshtha', 'Ashadha', 'Shravana', 'Bhadrapada',
  'Ashvina', 'Kartika', 'Margashirsha', 'Pausha', 'Magha', 'Phalguna',
];

export const RASI = [
  'Mesha', 'Vrishabha', 'Mithuna', 'Karka', 'Simha', 'Kanya',
  'Tula', 'Vrischika', 'Dhanu', 'Makara', 'Kumbha', 'Meena',
];

export const RITU = [
  'Vasanta', 'Vasanta', 'Grishma', 'Grishma', 'Varsha', 'Varsha',
  'Sharad', 'Sharad', 'Hemanta', 'Hemanta', 'Shishira', 'Shishira',
];

export const VARA = [
  'Ravivara', 'Somavara', 'Mangalavara', 'Budhavara',
  'Guruvara', 'Shukravara', 'Shanivara',
];

export const SAMVATSARA = [
  'Prabhava', 'Vibhava', 'Shukla', 'Pramoduta', 'Prajotpatti', 'Angirasa',
  'Shrimukha', 'Bhava', 'Yuva', 'Dhata', 'Ishvara', 'Bahudhanya',
  'Pramathi', 'Vikrama', 'Vrisha', 'Chitrabhanu', 'Svabhanu', 'Tarana',
  'Parthiva', 'Vyaya', 'Sarvajit', 'Sarvadhari', 'Virodhi', 'Vikriti',
  'Khara', 'Nandana', 'Vijaya', 'Jaya', 'Manmatha', 'Durmukhi',
  'Hevilambi', 'Vilambi', 'Vikari', 'Sharvari', 'Plava', 'Shubhakrit',
  'Shobhakrit', 'Krodhi', 'Vishvavasu', 'Parabhava', 'Plavanga', 'Kilaka',
  'Saumya', 'Sadharana', 'Virodhikrit', 'Paridhavi', 'Pramadi', 'Ananda',
  'Rakshasa', 'Anala', 'Pingala', 'Kalayukti', 'Siddharthi', 'Raudri',
  'Durmati', 'Dundubhi', 'Rudhirodgari', 'Raktakshi', 'Krodhana', 'Akshaya',
];

export const RAHU_SEGMENT = [8, 2, 7, 5, 6, 4, 3];
export const YAMA_SEGMENT = [5, 4, 3, 2, 1, 7, 6];
export const GULIKA_SEGMENT = [7, 6, 5, 4, 3, 2, 1];

// Calculation profile kept fixed to Drik / Lahiri / Amanta / Chaitradi for V5.3.
// Structured as a single object so optional tradition selectors can be exposed later.
export const DEFAULT_CALC_PROFILE = Object.freeze({
  id: 'drik-lahiri-amanta',
  ayanamsa: 'lahiri',
  ayanamsaBaseDeg: 23 + 51 / 60 + 25.532 / 3600,
  ayanamsaRateDegPerCentury: 5029.0966 / 3600,
  ayanamsaQuadraticDegPerCentury2: 1.11161 / 3600,
  monthSystem: 'amanta',
  yearBoundary: 'chaitradi',
  samvatsaraAnchorYear: 2026,
  samvatsaraAnchorIndex: 39, // Parabhava
});

export const DEFAULT_LOCATION = Object.freeze({
  id: 'preset-sapperton',
  latitude: 49.23081,
  longitude: -122.89182,
  elevation: 51,
  timeZone: 'America/Vancouver',
  label: 'Sapperton, New Westminster, BC',
  shortLabel: 'Sapperton',
  source: 'default',
  accuracy: null,
  updatedAt: null,
});
