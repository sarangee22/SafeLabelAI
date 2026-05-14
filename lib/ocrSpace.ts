/**
 * Google Cloud Vision API (Expo/React Native 환경용 REST API 호출).
 * 본인 API 키는 .env 파일에 EXPO_PUBLIC_GOOGLE_VISION_API_KEY 로 설정해야 합니다.
 */
export async function recognizeTextFromBase64(base64NoDataPrefix: string): Promise<string> {
  const apiKey = process.env.EXPO_PUBLIC_GOOGLE_VISION_API_KEY ?? 'YOUR_GOOGLE_VISION_API_KEY';

  const body = {
    requests: [
      {
        image: { content: base64NoDataPrefix },
        features: [{ type: 'DOCUMENT_TEXT_DETECTION' }], // 텍스트 밀집 영역(문서, 성분표)에 최적화
      },
    ],
  };

  const res = await fetch(`https://vision.googleapis.com/v1/images:annotate?key=${apiKey}`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const json = await res.json();

  if (!res.ok || json.error) {
    const msg = json.error?.message || 'Google Vision API 처리 오류';
    throw new Error(msg);
  }

  const text = json.responses?.[0]?.fullTextAnnotation?.text?.trim() ?? '';
  if (!text) throw new Error('텍스트를 인식하지 못했습니다. 조명·초점을 조정해 다시 촬영해 주세요.');
  return text;
}
