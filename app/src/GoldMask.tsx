import { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import type { Game } from './useGame';
import { Button, C, Character, Highlight } from './ui';
import { COPY } from './copy';

const ON_IMG = require('../assets/gold-mask.png');
const OFF_IMG = require('../assets/gold-mask-off.png'); // 같은 그림을 회색으로
const ICON_IMG = require('../assets/gold-mask-icon.png'); // 왕관 쓴 가면만
const ICON_OFF_IMG = require('../assets/gold-mask-icon-off.png'); // 같은 그림을 회색으로
const BADGE_RATIO = 632 / 464; // gold-mask.png 가로 / 세로
const ICON_RATIO = 308 / 230; // gold-mask-icon.png 가로 / 세로

/**
 * GOLD MASK 배지: 왕관 쓴 금색 가면 + "GOLD MASK" 글자, 금색 테두리 (그림 한 장).
 * on 이면 금색, 아니면 회색. onPress 가 있으면 버튼으로 동작한다.
 */
export function GoldMask({ on, size = 'lg', onPress, testID }: {
  on: boolean;
  size?: 'lg' | 'sm';
  onPress?: () => void;
  testID?: string;
}) {
  const w = size === 'lg' ? 200 : 120;
  return (
    <Pressable
      testID={testID}
      accessibilityRole={onPress ? 'button' : 'image'}
      accessibilityState={{ checked: on }}
      accessibilityLabel={on ? 'GOLD MASK 켜짐' : 'GOLD MASK 꺼짐'}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [{ alignSelf: 'center' }, pressed && { transform: [{ scale: 0.95 }] }]}
    >
      <Image source={on ? ON_IMG : OFF_IMG} style={{ width: w, height: w / BADGE_RATIO }} resizeMode="contain" />
    </Pressable>
  );
}

/** 글자 옆에 넣는 작은 금색 GOLD MASK 그림 (왕관 쓴 금색 가면) */
export function GoldMaskIcon({ width = 34, off }: { width?: number; off?: boolean }) {
  return (
    <Image
      source={off ? ICON_OFF_IMG : ICON_IMG}
      style={{ width, height: width / ICON_RATIO }}
      resizeMode="contain"
    />
  );
}

/**
 * GOLD MASK 켜기 / 끄기: 누르면 바로 바꾸지 않고 확인창을 띄운다.
 * ask() 를 버튼의 onPress 에 걸고, ui 를 화면 어딘가에 넣는다.
 */
export function useGoldMaskToggle(game: Game) {
  const [asking, setAsking] = useState(false);
  const turnOff = game.lifetimeOn; // 지금 켜져 있으면 "끌까요?"
  const close = () => setAsking(false);
  const ui = (
    <Modal visible={asking} transparent animationType="fade" onRequestClose={close}>
      <Pressable style={s.backdrop} onPress={close}>
        <Pressable testID="gold-confirm" style={s.dialog} onPress={() => {}}>
          <GoldMask on={!turnOff} size="sm" />
          <Text style={s.title}>{turnOff ? COPY.confirmOffTitle : COPY.confirmOnTitle}</Text>
          <Text style={s.body}>{turnOff ? COPY.confirmOffBody : COPY.confirmOnBody}</Text>
          <Button
            testID="gold-confirm-yes"
            kind={turnOff ? 'secondary' : 'gold'}
            title={turnOff ? COPY.confirmOffYes : COPY.confirmOnYes}
            onPress={() => {
              game.setLifetimeOn(!turnOff);
              close();
            }}
            style={{ marginTop: 18, alignSelf: 'stretch' }}
          />
          <Button testID="gold-confirm-cancel" kind="ghost" title={COPY.confirmCancel} onPress={close} style={{ alignSelf: 'stretch' }} />
        </Pressable>
      </Pressable>
    </Modal>
  );
  return { ask: () => setAsking(true), ui };
}

/** GOLD MASK 아래에 작게: 눌러서 끄기 / 눌러서 켜기 */
export function GoldMaskHint({ on }: { on: boolean }) {
  return <Text testID="gold-mask-hint" style={s.hint}>{on ? COPY.tapToTurnOff : COPY.tapToTurnOn}</Text>;
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(5,3,12,0.75)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  dialog: {
    backgroundColor: C.card, borderRadius: 24, borderWidth: 2, borderColor: C.cardBorder, padding: 22,
    width: '100%', maxWidth: 360, alignItems: 'center',
  },
  title: { color: C.text, fontSize: 19, fontWeight: '900', marginTop: 14, textAlign: 'center' },
  body: { color: C.sub, fontSize: 14, lineHeight: 20, marginTop: 8, textAlign: 'center' },
  hint: { color: C.sub, fontSize: 11, fontWeight: '700', textAlign: 'center', marginTop: 6 },
});

const LOCK_IMG = require('../assets/lock.png');

/**
 * 결제 전에 보여주는 주의 문구: 본 결과는 혼자만 알고 있어 달라는 부탁.
 * compact 면 상자 없이 한 줄로 (다른 안내가 더 중요한 GOLD MASK 결제창)
 */
export function SecretNotice({ compact }: { compact?: boolean }) {
  if (compact) {
    return (
      <View testID="secret-notice" style={[n.row, n.line]}>
        <Image source={LOCK_IMG} style={n.lock} />
        <Text style={n.lineText}>{COPY.secretBody}</Text>
      </View>
    );
  }
  return (
    <View testID="secret-notice" style={n.box}>
      <View style={n.row}>
        <Image source={LOCK_IMG} style={n.lock} />
        <Text style={n.title}>{COPY.secretTitle}</Text>
      </View>
      <Text style={n.body}>{COPY.secretBody}</Text>
    </View>
  );
}

const n = StyleSheet.create({
  box: {
    marginTop: 14, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 16,
    borderWidth: 1.5, borderColor: 'rgba(255,200,61,0.45)', backgroundColor: 'rgba(255,200,61,0.07)', alignItems: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  lock: { width: 14, height: 14 * (88 / 76) },
  title: { color: C.gold, fontSize: 14, fontWeight: '900' },
  body: { color: C.text, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 6, fontWeight: '700' },
  line: { justifyContent: 'center', marginTop: 12 },
  lineText: { color: C.sub, fontSize: 13 },
});

/**
 * 한 성별이 한 명뿐인 방에서는 남녀 섞임을 볼 수 없다는 안내 (그 사람 답이 드러나므로 서버가 막는다).
 * 되는 방과 안 되는 방을 그림으로 나란히 보여준다. GOLD MASK 결제창에 나온다.
 */
export function LonelyNotice({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View testID="lonely-notice" style={style}>
      <View style={l.rooms}>
        <RoomExample men={2} women={2} ok />
        <RoomExample men={3} women={1} />
      </View>
      <Text style={l.text}>
        <Highlight text={COPY.lonelyText} hi={COPY.lonelyHi} />
      </Text>
    </View>
  );
}

/** 방 예시 한 칸. count 면 그림 아래에 "남자 2명, 여자 2명"도 쓴다 (게임 설명 3장의 주의사항 창) */
export function RoomExample({ men, women, ok, label = ok ? COPY.lonelyOk : COPY.lonelyNo, count }: {
  men: number;
  women: number;
  ok?: boolean;
  label?: string;
  count?: boolean;
}) {
  const color = ok ? C.yes : C.no;
  return (
    <View accessible accessibilityLabel={`남자 ${men}명, 여자 ${women}명인 방: ${label}`} style={[l.room, { borderColor: color }]}>
      <View style={l.crew}>
        {Array.from({ length: men + women }, (_, i) => {
          const kind = i < men ? 'male' : 'female';
          return (
            <View key={i} style={i > 0 && l.overlap}>
              <Character kind={kind} color={C[kind]} size={32} ring={C.inset} />
            </View>
          );
        })}
      </View>
      {count && <Text style={l.count}>남자 {men}명, 여자 {women}명</Text>}
      <Text style={[l.label, { color }, count && { marginTop: 2 }]}>{label}</Text>
    </View>
  );
}

const l = StyleSheet.create({
  rooms: { flexDirection: 'row', gap: 8 },
  room: { flex: 1, alignItems: 'center', paddingTop: 9, paddingBottom: 7, borderRadius: 16, borderWidth: 2, backgroundColor: C.inset },
  crew: { flexDirection: 'row' },
  overlap: { marginLeft: -6 },
  count: { color: C.sub, fontSize: 12, fontWeight: '700', marginTop: 6 },
  label: { fontSize: 14, fontWeight: '900', marginTop: 4 },
  text: { color: C.text, fontSize: 16, lineHeight: 23, fontWeight: '900', textAlign: 'center', letterSpacing: -0.3, marginTop: 10 },
});
