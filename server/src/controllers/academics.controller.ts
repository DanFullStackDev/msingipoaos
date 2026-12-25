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

  // ---- Learning areas
  const laOps = CURRICULUM_LEVELS.filter((l) => levels.has(l)).flatMap((level) =>
    LEARNING_AREA_CATALOG[level].map((la) => ({
      updateOne: {
        filter: { schoolId, level, code: la.code },
        update: {
          $setOnInsert: { schoolId, level, code: la.code, name: la.name, isCore: true, strands: [] },
        },
        upsert: true,
      },
    })),
  );
  const laResult = await LearningArea.bulkWrite(laOps, { ordered: false });

  const gradesCreated = gradeResult.upsertedCount;
  const laCreated = laResult.upsertedCount;

  res.status(gradesCreated + laCreated > 0 ? 201 : 200).json({
    success: true,
    message:
      gradesCreated + laCreated > 0
        ? 'CBE curriculum set up successfully'
        : 'CBE curriculum was already set up — nothing to add',
    data: {
      grades: { created: gradesCreated, alreadyExisted: gradeDefs.length - gradesCreated },
      learningAreas: { created: laCreated, alreadyExisted: laOps.length - laCreated },
    },
  });
});
