import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  Easing,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { recognizeTextFromBase64 } from './lib/ocrSpace';
import { parseIngredientsFromOcr, type ParsedIngredient, type RiskLevel } from './lib/parseIngredients';
import {
  AlertTriangle,
  Camera,
  ChevronRight,
  FileDown,
  GitCompare,
  History as HistoryIcon,
  Home,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  ScanLine,
  Search,
  Settings,
  User,
} from 'lucide-react-native';
import {
  SafeAreaProvider,
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

/* -------------------------------------------------------------------------- */
/* Design system — 와이어 기반 + 소프트 헬스케어 톤                            */
/* -------------------------------------------------------------------------- */

const theme = {
  colors: {
    bg: '#F5F5F7',
    surface: '#FFFFFF',
    text: '#1C1C1E',
    textMuted: '#636366',
    border: '#E5E5EA',
    line: '#D1D1D6',
    main: '#EAF2FF',
    point: '#CFE3FF',
    sub: '#EEF7EF',
    success: '#72B47D',
    successSoft: '#CFF3D8',
    warning: '#EBC65C',
    warningSoft: '#FFF49A',
    danger: '#CC5353',
    dangerSoft: '#F6CACA',
    chipBg: '#F2F2F7',
  },
  radius: { card: 16, md: 12, sm: 8, pill: 999 },
  space: { xs: 6, sm: 10, md: 14, lg: 18, xl: 22, xxl: 28 },
  font: { title: 20, h2: 17, body: 15, small: 13, cap: 11 },
} as const;

const cardShadow = {
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.05,
  shadowRadius: 10,
  elevation: 2,
};

type TabKey = 'home' | 'scan' | 'compare' | 'history' | 'profile';

const HISTORY_PRESETS: Record<
  string,
  { snippet: string; risk: RiskLevel; aiSummary: string; ingredients: ParsedIngredient[] }
> = {
  '1': {
    snippet: '(저장된 리포트) 수분 진정 크림 — 일반 기준 안전, 내 기준 일부 주의 성분 포함.',
    risk: 'caution',
    aiSummary:
      '내 프로필 기준으로는 주의 성분이 일부 포함되어 있어 패치 테스트 후 순차적으로 도입하는 것이 좋습니다.',
    ingredients: [
      {
        code: '성분 01',
        name: '페녹시에탄올',
        level: 'caution',
        reason: '허용 농도 내 사용이 일반적이나 민감 피부는 유의하세요.',
      },
      {
        code: '성분 02',
        name: '향료(Parfum)',
        level: 'caution',
        reason: '조성이 공개되지 않아 패치 테스트를 권장합니다.',
      },
    ],
  },
  '2': {
    snippet: '(저장된 리포트) 오가닉 페이셜 세럼 — 활성·보존제 조합이 강합니다.',
    risk: 'danger',
    aiSummary:
      '고농도 활성 성분과 자극 계열이 겹쳐 있어 민감·아토피 설정에는 권장하지 않습니다. 전문가 상담을 고려하세요.',
    ingredients: [
      {
        code: '성분 01',
        name: '프로필파라벤',
        level: 'danger',
        reason: '호르몬 교란 우려가 보고된 보존제 계열입니다.',
      },
      {
        code: '성분 02',
        name: '알코올 데나투어',
        level: 'danger',
        reason: '장벽이 약한 피부에는 건조·자극을 유발할 수 있습니다.',
      },
      {
        code: '성분 03',
        name: '향료(Parfum)',
        level: 'caution',
        reason: '조성이 공개되지 않아 패치 테스트를 권장합니다.',
      },
    ],
  },
  '3': {
    snippet: '(저장된 리포트) 데일리 선플루이드 — 내 기준에서도 안전하게 통과.',
    risk: 'safe',
    aiSummary: '내 기준에서도 주요 주의 성분이 낮게 잡혀 데일리 사용에 무난한 편입니다.',
    ingredients: [
      {
        code: '성분 01',
        name: '글리세린',
        level: 'safe',
        reason: '보습에 널리 쓰이는 성분입니다.',
      },
      {
        code: '성분 02',
        name: '나이아신아마이드',
        level: 'safe',
        reason: '대체로 순응도가 높은 활성 성분입니다.',
      },
    ],
  },
};

const riskMeta: Record<
  RiskLevel,
  { tag: string; headline: string; fg: string; bg: string; bd: string }
> = {
  safe: {
    tag: '안전',
    headline: '낮음',
    fg: theme.colors.success,
    bg: theme.colors.successSoft,
    bd: '#B8E6C2',
  },
  caution: {
    tag: '주의',
    headline: '보통',
    fg: '#8A6D12',
    bg: theme.colors.warningSoft,
    bd: '#E6D48A',
  },
  danger: {
    tag: '위험',
    headline: '높음',
    fg: theme.colors.danger,
    bg: theme.colors.dangerSoft,
    bd: '#E8A0A0',
  },
};

type HistoryItem = {
  id: string;
  name: string;
  ago: string;
  general: RiskLevel;
  mine: RiskLevel;
  blurb: string;
};

const historyData: HistoryItem[] = [
  {
    id: '1',
    name: '수분 진정 크림',
    ago: '2시간 전',
    general: 'safe',
    mine: 'caution',
    blurb: '일반 기준에서는 무난하나, 내 프로필 기준으로는 주의 성분이 포함됐어요.',
  },
  {
    id: '2',
    name: '오가닉 페이셜 세럼',
    ago: '어제',
    general: 'caution',
    mine: 'danger',
    blurb: '고농도 활성 성분이 있어 민감 피부에는 부담이 될 수 있어요.',
  },
  {
    id: '3',
    name: '데일리 선플루이드',
    ago: '3일 전',
    general: 'safe',
    mine: 'safe',
    blurb: '내 기준에서도 안전하게 통과했습니다.',
  },
];

type CompareProduct = {
  id: string;
  name: string;
  brand: string;
  risk: RiskLevel;
  moisture: number;
  soothing: number;
};

const productA: CompareProduct = {
  id: 'a',
  name: '히알 수분 젤',
  brand: '루미에르',
  risk: 'safe',
  moisture: 85,
  soothing: 40,
};

const productB: CompareProduct = {
  id: 'b',
  name: '진정 토닝 에센스',
  brand: '노스윈드',
  risk: 'danger',
  moisture: 40,
  soothing: 90,
};

const { width: W } = Dimensions.get('window');

function Tag({ level }: { level: RiskLevel }) {
  const m = riskMeta[level];
  return (
    <View style={[styles.tag, { backgroundColor: m.bg, borderColor: m.bd }]}>
      <Text style={[styles.tagTxt, { color: m.fg }]}>{m.tag}</Text>
    </View>
  );
}

function Card({ children, style }: { children: React.ReactNode; style?: object }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

function SectionHead({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <View style={styles.sectionHead}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {right}
    </View>
  );
}

function Btn({
  label,
  onPress,
  variant = 'fill',
  icon,
  disabled,
}: {
  label: string;
  onPress: () => void;
  variant?: 'fill' | 'line' | 'ghost';
  icon?: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.btn,
        variant === 'fill' && styles.btnFill,
        variant === 'line' && styles.btnLine,
        variant === 'ghost' && styles.btnGhost,
        disabled && { opacity: 0.45 },
        pressed && !disabled && { opacity: 0.92 },
      ]}
    >
      {icon}
      <Text
        style={[
          styles.btnTxt,
          variant === 'fill' && { color: '#fff' },
          variant !== 'fill' && { color: theme.colors.text },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function BarPair({
  label,
  left,
  right,
}: {
  label: string;
  left: number;
  right: number;
}) {
  return (
    <View style={{ marginBottom: theme.space.md }}>
      <Text style={styles.barLabel}>{label}</Text>
      <View style={styles.barRow}>
        <Text style={styles.barSide}>A {left}%</Text>
        <View style={styles.barTrack}>
          <View style={[styles.barFillA, { width: `${left}%` }]} />
        </View>
      </View>
      <View style={styles.barRow}>
        <Text style={styles.barSide}>B {right}%</Text>
        <View style={styles.barTrack}>
          <View style={[styles.barFillB, { width: `${right}%` }]} />
        </View>
      </View>
    </View>
  );
}

function ScanningOverlay({ visible }: { visible: boolean }) {
  const op = useRef(new Animated.Value(0.4)).current;
  const rot = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;
    const a = Animated.loop(
      Animated.sequence([
        Animated.timing(op, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(op, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      ]),
    );
    const b = Animated.loop(
      Animated.timing(rot, { toValue: 1, duration: 2200, easing: Easing.linear, useNativeDriver: true }),
    );
    a.start();
    b.start();
    return () => {
      a.stop();
      b.stop();
    };
  }, [visible, op, rot]);

  if (!visible) return null;

  const spin = rot.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  return (
    <View style={styles.overlay}>
      <Animated.View style={[styles.overlayCard, { opacity: op }]}>
        <Animated.View style={{ transform: [{ rotate: spin }] }}>
          <ScanLine color={theme.colors.text} size={36} strokeWidth={2.2} />
        </Animated.View>
        <Text style={styles.overlayTitle}>성분표를 분석하는 중…</Text>
        <Text style={styles.overlaySub}>OCR로 INCI를 읽고, 안전 가이드를 구성하고 있어요.</Text>
        <ActivityIndicator size="large" color={theme.colors.textMuted} style={{ marginTop: 8 }} />
      </Animated.View>
    </View>
  );
}

function aiNoticeForRisk(level: RiskLevel): string {
  switch (level) {
    case 'danger':
      return '자극·민감 반응 가능성이 있는 성분이 확인되었습니다. 눈가·손상 부위는 피하고 패치 테스트를 권장합니다.';
    case 'caution':
      return '일부 성분에서 유의가 필요합니다. 처음 사용 시 소량으로 시작하고 피부 반응을 관찰하세요.';
    default:
      return '확인된 주의 성분이 적은 편입니다. 개인차가 있을 수 있으니 이상 시 즉시 사용을 중단하세요.';
  }
}

function CameraModal({
  visible,
  onClose,
  onCaptured,
  onPickGallery,
}: {
  visible: boolean;
  onClose: () => void;
  onCaptured: (payload: { uri: string; base64?: string | null }) => void;
  onPickGallery?: () => void;
}) {
  const camRef = useRef<CameraView | null>(null);
  const [perm, requestPermission] = useCameraPermissions();

  useEffect(() => {
    if (visible && !perm?.granted) {
      requestPermission();
    }
  }, [visible, perm?.granted, requestPermission]);

  const snap = async () => {
    try {
      const photo = await camRef.current?.takePictureAsync({
        quality: 0.68,
        base64: true,
        skipProcessing: Platform.OS === 'android',
      });
      if (!photo) return;
      onCaptured({ uri: photo.uri, base64: photo.base64 ?? null });
    } catch (e) {
      Alert.alert('촬영 실패', e instanceof Error ? e.message : '다시 시도해 주세요.');
    }
  };

  if (!visible) return null;

  if (Platform.OS === 'web') {
    return (
      <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
        <View style={styles.camWebWrap}>
          <Text style={styles.camWebTit}>웹에서는 인앱 카메라를 지원하지 않습니다.</Text>
          <Text style={styles.camWebSub}>갤러리에서 성분표 이미지를 선택해 주세요.</Text>
          {onPickGallery ? (
            <Btn
              label="갤러리에서 열기"
              onPress={() => {
                onClose();
                void onPickGallery();
              }}
            />
          ) : null}
          <Btn label="닫기" onPress={onClose} variant="line" />
        </View>
      </Modal>
    );
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.camRoot}>
        {perm?.granted ? (
          <CameraView ref={camRef} style={StyleSheet.absoluteFillObject} facing="back" />
        ) : (
          <View style={styles.camPerm}>
            <Text style={styles.camPermTxt}>카메라 권한이 필요합니다.</Text>
            <Btn label="권한 요청" onPress={() => requestPermission()} />
          </View>
        )}
        <View style={styles.camBar}>
          <Pressable onPress={onClose} style={styles.camBarBtn}>
            <Text style={styles.camBarTxt}>닫기</Text>
          </Pressable>
          <Pressable onPress={snap} style={styles.camShutter} disabled={!perm?.granted} />
        </View>
      </View>
    </Modal>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Root />
    </SafeAreaProvider>
  );
}

function Root() {
  const insets = useSafeAreaInsets();
  const tabH = 58 + Math.max(insets.bottom, 8);
  const bottomPad = tabH + theme.space.md;

  const [tab, setTab] = useState<TabKey>('home');
  const [scanning, setScanning] = useState(false);
  const [hasReport, setHasReport] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [historyReportId, setHistoryReportId] = useState<string | null>(null);
  const [ocrRawText, setOcrRawText] = useState('');
  const [parsedRows, setParsedRows] = useState<ParsedIngredient[]>([]);
  const [reportRisk, setReportRisk] = useState<RiskLevel>('caution');
  const [aiSummaryOverride, setAiSummaryOverride] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [compareMode, setCompareMode] = useState<'pick' | 'result'>('pick');
  const [slotA, setSlotA] = useState<CompareProduct | null>(null);
  const [slotB, setSlotB] = useState<CompareProduct | null>(null);

  const [skin, setSkin] = useState<'건성' | '지성' | '복합성' | '수부지'>('복합성');
  const [fSensitive, setFSensitive] = useState(true);
  const [fChild, setFChild] = useState(false);
  const [fPreg, setFPreg] = useState(false);
  const [fAtopy, setFAtopy] = useState(false);
  const [allergy, setAllergy] = useState('프로필파라벤, 향료 혼합물');

  const [detailData, setDetailData] = useState<{
    id: string;
    name: string;
    description: string;
    ingredients: ParsedIngredient[];
    nutrition: { name: string; amount: string; dailyPercent?: string }[];
  } | null>(null);

  const loadHistoryReport = useCallback((id: string) => {
    const preset = HISTORY_PRESETS[id];
    if (!preset) return;
    setHistoryReportId(id);
    setOcrRawText(preset.snippet);
    setParsedRows(preset.ingredients);
    setReportRisk(preset.risk);
    setAiSummaryOverride(preset.aiSummary);
    setHasReport(true);
    setTab('scan');
  }, []);

  const processImagePayload = useCallback(async (uri: string, base64: string | null | undefined) => {
    setScanning(true);
    setCameraOpen(false);
    try {
      let b64 = base64 ?? null;
      if (!b64) {
        const manipulated = await ImageManipulator.manipulateAsync(
          uri,
          [{ resize: { width: 1600 } }],
          { compress: 0.72, format: ImageManipulator.SaveFormat.JPEG, base64: true },
        );
        b64 = manipulated.base64 ?? null;
      }
      if (!b64) {
        throw new Error('이미지 데이터를 읽지 못했습니다.');
      }
      const text = await recognizeTextFromBase64(b64);
      const { rows, risk } = parseIngredientsFromOcr(text);
      setHistoryReportId(null);
      setAiSummaryOverride(null);
      setOcrRawText(text);
      setParsedRows(rows);
      setReportRisk(risk);
      setHasReport(true);
      setTab('scan');
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      Alert.alert('OCR / 분석', msg);
    } finally {
      setScanning(false);
    }
  }, []);

  const pickFromGallery = useCallback(async () => {
    const lib = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!lib.granted) {
      Alert.alert('권한', '사진 라이브러리 접근을 허용해 주세요.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: false,
      quality: 0.75,
      base64: true,
    });
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    await processImagePayload(a.uri, a.base64);
  }, [processImagePayload]);

  const openCamera = useCallback(() => {
    if (Platform.OS === 'web') {
      void pickFromGallery();
      return;
    }
    setCameraOpen(true);
  }, [pickFromGallery]);

  // 상세 정보 페이지로 이동 (더미 데이터 포함)
  const openProductDetail = (id: string, name: string, fallbackIngredients?: ParsedIngredient[]) => {
    const preset = HISTORY_PRESETS[id];
    setDetailData({
      id,
      name: name || '알 수 없는 제품',
      description: '제품의 상세 정보 및 성분, 영양 정보를 확인하세요.',
      ingredients: preset?.ingredients || fallbackIngredients || [],
      nutrition: [
        { name: '1회 제공량', amount: '100g' },
        { name: '열량', amount: '120 kcal' },
        { name: '탄수화물', amount: '15g', dailyPercent: '5%' },
        { name: '당류', amount: '10g', dailyPercent: '10%' },
        { name: '단백질', amount: '3g', dailyPercent: '5%' },
        { name: '지방', amount: '2g', dailyPercent: '4%' },
        { name: '나트륨', amount: '120mg', dailyPercent: '6%' },
      ]
    });
  };

  const addCompare = useCallback(() => {
    if (!slotA) setSlotA(productA);
    else if (!slotB) setSlotB(productB);
  }, [slotA, slotB]);

  const filteredHistory = useMemo(
    () => historyData.filter((h) => h.name.includes(query.trim()) || query.trim() === ''),
    [query],
  );

  const aiNoticeText = aiSummaryOverride ?? aiNoticeForRisk(reportRisk);

  const renderHome = () => (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: bottomPad }}>
      <View style={styles.topRow}>
        <Text style={styles.brand}>SafeLabelAI</Text>
        <Pressable onPress={() => setTab('profile')} style={styles.iconCircle}>
          <Settings size={20} color={theme.colors.textMuted} />
        </Pressable>
      </View>

      <Card style={styles.hero}>
        <Text style={styles.heroMain}>성분표를 찍으면{'\n'}안전이 보입니다</Text>
        <Text style={styles.heroSub}>
          사진 한 장으로 INCI를 읽고, 일반 기준과 내 프로필 기준을 함께 보여드려요.
        </Text>
      </Card>

      <Pressable onPress={openCamera} style={({ pressed }) => [styles.bigCam, pressed && { transform: [{ scale: 0.99 }] }]}>
        <Camera size={28} color="#fff" />
        <Text style={styles.bigCamTxt}>성분표 촬영하기</Text>
      </Pressable>

      <Pressable onPress={pickFromGallery} style={styles.galleryLine}>
        <ImageIcon size={18} color={theme.colors.text} />
        <Text style={styles.galleryLineTxt}>갤러리에서 불러오기</Text>
      </Pressable>

      <SectionHead
        title="최근 분석 내역"
        right={
          <Pressable onPress={() => setTab('history')}>
            <Text style={styles.link}>전체보기</Text>
          </Pressable>
        }
      />

      <View style={styles.searchBox}>
        <Search size={18} color={theme.colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="제품명 검색"
          placeholderTextColor={theme.colors.textMuted}
          style={styles.searchInp}
        />
      </View>

      <View style={{ gap: theme.space.sm }}>
        {filteredHistory.slice(0, 3).map((h) => (
          <Pressable
            key={h.id}
            onPress={() => openProductDetail(h.id, h.name)}
            style={({ pressed }) => [styles.recentRow, pressed && { opacity: 0.9 }]}
          >
            <View style={styles.recentDot} />
            <View style={{ flex: 1 }}>
              <Text style={styles.recentName}>{h.name}</Text>
              <View style={styles.dualTag}>
                <Text style={styles.dualLbl}>일반 기준</Text>
                <Tag level={h.general} />
                <Text style={[styles.dualLbl, { marginLeft: 8 }]}>내 기준</Text>
                <Tag level={h.mine} />
              </View>
              <Text style={styles.recentAgo}>{h.ago}</Text>
            </View>
            <ChevronRight size={18} color={theme.colors.line} />
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );

  const renderScan = () => {
    if (!hasReport) {
      return (
        <View style={[styles.centerEmpty, { paddingBottom: bottomPad }]}>
          <Card style={{ alignItems: 'center', gap: theme.space.md, width: '100%' }}>
            <ScanLine color={theme.colors.textMuted} size={40} />
            <Text style={styles.emptyTit}>아직 분석 기록이 없어요</Text>
            <Text style={styles.emptySub}>성분표를 촬영하거나 갤러리에서 불러와 OCR 분석을 시작하세요.</Text>
            <Btn label="카메라 열기" onPress={openCamera} />
            <Btn label="갤러리에서 불러오기" onPress={pickFromGallery} variant="line" />
            <Btn label="홈으로 이동" onPress={() => setTab('home')} variant="ghost" />
          </Card>
        </View>
      );
    }

    const rm = riskMeta[reportRisk];
    const historyTitle = historyReportId ? historyData.find((x) => x.id === historyReportId)?.name : null;

    return (
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: bottomPad }}>
        <View style={styles.scanTopRow}>
          <Text style={styles.scanTopHint}>
            {historyTitle ? `저장된 리포트 · ${historyTitle}` : '방금 OCR로 읽은 성분표'}
          </Text>
          <Pressable
            onPress={() => {
              setHasReport(false);
              setHistoryReportId(null);
              setAiSummaryOverride(null);
              setOcrRawText('');
              setParsedRows([]);
            }}
          >
            <Text style={styles.scanTopLink}>새 분석</Text>
          </Pressable>
        </View>

        <Card style={[styles.riskBanner, { backgroundColor: rm.bg, borderColor: rm.bd }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <AlertTriangle color={rm.fg} size={24} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.riskLbl, { color: rm.fg }]}>위험도</Text>
              <Text style={styles.riskBig}>: {rm.headline}</Text>
            </View>
            <Tag level={reportRisk} />
          </View>
        </Card>

        <Text style={styles.blockTit}>AI 유의</Text>
        <Card>
          <Text style={styles.bodyTxt}>{aiNoticeText}</Text>
        </Card>

        {!!ocrRawText && (
          <>
            <Text style={styles.blockTit}>인식된 텍스트 (OCR)</Text>
            <Card style={styles.ocrBox}>
              <ScrollView nestedScrollEnabled style={{ maxHeight: 140 }}>
                <Text selectable style={styles.ocrTxt}>
                  {ocrRawText}
                </Text>
              </ScrollView>
            </Card>
          </>
        )}

        <Text style={styles.blockTit}>주의 성분 리스트</Text>
        {parsedRows.map((ing) => (
          <Card key={`${ing.code}-${ing.name}`} style={{ marginBottom: theme.space.sm }}>
            <Text style={styles.ingCode}>
              {ing.code} · {ing.name}
            </Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
              <Tag level={ing.level} />
            </View>
            <Text style={[styles.bodyTxt, { marginTop: 8 }]}>{ing.reason}</Text>
          </Card>
        ))}

        <Text style={styles.blockTit}>행동 가이드</Text>
        <Card>
          {[
            { n: 1, t: '패치 테스트 권장', b: '귀 뒤나 팔 안쪽에 소량 도포 후 24~48시간 관찰하세요.' },
            { n: 2, t: '눈가 주변 주의', b: '액티브 성분이 많을 경우 눈가는 피하거나 양을 줄이세요.' },
            { n: 3, t: '진정 케어와 병행', b: '세라마이드·판테놀 등 장벽 케어를 함께 사용해 주세요.' },
          ].map((s, i) => (
            <View
              key={s.n}
              style={[styles.stepLine, i < 2 && { borderBottomWidth: 1, borderBottomColor: theme.colors.border }]}
            >
              <View style={styles.stepNum}>
                <Text style={styles.stepNumTxt}>{s.n}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.stepTit}>{s.t}</Text>
                <Text style={styles.stepBody}>{s.b}</Text>
              </View>
            </View>
          ))}
        </Card>

      <Pressable style={styles.detailLink} onPress={() => openProductDetail(historyReportId || 'scan', historyTitle || '방금 스캔된 제품', parsedRows)}>
          <Text style={styles.detailLinkTxt}>제품 상세보기</Text>
          <ChevronRight size={18} color={theme.colors.text} />
        </Pressable>
      </ScrollView>
    );
  };

  const renderComparePick = () => (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: bottomPad }}>
      <Text style={styles.pageTit}>제품 비교</Text>
      <Text style={styles.pageSub}>두 제품의 성분을 AI가 나란히 분석하고, 내 피부 기준으로 추천까지 도와드려요.</Text>

      <View style={styles.vsPickRow}>
        <Card style={styles.vsSlot}>
          {slotA ? (
            <>
              <View style={styles.phImg} />
              <Text style={styles.phBrand}>{slotA.brand}</Text>
              <Text style={styles.phName}>{slotA.name}</Text>
              <Tag level={slotA.risk} />
            </>
          ) : (
            <Pressable onPress={addCompare} style={styles.addSlot}>
              <Plus size={32} color={theme.colors.textMuted} />
              <Text style={styles.addTit}>제품 A</Text>
              <Text style={styles.addSub}>제품 추가하기</Text>
            </Pressable>
          )}
        </Card>
        <Card style={styles.vsSlot}>
          {slotB ? (
            <>
              <View style={styles.phImg} />
              <Text style={styles.phBrand}>{slotB.brand}</Text>
              <Text style={styles.phName}>{slotB.name}</Text>
              <Tag level={slotB.risk} />
            </>
          ) : (
            <Pressable onPress={addCompare} style={styles.addSlot}>
              <Plus size={32} color={theme.colors.textMuted} />
              <Text style={styles.addTit}>제품 B</Text>
              <Text style={styles.addSub}>제품 추가하기</Text>
            </Pressable>
          )}
        </Card>
      </View>

      <Btn
        label="비교 시작하기"
        disabled={!slotA || !slotB}
        onPress={() => setCompareMode('result')}
      />
      {!slotA || !slotB ? (
        <Text style={styles.hint}>두 칸 모두 제품을 추가하면 비교 결과를 볼 수 있어요.</Text>
      ) : null}

      <Card style={{ marginTop: theme.space.xl, backgroundColor: theme.colors.chipBg, borderColor: theme.colors.border }}>
        <Text style={styles.procTit}>비교 프로세스</Text>
        {[
          '01  성분 구성과 농도 추정을 비교합니다.',
          '02  주의 성분·금기 조합을 교차 검증합니다.',
          '03  내 프로필에 맞춘 선택 가이드를 제공합니다.',
        ].map((line) => (
          <Text key={line} style={styles.procLine}>
            {line}
          </Text>
        ))}
      </Card>
    </ScrollView>
  );

  const renderCompareResult = () => {
    if (!slotA || !slotB) return null;
    return (
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: bottomPad }}>
        <Pressable style={styles.backRow} onPress={() => setCompareMode('pick')}>
          <ChevronRight size={18} color={theme.colors.textMuted} style={{ transform: [{ rotate: '180deg' }] }} />
          <Text style={styles.backTxt}>제품 선택으로</Text>
        </Pressable>

        <View style={styles.vsImgRow}>
          <Card style={styles.vsImgCard}>
            <View style={styles.phImgLg} />
            <Text style={styles.phNameSm}>{slotA.name}</Text>
          </Card>
          <View style={styles.vsMid}>
            <Text style={styles.vsMidTxt}>VS</Text>
          </View>
          <Card style={styles.vsImgCard}>
            <View style={[styles.phImgLg, { backgroundColor: '#E8E8ED' }]} />
            <Text style={styles.phNameSm}>{slotB.name}</Text>
          </Card>
        </View>

        <Text style={styles.blockTit}>AI 요약</Text>
        <Card>
          <Text style={styles.bodyTxt}>
            {skin} 타입과 민감 설정을 기준으로 보면, <Text style={{ fontWeight: '700' }}>제품 A</Text>는 보습 밸런스가
            좋고 자극 지표가 낮아 데일리에 적합해 보입니다. <Text style={{ fontWeight: '700' }}>제품 B</Text>는 진정
            쪽 점수가 높지만 위험도가 높아 단기 스팟 케어로 제한하는 편이 안전합니다.
          </Text>
        </Card>

        <Text style={styles.blockTit}>위험도</Text>
        <Card>
          <View style={styles.tableHead}>
            <Text style={[styles.td, { flex: 1 }]} />
            <Text style={styles.td}>제품 A</Text>
            <Text style={styles.td}>제품 B</Text>
          </View>
          <View style={styles.tableRow}>
            <Text style={[styles.td, { flex: 1, fontWeight: '600' }]}>위험도</Text>
            <View style={styles.td}>
              <Tag level={slotA.risk} />
            </View>
            <View style={styles.td}>
              <Tag level={slotB.risk} />
            </View>
          </View>
        </Card>

        <Text style={styles.blockTit}>주요 효능 분석</Text>
        <Card>
          <BarPair label="보습력" left={slotA.moisture} right={slotB.moisture} />
          <BarPair label="진정효과" left={slotA.soothing} right={slotB.soothing} />
        </Card>

        <Text style={styles.blockTit}>성분별 상세 대조</Text>
        <Card>
          {[
            ['파라벤 계열', 'A: 없음', 'B: 포함'],
            ['향료', 'A: 하', 'B: 중'],
            ['알코올', 'A: 중', 'B: 하'],
          ].map(([a, b, c]) => (
            <View key={a} style={styles.tableRow}>
              <Text style={[styles.td, { flex: 1 }]}>{a}</Text>
              <Text style={[styles.td, { flex: 1 }]}>{b}</Text>
              <Text style={[styles.td, { flex: 1 }]}>{c}</Text>
            </View>
          ))}
        </Card>

        <Text style={styles.blockTit}>비교 총평</Text>
        <Card style={{ backgroundColor: theme.colors.sub }}>
          <Text style={styles.bodyTxt}>
            장기 루틴은 A를 베이스로 잡고, 트러블이 올랐을 때만 B의 진정 포뮬러를 국소적으로 써보는
            전략이 균형이 좋습니다.
          </Text>
          <View style={styles.hashRow}>
            {['#진정추천', '#저자극', '#내기준맞춤'].map((h) => (
              <View key={h} style={styles.hash}>
                <Text style={styles.hashTxt}>{h}</Text>
              </View>
            ))}
          </View>
        </Card>

        <View style={{ gap: theme.space.sm, marginTop: theme.space.md }}>
          <Btn
            variant="line"
            label="다시 비교하기"
            icon={<RefreshCw size={18} color={theme.colors.text} />}
            onPress={() => {
              setCompareMode('pick');
              setSlotA(null);
              setSlotB(null);
            }}
          />
          <Btn
            variant="ghost"
            label="PDF로 저장하기"
            icon={<FileDown size={18} color={theme.colors.text} />}
            onPress={() => Alert.alert('SafeLabelAI', 'PDF 저장은 프로토타입에서 준비 중입니다.')}
          />
        </View>
      </ScrollView>
    );
  };

  const renderCompare = () => (compareMode === 'result' ? renderCompareResult() : renderComparePick());

  const renderHistory = () => (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: bottomPad }}>
      <Text style={styles.pageTit}>분석기록</Text>
      {historyData.map((h) => (
        <Card key={h.id} style={{ marginBottom: theme.space.md }}>
          <Pressable onPress={() => openProductDetail(h.id, h.name)}>
            <View style={{ flexDirection: 'row', gap: theme.space.md }}>
              <View style={styles.hThumb} />
              <View style={{ flex: 1 }}>
                <Text style={styles.hName}>{h.name}</Text>
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                  <Tag level={h.mine === 'danger' ? 'danger' : h.mine === 'caution' ? 'caution' : 'safe'} />
                </View>
                <Text style={[styles.bodyTxt, { marginTop: 8 }]}>{h.blurb}</Text>
              </View>
            </View>
          </Pressable>
          <Pressable onPress={() => loadHistoryReport(h.id)} style={styles.reportLink}>
            <Text style={styles.reportLinkTxt}>상세 AI 보고서 보기</Text>
            <ChevronRight size={16} color={theme.colors.text} />
          </Pressable>
        </Card>
      ))}
      <Btn
        label="+ 새로운 제품 분석하기"
        onPress={() => {
          setHasReport(false);
          setHistoryReportId(null);
          setAiSummaryOverride(null);
          setOcrRawText('');
          setParsedRows([]);
          setTab('home');
        }}
      />
    </ScrollView>
  );

  const renderProfile = () => (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: bottomPad }}>
      <Text style={styles.pageTit}>내 프로필</Text>

      <Text style={styles.fieldTit}>Skin 유형 선택하기</Text>
      <View style={styles.chipWrap}>
        {(['건성', '지성', '복합성', '수부지'] as const).map((s) => (
          <Pressable key={s} onPress={() => setSkin(s)} style={[styles.chip, skin === s && styles.chipOn]}>
            <Text style={[styles.chipTxt, skin === s && styles.chipTxtOn]}>{s}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={[styles.fieldTit, { marginTop: theme.space.lg }]}>피부 관련 체크</Text>
      <Card>
        <RowCheck label="민감성 피부 여부" value={fSensitive} onToggle={() => setFSensitive((v) => !v)} />
        <RowCheck label="영유아 동반" value={fChild} onToggle={() => setFChild((v) => !v)} />
        <RowCheck label="임산부/수유부" value={fPreg} onToggle={() => setFPreg((v) => !v)} />
        <RowCheck label="아토피" value={fAtopy} onToggle={() => setFAtopy((v) => !v)} last />
      </Card>

      <Text style={[styles.fieldTit, { marginTop: theme.space.lg }]}>알레르기 성분 입력</Text>
      <TextInput
        value={allergy}
        onChangeText={setAllergy}
        multiline
        placeholder="예: 니켈, 특정 향료, 파라벤 계열"
        placeholderTextColor={theme.colors.textMuted}
        style={styles.area}
      />

      <Btn label="설정 저장하기" onPress={() => Alert.alert('SafeLabelAI', '설정이 저장되었습니다. (데모)')} />
    </ScrollView>
  );

  // 상세 정보 페이지 렌더링
  const renderDetail = () => {
    if (!detailData) return null;
    return (
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: bottomPad }}>
        <Pressable style={styles.backRow} onPress={() => setDetailData(null)}>
          <ChevronRight size={18} color={theme.colors.textMuted} style={{ transform: [{ rotate: '180deg' }] }} />
          <Text style={styles.backTxt}>이전 화면으로 돌아가기</Text>
        </Pressable>

        <Text style={styles.pageTit}>{detailData.name}</Text>
        <Text style={styles.pageSub}>{detailData.description}</Text>

        <Text style={styles.blockTit}>주요 성분</Text>
        {detailData.ingredients.map((ing, i) => (
          <Card key={`${ing.code}-${i}`} style={{ marginBottom: theme.space.sm }}>
            <Text style={styles.ingCode}>
              {ing.code} · {ing.name}
            </Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
              <Tag level={ing.level} />
            </View>
            <Text style={[styles.bodyTxt, { marginTop: 8 }]}>{ing.reason}</Text>
          </Card>
        ))}
        {detailData.ingredients.length === 0 && (
          <Card style={{ marginBottom: theme.space.sm }}><Text style={styles.bodyTxt}>성분 정보가 없습니다.</Text></Card>
        )}

        <Text style={styles.blockTit}>영양 정보</Text>
        <Card>
          {detailData.nutrition.map((nut, i) => (
            <View key={i} style={[styles.tableRow, i > 0 && { borderTopWidth: 1, borderTopColor: theme.colors.border }]}>
              <Text style={[styles.td, { flex: 1, fontWeight: '700', color: theme.colors.text }]}>{nut.name}</Text>
              <Text style={[styles.td, { flex: 1, textAlign: 'right', color: theme.colors.text }]}>{nut.amount}</Text>
              <Text style={[styles.td, { flex: 0.5, textAlign: 'right', color: theme.colors.textMuted }]}>{nut.dailyPercent || ''}</Text>
            </View>
          ))}
        </Card>
      </ScrollView>
    );
  };

  const titles: Record<TabKey, string> = {
    home: '홈',
    scan: '성분 분석',
    compare: '제품 비교',
    history: '분석기록',
    profile: '내 프로필',
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      {tab !== 'home' && !detailData && (
        <View style={styles.subHeader}>
          <Text style={styles.subHeaderTxt}>{titles[tab]}</Text>
        </View>
      )}
      {detailData && (
        <View style={styles.subHeader}>
          <Text style={styles.subHeaderTxt}>제품 상세 정보</Text>
        </View>
      )}

      <View style={styles.body}>
        {detailData ? (
          renderDetail()
        ) : (
          <>
            {tab === 'home' && renderHome()}
            {tab === 'scan' && renderScan()}
            {tab === 'compare' && renderCompare()}
            {tab === 'history' && renderHistory()}
            {tab === 'profile' && renderProfile()}
          </>
        )}
      </View>

      <ScanningOverlay visible={scanning} />

      <CameraModal
        visible={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onPickGallery={pickFromGallery}
        onCaptured={({ uri, base64 }) => {
          void processImagePayload(uri, base64);
        }}
      />

      <View style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, 10), height: tabH }]}>
        {(
          [
            { k: 'home' as const, lab: '홈', I: Home },
            { k: 'scan' as const, lab: '스캔', I: ScanLine },
            { k: 'compare' as const, lab: '비교', I: GitCompare },
            { k: 'history' as const, lab: '기록', I: HistoryIcon },
            { k: 'profile' as const, lab: '프로필', I: User },
          ] as const
        ).map(({ k, lab, I }) => {
          const on = tab === k;
          return (
            <Pressable
              key={k}
              onPress={() => {
                setTab(k);
              setDetailData(null);
              }}
              style={styles.tabItem}
            >
              <I size={22} color={on ? theme.colors.text : theme.colors.textMuted} strokeWidth={on ? 2.4 : 2} />
              <Text style={[styles.tabLab, on && { color: theme.colors.text, fontWeight: '700' }]}>{lab}</Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

function RowCheck({
  label,
  value,
  onToggle,
  last,
}: {
  label: string;
  value: boolean;
  onToggle: () => void;
  last?: boolean;
}) {
  return (
    <Pressable
      onPress={onToggle}
      style={[styles.checkRow, !last && { borderBottomWidth: 1, borderBottomColor: theme.colors.border }]}
    >
      <Text style={styles.checkLab}>{label}</Text>
      <View style={[styles.checkBox, value && styles.checkBoxOn]}>{value ? <Text style={styles.checkMark}>✓</Text> : null}</View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.bg },
  subHeader: {
    paddingHorizontal: theme.space.xl,
    paddingVertical: theme.space.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  subHeaderTxt: { fontSize: theme.font.h2, fontWeight: '700', color: theme.colors.text },
  body: { flex: 1, paddingHorizontal: theme.space.xl },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: theme.space.sm,
    marginBottom: theme.space.lg,
  },
  brand: { fontSize: 22, fontWeight: '800', color: theme.colors.text, letterSpacing: -0.5 },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...cardShadow,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.card,
    padding: theme.space.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...cardShadow,
  },
  hero: { marginBottom: theme.space.lg, backgroundColor: theme.colors.surface },
  heroMain: { fontSize: 22, fontWeight: '800', color: theme.colors.text, lineHeight: 30 },
  heroSub: { marginTop: theme.space.sm, fontSize: theme.font.small, color: theme.colors.textMuted, lineHeight: 20 },
  bigCam: {
    backgroundColor: theme.colors.text,
    borderRadius: theme.radius.card,
    paddingVertical: theme.space.xl,
    alignItems: 'center',
    gap: theme.space.sm,
    marginBottom: theme.space.md,
    ...cardShadow,
  },
  bigCamTxt: { color: '#fff', fontSize: theme.font.h2, fontWeight: '700' },
  galleryLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: theme.space.md,
    marginBottom: theme.space.lg,
  },
  galleryLineTxt: { fontSize: theme.font.body, fontWeight: '600', color: theme.colors.text },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.space.sm,
  },
  sectionTitle: { fontSize: theme.font.h2, fontWeight: '700', color: theme.colors.text },
  link: { fontSize: theme.font.small, fontWeight: '600', color: theme.colors.textMuted, textDecorationLine: 'underline' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: 12,
    backgroundColor: theme.colors.surface,
    marginBottom: theme.space.md,
    ...cardShadow,
  },
  searchInp: { flex: 1, height: 44, fontSize: theme.font.body, color: theme.colors.text },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    padding: theme.space.md,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...cardShadow,
  },
  recentDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: theme.colors.point,
  },
  recentName: { fontSize: theme.font.body, fontWeight: '700', color: theme.colors.text },
  dualTag: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginTop: 6, gap: 4 },
  dualLbl: { fontSize: theme.font.cap, color: theme.colors.textMuted },
  recentAgo: { fontSize: theme.font.cap, color: theme.colors.textMuted, marginTop: 4 },
  tag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  tagTxt: { fontSize: 11, fontWeight: '700' },
  centerEmpty: { flex: 1, justifyContent: 'center', paddingVertical: theme.space.xxl },
  emptyTit: { fontSize: theme.font.h2, fontWeight: '700', color: theme.colors.text },
  emptySub: { textAlign: 'center', color: theme.colors.textMuted, lineHeight: 20, fontSize: theme.font.small },
  riskBanner: { borderWidth: 1, marginBottom: theme.space.lg },
  riskLbl: { fontSize: theme.font.cap, fontWeight: '700', letterSpacing: 0.5 },
  riskBig: { fontSize: 22, fontWeight: '800', color: theme.colors.text, marginTop: 2 },
  blockTit: {
    fontSize: theme.font.h2,
    fontWeight: '700',
    color: theme.colors.text,
    marginBottom: theme.space.sm,
    marginTop: theme.space.md,
  },
  bodyTxt: { fontSize: theme.font.small, color: theme.colors.textMuted, lineHeight: 21 },
  ingCode: { fontSize: theme.font.small, fontWeight: '700', color: theme.colors.text },
  stepLine: { flexDirection: 'row', gap: theme.space.md, paddingVertical: theme.space.md },
  stepNum: {
    width: 28,
    height: 28,
    borderRadius: 10,
    backgroundColor: theme.colors.main,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumTxt: { fontWeight: '800', color: theme.colors.text },
  stepTit: { fontSize: theme.font.body, fontWeight: '700', color: theme.colors.text },
  stepBody: { marginTop: 4, fontSize: theme.font.small, color: theme.colors.textMuted, lineHeight: 20 },
  detailLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginTop: theme.space.xl,
    paddingVertical: theme.space.md,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  detailLinkTxt: { fontSize: theme.font.body, fontWeight: '700', color: theme.colors.text },
  pageTit: {
    fontSize: theme.font.title,
    fontWeight: '800',
    color: theme.colors.text,
    marginTop: theme.space.sm,
    marginBottom: theme.space.sm,
  },
  pageSub: { fontSize: theme.font.small, color: theme.colors.textMuted, lineHeight: 20, marginBottom: theme.space.lg },
  vsPickRow: { flexDirection: 'row', gap: theme.space.sm, marginBottom: theme.space.lg },
  vsSlot: { flex: 1, minHeight: 200, justifyContent: 'center' },
  addSlot: { alignItems: 'center', justifyContent: 'center', paddingVertical: theme.space.xl, gap: 6 },
  addTit: { fontSize: theme.font.body, fontWeight: '700', color: theme.colors.text },
  addSub: { fontSize: theme.font.cap, color: theme.colors.textMuted },
  phImg: {
    height: 72,
    borderRadius: 12,
    backgroundColor: theme.colors.chipBg,
    marginBottom: theme.space.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  phBrand: { fontSize: theme.font.cap, color: theme.colors.textMuted },
  phName: { fontSize: theme.font.body, fontWeight: '700', color: theme.colors.text, marginBottom: 8 },
  hint: { textAlign: 'center', marginTop: theme.space.sm, color: theme.colors.textMuted, fontSize: theme.font.cap },
  procTit: { fontWeight: '700', marginBottom: 8, color: theme.colors.text },
  procLine: { fontSize: theme.font.small, color: theme.colors.textMuted, marginTop: 6, lineHeight: 20 },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: theme.radius.md,
    marginTop: theme.space.sm,
  },
  btnFill: { backgroundColor: theme.colors.text },
  btnLine: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, ...cardShadow },
  btnGhost: { backgroundColor: 'transparent' },
  btnTxt: { fontSize: theme.font.body, fontWeight: '700' },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: theme.space.md },
  backTxt: { fontSize: theme.font.small, color: theme.colors.textMuted, fontWeight: '600' },
  vsImgRow: { flexDirection: 'row', alignItems: 'stretch', gap: theme.space.sm, marginBottom: theme.space.lg },
  vsImgCard: { flex: 1, padding: theme.space.md },
  phImgLg: {
    height: 100,
    borderRadius: 14,
    backgroundColor: theme.colors.main,
    marginBottom: theme.space.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  phNameSm: { fontSize: theme.font.small, fontWeight: '700', textAlign: 'center', color: theme.colors.text },
  vsMid: { alignSelf: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  vsMidTxt: { fontWeight: '900', fontSize: 16, color: theme.colors.textMuted },
  tableHead: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: theme.colors.border, paddingBottom: 8 },
  tableRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 4 },
  td: { flex: 1, fontSize: theme.font.small, color: theme.colors.textMuted },
  barLabel: { fontSize: theme.font.small, fontWeight: '600', color: theme.colors.text, marginBottom: 6 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  barSide: { width: 64, fontSize: 11, color: theme.colors.textMuted, fontWeight: '600' },
  barTrack: {
    flex: 1,
    height: 8,
    borderRadius: 6,
    backgroundColor: theme.colors.chipBg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  barFillA: { height: '100%', backgroundColor: theme.colors.point, borderRadius: 6 },
  barFillB: { height: '100%', backgroundColor: '#C7C7CC', borderRadius: 6 },
  hashRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: theme.space.md },
  hash: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  hashTxt: { fontSize: 11, fontWeight: '600', color: theme.colors.text },
  hThumb: {
    width: 56,
    height: 56,
    borderRadius: 12,
    backgroundColor: theme.colors.chipBg,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  hName: { fontSize: theme.font.body, fontWeight: '700', color: theme.colors.text },
  reportLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: theme.space.md,
    paddingTop: theme.space.sm,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  reportLinkTxt: { fontSize: theme.font.small, fontWeight: '700', color: theme.colors.text },
  fieldTit: { fontSize: theme.font.body, fontWeight: '700', color: theme.colors.text, marginBottom: theme.space.sm },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  chipOn: { backgroundColor: theme.colors.point, borderColor: theme.colors.point },
  chipTxt: { fontSize: theme.font.small, fontWeight: '600', color: theme.colors.textMuted },
  chipTxtOn: { color: theme.colors.text },
  checkRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12 },
  checkLab: { fontSize: theme.font.body, color: theme.colors.text, flex: 1, paddingRight: 12 },
  checkBox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: theme.colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
  },
  checkBoxOn: { backgroundColor: theme.colors.text, borderColor: theme.colors.text },
  checkMark: { color: '#fff', fontSize: 12, fontWeight: '900' },
  area: {
    minHeight: 100,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.space.md,
    fontSize: theme.font.body,
    color: theme.colors.text,
    textAlignVertical: 'top',
    backgroundColor: theme.colors.surface,
    marginBottom: theme.space.lg,
  },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    paddingTop: 6,
    justifyContent: 'space-around',
    ...cardShadow,
  },
  tabItem: { alignItems: 'center', gap: 2, flex: 1 },
  tabLab: { fontSize: 10, color: theme.colors.textMuted, fontWeight: '600' },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(245,245,247,0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 40,
    padding: theme.space.xl,
  },
  overlayCard: {
    width: Math.min(W - 48, 360),
    padding: theme.space.xxl,
    borderRadius: theme.radius.card,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    gap: theme.space.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...cardShadow,
  },
  overlayTitle: { fontSize: theme.font.h2, fontWeight: '800', color: theme.colors.text },
  overlaySub: { textAlign: 'center', fontSize: theme.font.small, color: theme.colors.textMuted, lineHeight: 20 },
  scanTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.space.md,
    marginTop: theme.space.xs,
  },
  scanTopHint: {
    fontSize: theme.font.cap,
    color: theme.colors.textMuted,
    fontWeight: '600',
    flex: 1,
    paddingRight: 8,
  },
  scanTopLink: {
    fontSize: theme.font.small,
    fontWeight: '700',
    color: theme.colors.text,
    textDecorationLine: 'underline',
  },
  ocrBox: { paddingVertical: theme.space.sm, maxHeight: 180 },
  ocrTxt: { fontSize: 12, color: theme.colors.text, lineHeight: 18 },
  camRoot: { flex: 1, backgroundColor: '#000' },
  camBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingBottom: 36,
    paddingTop: 16,
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  camBarBtn: { padding: 12 },
  camBarTxt: { color: '#fff', fontSize: theme.font.body, fontWeight: '700' },
  camShutter: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 5,
    borderColor: '#fff',
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  camPerm: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: theme.space.xl,
    backgroundColor: '#111',
  },
  camPermTxt: { color: '#fff', marginBottom: theme.space.lg, textAlign: 'center', fontSize: theme.font.body },
  camWebWrap: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: theme.space.xl,
    gap: theme.space.md,
  },
  camWebTit: { color: '#fff', fontSize: theme.font.h2, fontWeight: '700', textAlign: 'center' },
  camWebSub: { color: '#ddd', fontSize: theme.font.small, textAlign: 'center', lineHeight: 20 },
});
