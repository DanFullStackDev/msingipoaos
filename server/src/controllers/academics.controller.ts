import { Request, Response } from 'express';
import {
  CURRICULUM_LEVELS,
  CurriculumLevel,
  GRADE_CATALOG,
  LEARNING_AREA_CATALOG,
  SCHOOL_LEVEL_TO_CURRICULUM_LEVELS,
} from '../constants';
import { Grade } from '../models/Grade';
import { LearningArea } from '../models/LearningArea';
import { School } from '../models/School';
import { AppError, asyncHandler } from '../utils/http';
import { getSchoolId } from '../utils/tenant';

/**
 * One-click Kenyan CBE curriculum setup for the caller's school.
 *
 * - Reads `levelsOffered` from the school (tenant taken from the JWT).
 * - Upserts matching Grades and default KICD Learning Areas with `$setOnInsert`,
 *   so re-running NEVER duplicates or overwrites anything (including strands the school
 *   has since customised). Safe to run repeatedly.
 */
export const seedCbe = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);

  const school = await School.findById(schoolId).select('levelsOffered').lean();
  if (!school) throw new AppError(403, 'School not found');

  const levels = new Set<CurriculumLevel>(school.levelsOffered.flatMap((l) => SCHOOL_LEVEL_TO_CURRICULUM_LEVELS[l]));
  if (levels.size === 0) throw new AppError(400, 'This school has no levels offered');

  // ---- Grades
  const gradeDefs = GRADE_CATALOG.filter((g) => levels.has(g.level));
  const gradeResult = await Grade.bulkWrite(
    gradeDefs.map((g) => ({
      updateOne: {
        filter: { schoolId, name: g.name },
        update: { $setOnInsert: { schoolId, name: g.name, order: g.order, level: g.level } },
        upsert: true,
      },
    })),
    { ordered: false },
  );

  // ---- Learning areas (idempotent by BOTH code and name per level)
  const levelList = CURRICULUM_LEVELS.filter((l) => levels.has(l));
  const catalogEntries = levelList.flatMap((level) =>
    LEARNING_AREA_CATALOG[level].map((la) => ({ level, code: la.code, name: la.name })),
  );

  const existingLas = await LearningArea.find({
    schoolId,
    level: { $in: levelList },
  })
    .select('level code name')
    .lean();

  const existingCodes = new Set(existingLas.map((x) => `${x.level}::${x.code.trim().toUpperCase()}`));
  const existingNames = new Set(existingLas.map((x) => `${x.level}::${x.name.trim().toLowerCase()}`));

  const missingEntries = catalogEntries.filter(
    (la) =>
      !existingCodes.has(`${la.level}::${la.code.trim().toUpperCase()}`) &&
      !existingNames.has(`${la.level}::${la.name.trim().toLowerCase()}`),
  );

  let laCreated = 0;
  if (missingEntries.length > 0) {
    const laOps = missingEntries.map((la) => ({
      updateOne: {
        filter: {
          schoolId,
          level: la.level,
          $or: [{ code: la.code }, { name: la.name }],
        },
        update: {
          $setOnInsert: {
            schoolId,
            level: la.level,
            code: la.code,
            name: la.name,
            isCore: true,
            strands: [],
          },
        },
        collation: { locale: 'en', strength: 2 },
        upsert: true,
      },
    }));
    const laResult = await LearningArea.bulkWrite(laOps, { ordered: false });
    laCreated = laResult.upsertedCount;
  }

  const gradesCreated = gradeResult.upsertedCount;

  res.status(gradesCreated + laCreated > 0 ? 201 : 200).json({
    success: true,
    message:
      gradesCreated + laCreated > 0
        ? 'CBE curriculum set up successfully'
        : 'CBE curriculum was already set up — nothing to add',
    data: {
      grades: { created: gradesCreated, alreadyExisted: gradeDefs.length - gradesCreated },
      learningAreas: { created: laCreated, alreadyExisted: catalogEntries.length - laCreated },
    },
  });
});
