export type RiskLevel = 'safe' | 'caution' | 'danger';

export type ParsedIngredient = {
  code: string;
  name: string;
  level: RiskLevel;
  reason: string;
};

type Rule = {
  name: string;
  level: RiskLevel;
  reason: string;
  patterns: RegExp[];
};

const RULES: Rule[] = [
  {
    name: '프로필파라벤',
    level: 'danger',
    reason: '호르몬 교란 우려가 보고된 보존제 계열입니다.',
    patterns: [/프로필\s*파라벤/i, /propylparaben/i],
  },
  {
    name: '메틸파라벤',
    level: 'danger',
    reason: '파라벤 계열 보존제로 민감 피부·임산부 설정 시 주의가 필요합니다.',
    patterns: [/메틸\s*파라벤/i, /methylparaben/i],
  },
  {
    name: '페녹시에탄올',
    level: 'caution',
    reason: '허용 농도 내 사용이 일반적이나 민감 피부는 유의하세요.',
    patterns: [/페녹시\s*에탄올/i, /phenoxyethanol/i],
  },
  {
    name: '향료(Parfum)',
    level: 'caution',
    reason: '조성이 공개되지 않아 패치 테스트를 권장합니다.',
    patterns: [/parfum/i, /fragrance/i, /향(?:료)?/i],
  },
  {
    name: '알코올 데나투어',
    level: 'danger',
    reason: '장벽이 약한 피부에는 건조·자극을 유발할 수 있습니다.',
    patterns: [/alcohol\s*denat/i, /에탄올/i, /알코올\s*데나투어/i],
  },
  {
    name: '나이아신아마이드',
    level: 'safe',
    reason: '대체로 순응도가 높은 활성 성분입니다.',
    patterns: [/niacinamide/i, /나이아신\s*아마이드/i],
  },
  {
    name: '글리세린',
    level: 'safe',
    reason: '보습에 널리 쓰이는 성분입니다.',
    patterns: [/glycerin/i, /글리세린/i],
  },
  // --- 영양 성분 / 식품 주의 성분 룰 추가 ---
  {
    name: '트랜스지방 (Trans Fat)',
    level: 'danger',
    reason: '심혈관계 질환의 주요 원인이 되는 성분으로 섭취를 최소화해야 합니다.',
    patterns: [/트랜스\s*지방/i, /trans\s*fat/i],
  },
  {
    name: '액상과당 / 고과당콘시럽',
    level: 'caution',
    reason: '혈당을 급격히 올릴 수 있는 정제 당류이므로 과다 섭취에 주의하세요.',
    patterns: [/액상\s*과당/i, /고과당/i, /콘시럽/i, /high\s*fructose/i, /corn\s*syrup/i],
  },
  {
    name: '나트륨 (Sodium)',
    level: 'caution',
    reason: '과다 섭취 시 혈압 건강에 영향을 줄 수 있으니 하루 권장량을 확인하세요.',
    patterns: [/나트륨/i, /sodium/i],
  },
  {
    name: '탄수화물 (Carbohydrate)',
    level: 'safe',
    reason: '주요 에너지원이지만 과다 섭취 시 체중 증가의 원인이 될 수 있습니다.',
    patterns: [/탄수화물/i, /carbohydrate/i, /carbs/i],
  },
  {
    name: '단백질 (Protein)',
    level: 'safe',
    reason: '근육과 신체 조직을 구성하는 필수 영양소입니다.',
    patterns: [/단백질/i, /protein/i],
  },
];

function overallRisk(rows: ParsedIngredient[]): RiskLevel {
  if (rows.some((r) => r.level === 'danger')) return 'danger';
  if (rows.some((r) => r.level === 'caution')) return 'caution';
  return 'safe';
}

export function parseIngredientsFromOcr(raw: string): { rows: ParsedIngredient[]; risk: RiskLevel } {
  const found: ParsedIngredient[] = [];
  let idx = 0;
  for (const rule of RULES) {
    const hit = rule.patterns.some((re) => re.test(raw));
    if (hit) {
      idx += 1;
      found.push({
        code: `성분 ${String(idx).padStart(2, '0')}`,
        name: rule.name,
        level: rule.level,
        reason: rule.reason,
      });
    }
  }

  if (found.length === 0) {
    return {
      risk: 'caution',
      rows: [
        {
          code: '안내',
          name: '자동 매칭 성분 없음',
          level: 'caution',
          reason:
            'OCR 텍스트에서 알려진 주의 성분 키워드를 찾지 못했습니다. 인식된 원문을 확인하거나 다시 촬영해 주세요.',
        },
      ],
    };
  }

  return { rows: found, risk: overallRisk(found) };
}
