import { CurriculumLevel, LEARNING_AREA_CATALOG } from './cbe';

export interface StarterStrandDef {
  name: string;
  subStrands: string[];
}

/**
 * Curated official KICD CBE starter strands & sub-strands mapped by
 * CurriculumLevel -> canonical LearningArea code.
 */
export const KICD_STARTER_STRANDS: Record<CurriculumLevel, Record<string, StarterStrandDef[]>> = {
  PRE_PRIMARY: {
    LANG: [
      { name: 'Listening', subStrands: ['Common Greetings and Farewell', 'Listening for Comprehension', 'Active Listening'] },
      { name: 'Speaking', subStrands: ['Polite Expressions', 'Self-Expression', 'Naming Objects'] },
      { name: 'Reading Readiness', subStrands: ['Book Handling', 'Picture Reading', 'Letter Recognition'] },
      { name: 'Writing Readiness', subStrands: ['Scribbling and Tracing', 'Letter Formation'] },
    ],
    MATH: [
      { name: 'Classification', subStrands: ['Sorting and Grouping', 'Matching and Pairing', 'Ordering'] },
      { name: 'Numbers', subStrands: ['Rote Counting', 'Number Recognition', 'Counting Concrete Objects'] },
      { name: 'Measurement', subStrands: ['Sides of Objects', 'Mass (Heavy and Light)', 'Capacity', 'Time'] },
    ],
    ENV: [
      { name: 'Social Environment', subStrands: ['Myself', 'Our Family', 'Our Home', 'Our School'] },
      { name: 'Health Practices', subStrands: ['Handwashing', 'Care for Teeth', 'Personal Cleanliness'] },
      { name: 'Natural Environment', subStrands: ['Plants', 'Animals', 'Weather', 'Water'] },
    ],
    'PSY-CRE': [
      { name: 'Picture Making', subStrands: ['Scribbling', 'Drawing and Colouring', 'Painting'] },
      { name: 'Musical Activities', subStrands: ['Singing Games', 'Rhythm and Movement'] },
      { name: 'Psychomotor Skills', subStrands: ['Balancing', 'Jumping and Running', 'Ball Handling'] },
    ],
    REL: [
      { name: 'Creation', subStrands: ['God as Creator', 'Parts of My Body', 'Care for the Environment'] },
      { name: 'Worship and Values', subStrands: ['Prayer', 'Love and Sharing', 'Respect for Elders'] },
    ],
  },

  LOWER_PRIMARY: {
    ENG: [
      { name: 'Listening and Speaking', subStrands: ['Attentive Listening', 'Pronunciation and Vocabulary', 'Polite Language'] },
      { name: 'Reading', subStrands: ['Pre-Reading', 'Phonics and Word Recognition', 'Fluency', 'Comprehension'] },
      { name: 'Grammar in Use', subStrands: ['Nouns', 'Pronouns', 'Simple Present Tense', 'Prepositions'] },
      { name: 'Writing', subStrands: ['Handwriting', 'Spelling', 'Guided Sentences'] },
    ],
    KISW: [
      { name: 'Kusikiliza na Kuzungumza', subStrands: ['Maamkuzi na Maagano', 'Msamiati', 'Kusikiliza kwa Makini'] },
      { name: 'Kusoma', subStrands: ['Utambuzi wa Herufi', 'Silabi na Maneno', 'Ufahamu'] },
      { name: 'Kuandika', subStrands: ['Hati Nzuri', 'Imla', 'Kutunga Sentensi'] },
      { name: 'Sarufi', subStrands: ['Nomino', 'Vitenzi', 'Vivumishi'] },
    ],
    MATH: [
      { name: 'Numbers', subStrands: ['Number Concept', 'Whole Numbers', 'Addition', 'Subtraction', 'Multiplication', 'Division', 'Fractions'] },
      { name: 'Measurement', subStrands: ['Length', 'Mass', 'Capacity', 'Time', 'Money'] },
      { name: 'Geometry', subStrands: ['Lines', 'Shapes', 'Patterns'] },
    ],
    ENV: [
      { name: 'Social Environment', subStrands: ['Cleaning My Environment', 'Our Neighbourhood', 'Weather and Sky'] },
      { name: 'Natural Environment', subStrands: ['Water', 'Soil', 'Plants', 'Animals'] },
      { name: 'Resources in Our Environment', subStrands: ['Energy Conservation', 'Caring for Domestic Animals'] },
    ],
    'HYG-NUT': [
      { name: 'Health Practices', subStrands: ['Healthy Habits', 'Oral Hygiene', 'Use of Latrines and Toilets'] },
      { name: 'Personal Hygiene', subStrands: ['Care of the Body', 'Care of Clothes'] },
      { name: 'Foods and Nutrition', subStrands: ['Common Foods', 'Table Manners', 'Healthy Eating'] },
      { name: 'Safety Education', subStrands: ['Common Accidents', 'Simple First Aid'] },
    ],
    REL: [
      { name: 'Creation', subStrands: ['Self-Awareness', 'My Family', 'Creation of the World'] },
      { name: 'Sacred Texts', subStrands: ['Importance of Sacred Scriptures', 'Selected Stories'] },
      { name: 'Values and Living Together', subStrands: ['Obedience', 'Honesty', 'Kindness and Sharing'] },
    ],
    CRE: [
      { name: 'Creating and Executing', subStrands: ['Drawing and Painting', 'Rhythm and Song', 'Local Games'] },
      { name: 'Performing and Displaying', subStrands: ['Singing Games', 'Craftwork Display', 'Movement'] },
      { name: 'Appreciation', subStrands: ['Commenting on Artworks and Performances'] },
    ],
  },

  UPPER_PRIMARY: {
    ENG: [
      { name: 'Listening and Speaking', subStrands: ['Pronunciation and Vocabulary', 'Oral Narratives', 'Debating'] },
      { name: 'Reading', subStrands: ['Intensive Reading', 'Extensive Reading', 'Comprehension Strategies'] },
      { name: 'Grammar in Use', subStrands: ['Word Classes', 'Tenses and Aspect', 'Conjunctions and Modals'] },
      { name: 'Writing', subStrands: ['Functional Writing', 'Creative Composition', 'Mechanics of Writing'] },
    ],
    KISW: [
      { name: 'Kusikiliza na Kuzungumza', subStrands: ['Matamshi Bora', 'Maamkuzi na Adabu', 'Kuzungumza kwa Ufasaha'] },
      { name: 'Kusoma', subStrands: ['Ufahamu wa Kifungu', 'Kusoma kwa Kina', 'Kusoma kwa Mapana'] },
      { name: 'Kuandika', subStrands: ['Insha ya Masimulizi', 'Barua ya Kirafiki', 'Alama za Uakifishaji'] },
      { name: 'Sarufi', subStrands: ['Aina za Maneno', 'Ngeli', 'Nyakati na Hali'] },
    ],
    MATH: [
      { name: 'Numbers', subStrands: ['Whole Numbers', 'Fractions', 'Decimals', 'Factors and Multiples'] },
      { name: 'Measurement', subStrands: ['Length and Perimeter', 'Area', 'Volume and Capacity', 'Mass', 'Time', 'Money'] },
      { name: 'Geometry', subStrands: ['Lines and Angles', '2D Shapes', '3D Objects'] },
      { name: 'Data Handling', subStrands: ['Bar Graphs', 'Pictographs', 'Data Interpretation'] },
      { name: 'Algebra', subStrands: ['Simple Algebraic Expressions', 'Simple Equations'] },
    ],
    'SCI-TECH': [
      { name: 'Living Things and Their Environment', subStrands: ['Plants', 'Animals', 'Human Digestive System', 'Human Circulatory System'] },
      { name: 'Matter', subStrands: ['States of Matter', 'Properties of Matter', 'Mixtures'] },
      { name: 'Force and Energy', subStrands: ['Force and Friction', 'Light', 'Sound', 'Heat', 'Electricity'] },
      { name: 'Digital Devices and Coding', subStrands: ['Parts of a Digital Device', 'Digital Safety', 'Simple Coding'] },
    ],
    'AGR-NUT': [
      { name: 'Conservation of Resources', subStrands: ['Soil Conservation', 'Water Conservation', 'Wild Animals Deterrents'] },
      { name: 'Food Production Processes', subStrands: ['Kitchen Gardening', 'Crop Care', 'Domestic Animal Rearing'] },
      { name: 'Hygiene Practices', subStrands: ['Personal Hygiene', 'Food Hygiene', 'Kitchen Safety'] },
      { name: 'Production Techniques', subStrands: ['Food Preparation', 'Clothing Care and Mending'] },
    ],
    SST: [
      { name: 'Natural and Historic Built Environments', subStrands: ['Position and Size of Kenya', 'Physical Features', 'Climate', 'Historic Built Environments'] },
      { name: 'People and Population', subStrands: ['Language Groups', 'Population Distribution', 'Cultural Diversity'] },
      { name: 'Resources and Economic Activities', subStrands: ['Agriculture', 'Fishing and Forestry', 'Trade and Tourism'] },
      { name: 'Political Systems and Governance', subStrands: ['Citizenship', 'County and National Government', 'Human Rights'] },
    ],
    REL: [
      { name: 'Creation and Moral Foundations', subStrands: ['Talents and Abilities', 'Family Values', 'Stewardship'] },
      { name: 'Scriptures and Teachings', subStrands: ['Parables and Stories', 'Ten Commandments / Core Teachings'] },
      { name: 'Living Faith and Service', subStrands: ['Community Service', 'Conflict Resolution', 'Responsible Digital Living'] },
    ],
    'CRE-ARTS': [
      { name: 'Creating and Executing', subStrands: ['Drawing and Painting', 'Craft and Design', 'Music Composition'] },
      { name: 'Performance and Display', subStrands: ['Athletics and Ball Games', 'Folk Songs and Dance', 'Swimming / Gymnastics'] },
      { name: 'Appreciation in Creative Arts', subStrands: ['Critiquing Artworks', 'Sportsmanship and Fair Play'] },
    ],
  },

  JUNIOR_SCHOOL: {
    ENG: [
      { name: 'Listening and Speaking', subStrands: ['Conversational Skills', 'Oral Presentations', 'Listening Comprehension'] },
      { name: 'Reading', subStrands: ['Reading Fluency', 'Intensive Reading (Class Readers)', 'Literary Analysis'] },
      { name: 'Grammar in Use', subStrands: ['Nouns and Pronouns', 'Verbs and Tenses', 'Phrasal Verbs', 'Clauses and Sentences'] },
      { name: 'Writing', subStrands: ['Narrative and Descriptive Essays', 'Functional Writing', 'Summary Writing'] },
    ],
    KISW: [
      { name: 'Kusikiliza na Kuzungumza', subStrands: ['Ufahamu wa Kusikiliza', 'Hotuba na Mjadala', 'Mazungumzo ya Heshima'] },
      { name: 'Kusoma', subStrands: ['Ufahamu wa Kusoma', 'Fasihi Simulizi', 'Fasihi Andishi'] },
      { name: 'Kuandika', subStrands: ['Insha za Kiubunifu', 'Insha za Kiuamilifu', 'Muhtasari'] },
      { name: 'Sarufi', subStrands: ['Aina za Maneno', 'Ngeli', 'Uakifishaji', 'Kauli za Vitenzi'] },
    ],
    MATH: [
      { name: 'Numbers', subStrands: ['Whole Numbers', 'Factors and Multiples', 'Integers', 'Fractions and Decimals', 'Squares and Square Roots'] },
      { name: 'Algebra', subStrands: ['Algebraic Expressions', 'Linear Equations', 'Linear Inequalities'] },
      { name: 'Measurements', subStrands: ['Pythagorean Relationship', 'Length, Area and Volume', 'Speed, Distance and Time', 'Money and Rates'] },
      { name: 'Geometry', subStrands: ['Angles', 'Geometrical Constructions', 'Scale Drawing'] },
      { name: 'Data Handling and Probability', subStrands: ['Data Collection and Representation', 'Mean, Median and Mode', 'Probability'] },
    ],
    'INT-SCI': [
      { name: 'Scientific Investigation', subStrands: ['Introduction to Integrated Science', 'Laboratory Safety', 'Basic Science Skills'] },
      { name: 'Mixtures, Elements and Compounds', subStrands: ['Mixtures and Separation', 'Acids, Bases and Indicators', 'Elements and Compounds'] },
      { name: 'Living Things and Their Environment', subStrands: ['Cell Structure', 'Human Reproductive System', 'Excretion', 'Photosynthesis'] },
      { name: 'Force and Energy', subStrands: ['Static Electricity', 'Electric Circuits', 'Magnetism', 'Light and Optics'] },
    ],
    'PRE-TECH': [
      { name: 'Foundations of Pre-Technical Studies', subStrands: ['Safety on Raised Platforms and Workshops', 'Computer Concepts', 'Communication'] },
      { name: 'Communication in Pre-Technical Studies', subStrands: ['Freehand Sketching', 'Technical Drawing', 'ICT Tools'] },
      { name: 'Materials for Production', subStrands: ['Wood and Timber', 'Metals and Non-Metals', 'Plastics and Ceramics'] },
      { name: 'Tools and Production', subStrands: ['Measuring and Marking Tools', 'Cutting and Joining Tools', 'Simple Practical Projects'] },
      { name: 'Entrepreneurship', subStrands: ['Business Ideas', 'Financial Literacy', 'Bookkeeping'] },
    ],
    SST: [
      { name: 'Social Studies and Personal Development', subStrands: ['Self-Exploration', 'Career Opportunities', 'Healthy Relationships'] },
      { name: 'People and Population', subStrands: ['Origin of Humankind', 'Early Civilizations', 'Migration and Settlement'] },
      { name: 'Resources and Economic Activities', subStrands: ['Map Reading and Fieldwork', 'Weather and Climate', 'Sustainable Resource Use'] },
      { name: 'Political Developments and Governance', subStrands: ['Constitution of Kenya', 'Democracy and Human Rights', 'Peace and Conflict Resolution'] },
      { name: 'Community Service Learning (CSL)', subStrands: ['Project Identification', 'Implementation and Reflection'] },
    ],
    'AGR-NUT': [
      { name: 'Conservation of Resources', subStrands: ['Soil Pollution Control', 'Water Retention Structures', 'Agroforestry'] },
      { name: 'Food Production Processes', subStrands: ['Crop Establishment', 'Pest and Disease Management', 'Poultry and Livestock Care'] },
      { name: 'Hygiene Practices', subStrands: ['Food Safety and Preservation', 'Laundry and Household Care'] },
      { name: 'Production Techniques', subStrands: ['Meal Planning and Preparation', 'Value Addition', 'Basic Knitting and Sewing'] },
    ],
    CAS: [
      { name: 'Foundations of Creative Arts and Sports', subStrands: ['Components of Creative Arts and Sports', 'Safety and First Aid'] },
      { name: 'Creating and Performing', subStrands: ['Visual Arts and Graphic Design', 'Music Theory and Performance', 'Athletics, Ball Games and Swimming'] },
      { name: 'Appreciation in Creative Arts and Sports', subStrands: ['Analysis of Performances', 'Ethics, Integrity and Sportsmanship'] },
    ],
    REL: [
      { name: 'Creation and Stewardship', subStrands: ['Accounts of Creation', 'Responsibility over the Environment', 'Human Dignity'] },
      { name: 'Sacred Texts and Teachings', subStrands: ['Scripture Study', 'Leadership and Integrity', 'Moral Teachings'] },
      { name: 'Living in Community', subStrands: ['Family and Peer Relationships', 'Social Justice', 'Community Service'] },
    ],
  },
};

/**
 * Looks up official KICD starter strands for a learning area by level + code,
 * falling back to matching the canonical learning area name in LEARNING_AREA_CATALOG.
 */
export function getStarterStrands(
  level: CurriculumLevel,
  code: string,
  name?: string,
): StarterStrandDef[] {
  const byLevel = KICD_STARTER_STRANDS[level];
  if (!byLevel) return [];

  const normalizedCode = code.trim().toUpperCase();
  if (byLevel[normalizedCode]) return byLevel[normalizedCode];

  if (name) {
    const normalizedName = name.trim().toLowerCase();
    const canonical = LEARNING_AREA_CATALOG[level].find(
      (la) => la.name.trim().toLowerCase() === normalizedName,
    );
    if (canonical && byLevel[canonical.code]) {
      return byLevel[canonical.code];
    }
  }

  return [];
}

/**
 * Returns only starter strands whose name does not already exist (case-insensitive)
 * in the learning area's current strands array.
 */
export function mergeMissingStrands(
  existing: Array<{ name: string }>,
  starters: StarterStrandDef[],
): StarterStrandDef[] {
  const existingNames = new Set(existing.map((s) => s.name.trim().toLowerCase()));
  return starters.filter((s) => !existingNames.has(s.name.trim().toLowerCase()));
}
