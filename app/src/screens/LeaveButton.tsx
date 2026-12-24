import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, C } from '../ui';
import { Mascot } from '../Mascot';
import { COPY } from '../copy';
import { BottomSheet } from './PayPanel';

/** 방 나가기. 잘못 눌러 나가지 않게 한 번 더 묻는다 (대기실과 최종 결과가 함께 쓴다) */
export function LeaveButton({ onLeave, note, kind }: { onLeave: () => void; note: string; kind: 'ghost' | 'secondary' }) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button testID="leave" title={COPY.leave} kind={kind} onPress={() => setAsking(true)} />
      <BottomSheet visible={asking} onClose={() => setAsking(false)}>
        <View style={s.top}>
          <Mascot width={96} />
          <Text style={s.title} accessibilityRole="header">{COPY.leaveTitle}</Text>
          <Text style={s.note}>{note}</Text>
        </View>
        <View style={s.row}>
          <Button testID="leave-yes" title={COPY.leaveYes} kind="secondary" onPress={onLeave} style={s.btn} />
          <Button testID="leave-no" title={COPY.leaveNo} onPress={() => setAsking(false)} style={s.btn} />
        </View>
      </BottomSheet>
    </>
  );
}

const s = StyleSheet.create({
  top: { alignItems: 'center', gap: 6 },
  title: { color: C.text, fontSize: 22, lineHeight: 30, fontWeight: '900', textAlign: 'center', marginTop: 6 },
  note: { color: C.sub, fontSize: 15, lineHeight: 22, fontWeight: '700', textAlign: 'center' },
  row: { flexDirection: 'row', gap: 10, marginTop: 18 },
  btn: { flex: 1 },
});
