import { StyleSheet, Text, View } from 'react-native';
import { C } from './ui';
import { COPY } from './copy';

/** 표준 배너 높이 (AdMob BANNER 320x50) */
export const BANNER_HEIGHT = 50;

/**
 * 화면 맨 아래 배너 광고 (지금은 개발용 가짜 배너).
 * 홈 · 대기실 · 최종 결과 화면에만 띄운다. 투표·결과 공개 화면에는 넣지 않는다
 * (예/아니오 버튼 옆에서 잘못 눌리면 무효 클릭으로 광고 계정이 막힐 수 있고, 게임 흐름도 끊긴다).
 * GOLD MASK를 가진 사람에게는 보이지 않는다 (App.tsx).
 *
 * TODO(출시): react-native-google-mobile-ads 의 <BannerAd unitId=… size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER} /> 로 교체.
 *   Expo Go 에서는 동작하지 않으므로 개발 빌드(eas build --profile development)가 필요하다.
 */
export function BannerAd() {
  return (
    <View testID="banner-ad" style={s.wrap} accessibilityLabel="광고">
      <Text style={s.tag}>AD</Text>
      <Text style={s.text}>{COPY.bannerMock}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    height: BANNER_HEIGHT, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: C.card, borderTopWidth: 2, borderColor: C.cardBorder,
  },
  tag: {
    color: C.bg, backgroundColor: C.sub, fontSize: 10, fontWeight: '900', borderRadius: 4,
    paddingHorizontal: 5, paddingVertical: 1, overflow: 'hidden',
  },
  text: { color: C.sub, fontSize: 13, fontWeight: '700' },
});
