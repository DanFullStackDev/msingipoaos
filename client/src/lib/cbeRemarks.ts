import type { AutoRemarksTarget, CbeRubric, ReportCardResponse } from '@/types';

/**
 * Maps a numeric percentage score (0–100) to Kenya's 4-point CBE rubric.
 * 80–100: EE | 50–79: ME | 30–49: AE | 0–29: BE
 */
export function scoreToCbeRubric(score: number): CbeRubric {
  if (score >= 80) return 'EE';
  if (score >= 50) return 'ME';
  if (score >= 30) return 'AE';
  return 'BE';
}

export function getCbeRemarkPresets(
  report: ReportCardResponse,
  target: AutoRemarksTarget,
): { label: string; text: string }[] {
  const name = report.student.firstName.trim() || 'The learner';
  const overall = report.summary.overallRubric;

  const sorted = [...report.learningAreas].sort((a, b) => b.averagePoints - a.averagePoints);
  const topAreas = sorted.filter((l) => l.averagePoints >= 3).slice(0, 2).map((l) => l.learningArea.name);
  const growthAreas = sorted
    .filter((l) => l.averagePoints < 2.5)
    .slice(-2)
    .reverse()
    .map((l) => l.learningArea.name);

  const topStr = topAreas.join(' and ');
  const growthStr = growthAreas.join(' and ');

  if (target === 'HEAD_TEACHER') {
    if (overall === 'EE') {
      return [
        {
          label: 'Commend mastery',
          text: `Commendable mastery of CBE competencies this term. ${name} shows strong initiative and depth of understanding. Keep nurturing this curiosity next term.`,
        },
        {
          label: 'Encourage leadership',
          text: `Well done, ${name}. Your consistent excellence and positive attitude enrich the whole class. Continue setting a wonderful example next term.`,
        },
      ];
    }
    if (overall === 'ME') {
      return [
        {
          label: 'Steady progress',
          text: `Well done, ${name}. You have steadily met expected CBE competencies this term. Keep practising consistently to reach exceeding expectations.`,
        },
        {
          label: 'Growth mindset',
          text: `Good term’s effort, ${name}. Stay curious and engaged in practical activities next term to build even stronger mastery.`,
        },
      ];
    }
    if (overall === 'AE') {
      return [
        {
          label: 'Support & effort',
          text: `${name} is approaching expected competencies and showing encouraging effort. Focused support at school and home will unlock stronger progress next term.`,
        },
        {
          label: 'Home-school tie',
          text: `Thank you for your effort, ${name}. Regular revision and close partnership with teachers next term will boost confidence across learning areas.`,
        },
      ];
    }
    return [
      {
        label: 'Targeted support',
        text: `Thank you for the effort shown this term, ${name}. Let us partner closely with parents and teachers on targeted foundational support next term.`,
      },
      {
        label: 'Encourage persistence',
        text: `${name} is encouraged to keep participating actively in class. With consistent guided practice and parent support, steady improvement is ahead.`,
      },
    ];
  }

  // CLASS_TEACHER presets
  if (overall === 'EE') {
    return [
      {
        label: 'Outstanding EE',
        text: `${name} consistently exceeds expectations${topStr ? `, showing outstanding competency in ${topStr}` : ''}. Encourage ${name} to mentor peers and take on enrichment tasks next term.`,
      },
      {
        label: 'Independent thinker',
        text: `${name} demonstrates creative problem-solving and independent mastery across learning areas${topStr ? `, especially ${topStr}` : ''}. Keep up this remarkable standard!`,
      },
      {
        label: 'Collaborative leader',
        text: `A pleasure to guide this term. ${name} excels in practical tasks and teamwork. Continue challenging ${name} with extension projects at home.`,
      },
    ];
  }

  if (overall === 'ME') {
    return [
      {
        label: 'Solid ME',
        text: `${name} reliably meets learning expectations${topStr ? ` with notable strength in ${topStr}` : ''}${growthStr ? `, while giving extra practice to ${growthStr}` : ''}. Consistent daily revision will sustain this positive trajectory.`,
      },
      {
        label: 'Stretch to EE',
        text: `${name} grasps core concepts well and participates actively in class. With a little extra reading and practical inquiry, ${name} can move into exceeding expectations.`,
      },
      {
        label: 'Balanced growth',
        text: `Good work, ${name}. Steady attendance and attentive classwork have yielded solid competencies this term. Keep building confidence next term.`,
      },
    ];
  }

  if (overall === 'AE') {
    return [
      {
        label: 'Steady AE',
        text: `${name} is making steady progress toward expected competencies${growthStr ? `, especially in ${growthStr}` : ''}. Guided practice, hands-on activities, and regular homework support will build confidence.`,
      },
      {
        label: 'Needs practice',
        text: `${name} understands foundational ideas${topStr ? ` particularly in ${topStr}` : ''} and benefits from step-by-step revision on challenging strands${growthStr ? ` such as ${growthStr}` : ''}.`,
      },
      {
        label: 'Positive attitude',
        text: `${name} brings a cooperative attitude to class and responds well to encouragement. Daily short review sessions at home will help bridge remaining gaps.`,
      },
    ];
  }

  return [
    {
      label: 'Foundational plan',
      text: `${name} needs targeted support to strengthen foundational competencies${growthStr ? ` in ${growthStr}` : ' across core learning areas'}. A structured remedial plan and close home-school follow-up are recommended.`,
    },
    {
      label: 'One-on-one coaching',
      text: `${name} benefits from patient, one-on-one guidance and hands-on learning aids. Let us work closely together next term to build confidence step by step.`,
    },
    {
      label: 'Encourage basics',
      text: `Regular attendance and calm daily practice in reading and numeracy will greatly support ${name}’s competency growth next term.`,
    },
  ];
}
