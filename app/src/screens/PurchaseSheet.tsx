import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Game } from '../useGame';
import type { RoomState } from '../protocol';
import { Button, C } from '../ui';
import { ADS_AVAILABLE, PURCHASES_AVAILABLE } from '../purchases';
import { COPY, PRICE } from '../copy';
import { GoldMask, GoldMaskIcon, SecretNotice } from '../GoldMask';
import { MaskIcon } from '../Mascot';

/**
 * 잠긴 질문(또는 "전부 보기")을 누르면 아래에서 올라오는 선택창. 무엇을 사든 산 사람 본인만 본다.
 * - 광고: 누구나, 광고 1편 = 질문 1개, 한 판에 1번만 (질문을 눌러서 열었을 때만). 쓴 뒤에는 1회권·평생권만 남는다
 * - 1회권: 이번 판 전부 (지난 질문 + 앞으로 나올 질문)
 * - 평생권: 이미 가진 사람에겐 안 보임
 * 1회권·평생권을 누르면 같은 창 안에서 결제 확인 화면으로 바뀐다 (지금은 테스트 결제)
 */
export function PurchaseSheet({ game, state, questionIdx, onClose, onWatchAd }: {
  game: Game;
  state: RoomState;
  /** 누른 질문 번호. "전부 보기"로 열었으면 -1, 닫혀 있으면 null */
  questionIdx: number | null;
  onClose: () => void;
  onWatchAd: (idx: number) => void;
}) {
  const visible = questionIdx !== null;
  const adPossible = ADS_AVAILABLE && state.purchase === 'open' && questionIdx !== null && questionIdx >= 0;
  const canAd = adPossible && !state.adUsed;
  const adUsed = adPossible && !!state.adUsed;
  /** 결제 확인 화면에 띄운 상품 (지금은 테스트 결제. 실제 출시 땐 스토어 결제창이 이 자리를 대신한다) */
  const [pay, setPay] = useState<'oneGame' | 'lifetime' | null>(null);
  useEffect(() => {
    if (!visible) setPay(null);
  }, [visible]);
  const close = () => {
    setPay(null);
    onClose();
  };
  const confirm = async () => {
    const ok = await (pay === 'lifetime' ? game.buyLifetime() : game.buyOneGame());
    if (ok) close();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <Pressable style={s.backdrop} onPress={close}>
        <Pressable style={s.sheet} onPress={() => {}}>
          <View style={s.grip} />
          {pay ? (
            <View testID="pay-sheet">
              <Text style={s.payTag}>{COPY.payTag}</Text>
              <View style={s.payCard}>
                {pay === 'lifetime' ? <GoldMask on size="sm" /> : <MaskIcon width={72} />}
                <Text style={s.payName}>{pay === 'lifetime' ? COPY.payLifetimeName : COPY.payOneGameName}</Text>
                <Text style={s.payPrice}>{pay === 'lifetime' ? PRICE.lifetime : PRICE.oneGame}</Text>
                <Text style={s.payDesc}>{pay === 'lifetime' ? COPY.payLifetimeDesc : COPY.payOneGameDesc}</Text>
              </View>
              <SecretNotice />
              <Button testID="pay-confirm" kind="gold" title={COPY.payConfirm} onPress={() => void confirm()} loading={game.busy} style={s.btn} />
              <Button kind="ghost" title={COPY.payCancel} onPress={() => setPay(null)} />
            </View>
          ) : (
            <>
              <Text style={s.title}>{COPY.sheetTitle}</Text>
              {adUsed && <Text testID="sheet-ad-used" style={s.adUsed}>{COPY.sheetAdUsed}</Text>}
              {canAd && (
                <>
                  <Button testID="sheet-ad" kind="secondary" title={COPY.sheetAd} icon={<Image source={AD_TV} style={s.adTv} />} onPress={() => onWatchAd(questionIdx!)} style={s.btn} />
                  <Text style={s.adNote}>{COPY.sheetAdNote}</Text>
                </>
              )}
              {PURCHASES_AVAILABLE ? (
                <>
                  <Button
                    testID="buy-one"
                    kind="gold"
                    title={COPY.sheetOneGame}
                    icon={<MaskIcon width={30} />}
                    onPress={() => setPay('oneGame')}
                    style={s.btn}
                  />
                  {!game.lifetime && (
                    <Button testID="buy-lifetime" kind="secondary" title={COPY.sheetLifetime} icon={<GoldMaskIcon width={34} />} onPress={() => setPay('lifetime')} style={s.btn} />
                  )}
                </>
              ) : (
                <Text style={s.note}>{COPY.sheetAppOnly}</Text>
              )}
              <Text style={s.note}>{COPY.sheetFooter}</Text>
              <Button kind="ghost" title={COPY.sheetClose} onPress={close} />
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const AD_TV = require('../../assets/ad-tv.png'); // 가로 338 / 세로 318

const s = StyleSheet.create({
  adTv: { width: 32, height: 32 * (318 / 338) },
  backdrop: { flex: 1, backgroundColor: 'rgba(5,3,12,0.7)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: C.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderWidth: 2, borderColor: C.cardBorder,
    padding: 20, paddingBottom: 32, gap: 4, width: '100%', maxWidth: 480, alignSelf: 'center',
  },
  grip: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: C.cardBorder, marginBottom: 12 },
  title: { color: C.gold, fontSize: 20, fontWeight: '900', textAlign: 'center', marginBottom: 6 },
  btn: { marginTop: 10 },
  note: { color: C.sub, fontSize: 13, textAlign: 'center', marginTop: 12 },
  adNote: { color: C.sub, fontSize: 12, textAlign: 'center', marginTop: 6 },
  adUsed: { color: C.text, fontSize: 13, textAlign: 'center', lineHeight: 19, opacity: 0.85, marginBottom: 2 },
  payTag: { color: C.sub, fontSize: 12, fontWeight: '800', textAlign: 'center', letterSpacing: 1 },
  payCard: {
    alignItems: 'center', gap: 6, marginTop: 12, padding: 18, borderRadius: 20, borderWidth: 2,
    borderColor: C.cardBorder, backgroundColor: C.inset,
  },
  payName: { color: C.text, fontSize: 20, fontWeight: '900', marginTop: 6 },
  payPrice: { color: C.gold, fontSize: 26, fontWeight: '900' },
  payDesc: { color: C.sub, fontSize: 13, textAlign: 'center', lineHeight: 19, marginTop: 2 },
});
