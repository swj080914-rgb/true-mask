import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { Game } from '../useGame';
import { Button, C } from '../ui';
import { PURCHASES_AVAILABLE } from '../purchases';
import { COPY, PRICE } from '../copy';
import { GoldMask, GoldMaskIcon, LonelyNotice, SecretNotice } from '../GoldMask';
import { MaskIcon } from '../Mascot';

/** 세로가 짧은 폰(아이폰 SE 등)인지. 이때는 여백과 그림을 줄여 결제 버튼까지 한 화면에 들어오게 한다 */
const useShort = () => useWindowDimensions().height < 700;

/** 아래에서 올라오는 창. 바깥을 누르면 닫히고, 작은 폰에서 다 안 들어가면 안쪽이 스크롤된다. */
export function BottomSheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: ReactNode }) {
  const short = useShort();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose}>
        <Pressable testID="sheet" style={s.sheet} onPress={() => {}}>
          <View style={s.grip} />
          <ScrollView style={s.scroll} contentContainerStyle={[s.content, short && { paddingBottom: 16 }]} alwaysBounceVertical={false}>
            {children}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/**
 * 결제 확인 화면 (지금은 테스트 결제. 실제 출시 땐 스토어 결제창이 이 자리를 대신한다).
 * 홈의 GOLD MASK와 최종 결과의 선택창이 똑같이 이걸 쓴다. 여기만 고치면 두 곳이 같이 바뀐다.
 */
export function PayPanel({ product, game, onCancel, onPaid }: {
  product: 'oneGame' | 'lifetime';
  game: Game;
  onCancel: () => void;
  /** 결제했거나, 전에 산 GOLD MASK를 복원했을 때 */
  onPaid: () => void;
}) {
  const [note, setNote] = useState<string | null>(null);
  const short = useShort();
  const gold = product === 'lifetime';
  const pay = async () => {
    if (await (gold ? game.buyLifetime() : game.buyOneGame())) onPaid();
  };
  const restore = async () => {
    if (await game.restoreLifetime()) onPaid();
    else setNote(COPY.payRestoreNone);
  };

  return (
    <View testID="pay-sheet">
      {PURCHASES_AVAILABLE && <Text style={s.tag}>{COPY.payTag}</Text>}
      <View style={[s.card, short && { paddingVertical: 12 }]}>
        {!gold ? <MaskIcon width={72} /> : short ? <GoldMaskIcon width={64} /> : <GoldMask on size="sm" />}
        <Text style={s.name}>{gold ? COPY.payLifetimeName : COPY.payOneGameName}</Text>
        <Text style={s.price}>{gold ? PRICE.lifetime : PRICE.oneGame}</Text>
        <Text style={s.desc}>{gold ? COPY.payLifetimeDesc : COPY.payOneGameDesc}</Text>
      </View>
      {/* 1회권은 한 명뿐인 판에서는 아예 살 수 없으므로 GOLD MASK에만 알려준다 */}
      {gold && <LonelyNotice style={s.lonely} />}
      {PURCHASES_AVAILABLE ? (
        <>
          <SecretNotice compact={gold} />
          <Button testID="pay-confirm" kind="gold" title={COPY.payConfirm} onPress={() => void pay()} loading={game.busy} style={s.btn} />
          <View style={s.foot}>
            <Button testID="pay-cancel" kind="ghost" title={COPY.payCancel} onPress={onCancel} />
            {gold && <Button testID="restore" kind="ghost" title={COPY.payRestore} onPress={() => void restore()} />}
          </View>
          {note && <Text testID="restore-none" style={s.note}>{note}</Text>}
        </>
      ) : (
        <>
          <Text testID="app-only" style={[s.note, s.appOnly]}>{COPY.homeAppOnly}</Text>
          <Button testID="pay-cancel" kind="ghost" title={COPY.sheetClose} onPress={onCancel} />
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(5,3,12,0.7)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: C.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderWidth: 2, borderColor: C.cardBorder,
    paddingTop: 20, width: '100%', maxWidth: 480, maxHeight: '94%', alignSelf: 'center',
  },
  grip: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: C.cardBorder, marginBottom: 12 },
  scroll: { flexGrow: 0 },
  content: { paddingHorizontal: 20, paddingBottom: 32, gap: 4 },
  tag: { color: C.sub, fontSize: 12, fontWeight: '800', textAlign: 'center', letterSpacing: 1, marginBottom: 12 },
  card: {
    alignItems: 'center', gap: 6, padding: 18, borderRadius: 20, borderWidth: 2,
    borderColor: C.cardBorder, backgroundColor: C.inset,
  },
  name: { color: C.text, fontSize: 20, fontWeight: '900', marginTop: 6 },
  price: { color: C.gold, fontSize: 26, fontWeight: '900' },
  desc: { color: C.sub, fontSize: 13, textAlign: 'center', lineHeight: 19, marginTop: 2 },
  lonely: { marginTop: 14 },
  btn: { marginTop: 10 },
  foot: { flexDirection: 'row', justifyContent: 'center' },
  note: { color: C.sub, fontSize: 13, textAlign: 'center' },
  appOnly: { marginTop: 16 },
});
